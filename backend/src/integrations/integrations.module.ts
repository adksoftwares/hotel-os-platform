import { Module } from '@nestjs/common';
import { OtaController } from './ota.controller.js';
import { IotController } from './iot.controller.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { IntegrationController } from './integration.controller.js';
import { IntegrationService } from './integration.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [OtaController, IotController, IntegrationController],
  providers: [IntegrationService],
})
export class IntegrationsModule {}
