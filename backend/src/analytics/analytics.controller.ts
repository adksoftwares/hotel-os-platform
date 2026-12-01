import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { AnalyticsService } from './analytics.service.js';

@Controller('analytics')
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
    const propertyId = user?.role === 'SUPER_ADMIN'
      ? requestedPropertyId
      : user?.propertyId;

    if (!propertyId || (user?.role !== 'SUPER_ADMIN' && propertyId !== user?.propertyId)) {
      throw new ForbiddenException('A valid property scope is required');
    }

    return this.analytics.getOperations(propertyId, from, to);
  }
}
