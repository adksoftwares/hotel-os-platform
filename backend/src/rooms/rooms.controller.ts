import { Controller, Get, Param, Patch, Body, Post, Req, ForbiddenException } from '@nestjs/common';
import { RoomsService } from './rooms.service.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { RoomHousekeepingStatus, RoomOperationalStatus } from '@prisma/client';

function assertPropertyAccess(req: any, propertyId: string) {
  if (req.user?.role !== 'SUPER_ADMIN' && req.user?.propertyId !== propertyId) {
    throw new ForbiddenException('You do not have access to this property');
  }
}

@Controller('properties/:propertyId/rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'GROUP_VIEWER', 'AUDITOR', 'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS', 'HOUSEKEEPING', 'MAID', 'MAINTENANCE')
  @Get()
  getRooms(@Req() req: any, @Param('propertyId') propertyId: string) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.getRooms(propertyId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'HOUSEKEEPING', 'MAID')
  @Patch(':roomId/housekeeping')
  updateHousekeepingStatus(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Param('roomId') roomId: string,
    @Body('status') status: RoomHousekeepingStatus,
  ) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.updateHousekeepingStatus(propertyId, roomId, status, req.user.id);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MAINTENANCE')
  @Patch(':roomId/operational')
  updateOperationalStatus(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Param('roomId') roomId: string,
    @Body('status') status: RoomOperationalStatus,
  ) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.updateOperationalStatus(propertyId, roomId, status, req.user.id);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'FRONT_OFFICE', 'RECEPTIONIST', 'HOUSEKEEPING', 'MAID', 'MAINTENANCE')
  @Get(':roomId/timeline')
  getRoomTimeline(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Param('roomId') roomId: string,
  ) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.getRoomTimeline(propertyId, roomId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MAINTENANCE')
  @Post(':roomId/maintenance')
  createMaintenanceIssue(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Param('roomId') roomId: string,
    @Body() data: any,
  ) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.createMaintenanceIssue(propertyId, roomId, data, req.user.id);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MAINTENANCE')
  @Patch(':roomId/maintenance/:issueId/status')
  updateMaintenanceStatus(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Param('roomId') roomId: string,
    @Param('issueId') issueId: string,
    @Body('status') status: string,
  ) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.updateMaintenanceStatus(propertyId, roomId, issueId, status, req.user.id);
  }

  @Roles('SUPER_ADMIN','ADMIN','MANAGER','GROUP_VIEWER','AUDITOR','FRONT_OFFICE','RECEPTIONIST','RESERVATIONS','CASHIER','WAITER','MAID','HOUSEKEEPING','KITCHEN','CHEF','INVENTORY','MAINTENANCE')
  @Get('context')
  getPropertyContext(@Req() req: any, @Param('propertyId') propertyId: string) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.getPropertyContext(propertyId);
  }

}
