import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { Cron } from '@nestjs/schedule';

@Injectable()
export class SubscriptionService {
  constructor(private readonly prisma: PrismaService) {}
  plans() { return this.prisma.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: { monthlyPrice: 'asc' } }); }
  async platformOverview() {
    const [plans, subscriptions, invoices] = await Promise.all([
      this.prisma.subscriptionPlan.findMany({ orderBy: { createdAt: 'desc' } }),
      this.prisma.propertySubscription.findMany({ include: { plan: true, property: { select: { name: true, propertyCode: true } }, invoices: { orderBy: { createdAt: 'desc' }, take: 3 } }, orderBy: { startedAt: 'desc' }, take: 300 }),
      this.prisma.platformInvoice.groupBy({ by: ['status'], _count: { _all: true }, _sum: { total: true } }),
    ]);
    return { plans, subscriptions, invoiceSummary: invoices };
  }
  async savePlan(body: any) {
    const code = String(body.code || '').trim().toUpperCase();
    const name = String(body.name || '').trim();
    const monthlyPrice = Number(body.monthlyPrice);
    const annualPrice = Number(body.annualPrice);
    if (!/^[A-Z0-9_-]{2,32}$/.test(code) || !name || !Number.isFinite(monthlyPrice) || monthlyPrice < 0 || !Number.isFinite(annualPrice) || annualPrice < 0) throw new BadRequestException('Valid plan code, name and non-negative prices are required');
    const currency = String(body.currency || 'USD').toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) throw new BadRequestException('Currency must be a three-letter ISO code');
    const data = { code, name, description: body.description?.slice(0,500), monthlyPrice: new Prisma.Decimal(monthlyPrice), annualPrice: new Prisma.Decimal(annualPrice), currency, includedUsers: Math.max(1, Math.floor(Number(body.includedUsers) || 5)), includedRooms: Math.max(1, Math.floor(Number(body.includedRooms) || 25)), features: body.features || undefined, isActive: body.isActive !== false };
    return this.prisma.subscriptionPlan.upsert({ where: { code }, create: data, update: data });
  }
  async subscribe(body: any) {
    const propertyId = String(body.propertyId || '');
    const plan = await this.prisma.subscriptionPlan.findFirst({ where: { id: body.planId, isActive: true } });
    if (!plan) throw new NotFoundException('Active subscription plan not found');
    const property = await this.prisma.property.findUnique({ where: { id: propertyId } });
    if (!property || !property.isActive) throw new NotFoundException('Active property not found');
    const cycle = body.billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
    const start = new Date();
    const end = new Date(start); end.setMonth(end.getMonth() + (cycle === 'ANNUAL' ? 12 : 1));
    const price = cycle === 'ANNUAL' ? plan.annualPrice : plan.monthlyPrice;
    const subscription = await this.prisma.$transaction(async tx => {
      // Keep the current paid/trial entitlement active until the replacement invoice is actually settled.
      const supersededPending = await tx.propertySubscription.findMany({
        where: { propertyId, status: 'PENDING_PAYMENT' },
        select: { id: true },
      });
      if (supersededPending.length) {
        await tx.platformInvoice.updateMany({
          where: { subscriptionId: { in: supersededPending.map(item => item.id) }, status: { in: ['OPEN','DRAFT'] } },
          data: { status: 'VOID' },
        });
        await tx.propertySubscription.updateMany({
          where: { id: { in: supersededPending.map(item => item.id) }, status: 'PENDING_PAYMENT' },
          data: { status: 'CANCELLED', cancelledAt: start },
        });
      }
      const created = await tx.propertySubscription.create({ data: { propertyId, planId: plan.id, status: 'PENDING_PAYMENT', billingCycle: cycle, currentPeriodStart: start, currentPeriodEnd: end } });
      await tx.platformInvoice.create({ data: { subscriptionId: created.id, invoiceNumber: `PLAT-${randomUUID().slice(0,8).toUpperCase()}`, currency: plan.currency, subtotal: price, total: price, tax: 0, status: 'OPEN', dueAt: start } });
      return created;
    });
    return { ...subscription, nextStep: 'Configure a platform payment provider and settle the platform invoice before activating this subscription.' };
  }
  async propertySubscription(propertyId: string) {
    return this.prisma.propertySubscription.findMany({ where: { propertyId }, include: { plan: true, invoices: { orderBy: { createdAt: 'desc' } } }, orderBy: { startedAt: 'desc' } });
  }
  async recordUsage(body: any) {
    const propertyId = String(body.propertyId || '');
    const metric = String(body.metric || '').trim().toUpperCase();
    const quantity = Number(body.quantity);
    const start = new Date(body.periodStart); const end = new Date(body.periodEnd);
    if (!propertyId || !metric || !Number.isFinite(quantity) || quantity < 0 || isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) throw new BadRequestException('Valid property, metric, quantity and period are required');
    const property = await this.prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) throw new NotFoundException('Property not found');
    return this.prisma.platformUsageRecord.upsert({ where: { propertyId_metric_periodStart_periodEnd: { propertyId, metric, periodStart: start, periodEnd: end } }, create: { propertyId, metric, quantity, periodStart: start, periodEnd: end }, update: { quantity } });
  }
  @Cron('0 10 2 * * *', { timeZone: 'UTC' })
  async generateRenewalInvoices() {
    const now = new Date();
    const due = await this.prisma.propertySubscription.findMany({
      where: { status: { in: ['ACTIVE', 'TRIAL'] }, currentPeriodEnd: { lte: now } },
      include: { plan: true },
      take: 500,
    });
    for (const subscription of due) {
      await this.prisma.$transaction(async tx => {
        const current = await tx.propertySubscription.findUnique({ where: { id: subscription.id }, include: { plan: true } });
        if (!current || !['ACTIVE', 'TRIAL'].includes(current.status) || current.currentPeriodEnd > now) return;
        const periodStart = current.currentPeriodEnd;
        const periodEnd = new Date(periodStart);
        const annual = current.billingCycle === 'ANNUAL';
        if (annual) periodEnd.setFullYear(periodEnd.getFullYear() + 1);
        else periodEnd.setMonth(periodEnd.getMonth() + 1);
        const amount = annual ? current.plan.annualPrice : current.plan.monthlyPrice;
        const updated = await tx.propertySubscription.updateMany({
          where: { id: current.id, currentPeriodEnd: periodStart, status: current.status },
          data: { currentPeriodStart: periodStart, currentPeriodEnd: periodEnd, status: 'PAST_DUE' },
        });
        if (updated.count !== 1) return;
        await tx.platformInvoice.create({ data: {
          subscriptionId: current.id,
          invoiceNumber: 'PLAT-' + randomUUID().slice(0, 8).toUpperCase(),
          currency: current.plan.currency, subtotal: amount, total: amount, tax: 0,
          status: 'OPEN', dueAt: now,
        }});
      }, { isolationLevel: 'Serializable' });
    }
    return { processed: due.length, ranAt: now };
  }

  async markInvoicePaid(invoiceId: string, providerRef: string, userId: string) {
    const invoice = await this.prisma.platformInvoice.findUnique({
      where: { id: invoiceId },
      include: { subscription: true },
    });
    if (!invoice) throw new NotFoundException('Platform invoice not found');
    if (invoice.status === 'PAID') return invoice;
    if (!['OPEN','PENDING'].includes(invoice.status)) throw new BadRequestException('Only an open platform invoice can be settled');
    const reference = String(providerRef || '').trim();
    if (reference.length < 3 || reference.length > 160) throw new BadRequestException('A verified payment reference is required');
    return this.prisma.$transaction(async tx => {
      const settled = await tx.platformInvoice.updateMany({
        where: { id: invoiceId, status: { in: ['OPEN','PENDING'] } },
        data: { status: 'PAID', paidAt: new Date(), providerRef: reference },
      });
      if (settled.count !== 1) {
        const current = await tx.platformInvoice.findUnique({ where: { id: invoiceId } });
        if (current?.status === 'PAID') return current;
        throw new BadRequestException('Invoice status changed; refresh and review it again');
      }
      await tx.propertySubscription.updateMany({
        where: { id: invoice.subscriptionId },
        data: { status: 'ACTIVE' },
      });
      await tx.propertySubscription.updateMany({
        where: {
          propertyId: invoice.subscription.propertyId,
          id: { not: invoice.subscriptionId },
          status: { in: ['TRIAL','ACTIVE','PAST_DUE'] },
        },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          propertyId: invoice.subscription.propertyId,
          userId,
          action: 'PLATFORM_SUBSCRIPTION_INVOICE_SETTLED',
          entity: 'PlatformInvoice',
          entityId: invoice.id,
          before: { status: invoice.status },
          after: { status: 'PAID', providerRef: reference, total: invoice.total.toString(), currency: invoice.currency },
          reason: 'Manual settlement confirmed by platform administrator',
        },
      });
      return tx.platformInvoice.findUnique({ where: { id: invoiceId } });
    }, { isolationLevel: 'Serializable' });
  }
}