import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

function zonedInstant(date: string, hour: number, minute: number, second: number, millisecond: number, timeZone: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) {
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) throw new BadRequestException('Invalid report date');
    return parsed;
  }
  const [, year, month, day] = match.map(Number);
  const desired = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(desired));
  const values: Record<string, number> = {};
  for (const part of parts) if (part.type !== 'literal') values[part.type] = Number(part.value);
  const represented = Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute, values.second, millisecond);
  return new Date(desired - (represented - desired));
}

function dateRange(from: string | undefined, to: string | undefined, timeZone: string) {
  const now = new Date();
  const todayParts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const todayValues: Record<string, string> = {};
  for (const part of todayParts) if (part.type !== 'literal') todayValues[part.type] = part.value;
  const today = `${todayValues.year}-${todayValues.month}-${todayValues.day}`;
  const start = zonedInstant(from || today, 0, 0, 0, 0, timeZone);
  const end = zonedInstant(to || today, 23, 59, 59, 999, timeZone);
  if (end < start || end.getTime() - start.getTime() > 366 * 86400000) {
    throw new BadRequestException('Invalid report date range (maximum 366 days)');
  }
  return { gte: start, lte: end };
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOperations(propertyId: string, from?: string, to?: string) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      select: { id: true, name: true, currency: true, timezone: true },
    });
    if (!property) throw new NotFoundException('Property not found');
    const date = dateRange(from, to, property.timezone || 'UTC');

    const [
      totalRooms, occupiedRooms, vacantRooms, reservedRooms, outOfServiceRooms,
      arrivals, departures, activeStays, reservationsCreated,
      folios, payments, restaurantOrders, openMaintenance, dirtyRooms, readyRooms,
    ] = await Promise.all([
      this.prisma.room.count({ where: { propertyId } }),
      this.prisma.room.count({ where: { propertyId, occupancyStatus: 'OCCUPIED' } }),
      this.prisma.room.count({ where: { propertyId, occupancyStatus: 'VACANT' } }),
      this.prisma.room.count({ where: { propertyId, occupancyStatus: 'RESERVED' } }),
      this.prisma.room.count({ where: { propertyId, operationalStatus: { in: ['MAINTENANCE', 'OUT_OF_SERVICE'] } } }),
      this.prisma.reservation.count({ where: { propertyId, status: { notIn: ['CANCELLED', 'NO_SHOW'] }, expectedCheckIn: date } }),
      this.prisma.reservation.count({ where: { propertyId, status: { notIn: ['CANCELLED', 'NO_SHOW'] }, expectedCheckOut: date } }),
      this.prisma.stay.count({ where: { propertyId, status: 'ACTIVE' } }),
      this.prisma.reservation.count({ where: { propertyId, createdAt: date } }),
      this.prisma.folio.aggregate({ where: { propertyId, openedAt: date }, _sum: { grandTotal: true, paidTotal: true, balance: true } }),
      this.prisma.payment.aggregate({ where: { propertyId, status: 'CAPTURED', receivedAt: date }, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.restaurantOrder.count({ where: { propertyId, createdAt: date } }),
      this.prisma.maintenanceIssue.count({ where: { propertyId, status: { notIn: ['RESOLVED', 'CLOSED'] } } }),
      this.prisma.room.count({ where: { propertyId, housekeepingStatus: 'DIRTY' } }),
      this.prisma.room.count({ where: { propertyId, housekeepingStatus: 'READY' } }),
    ]);
    const amount = (value: unknown) => Number(value ?? 0);
    return {
      property: { id: property.id, name: property.name, currency: property.currency, timezone: property.timezone },
      propertyId,
      rooms: { total: totalRooms, occupied: occupiedRooms, vacant: vacantRooms, reserved: reservedRooms, outOfService: outOfServiceRooms, occupancyRate: totalRooms ? Math.round(occupiedRooms / totalRooms * 10000) / 100 : 0 },
      frontOffice: { arrivals, departures, activeStays, reservationsCreated },
      housekeeping: { dirty: dirtyRooms, ready: readyRooms },
      maintenance: { openIssues: openMaintenance },
      finance: { folioGross: amount(folios._sum.grandTotal), folioPaid: amount(folios._sum.paidTotal), folioOutstanding: amount(folios._sum.balance), capturedPayments: amount(payments._sum.amount), capturedPaymentCount: payments._count._all },
      restaurant: { orders: restaurantOrders },
      period: { from: date.gte.toISOString(), to: date.lte.toISOString() },
      generatedAt: new Date().toISOString(),
    };
  }
}