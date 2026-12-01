import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    // The API must never start in a misleading offline mode. Fail startup so
    // orchestration can keep the instance out of service until PostgreSQL is ready.
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}