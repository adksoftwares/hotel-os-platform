import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { SubscriptionService } from './subscription.service.js';
@Controller('subscriptions')
export class SubscriptionController {
  constructor(private readonly service: SubscriptionService) {}
  @Roles('SUPER_ADMIN','ADMIN','MANAGER')
  @Get('plans') plans() { return this.service.plans(); }
  @Roles('SUPER_ADMIN')
  @Get('platform') overview() { return this.service.platformOverview(); }
  @Roles('SUPER_ADMIN')
  @Post('plans') savePlan(@Body() body: any) { return this.service.savePlan(body); }
  @Roles('SUPER_ADMIN')
  @Post('assign') assign(@Body() body: any) { return this.service.subscribe(body); }
  @Roles('SUPER_ADMIN')
  @Post('usage') usage(@Body() body: any) { return this.service.recordUsage(body); }
  @Roles('SUPER_ADMIN','ADMIN','MANAGER')
  @Get('mine') mine(@AuthUser() user: any) { return this.service.propertySubscription(user.propertyId); }

  @Roles('SUPER_ADMIN')
  @Post('invoices/:invoiceId/confirm-manual-payment')
  confirmManualPayment(@AuthUser() user: any, @Param('invoiceId') invoiceId: string, @Body() body: { providerRef: string }) {
    return this.service.markInvoicePaid(invoiceId, body.providerRef, user.id);
  }

}
