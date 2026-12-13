import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class GuestsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(propertyId: string, search?: string) {
    const term = String(search || '').trim();
    return this.prisma.guest.findMany({
      where: {
        propertyId,
        ...(term ? { OR: [
          { firstName: { contains: term, mode: 'insensitive' } },
          { lastName: { contains: term, mode: 'insensitive' } },
          { email: { contains: term, mode: 'insensitive' } },
          { phone: { contains: term, mode: 'insensitive' } },
        ] } : {}),
      },
      select: { id: true, firstName: true, lastName: true, email: true, phone: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async createOrFind(propertyId: string, body: any) {
    const fullName = String(body.fullName || '').trim().replace(/\s+/g, ' ');
    const email = String(body.email || '').trim().toLowerCase() || null;
    const phone = String(body.phone || '').trim() || null;
    if (fullName.length < 2 || fullName.length > 160) throw new BadRequestException('Guest name must contain 2–160 characters');
    if (!email && !phone) throw new BadRequestException('Provide an email address or phone number to identify the guest');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Guest email address is invalid');
    if (phone && phone.length > 40) throw new BadRequestException('Guest phone number is too long');

    const [byEmail, byPhone] = await Promise.all([
      email ? this.prisma.guest.findFirst({ where: { propertyId, email } }) : null,
      phone ? this.prisma.guest.findFirst({ where: { propertyId, phone } }) : null,
    ]);
    if (byEmail && byPhone && byEmail.id !== byPhone.id) {
      throw new ConflictException('Email and phone match different guest profiles. Review the guest records before booking.');
    }
    const existing = byEmail || byPhone;
    const parts = fullName.split(' ');
    const firstName = parts.shift() || '';
    const lastName = parts.join(' ') || '-';
    if (existing) {
      return this.prisma.guest.update({
        where: { id: existing.id },
        data: {
          ...(existing.email ? {} : email ? { email } : {}),
          ...(existing.phone ? {} : phone ? { phone } : {}),
        },
        select: { id: true, firstName: true, lastName: true, email: true, phone: true },
      });
    }
    return this.prisma.guest.create({
      data: { propertyId, firstName, lastName, email, phone },
      select: { id: true, firstName: true, lastName: true, email: true, phone: true },
    });
  }
}
