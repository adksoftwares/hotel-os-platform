import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { CashierController } from './cashier.controller.js';
import { CashierService } from './cashier.service.js';
@Module({ imports: [PrismaModule], controllers: [CashierController], providers: [CashierService] })
export class CashierModule {}