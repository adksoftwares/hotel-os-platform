import { Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { NotificationsService } from './notifications.service.js';

const HOTEL_ROLES = ['SUPER_ADMIN','ADMIN','MANAGER','GROUP_VIEWER','AUDITOR','FRONT_OFFICE','RECEPTIONIST','RESERVATIONS','CASHIER','WAITER','MAID','HOUSEKEEPING','KITCHEN','CHEF','INVENTORY','MAINTENANCE'];

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Roles(...HOTEL_ROLES)
  @Get()
  list(@AuthUser() user: any) { return this.notifications.list(user); }

  @Roles(...HOTEL_ROLES)
  @Patch(':id/read')
  markRead(@AuthUser() user: any, @Param('id') id: string) { return this.notifications.markRead(user, id); }

  @Roles(...HOTEL_ROLES)
  @Post('read-all')
  markAllRead(@AuthUser() user: any) { return this.notifications.markAllRead(user); }
}
