import { Body, Controller, Get, Headers, Param, Post, Query, Req } from '@nestjs/common';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { IntegrationService } from './integration.service.js';
@Controller('integrations')
export class IntegrationController {
  constructor(private readonly service: IntegrationService) {}
  @Roles('SUPER_ADMIN','ADMIN','MANAGER')
  @Get() list(@AuthUser() user: any) { return this.service.list(user.propertyId, user.role === 'SUPER_ADMIN'); }
  @Roles('SUPER_ADMIN')
  @Post('platform/configure') platformConfigure(@Body() body: any) { return this.service.configure(null, body); }
  @Roles('SUPER_ADMIN','ADMIN')
  @Post('configure') configure(@AuthUser() user: any, @Body() body: any) { return this.service.configure(user.propertyId, body); }
  @Roles('ADMIN','MANAGER')
  @Get('ota/room-types')
  otaRoomTypes(@AuthUser() user: any) { return this.service.listOtaRoomTypes(user.propertyId); }
  @Roles('ADMIN','MANAGER')
  @Get('ota/mappings')
  otaMappings(@AuthUser() user: any, @Query('provider') provider?: string) { return this.service.listOtaMappings(user.propertyId, provider); }
  @Roles('ADMIN')
  @Post('ota/mappings')
  saveOtaMapping(@AuthUser() user: any, @Body() body: any) { return this.service.saveOtaMapping(user.propertyId, body); }
  @Roles('ADMIN','MANAGER')
  @Post('ota/:provider/availability/preview')
  previewOtaAvailability(@AuthUser() user: any, @Param('provider') provider: string, @Body() body: any) { return this.service.previewOtaAvailability(user.propertyId, provider, body.from, body.to); }
  @Roles('ADMIN','MANAGER')
  @Get('ota/sync-history')
  otaSyncHistory(@AuthUser() user: any, @Query('provider') provider?: string) { return this.service.otaSyncHistory(user.propertyId, provider); }
  @Roles('SUPER_ADMIN','ADMIN')
  @Post(':id/activate') activate(@AuthUser() user: any, @Param('id') id: string) { return this.service.activate(user.role === 'SUPER_ADMIN' ? null : user.propertyId, id); }
  @Roles('SUPER_ADMIN','ADMIN','MANAGER')
  @Post('subscriptions/invoices/:invoiceId/payment-intent')
  platformInvoicePayment(@AuthUser() user: any, @Param('invoiceId') invoiceId: string, @Body() body: any) {
    return this.service.createPlatformInvoiceIntent(user.role === 'SUPER_ADMIN' ? null : user.propertyId, invoiceId, String(body.provider || '').toLowerCase(), body.returnUrl);
  }
  @Roles('SUPER_ADMIN','ADMIN','CASHIER')
  @Post('payments/intent') payment(@AuthUser() user: any, @Body() body: any) { return this.service.createPaymentIntent(user.propertyId, user.id, body); }
  @Roles('SUPER_ADMIN','ADMIN','FRONT_OFFICE', 'RECEPTIONIST')
  @Post('messages/send') message(@AuthUser() user: any, @Body() body: any) { return this.service.sendMessage(user.propertyId, body); }
  @Roles('SUPER_ADMIN','ADMIN','FRONT_OFFICE', 'RECEPTIONIST')
  @Post('keycards/issue') issue(@AuthUser() user: any, @Body() body: any) { return this.service.issueKeycard(user.propertyId, body); }
  @Roles('SUPER_ADMIN','ADMIN','FRONT_OFFICE', 'RECEPTIONIST')
  @Post('keycards/:id/revoke') revoke(@AuthUser() user: any, @Param('id') id: string) { return this.service.revokeKeycard(user.propertyId, id); }
  @Public()
  @Get('whatsapp/webhook')
  verifyWhatsAppWebhook(@Query('hub.mode') mode: string, @Query('hub.verify_token') token: string, @Query('hub.challenge') challenge: string) { return this.service.verifyWhatsAppWebhook(mode, token, challenge); }
  @Public()
  @Post('whatsapp/webhook')
  whatsappWebhook(@Req() req: any, @Headers('x-hub-signature-256') signature: string, @Body() body: any) { return this.service.whatsappWebhook(req.rawBody, signature, body); }
  @Public()
  @Post('payments/:provider/webhook')
  paymentWebhook(@Param('provider') provider: string, @Headers('x-provider-signature') signature: string, @Body() body: any) { return this.service.paymentWebhook(provider, signature, body); }
  @Public()
  @Post('ota/:provider/webhook') otaWebhook(@Param('provider') provider: string, @Headers('x-provider-signature') signature: string, @Body() body: any) { return this.service.otaWebhook(provider, signature, body); }
}