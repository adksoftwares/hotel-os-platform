import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReservationStatus } from '@prisma/client';

@Injectable()
export class ReservationsService {
  constructor(private prisma: PrismaService) {}

  private propertyDate(value: Date | string, timezone: string): Date {
    const raw = typeof value === 'string' ? value : value.toISOString();
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
    if (!match) {
      const parsed = new Date(raw);
      if (Number.isNaN(parsed.getTime())) throw new BadRequestException('Reservation date is invalid');
      return parsed;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const utcMidnight = Date.UTC(year, month - 1, day);
    let instant = utcMidnight;
    for (let attempt = 0; attempt < 4; attempt++) {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
      }).formatToParts(new Date(instant));
      const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
      const localAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
      instant = utcMidnight - (localAsUtc - instant);
    }
    return new Date(instant);
  }

  async createReservation(
    propertyId: string,
    guestId: string,
    roomTypeId: string,
    expectedCheckInValue: Date | string,
    expectedCheckOutValue: Date | string,
    roomId?: string,
    adults = 1,
    children = 0,
    userId = 'SYSTEM',
    notes?: string,
  ) {
    const propertyContext = await this.prisma.property.findUnique({ where: { id: propertyId }, select: { timezone: true } });
    if (!propertyContext) throw new NotFoundException('Property not found');
    const expectedCheckIn = this.propertyDate(expectedCheckInValue, propertyContext.timezone);
    const expectedCheckOut = this.propertyDate(expectedCheckOutValue, propertyContext.timezone);
    if (
      Number.isNaN(expectedCheckIn.getTime()) ||
      Number.isNaN(expectedCheckOut.getTime()) ||
      expectedCheckOut <= expectedCheckIn
    ) {
      throw new BadRequestException('Check-out must be after a valid check-in date');
    }
    if (!Number.isInteger(adults) || adults < 1 || !Number.isInteger(children) || children < 0) {
      throw new BadRequestException('Guest counts are invalid');
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Verify property & guest
      const guest = await tx.guest.findUnique({ where: { id: guestId, propertyId } });
      if (!guest) throw new NotFoundException('Guest not found');

      // 2. Lock & Check Room Type
      const roomType = await tx.roomType.findUnique({ where: { id: roomTypeId, propertyId } });
      if (!roomType) throw new NotFoundException('Room Type not found');
      if (adults + children > roomType.capacity) {
        throw new BadRequestException('Guest count exceeds the selected room type capacity');
      }

      // 3. If a specific room is requested, check overlapping reservations for this specific room
      if (roomId) {
        const room = await tx.room.findUnique({ where: { id: roomId, propertyId, roomTypeId } });
        if (!room) throw new NotFoundException('Specific room not found or does not belong to this room type');
        if (room.operationalStatus !== 'AVAILABLE') throw new ConflictException('Selected room is out of service or blocked');
        if (adults > room.capacityAdults || children > room.capacityChildren) {
          throw new BadRequestException('Guest count exceeds the selected room capacity');
        }

        // Check overlaps
        const overlapping = await tx.reservation.findFirst({
          where: {
            propertyId,
            roomId,
            status: { notIn: ['CANCELLED', 'NO_SHOW', 'CHECKED_OUT'] },
            AND: [
              { expectedCheckIn: { lt: expectedCheckOut } },
              { expectedCheckOut: { gt: expectedCheckIn } }
            ]
          }
        });

        if (overlapping) {
          throw new ConflictException(`Room ${room.roomNumber} is already booked for these dates`);
        }
      } else {
        // Find an actual room that remains free for the entire requested interval.
        // Counting all overlapping reservations can reject valid staggered bookings.
        const candidateRooms = await tx.room.findMany({
          where: { propertyId, roomTypeId, operationalStatus: 'AVAILABLE' },
          select: { id: true, capacityAdults: true, capacityChildren: true }
        });
        const eligibleRooms = candidateRooms.filter(room => adults <= room.capacityAdults && children <= room.capacityChildren);
        if (eligibleRooms.length === 0) {
          throw new ConflictException(`No available rooms of type ${roomType.name}`);
        }

        const overlapping = await tx.reservation.findMany({
          where: {
            propertyId, roomTypeId,
            status: { notIn: ['CANCELLED', 'NO_SHOW', 'CHECKED_OUT'] },
            AND: [
              { expectedCheckIn: { lt: expectedCheckOut } },
              { expectedCheckOut: { gt: expectedCheckIn } }
            ]
          },
          select: { id: true, roomId: true }
        });
        const occupiedRoomIds = new Set(overlapping.map(reservation => reservation.roomId).filter((id): id is string => Boolean(id)));
        const freeRooms = eligibleRooms.filter(room => !occupiedRoomIds.has(room.id));
        const unassignedBookings = overlapping.filter(reservation => !reservation.roomId);
        if (unassignedBookings.length >= freeRooms.length) {
          throw new ConflictException(`No available rooms of type ${roomType.name} for these dates`);
        }

        // Migrate legacy unassigned bookings onto concrete rooms before allocating
        // this booking, so old reservations cannot silently overbook the inventory.
        for (let index = 0; index < unassignedBookings.length; index++) {
          const assignment = await tx.reservation.updateMany({
            where: { id: unassignedBookings[index].id, propertyId, roomId: null },
            data: { roomId: freeRooms[index].id }
          });
          if (assignment.count !== 1) throw new ConflictException('Room allocation changed; retry the reservation');
        }
        roomId = freeRooms[unassignedBookings.length].id;
      }

      // 5. Create Reservation
      const reservation = await tx.reservation.create({
        data: {
          propertyId,
          guestId,
          roomTypeId,
          roomId,
          expectedCheckIn,
          expectedCheckOut,
          adults,
          children,
          notes: notes ? String(notes).slice(0, 2000) : null,
          status: ReservationStatus.CONFIRMED
        }
      });

      // 6. Audit Log
      await tx.auditLog.create({
        data: {
          propertyId,
          userId,
          action: 'CREATE_RESERVATION',
          entity: 'Reservation',
          entityId: reservation.id,
          after: JSON.stringify(reservation),
          reason: 'New booking via engine',
          timestamp: new Date()
        }
      });

      return reservation;
    }, {
      isolationLevel: 'Serializable' // Prevents phantom reads (double booking concurrency)
    });
  }

  async listReservations(propertyId: string, filters: { status?: string; from?: string; to?: string } = {}) {
    const where: any = { propertyId };
    if (filters.status && filters.status !== 'ALL') {
      if (!['PENDING','CONFIRMED','CHECKED_IN','CHECKED_OUT','CANCELLED','NO_SHOW'].includes(filters.status)) {
        throw new BadRequestException('Invalid reservation status filter');
      }
      where.status = filters.status;
    }
    if (filters.from || filters.to) {
      const from = filters.from ? new Date(filters.from) : undefined;
      const to = filters.to ? new Date(filters.to) : undefined;
      if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime())) || (from && to && to <= from)) {
        throw new BadRequestException('Reservation date filters are invalid');
      }
      where.expectedCheckIn = { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) };
    }
    const propertyContext = await this.prisma.property.findUnique({ where: { id: propertyId }, select: { timezone: true } });
    const rows = await this.prisma.reservation.findMany({
      where,
      include: {
        guest: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        roomType: { select: { id: true, name: true, basePrice: true, capacity: true } },
        room: { select: { id: true, roomNumber: true } },
        stays: { where: { status: 'ACTIVE' }, include: { folio: { select: { grandTotal: true, paidTotal: true, balance: true } } } },
      },
      orderBy: [{ expectedCheckIn: 'asc' }, { createdAt: 'desc' }],
      take: 500,
    });
    return rows.map(row => ({ ...row, propertyTimezone: propertyContext?.timezone || 'UTC' }));
  }

  async updateReservation(propertyId: string, reservationId: string, body: any, userId: string) {
    return this.prisma.$transaction(async tx => {
      const current = await tx.reservation.findFirst({ where: { id: reservationId, propertyId } });
      if (!current) throw new NotFoundException('Reservation not found');
      if (!['PENDING','CONFIRMED'].includes(current.status)) {
        throw new ConflictException('Only pending or confirmed reservations can be amended');
      }
      const propertyContext = await tx.property.findUnique({ where: { id: propertyId }, select: { timezone: true } });
      if (!propertyContext) throw new NotFoundException('Property not found');
      const checkIn = body.expectedCheckIn !== undefined ? this.propertyDate(body.expectedCheckIn, propertyContext.timezone) : current.expectedCheckIn;
      const checkOut = body.expectedCheckOut !== undefined ? this.propertyDate(body.expectedCheckOut, propertyContext.timezone) : current.expectedCheckOut;
      if (Number.isNaN(checkIn.getTime()) || Number.isNaN(checkOut.getTime()) || checkOut <= checkIn) {
        throw new BadRequestException('Check-out must be after a valid check-in date');
      }
      const roomTypeId = String(body.roomTypeId || current.roomTypeId);
      const roomType = await tx.roomType.findFirst({ where: { id: roomTypeId, propertyId } });
      if (!roomType) throw new NotFoundException('Room type not found for this property');
      const adults = body.adults === undefined ? current.adults : Number(body.adults);
      const children = body.children === undefined ? current.children : Number(body.children);
      if (!Number.isInteger(adults) || adults < 1 || !Number.isInteger(children) || children < 0 || adults + children > roomType.capacity) {
        throw new BadRequestException('Guest count exceeds the selected room type capacity');
      }
      const requestedRoomId = body.roomId === null || body.roomId === '' ? null : (body.roomId === undefined ? current.roomId : String(body.roomId));
      const overlaps = async (roomId: string) => tx.reservation.findFirst({
        where: {
          propertyId, id: { not: current.id }, roomId,
          status: { notIn: ['CANCELLED','NO_SHOW','CHECKED_OUT'] },
          expectedCheckIn: { lt: checkOut }, expectedCheckOut: { gt: checkIn },
        },
        select: { id: true },
      });
      let assignedRoomId = requestedRoomId;
      if (assignedRoomId) {
        const room = await tx.room.findFirst({ where: { id: assignedRoomId, propertyId, roomTypeId, operationalStatus: 'AVAILABLE' } });
        if (!room) throw new NotFoundException('Selected room is not available for this room type');
        if (adults > room.capacityAdults || children > room.capacityChildren) throw new BadRequestException('Guest count exceeds the selected room capacity');
        if (await overlaps(room.id)) throw new ConflictException(`Room ${room.roomNumber} is already booked for these dates`);
      } else {
        const rooms = await tx.room.findMany({ where: { propertyId, roomTypeId, operationalStatus: 'AVAILABLE' }, select: { id: true, capacityAdults: true, capacityChildren: true, roomNumber: true } });
        const eligible = rooms.filter(room => adults <= room.capacityAdults && children <= room.capacityChildren);
        const booked = await tx.reservation.findMany({
          where: { propertyId, id: { not: current.id }, roomTypeId, status: { notIn: ['CANCELLED','NO_SHOW','CHECKED_OUT'] }, expectedCheckIn: { lt: checkOut }, expectedCheckOut: { gt: checkIn }, roomId: { not: null } },
          select: { roomId: true },
        });
        const bookedIds = new Set(booked.map(row => row.roomId));
        const free = eligible.find(room => !bookedIds.has(room.id));
        if (!free) throw new ConflictException(`No available rooms of type ${roomType.name} for these dates`);
        assignedRoomId = free.id;
      }
      const updated = await tx.reservation.update({
        where: { id: current.id },
        data: {
          expectedCheckIn: checkIn, expectedCheckOut: checkOut, roomTypeId, roomId: assignedRoomId,
          adults, children,
          ...(body.notes !== undefined ? { notes: String(body.notes).slice(0,2000) } : {}),
        },
      });
      await tx.auditLog.create({
        data: { propertyId, userId, action: 'AMEND_RESERVATION', entity: 'Reservation', entityId: current.id,
          before: { expectedCheckIn: current.expectedCheckIn.toISOString(), expectedCheckOut: current.expectedCheckOut.toISOString(), roomId: current.roomId, roomTypeId: current.roomTypeId },
          after: { expectedCheckIn: updated.expectedCheckIn.toISOString(), expectedCheckOut: updated.expectedCheckOut.toISOString(), roomId: updated.roomId, roomTypeId: updated.roomTypeId },
          reason: String(body.reason || 'Reservation amendment').slice(0,500) },
      });
      return updated;
    }, { isolationLevel: 'Serializable' });
  }

  async cancelReservation(propertyId: string, reservationId: string, reason: string, userId: string) {
    return this.prisma.$transaction(async tx => {
      const current = await tx.reservation.findFirst({ where: { id: reservationId, propertyId } });
      if (!current) throw new NotFoundException('Reservation not found');
      if (current.status === 'CANCELLED') return current;
      if (!['PENDING','CONFIRMED'].includes(current.status)) {
        throw new ConflictException('Only pending or confirmed reservations can be cancelled before check-in');
      }
      const updated = await tx.reservation.update({ where: { id: current.id }, data: { status: ReservationStatus.CANCELLED, notes: [current.notes, reason?.trim() ? `Cancellation reason: ${reason.trim()}` : ''].filter(Boolean).join('\n').slice(0,2000) } });
      await tx.auditLog.create({
        data: { propertyId, userId, action: 'CANCEL_RESERVATION', entity: 'Reservation', entityId: current.id,
          before: { status: current.status }, after: { status: updated.status }, reason: reason?.trim().slice(0,500) || 'Reservation cancelled' },
      });
      return updated;
    }, { isolationLevel: 'Serializable' });
  }

}
