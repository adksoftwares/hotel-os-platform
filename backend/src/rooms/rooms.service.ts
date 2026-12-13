import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { RoomHousekeepingStatus, RoomOperationalStatus } from '@prisma/client';

const DEFAULT_TIER_PRICES: Record<string, number> = {
  Presidential: 750,
  Suite: 350,
  Deluxe: 220,
  Standard: 160,
};

@Injectable()
export class RoomsService {
  constructor(private prisma: PrismaService) {}

  private normalizeTypeName(rawType?: string) {
    const clean = String(rawType || 'Standard').trim() || 'Standard';
    return clean.endsWith('Tier') ? clean : `${clean} Tier`;
  }

  private getDefaultRate(typeName: string, overridePrice?: unknown) {
    const numeric = Number(overridePrice);
    if (Number.isFinite(numeric) && numeric > 0) return numeric;
    const baseKey = Object.keys(DEFAULT_TIER_PRICES).find((k) =>
      typeName.toLowerCase().includes(k.toLowerCase()),
    );
    return baseKey ? DEFAULT_TIER_PRICES[baseKey] : 160;
  }

  private async resolveFloor(propertyId: string, buildingNameRaw?: string, floorRaw?: unknown) {
    const buildingName = String(buildingNameRaw || 'Main').trim() || 'Main';
    const level = Number.isFinite(Number(floorRaw)) ? Math.trunc(Number(floorRaw)) : 1;

    let building = await this.prisma.building.findFirst({
      where: { propertyId, name: buildingName },
    });
    if (!building) {
      building = await this.prisma.building.create({
        data: { propertyId, name: buildingName },
      });
    }

    let floor = await this.prisma.floor.findFirst({
      where: { buildingId: building.id, level },
    });
    if (!floor) {
      floor = await this.prisma.floor.create({
        data: { buildingId: building.id, level, name: `Floor ${level}` },
      });
    }
    return floor;
  }

  private async resolveRoomType(
    propertyId: string,
    rawType?: string,
    priceOverride?: unknown,
    minCapacity = 2,
  ) {
    const typeName = this.normalizeTypeName(rawType);
    const shortName = typeName.replace(/\s+Tier$/i, '');
    const existingTypes = await this.prisma.roomType.findMany({ where: { propertyId } });
    const matched = existingTypes.find(
      (t) =>
        t.name.toLowerCase() === typeName.toLowerCase() ||
        t.name.toLowerCase() === shortName.toLowerCase(),
    );

    const rate = this.getDefaultRate(typeName, priceOverride);
    if (matched) {
      const updates: any = {};
      if (matched.capacity < minCapacity) updates.capacity = minCapacity;
      if (priceOverride !== undefined && Number.isFinite(Number(priceOverride)) && Number(priceOverride) > 0 && Number(matched.basePrice) !== Number(priceOverride)) {
        updates.basePrice = Number(priceOverride);
      }
      if (Object.keys(updates).length > 0) {
        return this.prisma.roomType.update({ where: { id: matched.id }, data: updates });
      }
      return matched;
    }

    return this.prisma.roomType.create({
      data: {
        propertyId,
        name: typeName,
        basePrice: rate,
        capacity: Math.max(2, minCapacity),
      },
    });
  }

