import { Body, Controller, ForbiddenException, Get, Param, Post, Query, Req } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { GuestsService } from './guests.service.js';

@Controller('properties/:propertyId/guests')
export class GuestsController {
  constructor(private readonly guests: GuestsService) {}

  @Roles('SUPER_ADMIN','ADMIN','MANAGER','FRONT_OFFICE','RECEPTIONIST','RESERVATIONS','AUDITOR')
  @Get()
  list(@Req() req: any, @Param('propertyId') propertyId: string, @Query('search') search?: string) {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.propertyId !== propertyId) {
      throw new ForbiddenException('You do not have access to this property');
    }
    return this.guests.list(propertyId, search);
  }

  @Roles('SUPER_ADMIN','ADMIN','MANAGER','FRONT_OFFICE','RECEPTIONIST','RESERVATIONS')
  @Post()
  createOrFind(@Req() req: any, @Param('propertyId') propertyId: string, @Body() body: any) {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.propertyId !== propertyId) {
      throw new ForbiddenException('You do not have access to this property');
    }
    return this.guests.createOrFind(propertyId, body);
  }
}
