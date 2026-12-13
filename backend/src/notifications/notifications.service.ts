import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: any) {
    if (!user?.propertyId) return [];
    const rows = await this.prisma.notification.findMany({
      where: { propertyId: user.propertyId, AND: [ { OR: [{ recipientId: user.id }, { recipientId: null }] }, { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } ] },
      orderBy: [{ isRead: 'asc' }, { createdAt: 'desc' }],
      take: 50,
    });
    return rows.map(row => ({
      id: row.id,
      title: row.title,
      description: row.message,
      type: ['CRITICAL','URGENT','HIGH'].includes(row.priority) ? 'urgent' : row.type.toUpperCase().includes('SUCCESS') ? 'success' : 'info',
      read: row.isRead,
      createdAt: row.createdAt,
      link: row.relatedResource || undefined,
    }));
  }

  async markRead(user: any, id: string) {
    const result = await this.prisma.notification.updateMany({
      where: { id, propertyId: user.propertyId, OR: [{ recipientId: user.id }, { recipientId: null }] },
      data: { isRead: true },
    });
    if (!result.count) throw new NotFoundException('Notification not found');
    return { success: true };
  }

  async markAllRead(user: any) {
    if (!user?.propertyId) return { updated: 0 };
    const result = await this.prisma.notification.updateMany({
      where: { propertyId: user.propertyId, OR: [{ recipientId: user.id }, { recipientId: null }], isRead: false },
      data: { isRead: true },
    });
    return { updated: result.count };
  }
}
