import { Controller, Get } from '@nestjs/common';
import { ProxyService } from '../proxy/proxy.service';

@Controller('health')
export class HealthController {
  constructor(private proxyService: ProxyService) {}

  @Get()
  async check() {
    return {
      status: 'ok',
      service: 'api-gateway',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  }

  @Get('services')
  async checkServices() {
    const urls = this.proxyService.getServiceUrls();
    return {
      status: 'ok',
      services: Object.entries(urls).map(([name, url]) => ({
        name,
        url,
      })),
    };
  }
}
