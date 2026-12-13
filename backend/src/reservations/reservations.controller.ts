import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { ReservationsService } from './reservations.service.js';

@Controller('properties/:propertyId/reservations')
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS')
  @Post()
  createReservation(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Body() body: {
      guestId: string;
      roomTypeId: string;
      roomId?: string;
      expectedCheckIn: string;
      expectedCheckOut: string;
      adults?: number;
      children?: number;
      notes?: string;
    }
  ) {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.propertyId !== propertyId) {
      throw new ForbiddenException('You do not have access to this property');
    }
    if (!req.user?.id) {
      throw new ForbiddenException('A valid authenticated user is required');
    }

    return this.reservationsService.createReservation(
      propertyId,
      body.guestId,
      body.roomTypeId,
      body.expectedCheckIn,
      body.expectedCheckOut,
      body.roomId,
      body.adults ?? 1,
      body.children ?? 0,
      req.user.id,
      body.notes
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS', 'AUDITOR')
  @Get()
  listReservations(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.propertyId !== propertyId) {
      throw new ForbiddenException('You do not have access to this property');
    }
    return this.reservationsService.listReservations(propertyId, { status, from, to });
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS')
  @Patch(':reservationId')
  updateReservation(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Param('reservationId') reservationId: string,
    @Body() body: any,
  ) {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.propertyId !== propertyId) {
      throw new ForbiddenException('You do not have access to this property');
    }
    return this.reservationsService.updateReservation(propertyId, reservationId, body, req.user.id);
  }

  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS')
  @Post(':reservationId/cancel')
  cancelReservation(
    @Req() req: any,
    @Param('propertyId') propertyId: string,
    @Param('reservationId') reservationId: string,
    @Body() body: { reason?: string },
  ) {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.propertyId !== propertyId) {
      throw new ForbiddenException('You do not have access to this property');
    }
    return this.reservationsService.cancelReservation(propertyId, reservationId, body.reason || '', req.user.id);
  }

}
