import { Controller, Get, Param, Patch, Body, Post, Delete, Req, ForbiddenException } from '@nestjs/common';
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

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'GROUP_VIEWER', 'AUDITOR', 'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS', 'HOUSEKEEPING', 'MAID', 'MAINTENANCE', 'CASHIER', 'WAITER')
  @Get()
  getRooms(@Req() req: any, @Param('propertyId') propertyId: string) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.getRooms(propertyId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @Post()
  createRoom(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Body() data: any,
  ) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.createRoom(propertyId, data, req.user?.id);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'HOUSEKEEPING', 'MAID')
  @Patch(':roomId')
  updateRoom(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Param('roomId') roomId: string,
    @Body() data: any,
  ) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.updateRoom(propertyId, roomId, data, req.user.id);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @Delete(':roomId')
  deleteRoom(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Param('roomId') roomId: string,
  ) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.deleteRoom(propertyId, roomId, req.user.id);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'HOUSEKEEPING', 'MAID')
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

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'MAINTENANCE', 'HOUSEKEEPING', 'MAID')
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

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'FRONT_OFFICE', 'RECEPTIONIST', 'HOUSEKEEPING', 'MAID', 'MAINTENANCE')
  @Get(':roomId/timeline')
  getRoomTimeline(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Param('roomId') roomId: string,
  ) {
    assertPropertyAccess(req, propertyId);
    return this.roomsService.getRoomTimeline(propertyId, roomId);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'MAINTENANCE', 'HOUSEKEEPING', 'MAID')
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

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'MAINTENANCE')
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
