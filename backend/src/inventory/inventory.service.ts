import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import * as crypto from 'crypto';

type ReceiptItemInput = { inventoryItemId: string; quantity: number; unitCost: number };

@Injectable()
export class InventoryService {
  constructor(private prisma: PrismaService) {}

  async receiveGoods(propertyId: string, locationId: string, items: ReceiptItemInput[]) {
    if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
      throw new BadRequestException('A goods receipt must contain between 1 and 100 items');
    }
    if (items.some(item => !item.inventoryItemId || !Number.isFinite(item.quantity) || item.quantity <= 0 ||
      !Number.isFinite(item.unitCost) || item.unitCost < 0)) {
      throw new BadRequestException('Receipt quantities must be positive and unit costs cannot be negative');
    }
    if (new Set(items.map(item => item.inventoryItemId)).size !== items.length) {
      throw new BadRequestException('Each inventory item may appear only once per receipt');
    }

    return this.prisma.$transaction(async tx => {
      const location = await tx.inventoryLocation.findFirst({ where: { id: locationId, propertyId } });
      if (!location) throw new NotFoundException('Inventory location not found for this property');
      const itemCount = await tx.inventoryItem.count({
        where: { propertyId, id: { in: items.map(item => item.inventoryItemId) } },
      });
      if (itemCount !== items.length) throw new NotFoundException('One or more inventory items do not belong to this property');

      const receipt = await tx.goodsReceipt.create({
        data: {
          propertyId,
          receiptNumber: `GRN-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
          items: { create: items.map(item => ({
            inventoryItemId: item.inventoryItemId,
            locationId,
            quantity: item.quantity,
            unitCost: item.unitCost,
          })) },
        },
      });

      for (const item of items) {
        await tx.stockMovement.create({
          data: {
            propertyId, locationId, inventoryItemId: item.inventoryItemId,
            movementType: 'PURCHASE_RECEIPT', quantity: item.quantity,
            referenceType: 'GOODS_RECEIPT', referenceId: receipt.id,
          },
        });
        await tx.stockBalance.upsert({
          where: { locationId_inventoryItemId: { locationId, inventoryItemId: item.inventoryItemId }, propertyId },
          update: { quantity: { increment: item.quantity } },
          create: { propertyId, locationId, inventoryItemId: item.inventoryItemId, quantity: item.quantity },
        });
      }
      return receipt;
    }, { isolationLevel: 'Serializable' });
  }

  async recordStocktake(
    propertyId: string,
    locationId: string,
    inventoryItemId: string,
    actualQuantity: number,
    reason: string,
    userId: string,
  ) {
    if (!Number.isFinite(actualQuantity) || actualQuantity < 0) {
      throw new BadRequestException('Actual stock quantity must be a non-negative number');
    }
    if (!reason?.trim() || reason.trim().length > 500) {
      throw new BadRequestException('A stocktake reason of up to 500 characters is required');
    }

    return this.prisma.$transaction(async tx => {
      const [location, item] = await Promise.all([
        tx.inventoryLocation.findFirst({ where: { id: locationId, propertyId } }),
        tx.inventoryItem.findFirst({ where: { id: inventoryItemId, propertyId } }),
      ]);
      if (!location || !item) throw new NotFoundException('Inventory item or location not found for this property');

      const currentStock = await tx.stockBalance.findUnique({
        where: { locationId_inventoryItemId: { locationId, inventoryItemId }, propertyId },
      });
      const currentQty = currentStock ? Number(currentStock.quantity) : 0;
      const variance = actualQuantity - currentQty;

      if (variance !== 0) {
        await tx.stockMovement.create({
          data: {
            propertyId, locationId, inventoryItemId,
            movementType: 'ADJUSTMENT', quantity: variance,
            referenceType: 'STOCKTAKE', referenceId: `STOCKTAKE:${userId}`,
          },
        });
        await tx.stockBalance.upsert({
          where: { locationId_inventoryItemId: { locationId, inventoryItemId }, propertyId },
          update: { quantity: actualQuantity },
          create: { propertyId, locationId, inventoryItemId, quantity: actualQuantity },
        });
      }

      await tx.auditLog.create({
        data: {
          propertyId, userId, action: 'RECORD_STOCKTAKE',
          entity: 'InventoryItem', entityId: inventoryItemId,
          before: { quantity: currentQty }, after: { quantity: actualQuantity, variance },
          reason: reason.trim(), timestamp: new Date(),
        },
      });
      return { inventoryItemId, actualQuantity, variance };
    }, { isolationLevel: 'Serializable' });
  }
}