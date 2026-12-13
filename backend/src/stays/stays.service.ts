import { Injectable, BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import * as crypto from 'crypto';

@Injectable()
export class StaysService {
  constructor(private prisma: PrismaService) {}

  async checkIn(propertyId: string, reservationId: string, roomId: string, staffId: string) {
    return this.prisma.$transaction(async (tx) => {
      const property = await tx.property.findUnique({ where: { id: propertyId }, select: { currency: true } });
      if (!property) throw new NotFoundException('Property not found');
      const reservation = await tx.reservation.findFirst({
        where: { id: reservationId, propertyId },
        include: { guest: true, roomType: true }
      });
      if (!reservation) throw new NotFoundException('Reservation not found');
      if (reservation.status !== 'CONFIRMED') {
        throw new ConflictException('Reservation must be CONFIRMED to check-in');
      }

      const room = await tx.room.findFirst({ where: { id: roomId, propertyId } });
      if (!room) throw new NotFoundException('Room not found');
      if (room.roomTypeId !== reservation.roomTypeId || (reservation.roomId && reservation.roomId !== roomId)) {
        throw new BadRequestException('The room does not match this reservation');
      }

      // Claim both resources conditionally inside the transaction. This prevents
      // two concurrent requests from checking in guests to the same room or
      // consuming the same reservation.
      const claimedRoom = await tx.room.updateMany({
        where: {
          id: roomId,
          propertyId,
          occupancyStatus: 'VACANT',
          operationalStatus: 'AVAILABLE',
          housekeepingStatus: { in: ['CLEAN', 'INSPECTED', 'READY'] }
        },
        data: { occupancyStatus: 'OCCUPIED' }
      });
      if (claimedRoom.count !== 1) {
        throw new ConflictException('Room is no longer available for check-in');
      }

      const claimedReservation = await tx.reservation.updateMany({
        where: { id: reservationId, propertyId, status: 'CONFIRMED' },
        data: { status: 'CHECKED_IN' }
      });
      if (claimedReservation.count !== 1) {
        throw new ConflictException('Reservation has already been checked in or changed');
      }

      const folioNumber = `FOL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const folio = await tx.folio.create({
        data: {
          propertyId,
          folioNumber,
          guestId: reservation.guestId,
          currency: property.currency,
          status: 'OPEN'
        }
      });

      const stay = await tx.stay.create({
        data: {
          propertyId,
          reservationId,
          guestId: reservation.guestId,
          roomId,
          folioId: folio.id,
          status: 'ACTIVE',
          actualCheckInAt: new Date()
        }
      });

      const actualCheckInAt = stay.actualCheckInAt;
      const nights = Math.max(1, Math.ceil((reservation.expectedCheckOut.getTime() - reservation.expectedCheckIn.getTime()) / 86400000));
      const nightlyRate = new Prisma.Decimal(reservation.roomType.basePrice);
      const roomSubtotal = nightlyRate.mul(nights);
      await tx.folioItem.create({
        data: {
          folioId: folio.id,
          sourceType: 'ROOM_CHARGE',
          sourceId: reservation.id,
          description: `Room ${room.roomNumber} · ${nights} night${nights === 1 ? '' : 's'}`,
          quantity: nights,
          unitPrice: nightlyRate,
          subtotal: roomSubtotal,
          discount: 0,
          tax: 0,
          total: roomSubtotal,
          currency: property.currency,
        },
      });
      await tx.folio.update({
        where: { id: folio.id, propertyId },
        data: { subtotal: roomSubtotal, grandTotal: roomSubtotal, balance: roomSubtotal },
      });

      await tx.stayRoomAssignment.create({
        data: { stayId: stay.id, roomId: room.id }
      });

      await tx.folio.update({
        where: { id: folio.id, propertyId },
        data: { stayId: stay.id }
      });

      await tx.auditLog.create({
        data: {
          propertyId,
          action: 'GUEST_CHECK_IN',
          entity: 'Stay',
          entityId: stay.id,
          userId: staffId,
          metadata: { roomId, folioNumber }
        }
      });

      return stay;
    }, {
      isolationLevel: 'Serializable'
    });
  }

  async checkOut(propertyId: string, stayId: string, staffId: string) {
    return this.prisma.$transaction(async (tx) => {
      const stay = await tx.stay.findFirst({
        where: { id: stayId, propertyId },
        include: { folio: true }
      });
      if (!stay) throw new NotFoundException('Stay not found');
      if (stay.status !== 'ACTIVE') throw new ConflictException('Stay is not active');
      if (Number(stay.folio.balance) > 0) {
        throw new BadRequestException('Folio has outstanding balance. Please settle before checkout.');
      }

      const completed = await tx.stay.updateMany({
        where: { id: stayId, propertyId, status: 'ACTIVE' },
        data: { status: 'COMPLETED', actualCheckOutAt: new Date() }
      });
      if (completed.count !== 1) {
        throw new ConflictException('Stay has already been checked out or changed');
      }

      await tx.room.updateMany({
        where: { id: stay.roomId, propertyId, occupancyStatus: 'OCCUPIED' },
        data: { occupancyStatus: 'VACANT', housekeepingStatus: 'DIRTY' }
      });
      await tx.reservation.updateMany({
        where: { id: stay.reservationId, propertyId, status: 'CHECKED_IN' },
        data: { status: 'CHECKED_OUT' },
      });

      await tx.housekeepingTask.create({
        data: {
          roomId: stay.roomId,
          taskType: 'CLEANING',
          status: 'PENDING',
          priority: 'HIGH',
          notes: 'Checkout cleaning required',
          workflowStatus: 'TO_DO'
        }
      });

      await tx.auditLog.create({
        data: {
          propertyId,
          action: 'GUEST_CHECK_OUT',
          entity: 'Stay',
          entityId: stayId,
          userId: staffId,
          metadata: { roomId: stay.roomId }
        }
      });

      return tx.stay.findUnique({ where: { id: stayId, propertyId } });
    }, {
      isolationLevel: 'Serializable'
    });
  }

  async extendStay(propertyId: string, stayId: string, days: number, staffId: string) {
    if (!Number.isInteger(days) || days < 1 || days > 30) {
      throw new BadRequestException('Stay extension must be between 1 and 30 nights');
    }
    return this.prisma.$transaction(async tx => {
      const stay = await tx.stay.findFirst({
        where: { id: stayId, propertyId, status: 'ACTIVE' },
        include: { reservation: true, room: { include: { roomType: true } }, folio: true },
      });
      if (!stay) throw new NotFoundException('Active stay not found');
      if (stay.folio.status === 'CLOSED') throw new ConflictException('A closed folio cannot accept additional room charges');
      const previousCheckout = stay.reservation.expectedCheckOut;
      const nextCheckout = new Date(previousCheckout);
      nextCheckout.setUTCDate(nextCheckout.getUTCDate() + days);
      const conflict = await tx.reservation.findFirst({
        where: {
          propertyId, id: { not: stay.reservationId }, roomId: stay.roomId,
          status: { notIn: ['CANCELLED','NO_SHOW','CHECKED_OUT'] },
          expectedCheckIn: { lt: nextCheckout }, expectedCheckOut: { gt: previousCheckout },
        },
        select: { id: true },
      });
      if (conflict) throw new ConflictException('The room is already reserved during the requested extension dates');
      const nightlyRate = new Prisma.Decimal(stay.room.roomType.basePrice);
      const charge = nightlyRate.mul(days);
      await tx.folioItem.create({
        data: {
          folioId: stay.folioId, sourceType: 'ROOM_EXTENSION', sourceId: stay.id,
          description: `Stay extension · ${days} additional night${days === 1 ? '' : 's'}`,
          quantity: days, unitPrice: nightlyRate, subtotal: charge, discount: 0, tax: 0,
          total: charge, currency: stay.folio.currency,
        },
      });
      await tx.folio.update({
        where: { id: stay.folioId, propertyId },
        data: {
          subtotal: { increment: charge },
          grandTotal: { increment: charge },
          balance: { increment: charge },
          status: stay.folio.paidTotal.gt(0) ? 'PARTIALLY_SETTLED' : 'OPEN',
        },
      });
      const reservation = await tx.reservation.update({
        where: { id: stay.reservationId },
        data: { expectedCheckOut: nextCheckout },
      });
      await tx.auditLog.create({
        data: {
          propertyId, userId: staffId, action: 'EXTEND_STAY', entity: 'Stay', entityId: stay.id,
          before: { expectedCheckOut: previousCheckout.toISOString() },
          after: { expectedCheckOut: nextCheckout.toISOString(), addedNights: days, charge: charge.toString() },
          reason: 'Guest stay extension',
        },
      });
      return { reservation, stayId: stay.id, addedNights: days, additionalCharge: charge.toString(), currency: stay.folio.currency, newBalance: (stay.folio.balance.add(charge)).toString() };
    }, { isolationLevel: 'Serializable' });
  }

}