  async createRoom(propertyId: string, data: any, userId?: string) {
    const roomNumber = String(data.roomNumber || '').trim();
    if (!roomNumber) {
      throw new BadRequestException('Room number is required');
    }

    const existing = await this.prisma.room.findFirst({
      where: { propertyId, roomNumber },
    });
    if (existing) {
      throw new ConflictException(`Room ${roomNumber} already exists in this property`);
    }

    const adults = Math.max(1, Number(data.capacityAdults ?? data.adults ?? 2) || 2);
    const children = Math.max(0, Number(data.capacityChildren ?? data.children ?? 0) || 0);

    let roomTypeId = data.roomTypeId as string | undefined;
    if (roomTypeId) {
      const roomType = await this.prisma.roomType.findUnique({ where: { id: roomTypeId } });
      if (!roomType || roomType.propertyId !== propertyId) {
        throw new BadRequestException('Invalid room type for this property');
      }
    } else {
      const resolvedType = await this.resolveRoomType(
        propertyId,
        data.roomType ?? data.type,
        data.pricePerNight ?? data.basePrice,
        adults + children,
      );
      roomTypeId = resolvedType.id;
    }

    let floorId = data.floorId as string | undefined;
    if (!floorId) {
      const floor = await this.resolveFloor(propertyId, data.building, data.floor);
      floorId = floor.id;
    }

    const rawAmenities = Array.isArray(data.facilities)
      ? data.facilities
      : Array.isArray(data.amenities)
        ? data.amenities
        : [];
    const amenities = rawAmenities.length > 0 ? rawAmenities : ['AC', 'WiFi', 'TV'];

    const beds = data.beds ?? (data.bedConfiguration || data.extraBeds !== undefined
      ? {
          configuration: String(data.bedConfiguration || '1 King'),
          extraBeds: Math.max(0, Number(data.extraBeds || 0) || 0),
        }
      : undefined);

    const created = await this.prisma.room.create({
      data: {
        propertyId,
        roomTypeId,
        floorId,
        roomNumber,
        description: data.description ? String(data.description).trim() : undefined,
        capacityAdults: adults,
        capacityChildren: children,
        beds,
        amenities,
      },
      include: { roomType: true, floor: true },
    });

    if (userId) {
      await this.prisma.auditLog.create({
        data: {
          propertyId,
          userId,
          action: 'CREATE_ROOM',
          entity: 'Room',
          entityId: created.id,
          after: { roomNumber: created.roomNumber, roomTypeId, floorId },
          reason: 'Room created',
        },
      });
    }

    return created;
  }

  async updateRoom(propertyId: string, roomId: string, data: any, userId: string) {
    const room = await this.prisma.room.findFirst({
      where: { id: roomId, propertyId },
      include: { roomType: true, floor: true },
    });
    if (!room) throw new NotFoundException('Room not found');

    const updateData: any = {};

    if (data.roomNumber !== undefined) {
      const nextNum = String(data.roomNumber).trim();
      if (!nextNum) throw new BadRequestException('Room number cannot be empty');
      if (nextNum !== room.roomNumber) {
        const dup = await this.prisma.room.findFirst({
          where: { propertyId, roomNumber: nextNum, id: { not: roomId } },
        });
        if (dup) throw new ConflictException(`Room ${nextNum} already exists in this property`);
      }
      updateData.roomNumber = nextNum;
    }

    if (data.floor !== undefined) {
      const floor = await this.resolveFloor(propertyId, data.building, data.floor);
      updateData.floorId = floor.id;
    }

    if (data.type !== undefined || data.roomType !== undefined || data.pricePerNight !== undefined) {
      const resolvedType = await this.resolveRoomType(
        propertyId,
        data.roomType ?? data.type ?? room.roomType?.name,
        data.pricePerNight,
        room.capacityAdults + room.capacityChildren,
      );
      updateData.roomTypeId = resolvedType.id;
    }

    if (Array.isArray(data.facilities) || Array.isArray(data.amenities)) {
      updateData.amenities = data.facilities ?? data.amenities;
    }

    if (data.housekeepingStatus && Object.values(RoomHousekeepingStatus).includes(data.housekeepingStatus)) {
      updateData.housekeepingStatus = data.housekeepingStatus;
    }
    if (data.operationalStatus && Object.values(RoomOperationalStatus).includes(data.operationalStatus)) {
      updateData.operationalStatus = data.operationalStatus;
    }

    const updated = await this.prisma.room.update({
      where: { id: roomId },
      data: updateData,
      include: { roomType: true, floor: true },
    });

    await this.prisma.auditLog.create({
      data: {
        propertyId,
        userId,
        action: 'UPDATE_ROOM',
        entity: 'Room',
        entityId: roomId,
        before: { roomNumber: room.roomNumber, floorId: room.floorId, roomTypeId: room.roomTypeId, amenities: room.amenities },
        after: { roomNumber: updated.roomNumber, floorId: updated.floorId, roomTypeId: updated.roomTypeId, amenities: updated.amenities },
        reason: 'Room details updated',
      },
    });

    return updated;
  }

