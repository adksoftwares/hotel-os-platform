import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class FeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  async list(propertyId: string, status?: string) {
    return this.prisma.guestFeedback.findMany({
      where: { propertyId, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' }, take: 200,
      include: { guest: { select: { firstName: true, lastName: true } } },
    });
  }

  async create(propertyId: string, userId: string, body: any) {
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new BadRequestException('Rating must be from 1 to 5');
    if (!body.comment?.trim() && !body.title?.trim()) throw new BadRequestException('A title or comment is required');
    if (body.stayId && !await this.prisma.stay.findFirst({ where: { id: body.stayId, propertyId } })) throw new NotFoundException('Stay not found in this property');
    if (body.reservationId && !await this.prisma.reservation.findFirst({ where: { id: body.reservationId, propertyId } })) throw new NotFoundException('Reservation not found in this property');
    if (body.guestId) {
      const guest = await this.prisma.guest.findFirst({ where: { id: body.guestId, propertyId } });
      if (!guest) throw new NotFoundException('Guest not found in this property');
    }
    const created = await this.prisma.guestFeedback.create({ data: {
      propertyId, guestId: body.guestId || null, stayId: body.stayId || null,
      reservationId: body.reservationId || null, rating,
      category: String(body.category || 'GENERAL').slice(0, 40),
      title: body.title?.trim().slice(0, 160) || null,
      comment: body.comment?.trim().slice(0, 5000) || null,
      source: String(body.source || 'IN_HOUSE').slice(0, 40),
      status: 'NEW',
    }});
    await this.prisma.auditLog.create({ data: { propertyId, userId, action: 'CREATE_GUEST_FEEDBACK', entity: 'GuestFeedback', entityId: created.id, after: { rating, category: created.category, status: created.status }, reason: 'Guest feedback recorded' } });
    return created;
  }

  async respond(propertyId: string, userId: string, id: string, body: any) {
    const feedback = await this.prisma.guestFeedback.findFirst({ where: { id, propertyId } });
    if (!feedback) throw new NotFoundException('Feedback not found');
    if (!body.response?.trim()) throw new BadRequestException('Response is required');
    const updated = await this.prisma.guestFeedback.update({ where: { id }, data: {
      response: body.response.trim().slice(0, 5000), respondedBy: userId,
      respondedAt: new Date(), status: 'RESPONDED',
    }});
    await this.prisma.auditLog.create({ data: { propertyId, userId, action: 'RESPOND_GUEST_FEEDBACK', entity: 'GuestFeedback', entityId: id, before: { status: feedback.status }, after: { status: updated.status }, reason: 'Management response recorded' } });
    return updated;
  }

  async moderate(propertyId: string, userId: string, id: string, body: any) {
    const feedback = await this.prisma.guestFeedback.findFirst({ where: { id, propertyId } });
    if (!feedback) throw new NotFoundException('Feedback not found');
    const allowed = ['NEW', 'REVIEWED', 'RESPONDED', 'ARCHIVED'];
    if (!allowed.includes(body.status)) throw new BadRequestException('Invalid feedback status');
    const updated = await this.prisma.guestFeedback.update({ where: { id }, data: { status: body.status, isPublic: body.isPublic === true }});
    await this.prisma.auditLog.create({ data: { propertyId, userId, action: 'MODERATE_GUEST_FEEDBACK', entity: 'GuestFeedback', entityId: id, before: { status: feedback.status, isPublic: feedback.isPublic }, after: { status: updated.status, isPublic: updated.isPublic }, reason: 'Feedback moderation' } });
    return updated;
  }
}