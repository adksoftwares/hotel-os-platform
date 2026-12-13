import { Controller, Post, Body } from '@nestjs/common';
import { PosService } from './pos.service.js';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

@Controller('pos')
export class PosController {
  constructor(private posService: PosService) {}

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'WAITER', 'CASHIER')
  @Post('add-items')
  async addItems(@AuthUser() user: any, @Body() body: any) {
    return this.posService.addItemsToOrder(user.propertyId, body.orderId, body.items, body.roomId);
  }
}
