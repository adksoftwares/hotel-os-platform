import { Controller, Get, UseGuards } from '@nestjs/common';
import { DashboardService } from './dashboard.service.js';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

@Controller('dashboard')
@UseGuards(JwtAuthGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'GROUP_VIEWER', 'AUDITOR')
  @Get('metrics')
  getMetrics(@AuthUser() user: any) {
    return this.dashboardService.getMetrics(user.propertyId);
  }
}
