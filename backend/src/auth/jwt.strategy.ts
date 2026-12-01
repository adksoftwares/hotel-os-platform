import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService, private readonly prisma: PrismaService) {
    const secret = configService.getOrThrow<string>('JWT_SECRET');
    if (secret.trim().length < 32) throw new Error('JWT_SECRET must contain at least 32 non-whitespace characters');
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), ignoreExpiration: false, secretOrKey: secret });
  }

  async validate(payload: any) {
    if (!payload?.sub || !payload?.role) return null;
    const account = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, role: true, propertyId: true, isActive: true },
    });
    const accountRole = payload.accountRole || payload.role;
    if (!account || !account.isActive || account.role !== accountRole) return null;
    const activePropertyId = payload.propertyId ?? null;
    let organizationRole: string | null = null;

    if (payload.propertyContextSwitched === true) {
      if (!activePropertyId || !payload.organizationId) return null;
      const [property, membership, organization] = await Promise.all([
        this.prisma.property.findFirst({
          where: { id: activePropertyId, organizationId: payload.organizationId, isActive: true },
          select: { id: true },
        }),
        this.prisma.organizationMembership.findUnique({
          where: { organizationId_userId: { organizationId: payload.organizationId, userId: account.id } },
          select: { role: true, isActive: true },
        }),
        this.prisma.organization.findUnique({ where: { id: payload.organizationId }, select: { status: true } }),
      ]);
      if (!property || organization?.status !== 'ACTIVE' || !membership?.isActive || !['GROUP_OWNER', 'GROUP_ADMIN', 'GROUP_MANAGER', 'GROUP_VIEWER'].includes(membership.role)) return null;
      organizationRole = membership.role;
      const effectiveRole = membership.role === 'GROUP_OWNER' || membership.role === 'GROUP_ADMIN'
        ? 'ADMIN' : membership.role === 'GROUP_MANAGER' ? 'MANAGER' : 'GROUP_VIEWER';
      if (payload.role !== effectiveRole) return null;
    } else {
      if (activePropertyId !== account.propertyId) return null;
      if (activePropertyId) {
        const property = await this.prisma.property.findUnique({ where: { id: activePropertyId }, select: { isActive: true } });
        if (!property?.isActive) return null;
      }
      if (payload.role !== account.role) return null;
    }

    return {
      id: account.id, email: account.email, role: payload.role, accountRole: account.role,
      propertyId: activePropertyId, organizationId: payload.organizationId || null,
      organizationRole: organizationRole || payload.organizationRole || null,
      isImpersonated: payload.isImpersonated === true, impersonatedBy: payload.impersonatedBy,
    };
  }
}
