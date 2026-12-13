import { Body, Controller, Get, Post } from '@nestjs/common';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CashierService } from './cashier.service.js';
@Controller('cashier')
export class CashierController {
  constructor(private readonly service: CashierService) {}
  @Roles('SUPER_ADMIN','ADMIN','CASHIER','MANAGER')
  @Get('current') current(@AuthUser() user: any) { return this.service.current(user.propertyId, user.id); }
  @Roles('SUPER_ADMIN','ADMIN','CASHIER','MANAGER')
  @Get('shifts') history(@AuthUser() user: any) { return this.service.history(user.propertyId); }
  @Roles('SUPER_ADMIN','ADMIN','CASHIER','MANAGER')
  @Post('open') open(@AuthUser() user: any, @Body() body: any) { return this.service.open(user.propertyId, user.id, body); }
  @Roles('SUPER_ADMIN','ADMIN','CASHIER','MANAGER')
  @Post('transactions') transact(@AuthUser() user: any, @Body() body: any) { return this.service.transact(user.propertyId, user.id, body); }
  @Roles('SUPER_ADMIN','ADMIN','CASHIER','MANAGER')
  @Post('close') close(@AuthUser() user: any, @Body() body: any) { return this.service.close(user.propertyId, user.id, body); }
}