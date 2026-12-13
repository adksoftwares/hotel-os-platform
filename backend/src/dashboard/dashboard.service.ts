import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getMetrics(propertyId: string) {
    // Rooms & Housekeeping
    const totalRooms = await this.prisma.room.count({ where: { propertyId } });
    const occupiedRooms = await this.prisma.room.count({ where: { propertyId, occupancyStatus: 'OCCUPIED' } });
    const vacantRooms = await this.prisma.room.count({ where: { propertyId, occupancyStatus: 'VACANT' } });
    const reservedRooms = await this.prisma.room.count({ where: { propertyId, occupancyStatus: 'RESERVED' } });
    
    const dirtyRooms = await this.prisma.room.count({ where: { propertyId, housekeepingStatus: 'DIRTY' } });
    const cleaningRooms = await this.prisma.room.count({ where: { propertyId, housekeepingStatus: 'CLEANING' } });
    const readyRooms = await this.prisma.room.count({ where: { propertyId, housekeepingStatus: 'READY' } });
    const maintenanceRooms = await this.prisma.room.count({ where: { propertyId, operationalStatus: { in: ['MAINTENANCE', 'OUT_OF_SERVICE'] } } });
    const inspectionRooms = await this.prisma.room.count({ where: { propertyId, housekeepingStatus: 'INSPECTED' } });

    // Business-day boundaries must follow the property's IANA timezone, not the server host timezone.
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      select: { timezone: true },
    });
    const timezone = property?.timezone || 'UTC';
    const localParts = (value: Date) => {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(value);
      const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
      return { year: get('year'), month: get('month'), day: get('day') };
    };
    const zonedMidnight = (year: number, month: number, day: number) => {
      const utcMidnight = Date.UTC(year, month - 1, day);
      let instant = utcMidnight;
      for (let attempt = 0; attempt < 3; attempt++) {
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
        }).formatToParts(new Date(instant));
        const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
        const representedAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
        instant = utcMidnight - (representedAsUtc - instant);
      }
      return new Date(instant);
    };
    const today = localParts(new Date());
    const todayStart = zonedMidnight(today.year, today.month, today.day);
    const tomorrow = new Date(Date.UTC(today.year, today.month - 1, today.day + 1));
    const todayEnd = new Date(zonedMidnight(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate()).getTime() - 1);

    // Reservations (Arrivals / Departures)
    const todayArrivals = await this.prisma.reservation.count({
      where: {
        propertyId,
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
        expectedCheckIn: { gte: todayStart, lte: todayEnd }
      }
    });

    const todayDepartures = await this.prisma.reservation.count({
      where: {
        propertyId,
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
        expectedCheckOut: { gte: todayStart, lte: todayEnd }
      }
    });

    const inHouseGuests = occupiedRooms;

    // Restaurant
    const activeOrders = await this.prisma.restaurantOrder.count({
      where: {
        propertyId,
        status: { notIn: ['COMPLETED', 'CANCELLED', 'SERVED'] }
      }
    });

    const activeKots = await this.prisma.kOT.count({
      where: {
        order: { propertyId },
        status: { in: ['PENDING', 'PREPARING'] }
      }
    });
    
    const preparingKots = await this.prisma.kOT.count({
      where: {
        order: { propertyId },
        status: 'PREPARING'
      }
    });

    const readyKots = await this.prisma.kOT.count({
      where: {
        order: { propertyId },
        status: 'READY'
      }
    });

    const delayedKots = 0;

    const occupiedTables = await this.prisma.restaurantTable.count({
      where: { propertyId, status: 'OCCUPIED' }
    });

    // Financial
    const financialAggregate = await this.prisma.folio.aggregate({
      _sum: {
        grandTotal: true,
        paidTotal: true,
        balance: true
      },
      where: {
        propertyId,
        openedAt: { gte: todayStart, lte: todayEnd }
      }
    });

    const todayRevenue = Number(financialAggregate._sum.grandTotal || 0);
    const todayPayments = Number(financialAggregate._sum.paidTotal || 0);
    const outstanding = Number(financialAggregate._sum.balance || 0);

    return {
      hotel: {
        totalRooms,
        occupancyRate: totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0,
        occupiedRooms,
        vacantRooms,
        reservedRooms,
        todayArrivals,
        todayDepartures,
        inHouseGuests
      },
      housekeeping: {
        dirtyRooms,
        cleaningRooms,
        readyRooms,
        maintenanceRooms,
        inspectionRooms
      },
      restaurant: {
        activeOrders,
        activeKots,
        preparingKots,
        readyKots,
        occupiedTables,
        delayedKots
      },
      financial: {
        todayRevenue,
        todayPayments,
        outstanding
      }
    };
  }
}
