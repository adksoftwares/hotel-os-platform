import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { SuperAdminService } from './super-admin.service.js';

@Controller('super-admin')
@Roles('SUPER_ADMIN')
export class SuperAdminController {
  constructor(private readonly service: SuperAdminService) {}

  @Get('properties')
  listProperties() {
    return this.service.listProperties();
  }

  @Post('properties')
  createProperty(@Body() body: any) {
    return this.service.createProperty(body);
  }

  @Patch('properties/:propertyId')
  updateProperty(@Param('propertyId') propertyId: string, @Body() body: any) {
    return this.service.updateProperty(propertyId, body);
  }

  @Get('support-sessions')
  listSupportSessions() {
    return this.service.listSupportSessions();
  }

  @Post('support-sessions')
  createSupportSession(@AuthUser() user: any, @Body() body: any) {
    return this.service.createSupportSession(body.propertyId, user.id, body.reason, Number(body.durationHours));
  }

  @Patch('properties/:propertyId/support-sessions/:sessionId/terminate')
  terminateSupportSession(
    @AuthUser() user: any,
    @Param('propertyId') propertyId: string,
    @Param('sessionId') sessionId: string,
    @Body('reason') reason: string,
  ) {
    return this.service.terminateSession(propertyId, sessionId, user.id, reason);
  }
}