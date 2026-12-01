import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, PaymentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class CashierService {
  constructor(private readonly prisma: PrismaService) {}
  private decimal(value: unknown) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) throw new BadRequestException('Amount must be a non-negative number');
    return new Prisma.Decimal(n.toFixed(2));
  }
  async current(propertyId: string, cashierId: string) {
    return this.prisma.cashierShift.findFirst({ where: { propertyId, cashierId, status: 'OPEN' }, include: { transactions: { orderBy: { createdAt: 'desc' }, take: 100 } } });
  }
  async open(propertyId: string, cashierId: string, body: any) {
    const existing = await this.current(propertyId, cashierId);
    if (existing) throw new ConflictException('You already have an open cashier shift');
    const openingFloat = this.decimal(body.openingFloat);
    const count = await this.prisma.cashierShift.count({ where: { propertyId } });
    const shift = await this.prisma.cashierShift.create({ data: {
      propertyId, cashierId, shiftNumber: `CS-${new Date().toISOString().replace(/[-:.TZ]/g,'').slice(0,14)}-${count+1}`,
      openingFloat, expectedCash: openingFloat, status: 'OPEN',
    }});
    await this.prisma.auditLog.create({ data: { propertyId, userId: cashierId, action: 'CASHIER_SHIFT_OPENED', entity: 'CashierShift', entityId: shift.id, after: { openingFloat: openingFloat.toString(), shiftNumber: shift.shiftNumber }, reason: 'Cash drawer opened' } });
    return shift;
  }
  async transact(propertyId: string, userId: string, body: any) {
    const shift = await this.prisma.cashierShift.findFirst({ where: { id: body.shiftId, propertyId, status: 'OPEN' } });
    if (!shift) throw new NotFoundException('Open cashier shift not found');
    const amount = this.decimal(body.amount);
    if (amount.lte(0)) throw new BadRequestException('Transaction amount must be greater than zero');
    const type = String(body.type || '').toUpperCase();
    const method = String(body.method || 'CASH').toUpperCase();
    if (!['SALE','CASH_IN','CASH_OUT','REFUND'].includes(type)) throw new BadRequestException('Invalid cashier transaction type');
    if (!['CASH','CARD','BANK_TRANSFER','OTHER'].includes(method)) throw new BadRequestException('Invalid payment method');
    if (type !== 'SALE' && method !== 'CASH') throw new BadRequestException('Drawer cash in/out/refund movements must use CASH; card and bank settlements must be recorded against captured payments');
    return this.prisma.$transaction(async tx => {
      const activeShift = await tx.cashierShift.findFirst({ where: { id: shift.id, propertyId, status: 'OPEN' } });
      if (!activeShift) throw new ConflictException('Cashier shift has already been closed');
      let paymentId: string | null = null;
      if (type === 'SALE') {
        if (!body.paymentId) throw new BadRequestException('A captured payment is required for a sale entry');
        const prior = await tx.cashierTransaction.findFirst({ where: { propertyId, paymentId: body.paymentId, type: 'SALE' } });
        if (prior) throw new ConflictException('This payment has already been posted to a cashier shift');
        const payment = await tx.payment.findFirst({ where: { id: body.paymentId, propertyId, status: PaymentStatus.CAPTURED } });
        if (!payment) throw new NotFoundException('Captured payment not found');
        if (payment.capturedAmount.lt(amount)) throw new ConflictException('Cashier amount exceeds captured payment amount');
        const capturedMethod = payment.method.toUpperCase();
        if ((method === 'CASH' && capturedMethod !== 'CASH') || (method === 'CARD' && !capturedMethod.includes('CARD') && !capturedMethod.startsWith('ONLINE:')) || (method === 'BANK_TRANSFER' && !capturedMethod.includes('BANK'))) throw new ConflictException('Cashier settlement method does not match the captured payment method');
        paymentId = payment.id;
      }
      const signed = ['CASH_IN','SALE'].includes(type) ? amount : amount.negated();
      const nextCash = method === 'CASH' ? activeShift.expectedCash.add(signed) : activeShift.expectedCash;
      if (nextCash.lt(0)) throw new ConflictException('Cash movement would make the drawer negative');
      const txRecord = await tx.cashierTransaction.create({ data: {
        shiftId: shift.id, propertyId, paymentId, type, method, amount,
        reference: body.reference?.slice(0,120), notes: body.notes?.slice(0,500), createdBy: userId,
      }});
      if (method === 'CASH') await tx.cashierShift.update({ where: { id: shift.id }, data: { expectedCash: nextCash } });
      await tx.auditLog.create({ data: { propertyId, userId, action: 'CASHIER_TRANSACTION', entity: 'CashierTransaction', entityId: txRecord.id, reason: body.notes || type, after: { type, method, amount: amount.toString() } } });
      return txRecord;
    }, { isolationLevel: 'Serializable' });
  }
  async close(propertyId: string, userId: string, body: any) {
    const counted = this.decimal(body.countedCash);
    const shift = await this.prisma.cashierShift.findFirst({ where: { id: body.shiftId, propertyId, status: 'OPEN' } });
    if (!shift) throw new NotFoundException('Open cashier shift not found');
    return this.prisma.$transaction(async tx => {
      const activeShift = await tx.cashierShift.findFirst({ where: { id: shift.id, propertyId, status: 'OPEN' } });
      if (!activeShift) throw new ConflictException('Cashier shift was already closed; refresh the history');
      const variance = counted.sub(activeShift.expectedCash);
      const closeResult = await tx.cashierShift.updateMany({ where: { id: shift.id, propertyId, status: 'OPEN' }, data: {
        status: 'CLOSED', countedCash: counted, cashVariance: variance, closedAt: new Date(), closedBy: userId, notes: body.notes?.slice(0,1000),
      }});
      if (closeResult.count !== 1) throw new ConflictException('Cashier shift was already closed; refresh the history');
      const closed = await tx.cashierShift.findUnique({ where: { id: shift.id } });
      await tx.auditLog.create({ data: { propertyId, userId, action: 'CASHIER_SHIFT_CLOSED', entity: 'CashierShift', entityId: shift.id, reason: body.notes || 'Cash drawer reconciled', before: { expectedCash: activeShift.expectedCash.toString() }, after: { countedCash: counted.toString(), variance: variance.toString() } } });
      return closed;
    }, { isolationLevel: 'Serializable' });
  }
  async history(propertyId: string) {
    return this.prisma.cashierShift.findMany({ where: { propertyId }, orderBy: { openedAt: 'desc' }, take: 100, include: { transactions: true } });
  }
}