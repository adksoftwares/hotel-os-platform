import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class SubscriptionService {
  constructor(private readonly prisma: PrismaService) {}
  plans() { return this.prisma.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: { monthlyPrice: 'asc' } }); }
  async platformOverview() {
    const [plans, subscriptions, invoices] = await Promise.all([
      this.prisma.subscriptionPlan.findMany({ orderBy: { createdAt: 'desc' } }),
      this.prisma.propertySubscription.findMany({ include: { plan: true, invoices: { orderBy: { createdAt: 'desc' }, take: 3 } }, orderBy: { startedAt: 'desc' }, take: 300 }),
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
    const data = { code, name, description: body.description?.slice(0,500), monthlyPrice: new Prisma.Decimal(monthlyPrice), annualPrice: new Prisma.Decimal(annualPrice), currency: String(body.currency || 'USD').toUpperCase(), includedUsers: Math.max(1, Number(body.includedUsers) || 5), includedRooms: Math.max(1, Number(body.includedRooms) || 25), features: body.features || undefined, isActive: body.isActive !== false };
    return this.prisma.subscriptionPlan.upsert({ where: { code }, create: data, update: data });
  }
  async subscribe(body: any) {
    const propertyId = String(body.propertyId || '');
    const plan = await this.prisma.subscriptionPlan.findFirst({ where: { id: body.planId, isActive: true } });
    if (!plan) throw new NotFoundException('Active subscription plan not found');
    const property = await this.prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) throw new NotFoundException('Property not found');
    const cycle = body.billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
    const start = new Date();
    const end = new Date(start); end.setMonth(end.getMonth() + (cycle === 'ANNUAL' ? 12 : 1));
    const price = cycle === 'ANNUAL' ? plan.annualPrice : plan.monthlyPrice;
    const subscription = await this.prisma.$transaction(async tx => {
      await tx.propertySubscription.updateMany({ where: { propertyId, status: { in: ['TRIAL','ACTIVE','PAST_DUE'] } }, data: { status: 'CANCELLED', cancelledAt: start } });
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
    return this.prisma.platformUsageRecord.upsert({ where: { propertyId_metric_periodStart_periodEnd: { propertyId, metric, periodStart: start, periodEnd: end } }, create: { propertyId, metric, quantity, periodStart: start, periodEnd: end }, update: { quantity } });
  }
  async markInvoicePaid(invoiceId: string, providerRef: string) {
    const invoice = await this.prisma.platformInvoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException('Platform invoice not found');
    if (invoice.status === 'PAID') return invoice;
    return this.prisma.$transaction(async tx => {
      const paid = await tx.platformInvoice.update({ where: { id: invoiceId }, data: { status: 'PAID', paidAt: new Date(), providerRef } });
      await tx.propertySubscription.update({ where: { id: invoice.subscriptionId }, data: { status: 'ACTIVE' } });
      return paid;
    });
  }
}