  async deleteRoom(propertyId: string, roomId: string, userId: string) {
    const room = await this.prisma.room.findFirst({ where: { id: roomId, propertyId } });
    if (!room) throw new NotFoundException('Room not found');

    const staysCount = await this.prisma.stay.count({ where: { propertyId, roomId } });
    if (staysCount > 0) {
      throw new BadRequestException('Cannot delete a room that has guest stay records. Set it Out of Service instead.');
    }

    const activeReservations = await this.prisma.reservation.count({
      where: { propertyId, roomId, status: { in: ['CONFIRMED', 'CHECKED_IN'] } },
    });
    if (activeReservations > 0) {
      throw new BadRequestException('Cannot delete a room with active reservations.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.reservation.updateMany({ where: { propertyId, roomId }, data: { roomId: null } });
      await tx.maintenanceIssue.deleteMany({ where: { propertyId, roomId } });
      await tx.room.delete({ where: { id: roomId } });
      await tx.auditLog.create({
        data: {
          propertyId,
          userId,
          action: 'DELETE_ROOM',
          entity: 'Room',
          entityId: roomId,
          before: { roomNumber: room.roomNumber },
          reason: 'Room removed from fleet',
        },
      });
    });

    return { deleted: true, id: roomId, roomNumber: room.roomNumber };
  }

  async getRooms(propertyId: string) {
    return this.prisma.room.findMany({
      where: { propertyId },
      include: { roomType: true, floor: true },
      orderBy: { roomNumber: 'asc' },
    });
  }

  async updateHousekeepingStatus(propertyId: string, roomId: string, status: RoomHousekeepingStatus, userId: string) {
    const room = await this.prisma.room.findFirst({ where: { id: roomId, propertyId } });
    if (!room) throw new NotFoundException('Room not found');

    const allowedTransitions: Record<RoomHousekeepingStatus, RoomHousekeepingStatus[]> = {
      DIRTY: ['CLEANING', 'CLEAN', 'DIRTY'],
      CLEANING: ['CLEAN', 'DIRTY', 'CLEANING'],
      CLEAN: ['CLEANING', 'INSPECTED', 'READY', 'DIRTY', 'CLEAN'],
      INSPECTED: ['CLEANING', 'READY', 'DIRTY', 'CLEAN', 'INSPECTED'],
      READY: ['CLEANING', 'DIRTY', 'READY']
    };

    if (!allowedTransitions[room.housekeepingStatus].includes(status)) {
      throw new BadRequestException(`Cannot transition housekeeping status from ${room.housekeepingStatus} to ${status}`);
    }

    const updated = await this.prisma.room.update({ where: { id: roomId }, data: { housekeepingStatus: status } });
    await this.prisma.auditLog.create({ data: { propertyId, userId, action: 'UPDATE_HOUSEKEEPING_STATUS', entity: 'Room', entityId: roomId, before: { status: room.housekeepingStatus }, after: { status }, reason: 'Housekeeping status changed' } });
    return updated;
  }

  async updateOperationalStatus(propertyId: string, roomId: string, status: RoomOperationalStatus, userId: string) {
    const room = await this.prisma.room.findFirst({ where: { id: roomId, propertyId } });
    if (!room) throw new NotFoundException('Room not found');

    if (!Object.values(RoomOperationalStatus).includes(status)) throw new BadRequestException('Invalid room operational status');
    const updated = await this.prisma.room.update({ where: { id: roomId }, data: { operationalStatus: status } });
    await this.prisma.auditLog.create({ data: { propertyId, userId, action: 'UPDATE_ROOM_OPERATIONAL_STATUS', entity: 'Room', entityId: roomId, before: { status: room.operationalStatus }, after: { status }, reason: 'Room operational status changed' } });
    return updated;
  }

