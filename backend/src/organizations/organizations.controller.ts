import { Body, Controller, Get, Post, Patch, Delete, Param } from '@nestjs/common';
import { OrganizationsService } from './organizations.service.js';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator.js';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';

@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Roles('SUPER_ADMIN', 'ADMIN')
  @Post('onboard')
  onboard(@AuthUser() user: any, @Body() body: { name: string; slug?: string; legalName?: string; billingEmail?: string; countryCode?: string; defaultCurrency?: string; defaultTimezone?: string }) {
    return this.organizations.onboard(user, body);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'GROUP_VIEWER')
  @Get('current')
  current(@AuthUser() user: any) { return this.organizations.current(user); }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('invitations/register')
  registerFromInvitation(@Body() body: { token: string; firstName: string; lastName: string; username: string; password: string }) {
    return this.organizations.registerFromInvitation(body);
  }

  @Roles('SUPER_ADMIN', 'ADMIN')
  @Post('invitations')
  invite(@AuthUser() user: any, @Body() body: { email: string; role?: string }) {
    return this.organizations.invite(user, body);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @Get('members')
  members(@AuthUser() user: any) { return this.organizations.members(user); }

  @Roles('SUPER_ADMIN', 'ADMIN')
  @Patch('members/:membershipId')
  updateMember(@AuthUser() user: any, @Param('membershipId') id: string, @Body() body: { role?: string; isActive?: boolean }) {
    return this.organizations.updateMember(user, id, body);
  }

  @Roles('SUPER_ADMIN', 'ADMIN')
  @Delete('members/:membershipId')
  removeMember(@AuthUser() user: any, @Param('membershipId') id: string) {
    return this.organizations.removeMember(user, id);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'GROUP_VIEWER')
  @Get('properties')
  properties(@AuthUser() user: any) { return this.organizations.properties(user); }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @Post('property-invitations')
  inviteProperty(@AuthUser() user: any, @Body() body: { propertyId: string }) {
    return this.organizations.inviteProperty(user, body.propertyId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'GROUP_VIEWER')
  @Post('property-invitations/accept')
  acceptPropertyInvitation(@AuthUser() user: any, @Body() body: { token: string }) {
    return this.organizations.acceptPropertyInvitation(user, body.token);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @Get('property-invitations')
  propertyInvitations(@AuthUser() user: any) { return this.organizations.propertyInvitations(user); }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @Delete('property-invitations/:invitationId')
  revokePropertyInvitation(@AuthUser() user: any, @Param('invitationId') id: string) {
    return this.organizations.revokePropertyInvitation(user, id);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'GROUP_VIEWER')
  @Post('switch-property')
  switchProperty(@AuthUser() user: any, @Body() body: { propertyId: string }) {
    return this.organizations.switchProperty(user, body.propertyId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'GROUP_VIEWER', 'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS', 'CASHIER', 'WAITER', 'MAID', 'HOUSEKEEPING', 'KITCHEN', 'CHEF', 'INVENTORY', 'MAINTENANCE', 'AUDITOR')
  @Post('invitations/accept')
  accept(@AuthUser() user: any, @Body() body: { token: string }) {
    return this.organizations.acceptInvitation(user, body.token);
  }

  @Roles('SUPER_ADMIN', 'ADMIN')
  @Get('invitations')
  invitations(@AuthUser() user: any) { return this.organizations.invitations(user); }

  @Roles('SUPER_ADMIN', 'ADMIN')
  @Delete('invitations/:invitationId')
  revokeInvitation(@AuthUser() user: any, @Param('invitationId') id: string) {
    return this.organizations.revokeInvitation(user, id);
  }
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'GROUP_VIEWER', 'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS', 'CASHIER', 'WAITER', 'MAID', 'HOUSEKEEPING', 'KITCHEN', 'CHEF', 'INVENTORY', 'MAINTENANCE', 'AUDITOR')
  @Get('available')
  available(@AuthUser() user: any) { return this.organizations.availableOrganizations(user); }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'GROUP_VIEWER', 'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS', 'CASHIER', 'WAITER', 'MAID', 'HOUSEKEEPING', 'KITCHEN', 'CHEF', 'INVENTORY', 'MAINTENANCE', 'AUDITOR')
  @Post('select')
  select(@AuthUser() user: any, @Body() body: { organizationId: string; propertyId: string }) {
    return this.organizations.selectOrganization(user, body.organizationId, body.propertyId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @Post('transfer-ownership')
  transferOwnership(@AuthUser() user: any, @Body() body: { membershipId: string }) {
    return this.organizations.transferOwnership(user, body.membershipId);
  }

}
