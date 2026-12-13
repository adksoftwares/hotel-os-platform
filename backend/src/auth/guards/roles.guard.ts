import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    // Group viewers are deliberately read-only even if a route's role metadata changes.
    const isSafeGroupContextSwitch =
      request.method === 'POST' &&
      ['/organizations/switch-property', '/organizations/select'].includes(request.path || request.url?.split('?')[0]);
    if (user?.organizationRole === 'GROUP_VIEWER' &&
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
      !isSafeGroupContextSwitch) {
      throw new ForbiddenException('Hotel-group viewer access is read-only');
    }

    // Support impersonation tokens are explicitly read-only, including routes
    // that do not otherwise declare role metadata.
    if (user?.isImpersonated && !['GET', 'HEAD'].includes(request.method)) {
      throw new ForbiddenException('Support impersonation is read-only');
    }

    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles) {
      const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (isPublic) return true;
      throw new ForbiddenException('This endpoint has no explicit role policy');
    }
    if (!user || !user.role) throw new ForbiddenException('User role not found');
    if (user.role === 'SUPER_ADMIN') return true;
    if (!requiredRoles.includes(user.role)) {
      throw new ForbiddenException('You do not have permission to access this resource');
    }
    return true;
  }
}