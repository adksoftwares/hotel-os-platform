import { BadGatewayException, BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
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
  async list(propertyId: string, isSuperAdmin: boolean) {
    return this.prisma.providerIntegration.findMany({ where: isSuperAdmin ? {} : { propertyId }, select: { id:true, propertyId:true, provider:true, category:true, status:true, config:true, lastVerifiedAt:true, createdAt:true, updatedAt:true } });
  }
  async configure(propertyId: string | null, body: any) {
    const category = String(body.category || '').toUpperCase() as Category;
    const provider = String(body.provider || '').trim().toLowerCase();
    const baseUrl = String(body.baseUrl || '');
    if (!['PAYMENT','OTA','MESSAGING','KEYCARD'].includes(category) || !/^[a-z0-9_-]{2,40}$/.test(provider)) throw new BadRequestException('Invalid integration provider or category');
    if (!baseUrl.startsWith('https://')) throw new BadRequestException('Provider endpoint must use HTTPS');
    const data = { propertyId, provider, category, status: body.enabled === false ? 'DISABLED' : 'PENDING_CREDENTIALS', config: { baseUrl, ...(body.accountId ? { accountId: String(body.accountId).slice(0,120) } : {}) }, secretRef: this.envKey(provider, 'TOKEN') };
    const current = await this.prisma.providerIntegration.findFirst({ where: { propertyId, provider, category } });
    return current ? this.prisma.providerIntegration.update({ where: { id: current.id }, data }) : this.prisma.providerIntegration.create({ data });
  }
  async activate(propertyId: string | null, id: string) {
    const item = await this.prisma.providerIntegration.findFirst({ where: { id, propertyId } });
    if (!item) throw new NotFoundException('Integration not found');
    const token = process.env[this.envKey(item.provider, 'TOKEN')];
    if (!token) throw new ServiceUnavailableException(`Set ${this.envKey(item.provider,'TOKEN')} in the backend secret store before activation`);
    return this.prisma.providerIntegration.update({ where: { id }, data: { status: 'ACTIVE', lastVerifiedAt: new Date() } });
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
  async createPaymentIntent(propertyId: string, userId: string, body: any) {
    const amount = Number(body.amount);
    if (!body.folioId || !Number.isFinite(amount) || amount <= 0) throw new BadRequestException('A folio and positive amount are required');
    const folio = await this.prisma.folio.findFirst({ where: { id: body.folioId, propertyId } });
    if (!folio || folio.status === 'CLOSED' || new (await import('@prisma/client')).Prisma.Decimal(amount).gt(folio.balance)) throw new BadRequestException('Folio is unavailable or amount exceeds balance');
    const provider = String(body.provider || '').toLowerCase();
    const ref = `PAY-${cryptoRandom()}`;
    const payment = await this.prisma.payment.create({ data: { propertyId, folioId: folio.id, amount, capturedAmount: 0, currency: folio.currency, method: `ONLINE:${provider}`, status: 'PENDING', paymentReference: ref, idempotencyKey: body.idempotencyKey || undefined } });
    try {
      const result = await this.request(provider, 'PAYMENT', propertyId, '/v1/payment-intents', { amount, currency: folio.currency, reference: ref, returnUrl: body.returnUrl, metadata: { propertyId, paymentId: payment.id, folioId: folio.id } });
      await this.prisma.integrationEvent.create({ data: { provider, category: 'PAYMENT', externalId: String(result.id || result.reference || ref), eventType: 'PAYMENT_INTENT_CREATED', status: 'PROCESSED', payload: { paymentId: payment.id } } });
      return { paymentId: payment.id, status: 'PENDING', provider, checkoutUrl: result.checkoutUrl || result.url || null, providerReference: result.id || result.reference || null };
    } catch (error) {
      await this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
      throw error;
    }
  }
  async sendMessage(propertyId: string, body: any) {
    if (!body.recipient || !body.template) throw new BadRequestException('Recipient and template are required');
    const provider = String(body.provider || '').toLowerCase();
    const delivery = await this.prisma.messageDelivery.create({ data: { propertyId, provider, channel: String(body.channel || 'WHATSAPP').toUpperCase(), recipient: String(body.recipient).slice(0,160), template: String(body.template).slice(0,100), status: 'QUEUED' } });
    try {
      const result = await this.request(provider, 'MESSAGING', propertyId, '/v1/messages', { to: body.recipient, channel: body.channel || 'WHATSAPP', template: body.template, variables: body.variables || {} });
      return await this.prisma.messageDelivery.update({ where: { id: delivery.id }, data: { status: 'SENT', providerRef: String(result.id || result.messageId || ''), sentAt: new Date() } });
    } catch (error) {
      await this.prisma.messageDelivery.update({ where: { id: delivery.id }, data: { status: 'FAILED', error: 'Provider delivery failed' } });
      throw error;
    }
  }
  async issueKeycard(propertyId: string, body: any) {
    const stay = await this.prisma.stay.findFirst({ where: { id: body.stayId, propertyId, status: 'ACTIVE' }, include: { room: true } });
    if (!stay) throw new NotFoundException('Active stay not found');
    const provider = String(body.provider || '').toLowerCase();
    const result = await this.request(provider, 'KEYCARD', propertyId, '/v1/keycards/issue', { stayId: stay.id, roomNumber: stay.room.roomNumber, validFrom: body.validFrom || stay.actualCheckInAt, validUntil: body.validUntil || stay.reservationId });
    return this.prisma.keycardCredential.create({ data: { propertyId, stayId: stay.id, provider, externalCardId: String(result.cardId || result.id || ''), validFrom: new Date(body.validFrom || stay.actualCheckInAt), validUntil: new Date(body.validUntil), status: 'ACTIVE' } });
  }
  async revokeKeycard(propertyId: string, id: string) {
    const card = await this.prisma.keycardCredential.findFirst({ where: { id, propertyId, status: 'ACTIVE' } });
    if (!card) throw new NotFoundException('Active keycard not found');
    await this.request(card.provider, 'KEYCARD', propertyId, '/v1/keycards/revoke', { cardId: card.externalCardId, stayId: card.stayId });
    return this.prisma.keycardCredential.update({ where: { id }, data: { status: 'REVOKED', revokedAt: new Date() } });
  }
  async otaWebhook(provider: string, signature: string, payload: any) {
    const secret = process.env[this.envKey(provider, 'WEBHOOK_SECRET')];
    if (!secret || !signature) throw new BadRequestException('Webhook signing secret or signature is missing');
    const expected = createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');
    const a = Buffer.from(expected); const b = Buffer.from(signature.replace(/^sha256=/,''));
    if (a.length !== b.length || !timingSafeEqual(a,b)) throw new BadRequestException('Invalid OTA webhook signature');
    const event = await this.prisma.integrationEvent.create({ data: { provider, category: 'OTA', externalId: String(payload.id || payload.reservationId || ''), eventType: String(payload.type || 'UNKNOWN'), payload, status: 'RECEIVED' } });
    return { accepted: true, eventId: event.id, note: 'Event is durably recorded; mapping and channel-specific reservation synchronization require an enabled provider adapter.' };
  }
}
function cryptoRandom() { return Math.random().toString(36).slice(2,14).toUpperCase(); }
