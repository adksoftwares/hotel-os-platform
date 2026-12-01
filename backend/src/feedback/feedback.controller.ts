import { Body, Controller, Get, Post, Patch, Query, Param } from '@nestjs/common';
import { AuthUser } from '../auth/decorators/auth-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { FeedbackService } from './feedback.service.js';
@Controller('feedback')
export class FeedbackController {
  constructor(private readonly service: FeedbackService) {}
  @Roles('SUPER_ADMIN','ADMIN','MANAGER','FRONT_OFFICE', 'RECEPTIONIST')
  @Get() list(@AuthUser() user: any, @Query('status') status?: string) { return this.service.list(user.propertyId, status); }
  @Roles('SUPER_ADMIN','ADMIN','MANAGER','FRONT_OFFICE', 'RECEPTIONIST')
  @Post() create(@AuthUser() user: any, @Body() body: any) { return this.service.create(user.propertyId, user.id, body); }
  @Roles('SUPER_ADMIN','ADMIN','MANAGER')
  @Patch(':id/respond') respond(@AuthUser() user: any, @Param('id') id: string, @Body() body: any) { return this.service.respond(user.propertyId, user.id, id, body); }
  @Roles('SUPER_ADMIN','ADMIN','MANAGER')
  @Patch(':id/moderate') moderate(@AuthUser() user: any, @Param('id') id: string, @Body() body: any) { return this.service.moderate(user.propertyId, user.id, id, body); }
}