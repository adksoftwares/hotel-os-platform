import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

const GROUP_ROLES = new Set(['GROUP_OWNER', 'GROUP_ADMIN', 'GROUP_MANAGER', 'GROUP_VIEWER']);
const ASSIGNABLE_ROLES = new Set(['GROUP_ADMIN', 'GROUP_MANAGER', 'GROUP_VIEWER']);

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService, private readonly config: ConfigService) {}

  private escapeHtml(value: string) {
    const replacements: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return value.replace(/[&<>"']/g, char => replacements[char] || char);
  }

  private async deliverInvitation(email: string, organizationName: string, role: string, invitationUrl: string) {
    const apiKey = this.config.get<string>('RESEND_API_KEY');
    const from = this.config.get<string>('RESEND_FROM_EMAIL');
    if (!apiKey || !from) return { sent: false, reason: 'EMAIL_PROVIDER_NOT_CONFIGURED' };
    const safeName = this.escapeHtml(organizationName);
    const safeRole = this.escapeHtml(role.replaceAll('_', ' ').toLowerCase());
    const safeUrl = this.escapeHtml(invitationUrl);
    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from, to: [email], subject: `You're invited to join ${organizationName} on Hotel OS`,
          text: `You have been invited to join ${organizationName} on Hotel OS as ${role}. Accept your invitation: ${invitationUrl}. This link expires in 7 days. If you did not expect this invitation, you can ignore this email.`,
          html: `<div style=\"font-family:Arial,sans-serif;max-width:560px;margin:32px auto;padding:28px;border:1px solid #e5e7eb;border-radius:12px;color:#111827\"><h1 style=\"font-size:22px\">You're invited to Hotel OS</h1><p>You have been invited to join <strong>${safeName}</strong> as <strong>${safeRole}</strong>.</p><p style=\"margin:28px 0\"><a href=\"${safeUrl}\" style=\"background:#111827;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none\">Accept invitation</a></p><p>This secure link expires in 7 days and can only be used once.</p><p style=\"color:#6b7280;font-size:12px\">If you did not expect this invitation, you can ignore this email.</p></div>`
        }),
      });
    } catch {
      throw new ServiceUnavailableException('Invitation email delivery is temporarily unavailable');
    }
    if (!response.ok) throw new ServiceUnavailableException('Invitation email provider rejected the message');
    return { sent: true, provider: 'resend' };
  }

  private hash(token: string) { return createHash('sha256').update(token).digest('hex'); }

  private async context(user: any) {
    if (!user?.id) throw new ForbiddenException('Authenticated account required');
    const propertyId = user.propertyId;
    if (!propertyId) throw new ForbiddenException('Select a hotel property first');
    const property = await this.prisma.property.findUnique({ where: { id: propertyId }, select: { id: true, name: true, organizationId: true, isActive: true } });
    if (!property?.isActive || !property.organizationId) throw new NotFoundException('This hotel is not part of a hotel group');
    const [membership, organization] = await Promise.all([
      this.prisma.organizationMembership.findUnique({
        where: { organizationId_userId: { organizationId: property.organizationId, userId: user.id } },
      }),
      this.prisma.organization.findUnique({ where: { id: property.organizationId }, select: { status: true } }),
    ]);
    if (organization?.status !== 'ACTIVE') throw new ForbiddenException('This hotel group is currently suspended');
    if (!membership?.isActive || !GROUP_ROLES.has(membership.role)) throw new ForbiddenException('Active hotel-group membership required');
    return { property, organizationId: property.organizationId, membership };
  }

  private assertManager(role: string) {
    if (!['GROUP_OWNER', 'GROUP_ADMIN'].includes(role)) throw new ForbiddenException('Hotel-group owner or administrator permission required');
  }

  private assertPropertyManager(role: string) {
    if (!['GROUP_OWNER', 'GROUP_ADMIN', 'GROUP_MANAGER'].includes(role)) throw new ForbiddenException('Hotel-group manager permission required');
  }

  async onboard(user: any, body: any) {
    if (!user?.propertyId || !['ADMIN', 'SUPER_ADMIN'].includes(user.role)) throw new ForbiddenException('A hotel administrator must onboard the hotel group');
    const name = String(body.name || '').trim();
    if (name.length < 2 || name.length > 120) throw new BadRequestException('Organization name must contain 2–120 characters');
    const property = await this.prisma.property.findUnique({ where: { id: user.propertyId } });
    if (!property?.isActive) throw new NotFoundException('Active hotel property not found');
    if (property.organizationId) throw new ConflictException('This property already belongs to a hotel group');
    const slug = String(body.slug || name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])?$/.test(slug)) throw new BadRequestException('Organization slug must be 3–60 lowercase letters, numbers or hyphens');
    const currency = String(body.defaultCurrency || 'USD').toUpperCase();
    const countryCode = String(body.countryCode || property.countryCode || 'US').toUpperCase();
    const timezone = String(body.defaultTimezone || property.timezone || 'UTC');
    if (!/^[A-Z]{3}$/.test(currency) || !/^[A-Z]{2}$/.test(countryCode)) throw new BadRequestException('Use ISO 4217 currency and ISO 3166-1 alpha-2 country codes');
    try {
      const organization = await this.prisma.$transaction(async tx => {
        const created = await tx.organization.create({ data: {
          name, slug, legalName: body.legalName?.trim() || null,
          billingEmail: body.billingEmail?.trim().toLowerCase() || null,
          countryCode, defaultCurrency: currency, defaultTimezone: timezone,
        }});
        await tx.property.update({ where: { id: property.id }, data: { organizationId: created.id } });
        await tx.organizationMembership.create({ data: { organizationId: created.id, userId: user.id, role: 'GROUP_OWNER' } });
        return created;
      });
      const access_token = await this.jwt.signAsync({
        sub: user.id, email: user.email, username: user.username, role: user.role, accountRole: user.accountRole || user.role,
        propertyId: property.id, organizationId: organization.id, organizationRole: 'GROUP_OWNER',
      }, { expiresIn: '8h' });
      return { organization, activeProperty: { id: property.id, name: property.name }, access_token };
    } catch (error: any) {
      if (error?.code === 'P2002') throw new ConflictException('Organization slug is already in use');
      throw error;
    }
  }

  async current(user: any) {
    const ctx = await this.context(user);
    const organization = await this.prisma.organization.findUnique({
      where: { id: ctx.organizationId },
      include: { _count: { select: { properties: true, memberships: true } } },
    });
    return { organization, membership: ctx.membership, activeProperty: ctx.property };
  }

  async properties(user: any) {
    const ctx = await this.context(user);
    return this.prisma.property.findMany({
      where: { organizationId: ctx.organizationId, isActive: true },
      select: { id: true, name: true, propertyCode: true, country: true, countryCode: true, currency: true, timezone: true },
      orderBy: { name: 'asc' },
    });
  }

  async switchProperty(user: any, targetPropertyId: string) {
    const ctx = await this.context(user);
    if (!targetPropertyId) throw new BadRequestException('Target property is required');
    const target = await this.prisma.property.findFirst({
      where: { id: targetPropertyId, organizationId: ctx.organizationId, isActive: true },
      select: { id: true, name: true, organizationId: true },
    });
    if (!target) throw new NotFoundException('Active property not found in your hotel group');
    const token = await this.jwt.signAsync({
      sub: user.id, email: user.email, username: user.username,
      role: ctx.membership.role === 'GROUP_OWNER' || ctx.membership.role === 'GROUP_ADMIN' ? 'ADMIN' : ctx.membership.role === 'GROUP_MANAGER' ? 'MANAGER' : 'GROUP_VIEWER',
      accountRole: user.accountRole || user.role, propertyId: target.id, organizationId: ctx.organizationId,
      organizationRole: ctx.membership.role, propertyContextSwitched: true,
    }, { expiresIn: '2h' });
    return { access_token: token, activeProperty: { id: target.id, name: target.name }, expiresIn: 7200 };
  }

  async invite(user: any, body: any) {
    const ctx = await this.context(user);
    this.assertManager(ctx.membership.role);
    const email = String(body.email || '').trim().toLowerCase();
    const role = String(body.role || 'GROUP_MANAGER').toUpperCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('A valid email address is required');
    if (!ASSIGNABLE_ROLES.has(role)) throw new BadRequestException('Invitation role must be GROUP_ADMIN, GROUP_MANAGER or GROUP_VIEWER');
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true, isActive: true } });
    if (existing && !existing.isActive) throw new ConflictException('This email belongs to a deactivated Hotel OS account; contact support before inviting it');
    if (existing) {
      const prior = await this.prisma.organizationMembership.findUnique({
        where: { organizationId_userId: { organizationId: ctx.organizationId, userId: existing.id } },
      });
      if (prior?.isActive) throw new ConflictException('This user is already an active member');
    }
    const pendingInvitation = await this.prisma.organizationInvitation.findFirst({
      where: { organizationId: ctx.organizationId, invitedEmail: email, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    });
    if (pendingInvitation) throw new ConflictException('A pending invitation already exists for this email');
    const rawToken = randomBytes(32).toString('base64url');
    const invitation = await this.prisma.organizationInvitation.create({ data: {
      organizationId: ctx.organizationId, invitedEmail: email, role,
      tokenHash: this.hash(rawToken), invitedByUserId: user.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    }});
    const organization = await this.prisma.organization.findUnique({ where: { id: ctx.organizationId }, select: { name: true } });
    const configuredAcceptUrl = this.config.get<string>('INVITATION_ACCEPT_URL');
    const webOrigin = this.config.get<string>('WEB_ORIGIN')?.split(',')[0]?.trim();
    const baseUrl = configuredAcceptUrl || (webOrigin ? `${webOrigin.replace(/\/$/, '')}/accept-invitation` : null);
    if (!baseUrl) {
      await this.prisma.organizationInvitation.update({ where: { id: invitation.id }, data: { revokedAt: new Date() } });
      throw new ServiceUnavailableException('Set INVITATION_ACCEPT_URL or WEB_ORIGIN before sending invitations');
    }
    let invitationUrl: URL;
    try {
      invitationUrl = new URL(baseUrl);
      if (!['https:', 'http:'].includes(invitationUrl.protocol) || (process.env.NODE_ENV === 'production' && invitationUrl.protocol !== 'https:')) throw new Error('Invalid invitation URL protocol');
      invitationUrl.searchParams.set('token', rawToken);
    } catch {
      await this.prisma.organizationInvitation.update({ where: { id: invitation.id }, data: { revokedAt: new Date() } });
      throw new BadRequestException('INVITATION_ACCEPT_URL must be a valid HTTP(S) frontend URL (HTTPS in production)');
    }
    try {
      const delivery = await this.deliverInvitation(email, organization?.name || 'your hotel group', role, invitationUrl.toString());
      return {
        id: invitation.id, email, role, expiresAt: invitation.expiresAt,
        delivery: delivery.sent ? { status: 'SENT', provider: delivery.provider } : { status: 'NOT_CONFIGURED', message: 'Configure Resend to send invitation emails' },
        ...(!delivery.sent ? { invitationUrl: invitationUrl.toString(), invitationToken: rawToken } : {}),
      };
    } catch (error) {
      await this.prisma.organizationInvitation.update({ where: { id: invitation.id }, data: { revokedAt: new Date() } });
      throw error;
    }
  }

  async registerFromInvitation(body: any) {
    const token = String(body.token || '').trim();
    const firstName = String(body.firstName || '').trim();
    const lastName = String(body.lastName || '').trim();
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (token.length < 32 || token.length > 200) throw new BadRequestException('A valid invitation token is required');
    if (!firstName || firstName.length > 80 || !lastName || lastName.length > 80) throw new BadRequestException('First and last name are required (maximum 80 characters each)');
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new BadRequestException('Username must be 3–40 characters using letters, numbers, dots, underscores or hyphens');
    if (password.length < 12 || password.length > 128) throw new BadRequestException('Password must contain 12–128 characters');
    const invitation = await this.prisma.organizationInvitation.findUnique({ where: { tokenHash: this.hash(token) } });
    if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) throw new NotFoundException('Invitation is invalid, expired or already used');
    const organization = await this.prisma.organization.findUnique({ where: { id: invitation.organizationId }, select: { id: true, name: true, status: true } });
    if (organization?.status !== 'ACTIVE') throw new ForbiddenException('This hotel group is currently suspended');
    const existing = await this.prisma.user.findUnique({ where: { email: invitation.invitedEmail }, select: { id: true } });
    if (existing) throw new ConflictException('An account already exists for this email. Sign in and accept the invitation instead.');
    const usernameExists = await this.prisma.user.findUnique({ where: { username }, select: { id: true } });
    if (usernameExists) throw new ConflictException('Username is already in use');
    const passwordHash = await bcrypt.hash(password, 12);
    let created: any;
    try {
      created = await this.prisma.$transaction(async tx => {
        const current = await tx.organizationInvitation.findUnique({ where: { id: invitation.id } });
        if (!current || current.acceptedAt || current.revokedAt || current.expiresAt <= new Date()) throw new ConflictException('Invitation is no longer available');
        const user = await tx.user.create({ data: {
          email: invitation.invitedEmail, username, firstName, lastName, passwordHash,
          role: 'FRONT_OFFICE', propertyId: null, isActive: true,
        } });
        const membership = await tx.organizationMembership.create({ data: {
          organizationId: invitation.organizationId, userId: user.id, role: invitation.role, isActive: true,
        } });
        await tx.organizationInvitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } });
        return { user, membership };
      }, { isolationLevel: 'Serializable' });
    } catch (error: any) {
      if (error?.code === 'P2002') throw new ConflictException('This email or username is already registered');
      throw error;
    }
    const activeProperty = await this.prisma.property.findFirst({
      where: { organizationId: invitation.organizationId, isActive: true },
      select: { id: true, name: true }, orderBy: { createdAt: 'asc' },
    });
    if (!activeProperty) throw new NotFoundException('The hotel group has no active properties');
    const effectiveRole = invitation.role === 'GROUP_OWNER' || invitation.role === 'GROUP_ADMIN'
      ? 'ADMIN' : invitation.role === 'GROUP_MANAGER' ? 'MANAGER' : 'GROUP_VIEWER';
    const access_token = await this.jwt.signAsync({
      sub: created.user.id, email: created.user.email, username,
      role: effectiveRole, accountRole: created.user.role, propertyId: activeProperty.id,
      organizationId: invitation.organizationId, organizationRole: created.membership.role,
      propertyContextSwitched: true,
    }, { expiresIn: '2h' });
    return {
      success: true, access_token,
      user: { id: created.user.id, email: created.user.email, username, firstName, lastName, accountRole: created.user.role },
      organization: { id: organization.id, name: organization.name },
      membership: created.membership, activeProperty,
    };
  }

  async invitations(user: any) {
    const ctx = await this.context(user);
    this.assertManager(ctx.membership.role);
    return this.prisma.organizationInvitation.findMany({
      where: { organizationId: ctx.organizationId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, invitedEmail: true, role: true, expiresAt: true, createdAt: true, invitedByUserId: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeInvitation(user: any, id: string) {
    const ctx = await this.context(user);
    this.assertManager(ctx.membership.role);
    const result = await this.prisma.organizationInvitation.updateMany({
      where: { id, organizationId: ctx.organizationId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!result.count) throw new NotFoundException('Pending invitation not found');
    return { success: true };
  }

  async acceptInvitation(user: any, rawToken: string) {
    const token = String(rawToken || '').trim();
    if (token.length < 32 || token.length > 200) throw new BadRequestException('A valid invitation token is required');
    const invitation = await this.prisma.organizationInvitation.findUnique({ where: { tokenHash: this.hash(token) } });
    if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) throw new NotFoundException('Invitation is invalid, expired or already used');
    if (String(user.email || '').toLowerCase() !== invitation.invitedEmail.toLowerCase()) throw new ForbiddenException('Sign in with the email address this invitation was sent to');
    const inviteOrganization = await this.prisma.organization.findUnique({ where: { id: invitation.organizationId }, select: { status: true } });
    if (inviteOrganization?.status !== 'ACTIVE') throw new ForbiddenException('This hotel group is currently suspended');
    const membership = await this.prisma.$transaction(async tx => {
      const current = await tx.organizationInvitation.findUnique({ where: { id: invitation.id } });
      if (!current || current.acceptedAt || current.revokedAt || current.expiresAt <= new Date()) throw new ConflictException('Invitation is no longer available');
      const member = await tx.organizationMembership.upsert({
        where: { organizationId_userId: { organizationId: invitation.organizationId, userId: user.id } },
        create: { organizationId: invitation.organizationId, userId: user.id, role: invitation.role, isActive: true },
        update: { role: invitation.role, isActive: true },
      });
      await tx.organizationInvitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } });
      return member;
    }, { isolationLevel: 'Serializable' });
    const activeProperty = await this.prisma.property.findFirst({
      where: { organizationId: invitation.organizationId, isActive: true },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!activeProperty) throw new NotFoundException('The hotel group has no active properties');
    const effectiveRole = membership.role === 'GROUP_OWNER' || membership.role === 'GROUP_ADMIN'
      ? 'ADMIN' : membership.role === 'GROUP_MANAGER' ? 'MANAGER' : 'GROUP_VIEWER';
    const access_token = await this.jwt.signAsync({
      sub: user.id, email: user.email, username: user.username,
      role: effectiveRole, accountRole: user.accountRole || user.role,
      propertyId: activeProperty.id, organizationId: invitation.organizationId,
      organizationRole: membership.role, propertyContextSwitched: true,
    }, { expiresIn: '2h' });
    return { success: true, organizationId: invitation.organizationId, membership, activeProperty, access_token };
  }

  async members(user: any) {
    const ctx = await this.context(user);
    return this.prisma.organizationMembership.findMany({
      where: { organizationId: ctx.organizationId },
      include: { user: { select: { id: true, email: true, firstName: true, lastName: true, isActive: true, propertyId: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async updateMember(user: any, membershipId: string, body: any) {
    const ctx = await this.context(user);
    this.assertManager(ctx.membership.role);
    const target = await this.prisma.organizationMembership.findFirst({ where: { id: membershipId, organizationId: ctx.organizationId } });
    if (!target) throw new NotFoundException('Membership not found');
    if (target.role === 'GROUP_OWNER') throw new ForbiddenException('Transfer group ownership explicitly before changing the owner membership');
    if (target.userId === user.id && body.isActive === false) throw new ForbiddenException('You cannot deactivate your own membership');
    const data: any = {};
    if (body.role !== undefined) {
      const role = String(body.role).toUpperCase();
      if (!ASSIGNABLE_ROLES.has(role)) throw new BadRequestException('Unsupported group role');
      if (ctx.membership.role !== 'GROUP_OWNER' && role === 'GROUP_ADMIN') throw new ForbiddenException('Only the group owner can appoint another group administrator');
      data.role = role;
    }
    if (body.isActive !== undefined) {
      if (typeof body.isActive !== 'boolean') throw new BadRequestException('isActive must be a boolean');
      data.isActive = body.isActive;
    }
    if (!Object.keys(data).length) throw new BadRequestException('Provide a role or isActive change');
    return this.prisma.organizationMembership.update({ where: { id: target.id }, data });
  }

  async removeMember(user: any, membershipId: string) {
    const ctx = await this.context(user);
    this.assertManager(ctx.membership.role);
    const target = await this.prisma.organizationMembership.findFirst({ where: { id: membershipId, organizationId: ctx.organizationId } });
    if (!target) throw new NotFoundException('Membership not found');
    if (target.role === 'GROUP_OWNER' || target.userId === user.id) throw new ForbiddenException('Owner and self-removal require a separate ownership/leave workflow');
    await this.prisma.organizationMembership.delete({ where: { id: target.id } });
    return { success: true };
  }

  async inviteProperty(user: any, targetPropertyId: string) {
    const ctx = await this.context(user);
    this.assertPropertyManager(ctx.membership.role);
    if (!targetPropertyId || targetPropertyId === ctx.property.id) throw new BadRequestException('Choose another hotel property');
    const property = await this.prisma.property.findUnique({ where: { id: targetPropertyId }, select: { id: true, name: true, organizationId: true, isActive: true } });
    if (!property?.isActive) throw new NotFoundException('Active target hotel not found');
    if (property.organizationId) throw new ConflictException('This hotel already belongs to a hotel group');
    const pendingInvitation = await this.prisma.organizationPropertyInvitation.findFirst({
      where: { organizationId: ctx.organizationId, propertyId: property.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    });
    if (pendingInvitation) throw new ConflictException('A pending invitation already exists for this hotel');
    const rawToken = randomBytes(32).toString('base64url');
    const invitation = await this.prisma.organizationPropertyInvitation.create({
      data: { organizationId: ctx.organizationId, propertyId: property.id, tokenHash: this.hash(rawToken), invitedByUserId: user.id, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
    });
    return { id: invitation.id, property: { id: property.id, name: property.name }, expiresAt: invitation.expiresAt, invitationToken: rawToken, delivery: 'Provide this one-time token to the target hotel administrator through a verified channel.' };
  }

  async acceptPropertyInvitation(user: any, rawToken: string) {
    const token = String(rawToken || '').trim();
    if (token.length < 32 || token.length > 200) throw new BadRequestException('A valid property invitation token is required');
    const invitation = await this.prisma.organizationPropertyInvitation.findUnique({ where: { tokenHash: this.hash(token) } });
    if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) throw new NotFoundException('Property invitation is invalid, expired or already used');
    const targetOrganization = await this.prisma.organization.findUnique({ where: { id: invitation.organizationId }, select: { status: true } });
    if (targetOrganization?.status !== 'ACTIVE') throw new ForbiddenException('This hotel group is currently suspended');
    if (user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN') throw new ForbiddenException('Only the target hotel administrator can approve joining a hotel group');
    if (user.propertyId !== invitation.propertyId) throw new ForbiddenException('Sign in as an administrator of the invited hotel property');
    const result = await this.prisma.$transaction(async tx => {
      const current = await tx.organizationPropertyInvitation.findUnique({ where: { id: invitation.id } });
      if (!current || current.acceptedAt || current.revokedAt || current.expiresAt <= new Date()) throw new ConflictException('Property invitation is no longer available');
      const updated = await tx.property.updateMany({ where: { id: invitation.propertyId, organizationId: null, isActive: true }, data: { organizationId: invitation.organizationId } });
      if (updated.count !== 1) throw new ConflictException('Hotel is already linked to a group or is inactive');
      await tx.organizationPropertyInvitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } });
      const existingMembership = await tx.organizationMembership.findUnique({
        where: { organizationId_userId: { organizationId: invitation.organizationId, userId: user.id } },
      });
      if (existingMembership) {
        await tx.organizationMembership.update({ where: { id: existingMembership.id }, data: { isActive: true } });
      } else {
        await tx.organizationMembership.create({
          data: { organizationId: invitation.organizationId, userId: user.id, role: 'GROUP_MANAGER', isActive: true },
        });
      }
      return tx.property.findUnique({ where: { id: invitation.propertyId }, select: { id: true, name: true, organizationId: true } });
    }, { isolationLevel: 'Serializable' });
    const access_token = await this.jwt.signAsync({
      sub: user.id, email: user.email, role: user.accountRole || user.role, accountRole: user.accountRole || user.role,
      propertyId: invitation.propertyId, organizationId: invitation.organizationId,
      organizationRole: 'GROUP_MANAGER', propertyContextSwitched: false,
    }, { expiresIn: '8h' });
    return { success: true, property: result, organizationId: invitation.organizationId, access_token };
  }

  async propertyInvitations(user: any) {
    const ctx = await this.context(user);
    this.assertPropertyManager(ctx.membership.role);
    return this.prisma.organizationPropertyInvitation.findMany({
      where: { organizationId: ctx.organizationId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokePropertyInvitation(user: any, id: string) {
    const ctx = await this.context(user);
    this.assertPropertyManager(ctx.membership.role);
    const result = await this.prisma.organizationPropertyInvitation.updateMany({
      where: { id, organizationId: ctx.organizationId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!result.count) throw new NotFoundException('Pending property invitation not found');
    return { success: true };
  }


  async availableOrganizations(user: any) {
    const memberships = await this.prisma.organizationMembership.findMany({
      where: { userId: user.id, isActive: true, organization: { status: 'ACTIVE', properties: { some: { isActive: true } } } },
      include: { organization: { include: { properties: { where: { isActive: true }, select: { id: true, name: true, country: true, countryCode: true, currency: true, timezone: true }, orderBy: { name: 'asc' } } } } },
      orderBy: { createdAt: 'asc' },
    });
    return memberships.map(m => ({
      organizationId: m.organizationId, organizationName: m.organization.name, organizationSlug: m.organization.slug,
      role: m.role, properties: m.organization.properties,
    }));
  }

  async selectOrganization(user: any, organizationId: string, propertyId: string) {
    const membership = await this.prisma.organizationMembership.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      include: { organization: { select: { status: true } } },
    });
    if (!membership?.isActive || membership.organization.status !== 'ACTIVE' || !GROUP_ROLES.has(membership.role)) throw new ForbiddenException('Active membership in this hotel group is required');
    const property = await this.prisma.property.findFirst({
      where: { id: propertyId, organizationId, isActive: true },
      select: { id: true, name: true },
    });
    if (!property) throw new NotFoundException('Active property does not belong to the selected hotel group');
    const effectiveRole = membership.role === 'GROUP_OWNER' || membership.role === 'GROUP_ADMIN'
      ? 'ADMIN' : membership.role === 'GROUP_MANAGER' ? 'MANAGER' : 'GROUP_VIEWER';
    const access_token = await this.jwt.signAsync({
      sub: user.id, email: user.email, role: effectiveRole, accountRole: user.accountRole || user.role,
      propertyId, organizationId, organizationRole: membership.role, propertyContextSwitched: true,
    }, { expiresIn: '2h' });
    return { access_token, organizationId, activeProperty: property, organizationRole: membership.role, expiresIn: 7200 };
  }

  async transferOwnership(user: any, targetMembershipId: string) {
    const ctx = await this.context(user);
    if (ctx.membership.role !== 'GROUP_OWNER') throw new ForbiddenException('Only the current group owner can transfer ownership');
    const target = await this.prisma.organizationMembership.findFirst({
      where: { id: targetMembershipId, organizationId: ctx.organizationId, isActive: true },
    });
    if (!target || target.userId === user.id) throw new NotFoundException('Active target membership not found');
    return this.prisma.$transaction(async tx => {
      await tx.organizationMembership.update({ where: { id: ctx.membership.id }, data: { role: 'GROUP_ADMIN' } });
      return tx.organizationMembership.update({ where: { id: target.id }, data: { role: 'GROUP_OWNER' } });
    }, { isolationLevel: 'Serializable' });
  }

}
