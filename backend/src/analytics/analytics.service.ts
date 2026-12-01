import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

function range(from?: string, to?: string) {
  const start = from ? new Date(from) : new Date();
  const end = to ? new Date(to) : new Date();
  if (!from) start.setHours(0, 0, 0, 0);
  if (!to) end.setHours(23, 59, 59, 999);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start || end.getTime() - start.getTime() > 366 * 86400000) {
    throw new BadRequestException('Invalid report date range (maximum 366 days)');
  }
  return { gte: start, lte: end };
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOperations(propertyId: string, from?: string, to?: string) {
    const dateRange = range(from, to);
    const [
      property,
      totalRooms, occupiedRooms, vacantRooms, reservedRooms, outOfServiceRooms,
      arrivals, departures, activeStays, reservationsCreated,
      folios, payments, restaurantOrders, openMaintenance, dirtyRooms, readyRooms,
    ] = await Promise.all([
      this.prisma.property.findUnique({ where: { id: propertyId }, select: { id: true, name: true, currency: true, timezone: true } }),
      this.prisma.room.count({ where: { propertyId } }),
      this.prisma.room.count({ where: { propertyId, occupancyStatus: 'OCCUPIED' } }),
      this.prisma.room.count({ where: { propertyId, occupancyStatus: 'VACANT' } }),
      this.prisma.room.count({ where: { propertyId, occupancyStatus: 'RESERVED' } }),
      this.prisma.room.count({ where: { propertyId, operationalStatus: { in: ['MAINTENANCE', 'OUT_OF_SERVICE'] } } }),
      this.prisma.reservation.count({ where: { propertyId, status: { notIn: ['CANCELLED', 'NO_SHOW'] }, expectedCheckIn: dateRange } }),
      this.prisma.reservation.count({ where: { propertyId, status: { notIn: ['CANCELLED', 'NO_SHOW'] }, expectedCheckOut: dateRange } }),
      this.prisma.stay.count({ where: { propertyId, status: 'ACTIVE' } }),
      this.prisma.reservation.count({ where: { propertyId, createdAt: dateRange } }),
      this.prisma.folio.aggregate({ where: { propertyId, openedAt: dateRange }, _sum: { grandTotal: true, paidTotal: true, balance: true } }),
      this.prisma.payment.aggregate({ where: { propertyId, status: 'CAPTURED', receivedAt: dateRange }, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.restaurantOrder.count({ where: { propertyId, createdAt: dateRange } }),
      this.prisma.maintenanceIssue.count({ where: { propertyId, status: { notIn: ['RESOLVED', 'CLOSED'] } } }),
      this.prisma.room.count({ where: { propertyId, housekeepingStatus: 'DIRTY' } }),
      this.prisma.room.count({ where: { propertyId, housekeepingStatus: 'READY' } }),
    ]);
    const amount = (value: unknown) => Number(value ?? 0);
    return {
      property: property ? { id: property.id, name: property.name, currency: property.currency, timezone: property.timezone } : null,
      propertyId,
      rooms: { total: totalRooms, occupied: occupiedRooms, vacant: vacantRooms, reserved: reservedRooms, outOfService: outOfServiceRooms, occupancyRate: totalRooms ? Math.round(occupiedRooms / totalRooms * 10000) / 100 : 0 },
      frontOffice: { arrivals, departures, activeStays, reservationsCreated },
      housekeeping: { dirty: dirtyRooms, ready: readyRooms },
      maintenance: { openIssues: openMaintenance },
      finance: { folioGross: amount(folios._sum.grandTotal), folioPaid: amount(folios._sum.paidTotal), folioOutstanding: amount(folios._sum.balance), capturedPayments: amount(payments._sum.amount), capturedPaymentCount: payments._count._all },
      restaurant: { orders: restaurantOrders },
      period: { from: dateRange.gte.toISOString(), to: dateRange.lte.toISOString() },
      generatedAt: new Date().toISOString(),
    };
  }
}