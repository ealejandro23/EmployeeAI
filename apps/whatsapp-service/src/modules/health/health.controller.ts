import { Controller, Get } from '@nestjs/common';
import { Public } from '../../../../libs/shared/src';

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  check() {
    return {
      status: 'ok',
      service: 'whatsapp-service',
      timestamp: new Date().toISOString(),
    };
  }
}
