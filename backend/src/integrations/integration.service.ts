import { BadGatewayException, BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Prisma, PaymentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

type Category = 'PAYMENT' | 'OTA' | 'MESSAGING' | 'KEYCARD';
@Injectable()
export class IntegrationService {
  constructor(private readonly prisma: PrismaService) {}
  private envKey(provider: string, suffix: string) { return `INTEGRATION_${provider.toUpperCase().replace(/[^A-Z0-9]/g,'_')}_${suffix}`; }
  private async integration(propertyId: string | null, provider: string, category: Category) {
    const row = await this.prisma.providerIntegration.findFirst({ where: { propertyId, provider, category, status: 'ACTIVE' } });
    if (!row) throw new ServiceUnavailableException(`${category} provider is not configured and active`);
    const config = (row.config || {}) as Record<string, any>;
    const baseUrl = String(config.baseUrl || '');
    if (!baseUrl.startsWith('https://')) throw new ServiceUnavailableException('Provider HTTPS endpoint is not configured');
    const token = process.env[this.envKey(provider, 'TOKEN')];
    if (!token) throw new ServiceUnavailableException('Provider credential is not present in the server secret environment');
    return { row, config, baseUrl: baseUrl.replace(/\/$/, ''), token };
  }

  async verifyWhatsAppWebhook(mode: string, token: string, challenge: string) {
    const expected = process.env.INTEGRATION_WHATSAPP_VERIFY_TOKEN;
    if (mode !== 'subscribe' || !expected || !token || token !== expected) throw new BadRequestException('WhatsApp webhook verification failed');
    return challenge;
  }
  async whatsappWebhook(rawBody: Buffer | undefined, signature: string, payload: any) {
    const secret = process.env.INTEGRATION_WHATSAPP_APP_SECRET;
    if (!secret || !rawBody || !signature) throw new BadRequestException('WhatsApp app secret, raw body or signature is missing');
    const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected); const b = Buffer.from(signature);
    if (a.length !== b.length || !timingSafeEqual(a,b)) throw new BadRequestException('Invalid WhatsApp webhook signature');
    let processed = 0;
    for (const entry of payload.entry || []) for (const change of entry.changes || []) {
      const value = change.value || {};
      for (const status of value.statuses || []) {
        const messageId = String(status.id || '');
        const state = String(status.status || '').toUpperCase();
        if (!messageId || !['SENT','DELIVERED','READ','FAILED'].includes(state)) continue;
        const updated = await this.prisma.messageDelivery.updateMany({
          where: { provider: 'whatsapp-cloud', providerRef: messageId },
          data: { status: state, ...(state === 'FAILED' ? { error: String(status.errors?.[0]?.title || 'WhatsApp delivery failed').slice(0,500) } : {}) },
        });
        if (updated.count) processed += updated.count;
        const externalId = messageId + ':' + state;
        await this.prisma.integrationEvent.upsert({
          where: { provider_category_externalId: { provider: 'whatsapp-cloud', category: 'MESSAGING', externalId } },
          create: { provider: 'whatsapp-cloud', category: 'MESSAGING', externalId, eventType: 'MESSAGE_' + state, status: 'PROCESSED', payload: { messageId, state }, processedAt: new Date() },
          update: { status: 'PROCESSED', processedAt: new Date() },
        });
      }
    }
    return { accepted: true, updatedDeliveries: processed };
  }

  async list(propertyId: string, isSuperAdmin: boolean) {
    return this.prisma.providerIntegration.findMany({ where: isSuperAdmin ? {} : { propertyId }, select: { id:true, propertyId:true, provider:true, category:true, status:true, config:true, lastVerifiedAt:true, createdAt:true, updatedAt:true } });
  }
  async configure(propertyId: string | null, body: any) {
    const category = String(body.category || '').toUpperCase() as Category;
    const provider = String(body.provider || '').trim().toLowerCase();
    const baseUrl = String(body.baseUrl || '');
    if (!['PAYMENT','OTA','MESSAGING','KEYCARD'].includes(category) || !/^[a-z0-9_-]{2,40}$/.test(provider)) throw new BadRequestException('Invalid integration provider or category');
    let parsedUrl: URL;
    try { parsedUrl = new URL(baseUrl); } catch { throw new BadRequestException('Provider endpoint URL is invalid'); }
    const host = parsedUrl.hostname.toLowerCase();
    const privateIpv4 = /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|0\.)/.test(host);
    if (parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password || privateIpv4 || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host === '::1' || host.startsWith('[fc') || host.startsWith('[fd') || host.startsWith('[fe80')) {
      throw new BadRequestException('Provider endpoint must be a public HTTPS URL without embedded credentials');
    }
    const data = { propertyId, provider, category, status: body.enabled === false ? 'DISABLED' : 'PENDING_CREDENTIALS', config: { baseUrl, ...(body.accountId ? { accountId: String(body.accountId).slice(0,120) } : {}), ...(body.apiVersion && /^v\d+\.\d+$/.test(String(body.apiVersion)) ? { apiVersion: String(body.apiVersion) } : {}) }, secretRef: this.envKey(provider, 'TOKEN') };
    const current = await this.prisma.providerIntegration.findFirst({ where: { propertyId, provider, category } });
    return current ? this.prisma.providerIntegration.update({ where: { id: current.id }, data }) : this.prisma.providerIntegration.create({ data });
  }
  async activate(propertyId: string | null, id: string) {
    const item = await this.prisma.providerIntegration.findFirst({ where: { id, propertyId } });
    if (!item) throw new NotFoundException('Integration not found');
    const token = process.env[this.envKey(item.provider, 'TOKEN')];
    if (!token) throw new ServiceUnavailableException(`Set ${this.envKey(item.provider,'TOKEN')} in the backend secret store before activation`);
    return this.prisma.providerIntegration.update({ where: { id }, data: { status: 'ACTIVE', lastVerifiedAt: null } });
  }
  private async request(provider: string, category: Category, propertyId: string | null, path: string, payload: any, method = 'POST') {
    const { baseUrl, token } = await this.integration(propertyId, provider, category);
    const response = await fetch(`${baseUrl}${path.startsWith('/') ? path : `/${path}`}`, {
      method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json' },
      ...(method === 'GET' ? {} : { body: JSON.stringify(payload) }), signal: AbortSignal.timeout(15000),
    }).catch(() => { throw new BadGatewayException('Provider endpoint could not be reached'); });
    const text = await response.text();
    if (!response.ok) throw new BadGatewayException(`Provider rejected the request (HTTP ${response.status})`);
    try { return text ? JSON.parse(text) : {}; } catch { throw new BadGatewayException('Provider returned an invalid response'); }
  }
  async createPlatformInvoiceIntent(propertyId: string | null, invoiceId: string, provider: string, returnUrl?: string) {
    const invoice = await this.prisma.platformInvoice.findUnique({ where: { id: invoiceId }, include: { subscription: true } });
    if (!invoice || (propertyId && invoice.subscription.propertyId !== propertyId)) throw new NotFoundException('Platform invoice not found');
    if (invoice.status === 'PAID') throw new BadRequestException('Invoice is already paid');
    const result = await this.request(provider, 'PAYMENT', null, '/v1/payment-intents', {
      amount: Number(invoice.total), currency: invoice.currency, reference: invoice.invoiceNumber,
      returnUrl, metadata: { platformInvoiceId: invoice.id, subscriptionId: invoice.subscriptionId, propertyId: invoice.subscription.propertyId },
    });
    await this.prisma.platformInvoice.update({ where: { id: invoice.id }, data: { providerRef: String(result.id || result.reference || '') } });
    return { invoiceId: invoice.id, status: 'PENDING', checkoutUrl: result.checkoutUrl || result.url || null, providerReference: result.id || result.reference || null };
  }

  async createPaymentIntent(propertyId: string, userId: string, body: any) {
    const amount = Number(body.amount);
    if (!body.folioId || !Number.isFinite(amount) || amount <= 0) throw new BadRequestException('A folio and positive amount are required');
    const folio = await this.prisma.folio.findFirst({ where: { id: body.folioId, propertyId } });
    if (!folio || folio.status === 'CLOSED' || new Prisma.Decimal(amount).gt(folio.balance)) throw new BadRequestException('Folio is unavailable or amount exceeds balance');
    const provider = String(body.provider || '').toLowerCase();
    const ref = `PAY-${randomUUID()}`;
    const payment = await this.prisma.payment.create({ data: { propertyId, folioId: folio.id, amount, capturedAmount: 0, currency: folio.currency, method: `ONLINE:${provider}`, status: 'PENDING', paymentReference: ref, idempotencyKey: body.idempotencyKey || undefined } });
    try {
      const result = await this.request(provider, 'PAYMENT', propertyId, '/v1/payment-intents', { amount, currency: folio.currency, reference: ref, returnUrl: body.returnUrl, metadata: { propertyId, paymentId: payment.id, folioId: folio.id } });
      const checkoutUrl = result.checkoutUrl || result.url;
      if (typeof checkoutUrl !== 'string' || !checkoutUrl.startsWith('https://')) throw new BadGatewayException('Payment provider did not return a secure checkout URL');
      await this.prisma.integrationEvent.create({ data: { provider, category: 'PAYMENT', externalId: String(result.id || result.reference || ref), eventType: 'PAYMENT_INTENT_CREATED', status: 'PROCESSED', payload: { paymentId: payment.id } } });
      return { paymentId: payment.id, status: 'PENDING', provider, checkoutUrl, providerReference: result.id || result.reference || null };
    } catch (error) {
      await this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
      throw error;
    }
  }
  async sendMessage(propertyId: string, body: any) {
    if (!body.recipient || !body.template) throw new BadRequestException('Recipient and template are required');
    const provider = String(body.provider || '').toLowerCase();
    if (provider === 'whatsapp-cloud' && (!/^\+?[1-9]\d{7,14}$/.test(String(body.recipient)) || !/^[a-z0-9_]{1,512}$/.test(String(body.template)))) throw new BadRequestException('WhatsApp recipient must be an international phone number and template must be an approved template name');
    const delivery = await this.prisma.messageDelivery.create({ data: { propertyId, provider, channel: String(body.channel || 'WHATSAPP').toUpperCase(), recipient: String(body.recipient).slice(0,160), template: String(body.template).slice(0,100), status: 'QUEUED' } });
    try {
      let result: any;
      if (provider === 'whatsapp-cloud') {
        const { config, baseUrl, token } = await this.integration(propertyId, provider, 'MESSAGING');
        const phoneNumberId = String(config.accountId || '');
        if (!phoneNumberId || !/^\d{5,30}$/.test(phoneNumberId)) throw new ServiceUnavailableException('WhatsApp Cloud phone-number ID is not configured in the provider account ID field');
        const version = String(config.apiVersion || 'v26.0');
        let configuredHost = ''; try { configuredHost = new URL(baseUrl).hostname.toLowerCase(); } catch {}
        if (!/^v\d+\.\d+$/.test(version) || configuredHost !== 'graph.facebook.com') throw new ServiceUnavailableException('WhatsApp Cloud API base URL must use graph.facebook.com and a supported Graph API version');
        const response = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
          method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: String(body.recipient).replace(/^\+/, ''), type: 'template', template: { name: body.template, language: { code: body.language || 'en' }, ...(Array.isArray(body.components) ? { components: body.components } : {}) } }),
          signal: AbortSignal.timeout(15000),
        }).catch(() => { throw new BadGatewayException('WhatsApp Cloud API could not be reached'); });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new BadGatewayException('WhatsApp Cloud API rejected the message');
        result = { id: data.messages?.[0]?.id };
      } else {
        result = await this.request(provider, 'MESSAGING', propertyId, '/v1/messages', { to: body.recipient, channel: body.channel || 'WHATSAPP', template: body.template, variables: body.variables || {} });
      }
      if (!result.id && !result.messageId) throw new BadGatewayException('Messaging provider did not return a message ID');
      return await this.prisma.messageDelivery.update({ where: { id: delivery.id }, data: { status: 'SENT', providerRef: String(result.id || result.messageId), sentAt: new Date() } });
    } catch (error) {
      await this.prisma.messageDelivery.update({ where: { id: delivery.id }, data: { status: 'FAILED', error: 'Provider delivery failed' } });
      throw error;
    }
  }
  async issueKeycard(propertyId: string, body: any) {
    const stay = await this.prisma.stay.findFirst({ where: { id: body.stayId, propertyId, status: 'ACTIVE' }, include: { room: true, reservation: true } });
    if (!stay) throw new NotFoundException('Active stay not found');
    const provider = String(body.provider || '').toLowerCase();
    const validFrom = new Date(body.validFrom || stay.actualCheckInAt);
    const validUntil = new Date(body.validUntil || stay.reservation.expectedCheckOut);
    if (Number.isNaN(validFrom.getTime()) || Number.isNaN(validUntil.getTime()) || validUntil <= validFrom) throw new BadRequestException('Keycard validity dates are invalid');
    const result = await this.request(provider, 'KEYCARD', propertyId, '/v1/keycards/issue', { stayId: stay.id, roomNumber: stay.room.roomNumber, validFrom, validUntil });
    const externalCardId = String(result.cardId || result.id || '');
    if (!externalCardId) throw new BadGatewayException('Keycard provider did not return a card credential ID');
    return this.prisma.keycardCredential.create({ data: { propertyId, stayId: stay.id, provider, externalCardId, validFrom, validUntil, status: 'ACTIVE' } });
  }
  async revokeKeycard(propertyId: string, id: string) {
    const card = await this.prisma.keycardCredential.findFirst({ where: { id, propertyId, status: 'ACTIVE' } });
    if (!card) throw new NotFoundException('Active keycard not found');
    await this.request(card.provider, 'KEYCARD', propertyId, '/v1/keycards/revoke', { cardId: card.externalCardId, stayId: card.stayId });
    return this.prisma.keycardCredential.update({ where: { id }, data: { status: 'REVOKED', revokedAt: new Date() } });
  }

  async listOtaRoomTypes(propertyId: string) {
    return this.prisma.roomType.findMany({ where: { propertyId }, select: { id: true, name: true, basePrice: true, _count: { select: { rooms: true } } }, orderBy: { name: 'asc' } });
  }
  async listOtaMappings(propertyId: string, provider?: string) {
    return this.prisma.otaRoomMapping.findMany({
      where: { propertyId, ...(provider ? { provider } : {}) },
      include: { roomType: { select: { id: true, name: true, basePrice: true } } },
      orderBy: [{ provider: 'asc' }, { roomType: { name: 'asc' } }],
    });
  }
  async saveOtaMapping(propertyId: string, body: any) {
    const provider = String(body.provider || '').toLowerCase();
    const roomTypeId = String(body.roomTypeId || '');
    const externalPropertyId = String(body.externalPropertyId || '').trim();
    const externalRoomId = String(body.externalRoomId || '').trim();
    const externalRatePlanId = String(body.externalRatePlanId || '').trim();
    if (!['booking-com','expedia'].includes(provider) || !roomTypeId || !externalPropertyId || !externalRoomId || !externalRatePlanId) throw new BadRequestException('Provider, room type, external property, room and rate-plan IDs are required');
    const roomType = await this.prisma.roomType.findFirst({ where: { id: roomTypeId, propertyId } });
    if (!roomType) throw new NotFoundException('Room type does not belong to this property');
    return this.prisma.otaRoomMapping.upsert({
      where: { propertyId_provider_roomTypeId: { propertyId, provider, roomTypeId } },
      create: { propertyId, provider, roomTypeId, externalPropertyId, externalRoomId, externalRatePlanId },
      update: { externalPropertyId, externalRoomId, externalRatePlanId, isActive: true },
    });
  }
  async previewOtaAvailability(propertyId: string, provider: string, fromValue: string, toValue: string) {
    provider = String(provider || '').toLowerCase();
    const from = new Date(fromValue); const to = new Date(toValue);
    if (!['booking-com','expedia'].includes(provider) || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from || to.getTime()-from.getTime() > 90*86400000) throw new BadRequestException('Choose Booking.com or Expedia and a valid date range up to 90 days');
    from.setUTCHours(0,0,0,0); to.setUTCHours(0,0,0,0);
    const mappings = await this.prisma.otaRoomMapping.findMany({ where: { propertyId, provider, isActive: true }, include: { roomType: { include: { rooms: { where: { operationalStatus: 'AVAILABLE' } } } } } });
    if (!mappings.length) throw new BadRequestException('Create and activate OTA room/rate mappings before preparing availability');
    const rows: any[] = [];
    for (const mapping of mappings) {
      for (let day = new Date(from); day < to; day.setUTCDate(day.getUTCDate()+1)) {
        const next = new Date(day); next.setUTCDate(next.getUTCDate()+1);
        const reservations = await this.prisma.reservation.count({ where: { propertyId, roomTypeId: mapping.roomTypeId, status: { in: ['CONFIRMED','CHECKED_IN'] }, expectedCheckIn: { lt: next }, expectedCheckOut: { gt: day } } });
        const inventory = Math.max(0, mapping.roomType.rooms.length-reservations);
        rows.push({ externalPropertyId: mapping.externalPropertyId, externalRoomId: mapping.externalRoomId, externalRatePlanId: mapping.externalRatePlanId, date: day.toISOString().slice(0,10), availableRooms: inventory, rate: Number(mapping.roomType.basePrice) });
      }
    }
    const run = await this.prisma.otaSyncRun.create({ data: { propertyId, provider, syncType: 'AVAILABILITY_PREVIEW', status: 'AWAITING_VENDOR_CERTIFICATION', dateFrom: from, dateTo: to, requestCount: rows.length, details: { rows } } });
    return { syncRunId: run.id, provider, status: run.status, rows, notice: 'Availability has been calculated and mapped, but not sent. Live channel push remains disabled until the vendor-specific certified adapter, account approval and property connection are configured.' };
  }
  async otaSyncHistory(propertyId: string, provider?: string) {
    return this.prisma.otaSyncRun.findMany({ where: { propertyId, ...(provider ? { provider } : {}) }, orderBy: { createdAt: 'desc' }, take: 50, select: { id:true, provider:true, syncType:true, status:true, dateFrom:true, dateTo:true, requestCount:true, successCount:true, error:true, startedAt:true, completedAt:true, createdAt:true } });
  }

  async otaWebhook(provider: string, signature: string, payload: any) {
    const secret = process.env[this.envKey(provider, 'WEBHOOK_SECRET')];
    if (!secret || !signature) throw new BadRequestException('Webhook signing secret or signature is missing');
    const expected = createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');
    const a = Buffer.from(expected); const b = Buffer.from(signature.replace(/^sha256=/,''));
    if (a.length !== b.length || !timingSafeEqual(a,b)) throw new BadRequestException('Invalid OTA webhook signature');
    const externalId = String(payload.id || payload.reservationId || '');
    if (!externalId) throw new BadRequestException('OTA event ID is required');
    const duplicate = await this.prisma.integrationEvent.findFirst({ where: { provider, category: 'OTA', externalId } });
    if (duplicate) return { accepted: true, duplicate: true, eventId: duplicate.id };
    const event = await this.prisma.integrationEvent.create({ data: { provider, category: 'OTA', externalId, eventType: String(payload.type || 'UNKNOWN'), payload, status: 'RECEIVED' } });
    return { accepted: true, eventId: event.id, note: 'Event is durably recorded; mapping and channel-specific reservation synchronization require an enabled provider adapter.' };
  }

  async paymentWebhook(provider: string, signature: string, payload: any) {
    const secret = process.env[this.envKey(provider, 'WEBHOOK_SECRET')];
    if (!secret || !signature) throw new BadRequestException('Payment webhook signing secret or signature is missing');
    const expected = createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');
    const supplied = Buffer.from(signature.replace(/^sha256=/,''));
    const digest = Buffer.from(expected);
    if (digest.length !== supplied.length || !timingSafeEqual(digest, supplied)) throw new BadRequestException('Invalid payment webhook signature');
    const externalId = String(payload.eventId || payload.id || '');
    if (!externalId) throw new BadRequestException('Provider event ID is required');
    const duplicate = await this.prisma.integrationEvent.findFirst({ where: { provider, category: 'PAYMENT', externalId } });
    if (duplicate) return { accepted: true, duplicate: true };
    const event = await this.prisma.integrationEvent.create({ data: { provider, category: 'PAYMENT', externalId, eventType: String(payload.type || 'UNKNOWN'), payload, status: 'RECEIVED' } });
    const eventType = String(payload.type || '').toUpperCase();
    const platformInvoiceId = String(payload.metadata?.platformInvoiceId || '');
    if (platformInvoiceId && ['PAYMENT.CAPTURED','PAYMENT_SUCCEEDED','SUCCEEDED','CAPTURED'].includes(eventType)) {
      const invoice = await this.prisma.platformInvoice.findUnique({ where: { id: platformInvoiceId }, include: { subscription: true } });
      const reportedInvoiceAmount = Number(payload.amount);
      if (invoice && invoice.status !== 'PAID' && Number.isFinite(reportedInvoiceAmount) && reportedInvoiceAmount === Number(invoice.total) && String(payload.currency || '').toUpperCase() === invoice.currency.toUpperCase()) {
        await this.prisma.$transaction(async tx => {
          await tx.platformInvoice.update({ where: { id: invoice.id }, data: { status: 'PAID', paidAt: new Date(), providerRef: String(payload.paymentId || payload.id || invoice.providerRef || '') } });
          await tx.propertySubscription.update({ where: { id: invoice.subscriptionId }, data: { status: 'ACTIVE' } });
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
              userId: 'SYSTEM',
              action: 'PLATFORM_SUBSCRIPTION_INVOICE_PAID',
              entity: 'PlatformInvoice',
              entityId: invoice.id,
              after: { provider, providerRef: String(payload.paymentId || payload.id || '') },
              reason: 'Signed payment provider webhook',
            },
          });
          await tx.integrationEvent.update({ where: { id: event.id }, data: { status: 'PROCESSED', processedAt: new Date() } });
        }, { isolationLevel: 'Serializable' });
      }
      return { accepted: true, eventId: event.id, platformInvoiceId };
    }
    const paymentId = String(payload.metadata?.paymentId || payload.paymentId || '');
    if (!paymentId) return { accepted: true, eventId: event.id, processed: false, reason: 'No local payment reference was supplied' };
    const payment = await this.prisma.payment.findFirst({ where: { id: paymentId, method: `ONLINE:${provider}`, status: PaymentStatus.PENDING } });
    if (!payment) return { accepted: true, eventId: event.id, processed: false, reason: 'No matching pending payment' };
    if (['PAYMENT.CAPTURED','PAYMENT_SUCCEEDED','SUCCEEDED','CAPTURED'].includes(eventType)) {
      const reportedPaymentAmount = Number(payload.amount);
      if (!Number.isFinite(reportedPaymentAmount) || reportedPaymentAmount !== Number(payment.amount) || String(payload.currency || '').toUpperCase() !== payment.currency.toUpperCase()) throw new BadRequestException('Provider payment amount or currency does not match the pending transaction');
    }
    if (['PAYMENT.CAPTURED','PAYMENT_SUCCEEDED','SUCCEEDED','CAPTURED'].includes(eventType)) {
      await this.prisma.$transaction(async tx => {
        const fresh = await tx.payment.findFirst({ where: { id: payment.id, status: PaymentStatus.PENDING } });
        if (!fresh) return;
        const folio = await tx.folio.findFirst({ where: { id: fresh.folioId, propertyId: fresh.propertyId } });
        if (!folio || fresh.amount.gt(folio.balance)) throw new BadRequestException('Payment no longer matches the folio balance');
        await tx.payment.update({ where: { id: fresh.id }, data: { status: PaymentStatus.CAPTURED, capturedAmount: fresh.amount } });
        const balance = folio.balance.sub(fresh.amount);
        await tx.folio.update({ where: { id: folio.id }, data: { paidTotal: folio.paidTotal.add(fresh.amount), balance, status: balance.lte(0) ? 'SETTLED' : 'PARTIALLY_SETTLED' } });
        await tx.integrationEvent.update({ where: { id: event.id }, data: { status: 'PROCESSED', processedAt: new Date() } });
      }, { isolationLevel: 'Serializable' });
    } else if (['PAYMENT.FAILED','PAYMENT.CANCELLED','FAILED','CANCELLED'].includes(eventType)) {
      await this.prisma.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.FAILED } });
      await this.prisma.integrationEvent.update({ where: { id: event.id }, data: { status: 'PROCESSED', processedAt: new Date() } });
    }
    return { accepted: true, eventId: event.id };
  }
}