  async getRoomTimeline(propertyId: string, roomId: string) {
    const room = await this.prisma.room.findFirst({ where: { id: roomId, propertyId } });
    if (!room) throw new NotFoundException('Room not found');

    const stays = await this.prisma.stay.findMany({ where: { propertyId, roomId } });
    const maintenance = await this.prisma.maintenanceIssue.findMany({ where: { propertyId, roomId } });
    const housekeeping = await this.prisma.housekeepingTask.findMany({ where: { roomId } });

    const timeline = [
      ...stays.map(s => ({
        type: 'STAY',
        id: s.id,
        timestamp: s.actualCheckInAt,
        details: s
      })),
      ...maintenance.map(m => ({
        type: 'MAINTENANCE',
        id: m.id,
        timestamp: m.createdAt,
        details: m
      })),
      ...housekeeping.map(h => ({
        type: 'HOUSEKEEPING',
        id: h.id,
        timestamp: h.createdAt,
        details: h
      }))
    ];

    return timeline.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }

  async createMaintenanceIssue(propertyId: string, roomId: string, data: any, userId: string) {
    const room = await this.prisma.room.findFirst({ where: { id: roomId, propertyId } });
    if (!room) throw new NotFoundException('Room not found');

    if (!String(data.issue || '').trim()) throw new BadRequestException('Maintenance issue description is required');
    const priority = ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'].includes(data.priority) ? data.priority : 'NORMAL';
    const issue = await this.prisma.maintenanceIssue.create({ data: { propertyId, roomId, issue: String(data.issue).trim().slice(0, 2000), priority, status: 'OPEN', createdBy: userId } });
    await this.prisma.auditLog.create({ data: { propertyId, userId, action: 'CREATE_MAINTENANCE_ISSUE', entity: 'MaintenanceIssue', entityId: issue.id, after: { issue: issue.issue, priority }, reason: 'Maintenance issue created' } });
    return issue;
  }

  async updateMaintenanceStatus(propertyId: string, roomId: string, issueId: string, newStatus: string, userId: string) {
    const issue = await this.prisma.maintenanceIssue.findFirst({ where: { id: issueId, propertyId, roomId } });
    if (!issue) throw new NotFoundException('Maintenance issue not found');

    const allowedTransitions: Record<string, string[]> = {
      OPEN: ['ASSIGNED', 'CLOSED'],
      ASSIGNED: ['IN_PROGRESS', 'OPEN'],
      IN_PROGRESS: ['RESOLVED', 'OPEN'],
      RESOLVED: ['CLOSED', 'IN_PROGRESS'],
      CLOSED: ['OPEN']
    };

    const currentStatus = issue.status;
    if (allowedTransitions[currentStatus] && !allowedTransitions[currentStatus].includes(newStatus)) {
      throw new BadRequestException(`Cannot transition maintenance status from ${currentStatus} to ${newStatus}`);
    }

    const updated = await this.prisma.maintenanceIssue.update({ where: { id: issueId }, data: { status: newStatus, ...(newStatus === 'RESOLVED' ? { resolvedBy: userId, resolvedAt: new Date() } : {}) } });
    await this.prisma.auditLog.create({ data: { propertyId, userId, action: 'UPDATE_MAINTENANCE_STATUS', entity: 'MaintenanceIssue', entityId: issueId, before: { status: currentStatus }, after: { status: newStatus }, reason: 'Maintenance status changed' } });
    return updated;
  }

  async getPropertyContext(propertyId: string) {
    return this.prisma.property.findFirst({
      where: { id: propertyId, isActive: true },
      select: { id: true, name: true, propertyCode: true, country: true, countryCode: true, currency: true, timezone: true },
    });
  }

}
