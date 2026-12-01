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
  async getDomainReport(propertyId: string, reportKey: string, from?: string, to?: string) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId }, select: { id: true, name: true, currency: true, timezone: true },
    });
    if (!property) throw new NotFoundException('Property not found');
    const date = dateRange(from, to, property.timezone || 'UTC');
    const period = { from: date.gte.toISOString(), to: date.lte.toISOString() };
    const decimal = (value: unknown) => Number(value ?? 0);
    const result = (columns: string[], rows: any[], notice?: string) => ({
      reportKey, property: { name: property.name, currency: property.currency, timezone: property.timezone },
      period, columns, rows, notice, generatedAt: new Date().toISOString(),
    });

    switch (reportKey) {
      case 'arrivals-departures': {
        const reservations = await this.prisma.reservation.findMany({
          where: { propertyId, status: { notIn: ['CANCELLED', 'NO_SHOW'] }, OR: [{ expectedCheckIn: date }, { expectedCheckOut: date }] },
          include: { guest: true, room: true, roomType: true }, orderBy: { expectedCheckIn: 'asc' }, take: 500,
        });
        return result(['reservation', 'guest', 'room', 'roomType', 'checkIn', 'checkOut', 'status'],
          reservations.map(r => ({ reservation: r.id, guest: `${r.guest.firstName} ${r.guest.lastName}`, room: r.room?.roomNumber || 'Unassigned', roomType: r.roomType.name, checkIn: r.expectedCheckIn, checkOut: r.expectedCheckOut, status: r.status })));
      }
      case 'guest-history': {
        const guests = await this.prisma.guest.findMany({
          where: { propertyId }, include: {
            reservations: { where: { createdAt: date }, select: { id: true, status: true, expectedCheckIn: true, expectedCheckOut: true } },
            stays: { where: { actualCheckInAt: date }, select: { id: true, status: true, actualCheckInAt: true, actualCheckOutAt: true } },
          }, orderBy: { createdAt: 'desc' }, take: 500,
        });
        return result(['guest', 'email', 'phone', 'reservationsInPeriod', 'staysInPeriod', 'registered'],
          guests.map(g => ({ guest: `${g.firstName} ${g.lastName}`, email: g.email || '', phone: g.phone || '', reservationsInPeriod: g.reservations.length, staysInPeriod: g.stays.length, registered: g.createdAt })));
      }
      case 'occupancy': {
        const rooms = await this.prisma.room.findMany({ where: { propertyId }, include: { roomType: true } });
        const groups = new Map<string, { total: number; occupied: number; vacant: number; reserved: number; unavailable: number }>();
        for (const room of rooms) {
          const name = room.roomType.name;
          const group = groups.get(name) || { total: 0, occupied: 0, vacant: 0, reserved: 0, unavailable: 0 };
          group.total++;
          if (room.occupancyStatus === 'OCCUPIED') group.occupied++;
          else if (room.occupancyStatus === 'VACANT') group.vacant++;
          else if (room.occupancyStatus === 'RESERVED') group.reserved++;
          if (room.operationalStatus !== 'AVAILABLE') group.unavailable++;
          groups.set(name, group);
        }
        return result(['roomType', 'total', 'occupied', 'vacant', 'reserved', 'unavailable', 'occupancyRate'],
          [...groups.entries()].map(([roomType, g]) => ({ roomType, ...g, occupancyRate: g.total ? Math.round(g.occupied / g.total * 10000) / 100 : 0 })));
      }
      case 'room-status': {
        const rooms = await this.prisma.room.findMany({ where: { propertyId }, include: { roomType: true, floor: true }, orderBy: { roomNumber: 'asc' } });
        return result(['room', 'roomType', 'floor', 'occupancy', 'housekeeping', 'operational'],
          rooms.map(r => ({ room: r.roomNumber, roomType: r.roomType.name, floor: r.floor?.name || '', occupancy: r.occupancyStatus, housekeeping: r.housekeepingStatus, operational: r.operationalStatus })));
      }
      case 'daily-revenue':
      case 'transactions': {
        const payments = await this.prisma.payment.findMany({
          where: { propertyId, receivedAt: date, ...(reportKey === 'daily-revenue' ? { status: 'CAPTURED' } : {}) }, include: { folio: { select: { folioNumber: true, guest: { select: { firstName: true, lastName: true } } } } },
          orderBy: { receivedAt: 'desc' }, take: 1000,
        });
        const rows = payments.map(p => ({
          reference: p.paymentReference, folio: p.folio.folioNumber,
          guest: p.folio.guest ? `${p.folio.guest.firstName} ${p.folio.guest.lastName}` : '',
          amount: decimal(p.amount), currency: p.currency, method: p.method, status: p.status, receivedAt: p.receivedAt,
        }));
        return result(['reference', 'folio', 'guest', 'amount', 'currency', 'method', 'status', 'receivedAt'], rows,
          payments.length ? undefined : 'No payment records were found for this period.');
      }
      case 'room-revenue': {
        const items = await this.prisma.folioItem.findMany({
          where: { folio: { propertyId }, createdAt: date },
          include: { folio: { select: { folioNumber: true, currency: true, guest: { select: { firstName: true, lastName: true } } } } },
          orderBy: { createdAt: 'desc' }, take: 1000,
        });
        return result(['folio', 'guest', 'description', 'quantity', 'subtotal', 'tax', 'total', 'currency', 'createdAt'],
          items.map(i => ({ folio: i.folio.folioNumber, guest: i.folio.guest ? `${i.folio.guest.firstName} ${i.folio.guest.lastName}` : '', description: i.description, quantity: i.quantity, subtotal: decimal(i.subtotal), tax: decimal(i.tax), total: decimal(i.total), currency: i.currency || i.folio.currency, createdAt: i.createdAt })));
      }
      case 'tax': {
        const [invoices, configs] = await Promise.all([
          this.prisma.invoice.findMany({ where: { propertyId, issueDate: date }, orderBy: { issueDate: 'desc' }, take: 1000 }),
          this.prisma.taxConfig.findMany({ where: { propertyId }, orderBy: { name: 'asc' } }),
        ]);
        return result(['invoice', 'status', 'issueDate', 'subtotal', 'tax', 'gross', 'balance'],
          invoices.map(i => ({ invoice: i.invoiceNumber, status: i.status, issueDate: i.issueDate, subtotal: decimal(i.subtotal), tax: decimal(i.taxTotal), gross: decimal(i.grandTotal), balance: decimal(i.balance) })),
          `Configured tax rules: ${configs.map(c => `${c.name} ${decimal(c.rate)}%${c.isInclusive ? ' inclusive' : ''}`).join('; ') || 'No tax rules configured'}`);
      }
      case 'pos-sales': {
        const orders = await this.prisma.restaurantOrder.findMany({
          where: { propertyId, createdAt: date }, include: { outlet: true, items: true },
          orderBy: { createdAt: 'desc' }, take: 1000,
        });
        return result(['order', 'outlet', 'service', 'status', 'items', 'subtotal', 'discount', 'tax', 'total', 'createdAt'],
          orders.map(o => ({ order: o.id, outlet: o.outlet.name, service: o.serviceType, status: o.status, items: o.items.length, subtotal: decimal(o.subtotal), discount: decimal(o.discountTotal), tax: decimal(o.tax), total: decimal(o.grandTotal), createdAt: o.createdAt })));
      }
      case 'menu-performance': {
        const items = await this.prisma.orderItem.findMany({
          where: { order: { propertyId, createdAt: date, status: { not: 'CANCELLED' } } },
          include: { menuItem: { select: { name: true } } }, take: 5000,
        });
        const grouped = new Map<string, { item: string; quantity: number; revenue: number }>();
        for (const line of items) {
          const name = line.itemNameSnapshot || line.menuItem.name;
          const group = grouped.get(name) || { item: name, quantity: 0, revenue: 0 };
          group.quantity += decimal(line.quantity); group.revenue += decimal(line.total);
          grouped.set(name, group);
        }
        return result(['item', 'quantitySold', 'revenue'], [...grouped.values()].sort((a,b) => b.revenue - a.revenue));
      }
      case 'purchase-orders': {
        const orders = await this.prisma.purchaseOrder.findMany({
          where: { propertyId, createdAt: date }, include: { supplier: true, items: { include: { item: true } } },
          orderBy: { createdAt: 'desc' }, take: 500,
        });
        return result(['purchaseOrder', 'supplier', 'status', 'lineItems', 'estimatedCost', 'createdAt'],
          orders.map(o => ({ purchaseOrder: o.poNumber, supplier: o.supplier.name, status: o.status, lineItems: o.items.length, estimatedCost: o.items.reduce((sum,i) => sum + decimal(i.quantity) * decimal(i.unitPrice), 0), createdAt: o.createdAt })));
      }
      case 'stock-levels': {
        const balances = await this.prisma.stockBalance.findMany({
          where: { propertyId }, include: { item: true, location: true }, orderBy: { item: { name: 'asc' } }, take: 5000,
        });
        return result(['item', 'sku', 'location', 'quantity', 'unit', 'reorderLevel'],
          balances.map(b => ({ item: b.item.name, sku: b.item.sku, location: b.location.name, quantity: decimal(b.quantity), unit: b.item.unitOfMeasure, reorderLevel: decimal(b.item.reorderLevel) })));
      }
      case 'work-orders':
      case 'asset-maintenance': {
        const issues = await this.prisma.maintenanceIssue.findMany({
          where: { propertyId, createdAt: date }, include: { room: true },
          orderBy: { createdAt: 'desc' }, take: 1000,
        });
        return result(['room', 'issue', 'priority', 'status', 'assignedTo', 'estimatedCost', 'actualCost', 'createdAt'],
          issues.map(i => ({ room: i.room.roomNumber, issue: i.issue, priority: i.priority, status: i.status, assignedTo: i.assignedTo || '', estimatedCost: decimal(i.estimatedCost), actualCost: decimal(i.actualCost), createdAt: i.createdAt })));
      }
      case 'housekeeper-productivity': {
        const tasks = await this.prisma.housekeepingTask.findMany({
          where: { room: { propertyId }, createdAt: date }, include: { room: true }, orderBy: { createdAt: 'desc' }, take: 3000,
        });
        const grouped = new Map<string, { attendant: string; assignedTasks: number; completedTasks: number; pendingTasks: number }>();
        for (const task of tasks) {
          const key = task.assignedTo || 'Unassigned';
          const group = grouped.get(key) || { attendant: key, assignedTasks: 0, completedTasks: 0, pendingTasks: 0 };
          group.assignedTasks++;
          if (task.status === 'COMPLETED' || task.workflowStatus === 'DONE') group.completedTasks++;
          else group.pendingTasks++;
          grouped.set(key, group);
        }
        return result(['attendant', 'assignedTasks', 'completedTasks', 'pendingTasks'], [...grouped.values()]);
      }
      case 'audit':
      case 'system-logs': {
        const logs = await this.prisma.auditLog.findMany({
          where: { propertyId, timestamp: date }, orderBy: { timestamp: 'desc' }, take: 1000,
        });
        return result(['time', 'actorId', 'action', 'entity', 'entityId', 'reason'],
          logs.map(log => ({ time: log.timestamp, actorId: log.userId, action: log.action, entity: log.entity, entityId: log.entityId, reason: log.reason || '' })));
      }
      case 'feedback': {
        const groups = await this.prisma.guestFeedback.groupBy({
          by: ['category', 'status'], where: { propertyId, createdAt: date },
          _count: { _all: true }, _avg: { rating: true },
        });
        return result(['category', 'status', 'feedbackCount', 'averageRating'],
          groups.map(group => ({ category: group.category, status: group.status, feedbackCount: group._count._all, averageRating: group._avg.rating === null ? null : Number(group._avg.rating.toFixed(2)) })));
      }
      case 'shift-reports': {
        const shifts = await this.prisma.cashierShift.findMany({
          where: { propertyId, openedAt: date },
          include: { transactions: true }, orderBy: { openedAt: 'desc' }, take: 500,
        });
        return result(['shiftNumber', 'cashierId', 'status', 'openedAt', 'closedAt', 'openingFloat', 'cashSales', 'cashIn', 'cashOut', 'expectedCash', 'countedCash', 'variance'],
          shifts.map(shift => {
            const cashSales = shift.transactions.filter(item => item.type === 'SALE' && item.method === 'CASH').reduce((sum, item) => sum + decimal(item.amount), 0);
            const cashIn = shift.transactions.filter(item => item.type === 'CASH_IN').reduce((sum, item) => sum + decimal(item.amount), 0);
            const cashOut = shift.transactions.filter(item => item.type === 'CASH_OUT' || item.type === 'REFUND').reduce((sum, item) => sum + decimal(item.amount), 0);
            return { shiftNumber: shift.shiftNumber, cashierId: shift.cashierId, status: shift.status, openedAt: shift.openedAt, closedAt: shift.closedAt, openingFloat: decimal(shift.openingFloat), cashSales, cashIn, cashOut, expectedCash: decimal(shift.expectedCash), countedCash: shift.countedCash === null ? null : decimal(shift.countedCash), variance: shift.cashVariance === null ? null : decimal(shift.cashVariance) };
          }));
      }
      default:
        throw new NotFoundException('Unknown report type');
    }
  }

}