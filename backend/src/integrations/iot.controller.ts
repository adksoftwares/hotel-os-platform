import { Controller, Post, NotImplementedException } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';

@Controller('iot/keycard')
export class IotController {
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Post('encode')
  encodeKeycard(): never {
    // Base64 is encoding, not encryption or a provider-issued access credential.
    // Fail closed until a real keycard vendor adapter is configured.
    throw new NotImplementedException(
      'Keycard encoding is unavailable until a supported provider is configured. No key was issued.'
    );
  }
}
