import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';

type PropertyInput = {
  name?: string; propertyCode?: string; address?: string; city?: string;
  country?: string; timezone?: string; currency?: string; isActive?: boolean;
  ownerFirstName?: string; ownerLastName?: string; ownerUsername?: string;
  ownerEmail?: string; ownerPassword?: string;
};

@Injectable()
export class SuperAdminService {
  constructor(private prisma: PrismaService) {}

  async listProperties() {
    return this.prisma.property.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { users: true, rooms: true } },
        users: {
          where: { role: 'ADMIN' },
          select: { id: true, firstName: true, lastName: true, username: true, email: true, isActive: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  private validateTimezone(timezone: string) {
    try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(); }
    catch { throw new BadRequestException('A valid IANA timezone is required'); }
  }

  async createProperty(input: PropertyInput, actorId: string) {
    const name = input.name?.trim();
    const propertyCode = input.propertyCode?.trim().toUpperCase();
    const timezone = input.timezone?.trim() || 'UTC';
    const currency = input.currency?.trim().toUpperCase() || 'USD';
    if (!name || !propertyCode || !/^[A-Z0-9][A-Z0-9_-]{2,19}$/.test(propertyCode)) {
      throw new BadRequestException('Property name and a 3–20 character property code are required');
    }
    if (!/^[A-Z]{3}$/.test(currency)) throw new BadRequestException('Currency must be a three-letter ISO code');
    this.validateTimezone(timezone);

    const hasOwnerInput = Boolean(
      input.ownerUsername?.trim() || input.ownerEmail?.trim() || input.ownerPassword?.trim(),
    );
    const ownerUsername = input.ownerUsername?.trim().toLowerCase() || '';
    const ownerEmail = input.ownerEmail?.trim().toLowerCase() || '';
    const ownerPassword = input.ownerPassword?.trim() || '';
    const ownerFirstName = input.ownerFirstName?.trim() || name;
    const ownerLastName = input.ownerLastName?.trim() || 'Owner';

    if (hasOwnerInput) {
      if (!ownerUsername || !ownerEmail || ownerPassword.length < 4) {
        throw new BadRequestException('Hotel owner username, email, and a password of at least 4 characters are required');
      }
      const duplicateUser = await this.prisma.user.findFirst({
        where: { OR: [{ email: ownerEmail }, { username: ownerUsername }] },
      });
      if (duplicateUser) {
        throw new ConflictException('Hotel owner username or email is already registered');
      }
    }

    const existing = await this.prisma.property.findFirst({
      where: { OR: [{ propertyCode }, { name: { equals: name, mode: 'insensitive' } }] },
    });
    if (existing) throw new ConflictException('A property with this name or code already exists');

    const ownerPasswordHash = hasOwnerInput ? await bcrypt.hash(ownerPassword, 12) : null;

    return this.prisma.$transaction(async tx => {
      const property = await tx.property.create({
        data: {
          name, propertyCode, timezone, currency,
          address: input.address?.trim() || null,
          city: input.city?.trim() || null,
          country: input.country?.trim() || null,
        },
      });
      let owner: any = null;
      if (hasOwnerInput && ownerPasswordHash) {
        owner = await tx.user.create({
          data: {
            firstName: ownerFirstName,
            lastName: ownerLastName,
            email: ownerEmail,
            username: ownerUsername,
            passwordHash: ownerPasswordHash,
            role: 'ADMIN',
            propertyId: property.id,
            isActive: true,
          },
          select: { id: true, firstName: true, lastName: true, username: true, email: true, role: true },
        });
      }
      await tx.auditLog.create({
        data: {
          propertyId: property.id, userId: actorId, action: 'CREATE_PROPERTY',
          entity: 'Property', entityId: property.id,
          after: {
            name: property.name,
            propertyCode: property.propertyCode,
            ...(owner ? { ownerUsername: owner.username, ownerEmail: owner.email } : {}),
          },
          reason: owner ? 'Property and Hotel Owner provisioned by Super Admin' : 'Property provisioned by Super Admin',
          timestamp: new Date(),
        },
      });
      return { ...property, owner };
    });
  }

  async updateProperty(propertyId: string, input: PropertyInput, actorId: string) {
    const current = await this.prisma.property.findUnique({ where: { id: propertyId } });
    if (!current) throw new NotFoundException('Property not found');
    const data: any = {};
    if (input.name !== undefined) {
      if (!input.name.trim()) throw new BadRequestException('Property name cannot be empty');
      data.name = input.name.trim();
    }
    if (input.propertyCode !== undefined) {
      const code = input.propertyCode.trim().toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9_-]{2,19}$/.test(code)) throw new BadRequestException('Invalid property code');
      data.propertyCode = code;
    }
    for (const key of ['address', 'city', 'country'] as const) {
      if (input[key] !== undefined) data[key] = input[key]?.trim() || null;
    }
    if (input.timezone !== undefined) {
      this.validateTimezone(input.timezone);
      data.timezone = input.timezone;
    }
    if (input.currency !== undefined) {
      const currency = input.currency.trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) throw new BadRequestException('Currency must be a three-letter ISO code');
      data.currency = currency;
    }
    if (input.isActive !== undefined) data.isActive = input.isActive;
    const duplicate = data.propertyCode || data.name ? await this.prisma.property.findFirst({
      where: {
        id: { not: propertyId },
        OR: [
          ...(data.propertyCode ? [{ propertyCode: data.propertyCode }] : []),
          ...(data.name ? [{ name: { equals: data.name, mode: 'insensitive' as const } }] : []),
        ],
      },
    }) : null;
    if (duplicate) throw new ConflictException('Another property already uses this name or code');
    return this.prisma.$transaction(async tx => {
      const updated = await tx.property.update({ where: { id: propertyId }, data });
      await tx.auditLog.create({
        data: {
          propertyId, userId: actorId, action: 'UPDATE_PROPERTY',
          entity: 'Property', entityId: propertyId,
          before: { name: current.name, propertyCode: current.propertyCode, isActive: current.isActive },
          after: { name: updated.name, propertyCode: updated.propertyCode, isActive: updated.isActive },
          reason: 'Property settings updated by Super Admin', timestamp: new Date(),
        },
      });
      return updated;
    });
  }

  async createSupportSession(propertyId: string, initiatedById: string, reason: string, durationHours: number) {
    if (!reason?.trim() || reason.trim().length > 1000) throw new BadRequestException('A support reason of up to 1000 characters is required');
    if (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 4) {
      throw new BadRequestException('Support sessions must expire within 1–4 hours');
    }
    return this.prisma.$transaction(async tx => {
      const property = await tx.property.findUnique({ where: { id: propertyId } });
      if (!property || !property.isActive) throw new NotFoundException('Active property not found');
      const expiresAt = new Date(Date.now() + durationHours * 60 * 60 * 1000);
      const session = await tx.supportSession.create({
        data: {
          sessionReference: `SUP-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
          propertyId, initiatedById, reason: reason.trim(), expiresAt, status: 'ACTIVE', scope: 'READ_ONLY',
        },
        include: { property: true },
      });
      await tx.auditLog.create({
        data: {
          propertyId, userId: initiatedById, action: 'CREATE_SUPPORT_SESSION',
          entity: 'SupportSession', entityId: session.id,
          after: { sessionReference: session.sessionReference, expiresAt: expiresAt.toISOString(), scope: 'READ_ONLY' },
          reason: reason.trim(), timestamp: new Date(),
        },
      });
      return session;
    });
  }
  async listSupportSessions() {
    await this.prisma.supportSession.updateMany({
      where: { status: 'ACTIVE', expiresAt: { lte: new Date() } },
      data: { status: 'EXPIRED' },
    });
    return this.prisma.supportSession.findMany({
      orderBy: { startedAt: 'desc' },
      take: 100,
      include: { property: true, initiatedBy: { select: { id: true, email: true, firstName: true, lastName: true } } },
    });
  }

  async terminateSession(propertyId: string, sessionId: string, terminatedById: string, terminationReason: string) {
    if (!terminationReason?.trim()) throw new BadRequestException('A termination reason is required');
    return this.prisma.$transaction(async tx => {
      const updated = await tx.supportSession.updateMany({
        where: { id: sessionId, propertyId, status: 'ACTIVE', expiresAt: { gt: new Date() } },
        data: {
          status: 'TERMINATED', terminatedAt: new Date(),
          terminatedById, terminationReason: terminationReason.trim(),
        },
      });
      if (updated.count !== 1) throw new ConflictException('Support session is no longer active');
      const session = await tx.supportSession.findUnique({ where: { id: sessionId } });
      await tx.auditLog.create({
        data: {
          propertyId, userId: terminatedById, action: 'TERMINATE_SUPPORT_SESSION',
          entity: 'SupportSession', entityId: sessionId,
          after: { status: 'TERMINATED' }, reason: terminationReason.trim(), timestamp: new Date(),
        },
      });
      return session;
    });
  }
}