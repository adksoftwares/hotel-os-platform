import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { WebsocketGateway } from '../realtime/websocket/realtime/websocket.gateway.js';
import { KOTStatus } from '@prisma/client';

@Injectable()
export class KitchenService {
  constructor(
    private prisma: PrismaService,
    private wsGateway: WebsocketGateway
  ) {}

  async getKots(propertyId: string) {
    return this.prisma.kOT.findMany({
      where: {
        order: { propertyId },
        status: { not: 'SERVED' }
      },
      include: { items: true },
      orderBy: { createdAt: 'desc' }
    });
  }

  async updateKotStatus(propertyId: string, kotId: string, status: KOTStatus, userId: string) {
    const transitions: Record<KOTStatus, KOTStatus[]> = {
      PENDING: ['PREPARING', 'CANCELLED'],
      PREPARING: ['READY', 'CANCELLED'],
      READY: ['SERVED'],
      SERVED: [],
      CANCELLED: [],
    };

    const updatedKot = await this.prisma.$transaction(async tx => {
      const kot = await tx.kOT.findFirst({
        where: { id: kotId, order: { propertyId } },
      });
      if (!kot) throw new NotFoundException('KOT not found');
      if (!transitions[kot.status].includes(status)) {
        throw new ConflictException(`Invalid kitchen transition: ${kot.status} → ${status}`);
      }
      const update = await tx.kOT.updateMany({
        where: { id: kotId, status: kot.status, order: { propertyId } },
        data: { status },
      });
      if (update.count !== 1) throw new ConflictException('Kitchen ticket changed; refresh and try again');

      await tx.auditLog.create({
        data: {
          propertyId, userId, action: 'UPDATE_KOT_STATUS',
          entity: 'KOT', entityId: kotId,
          before: { status: kot.status }, after: { status },
          reason: 'Kitchen staff updated status', timestamp: new Date(),
        },
      });
      return tx.kOT.findUnique({ where: { id: kotId } });
    }, { isolationLevel: 'Serializable' });

    this.wsGateway.broadcastToProperty(propertyId, 'KOT_UPDATED', {
      kotId: updatedKot!.id, status: updatedKot!.status, timestamp: new Date(),
    });
    return updatedKot;
  }
}
