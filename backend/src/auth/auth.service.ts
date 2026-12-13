import { Injectable, UnauthorizedException, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

const HOTEL_ROLES = new Set([
  'FRONT_OFFICE', 'RECEPTIONIST', 'RESERVATIONS', 'CASHIER', 'WAITER',
  'MAID', 'HOUSEKEEPING', 'KITCHEN', 'CHEF', 'INVENTORY', 'MAINTENANCE',
  'AUDITOR', 'MANAGER', 'ADMIN', 'SUPER_ADMIN',
]);

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwtService: JwtService) {}

  async login(emailOrUsername: string, pass: string) {
    const normalized = emailOrUsername.trim().toLowerCase();
    if (!normalized || !pass) throw new UnauthorizedException('Invalid credentials');
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ email: normalized }, { username: normalized }] },
    });
    if (!user || !user.isActive || !user.passwordHash) throw new UnauthorizedException('Invalid credentials');
    const matches = await bcrypt.compare(pass, user.passwordHash).catch(() => false);
    if (!matches) throw new UnauthorizedException('Invalid credentials');
    let activePropertyId = user.propertyId;
    let organizationId: string | null = null;
    let organizationRole: string | null = null;
    let effectiveRole = user.role;
    if (user.role !== 'SUPER_ADMIN' && !activePropertyId) {
      const groupMembership = await this.prisma.organizationMembership.findFirst({
        where: { userId: user.id, isActive: true, organization: { status: 'ACTIVE', properties: { some: { isActive: true } } } },
        include: { organization: { include: { properties: { where: { isActive: true }, select: { id: true }, orderBy: { createdAt: 'asc' }, take: 1 } } } },
        orderBy: { createdAt: 'asc' },
      });
      const firstProperty = groupMembership?.organization.properties[0];
      if (!groupMembership || !firstProperty) throw new UnauthorizedException('Account is not assigned to an active hotel property or hotel group');
      activePropertyId = firstProperty.id;
      organizationId = groupMembership.organizationId;
      organizationRole = groupMembership.role;
      effectiveRole = groupMembership.role === 'GROUP_OWNER' || groupMembership.role === 'GROUP_ADMIN'
        ? 'ADMIN' : groupMembership.role === 'GROUP_MANAGER' ? 'MANAGER' : 'GROUP_VIEWER';
    }
    if (activePropertyId) {
      const property = await this.prisma.property.findUnique({ where: { id: activePropertyId }, select: { isActive: true, organizationId: true } });
      if (!property?.isActive) throw new UnauthorizedException('Hotel property is inactive');
      if (organizationId && property.organizationId !== organizationId) throw new UnauthorizedException('Hotel group context is invalid');
    }
    const username = user.username || user.email.split('@')[0];
    return {
      access_token: await this.jwtService.signAsync({
        sub: user.id, email: user.email, username, role: effectiveRole, accountRole: user.role,
        propertyId: activePropertyId, organizationId, organizationRole,
        ...(organizationId ? { propertyContextSwitched: true } : {}),
      }),
      user: {
        id: user.id, email: user.email, username, firstName: user.firstName,
        lastName: user.lastName, role: effectiveRole, accountRole: user.role, phone: user.phone || '',
        propertyId: activePropertyId, organizationId, organizationRole,
      },
    };
  }

  async impersonate(targetUserId: string, actorId: string, reason: string) {
    if (!reason?.trim() || reason.trim().length > 1000) {
      throw new BadRequestException('A support reason is required for impersonation');
    }
    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target || !target.isActive) throw new NotFoundException('User not found or inactive');
    if (target.role === 'SUPER_ADMIN' || !target.propertyId) {
      throw new ForbiddenException('This account cannot be impersonated');
    }
    await this.prisma.auditLog.create({
      data: {
        propertyId: target.propertyId,
        userId: actorId,
        action: 'IMPERSONATE_USER',
        entity: 'User',
        entityId: target.id,
        metadata: { targetEmail: target.email, targetRole: target.role, readOnly: true },
        reason: reason.trim(),
        timestamp: new Date(),
      },
    });
    const username = target.username || target.email.split('@')[0];
    return {
      access_token: await this.jwtService.signAsync({
        sub: target.id, email: target.email, username, role: target.role,
        propertyId: target.propertyId, isImpersonated: true, impersonatedBy: actorId,
      }, { expiresIn: '1h' }),
      user: {
        id: target.id, email: target.email, username, firstName: target.firstName,
        lastName: target.lastName, role: target.role, propertyId: target.propertyId,
        isImpersonated: true,
      },
    };
  }

  private assertPropertyScope(currentUser: any, targetPropertyId?: string | null) {
    if (currentUser?.role === 'SUPER_ADMIN') return;
    if (!currentUser?.propertyId || currentUser.propertyId !== targetPropertyId) {
      throw new ForbiddenException('You do not have access to this property');
    }
  }

  async getStaff(currentUser: any) {
    if (currentUser?.role !== 'SUPER_ADMIN' && !currentUser?.propertyId) {
      throw new ForbiddenException('A property-scoped account is required');
    }
    const users = await this.prisma.user.findMany({
      where: currentUser.role === 'SUPER_ADMIN' ? {} : { propertyId: currentUser.propertyId, role: { not: 'SUPER_ADMIN' } },
      include: { property: true },
      orderBy: { createdAt: 'desc' },
    });
    return users.map(u => ({
      id: u.id, firstName: u.firstName, lastName: u.lastName, phone: u.phone || '',
      email: u.email, username: u.username || u.email.split('@')[0], role: u.role,
      property: u.property?.name || '', propertyId: u.propertyId,
      isActive: u.isActive, createdAt: u.createdAt.toISOString().slice(0, 10),
    }));
  }

  async createStaff(currentUser: any, dto: {
    firstName: string; lastName: string; phone?: string; email: string;
    username: string; password: string; role?: string; property?: string; propertyId?: string;
  }) {
    if (!dto.firstName?.trim() || !dto.lastName?.trim() || !dto.email?.trim() ||
        !dto.username?.trim() || !dto.password || dto.password.length < 4) {
      throw new BadRequestException('Name, email, username and a password of at least 4 characters are required');
    }
    const role = (dto.role || 'FRONT_OFFICE').toUpperCase();
    if (!HOTEL_ROLES.has(role)) throw new BadRequestException('Unsupported staff role');
    if (role === 'SUPER_ADMIN' || role === 'ADMIN') {
      if (currentUser?.role !== 'SUPER_ADMIN') throw new ForbiddenException('Only Super Admin can create Hotel Owner or Super Admin accounts');
    }
    let propertyId = currentUser?.role === 'SUPER_ADMIN' ? (dto.propertyId || null) : currentUser?.propertyId;
    if (currentUser?.role === 'SUPER_ADMIN' && role !== 'SUPER_ADMIN' && !propertyId && dto.property?.trim()) {
      const property = await this.prisma.property.findFirst({ where: { name: dto.property.trim() } });
      propertyId = property?.id || null;
    }
    if (role !== 'SUPER_ADMIN' && !propertyId) throw new BadRequestException('Select a valid property for this staff account');
    if (currentUser?.role !== 'SUPER_ADMIN' && !propertyId) throw new ForbiddenException('A property-scoped account is required');
    if (currentUser?.role === 'SUPER_ADMIN' && propertyId) {
      const property = await this.prisma.property.findUnique({ where: { id: propertyId } });
      if (!property) throw new NotFoundException('Property not found');
    }
    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim().toLowerCase();
    const duplicate = await this.prisma.user.findFirst({ where: { OR: [{ email }, { username }] } });
    if (duplicate) throw new BadRequestException('Username or email is already registered');
    const created = await this.prisma.user.create({
      data: {
        firstName: dto.firstName.trim(), lastName: dto.lastName.trim(),
        phone: dto.phone?.trim() || null, email, username,
        passwordHash: await bcrypt.hash(dto.password, 12), role, propertyId, isActive: true,
      },
      include: { property: true },
    });
    return {
      id: created.id, firstName: created.firstName, lastName: created.lastName,
      phone: created.phone || '', email: created.email, username: created.username,
      role: created.role, property: created.property?.name || '', propertyId: created.propertyId,
      isActive: created.isActive, createdAt: created.createdAt.toISOString().slice(0, 10),
    };
  }

  async updateStaff(currentUser: any, id: string, dto: {
    firstName?: string; lastName?: string; phone?: string; email?: string;
    username?: string; password?: string; role?: string; isActive?: boolean;
  }) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Staff account not found');
    this.assertPropertyScope(currentUser, existing.propertyId);
    if (existing.role === 'SUPER_ADMIN' && currentUser?.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Unauthorized to modify Super Admin account');
    }
    if (existing.role === 'ADMIN' && currentUser?.role !== 'SUPER_ADMIN' && existing.id !== currentUser?.id) {
      throw new ForbiddenException('Only Super Admin can modify Hotel Owner accounts');
    }
    const nextEmail = dto.email?.trim().toLowerCase();
    const nextUsername = dto.username?.trim().toLowerCase();
    if (dto.email !== undefined && !nextEmail) throw new BadRequestException('Email cannot be empty');
    if (dto.username !== undefined && !nextUsername) throw new BadRequestException('Username cannot be empty');
    if (nextEmail || nextUsername) {
      const duplicate = await this.prisma.user.findFirst({
        where: {
          id: { not: id },
          OR: [
            ...(nextEmail ? [{ email: nextEmail }] : []),
            ...(nextUsername ? [{ username: nextUsername }] : []),
          ],
        },
      });
      if (duplicate) throw new BadRequestException('Username or email is already registered');
    }
    if (dto.role) {
      const nextRole = dto.role.toUpperCase();
      if (!HOTEL_ROLES.has(nextRole)) throw new BadRequestException('Unsupported staff role');
      if ((nextRole === 'ADMIN' || nextRole === 'SUPER_ADMIN') && currentUser?.role !== 'SUPER_ADMIN') {
        throw new ForbiddenException('Only Super Admin can assign administrator roles');
      }
    }
    const data: any = {};
    if (dto.firstName !== undefined) data.firstName = dto.firstName.trim();
    if (dto.lastName !== undefined) data.lastName = dto.lastName.trim();
    if (dto.phone !== undefined) data.phone = dto.phone.trim() || null;
    if (nextEmail !== undefined) data.email = nextEmail;
    if (nextUsername !== undefined) data.username = nextUsername;
    if (dto.role !== undefined) data.role = dto.role.toUpperCase();
    if (dto.isActive === false && existing.id === currentUser?.id) throw new ForbiddenException('You cannot suspend your own account');
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.password?.trim()) {
      if (dto.password.trim().length < 4) throw new BadRequestException('Password must contain at least 4 characters');
      data.passwordHash = await bcrypt.hash(dto.password.trim(), 12);
    }
    const updated = await this.prisma.user.update({ where: { id }, data, include: { property: true } });
    return {
      id: updated.id, firstName: updated.firstName, lastName: updated.lastName,
      phone: updated.phone || '', email: updated.email, username: updated.username,
      role: updated.role, property: updated.property?.name || '', propertyId: updated.propertyId,
      isActive: updated.isActive, createdAt: updated.createdAt.toISOString().slice(0, 10),
    };
  }

  async deleteStaff(currentUser: any, id: string) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Staff account not found');
    this.assertPropertyScope(currentUser, existing.propertyId);
    if (existing.role === 'SUPER_ADMIN' || existing.id === currentUser?.id) {
      throw new ForbiddenException('This account cannot be deleted');
    }
    if (existing.role === 'ADMIN' && currentUser?.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Only Super Admin can delete Hotel Owner accounts');
    }
    await this.prisma.user.delete({ where: { id } });
    return { success: true, message: 'Account deleted successfully' };
  }
}