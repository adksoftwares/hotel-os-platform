import { Controller, ForbiddenException, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { AnalyticsService } from './analytics.service.js';

const REPORT_ROLES: Record<string, string[]> = {
  'arrivals-departures': ['ADMIN', 'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS'],
  'guest-history': ['ADMIN', 'FRONT_OFFICE', 'RECEPTIONIST'],
  occupancy: ['ADMIN', 'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS'],
  'room-status': ['ADMIN', 'FRONT_OFFICE', 'RECEPTIONIST', 'HOUSEKEEPING', 'MAID', 'MAINTENANCE'],
  'daily-revenue': ['ADMIN', 'CASHIER', 'AUDITOR'],
  transactions: ['ADMIN', 'CASHIER', 'AUDITOR'],
  'room-revenue': ['ADMIN', 'CASHIER', 'AUDITOR'],
  tax: ['ADMIN', 'CASHIER', 'AUDITOR'],
  'pos-sales': ['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN', 'CHEF'],
  'menu-performance': ['ADMIN', 'CASHIER', 'WAITER', 'KITCHEN', 'CHEF'],
  'purchase-orders': ['ADMIN', 'INVENTORY'],
  'stock-levels': ['ADMIN', 'INVENTORY'],
  'work-orders': ['ADMIN', 'MAINTENANCE'],
  'asset-maintenance': ['ADMIN', 'MAINTENANCE'],
  'housekeeper-productivity': ['ADMIN', 'HOUSEKEEPING', 'MAID'],
  audit: ['ADMIN', 'AUDITOR'],
  'system-logs': ['ADMIN', 'AUDITOR'],
  feedback: ['ADMIN', 'FRONT_OFFICE'],
  'shift-reports': ['ADMIN', 'CASHIER', 'AUDITOR'],
};

@Controller('analytics')
@Roles('SUPER_ADMIN','ADMIN','AUDITOR','FRONT_OFFICE','RECEPTIONIST','RESERVATIONS','HOUSEKEEPING','MAID','CASHIER','WAITER','KITCHEN','CHEF','INVENTORY','MAINTENANCE','MANAGER')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Roles('SUPER_ADMIN', 'ADMIN', 'AUDITOR')
  @Get('operations')
  getOperations(
    @AuthUser() user: { id?: string; role?: string; propertyId?: string },
    @Query('propertyId') requestedPropertyId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const propertyId = user?.role === 'SUPER_ADMIN' ? requestedPropertyId : user?.propertyId;
    if (!propertyId || (user?.role !== 'SUPER_ADMIN' && propertyId !== user?.propertyId)) {
      throw new ForbiddenException('A valid property scope is required');
    }
    return this.analytics.getOperations(propertyId, from, to);
  }

  @Get('reports/:reportKey')
  getDomainReport(
    @AuthUser() user: { id?: string; role?: string; propertyId?: string },
    @Param('reportKey') reportKey: string,
    @Query('propertyId') requestedPropertyId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const allowedRoles = REPORT_ROLES[reportKey];
    if (!allowedRoles) throw new NotFoundException('Unknown report type');
    if (user?.role !== 'SUPER_ADMIN' && !allowedRoles.includes(user?.role || '')) {
      throw new ForbiddenException('You do not have permission to access this report');
    }
    const propertyId = user?.role === 'SUPER_ADMIN' ? requestedPropertyId : user?.propertyId;
    if (!propertyId || (user?.role !== 'SUPER_ADMIN' && propertyId !== user?.propertyId)) {
      throw new ForbiddenException('A valid property scope is required');
    }
    return this.analytics.getDomainReport(propertyId, reportKey, from, to);
  }
}