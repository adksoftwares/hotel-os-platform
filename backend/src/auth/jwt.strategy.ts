import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService, private readonly prisma: PrismaService) {
    const secret = configService.getOrThrow<string>('JWT_SECRET');
    if (secret.trim().length < 32) {
      throw new Error('JWT_SECRET must contain at least 32 non-whitespace characters');
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: any) {
    if (!payload?.sub || !payload?.role) return null;
    const account = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, role: true, propertyId: true, isActive: true },
    });
    if (!account || !account.isActive || account.role !== payload.role || account.propertyId !== (payload.propertyId ?? null)) {
      return null;
    }
    if (account.propertyId) {
      const property = await this.prisma.property.findUnique({
        where: { id: account.propertyId },
        select: { isActive: true },
      });
      if (!property?.isActive) return null;
    }
    return { id: account.id, email: account.email, role: account.role, propertyId: account.propertyId, isImpersonated: payload.isImpersonated === true, impersonatedBy: payload.impersonatedBy };
  }
}