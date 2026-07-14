import { Controller, All, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { ProxyService } from './proxy.service';
import { JwtAuthGuard } from '../../../../libs/shared/src';

@Controller()
export class ProxyController {
  constructor(private proxyService: ProxyService) {}

  @All('auth/*')
  async proxyAuth(@Req() req: Request, @Res() res: Response) {
    const result = await this.proxyService.proxyRequest(
      'auth',
      req.method,
      req.path.replace('/auth', ''),
      req.body,
      this.extractHeaders(req),
    );
    res.json(result);
  }

  @All('tenants/*')
  @UseGuards(JwtAuthGuard)
  async proxyTenants(@Req() req: Request, @Res() res: Response) {
    const tenantId = req.user?.tenantId;
    const result = await this.proxyService.proxyRequest(
      'tenants',
      req.method,
      req.path.replace('/tenants', ''),
      req.body,
      this.extractHeaders(req),
      tenantId,
    );
    res.json(result);
  }

  @All('users/*')
  @UseGuards(JwtAuthGuard)
  async proxyUsers(@Req() req: Request, @Res() res: Response) {
    const tenantId = req.user?.tenantId;
    const result = await this.proxyService.proxyRequest(
      'users',
      req.method,
      req.path.replace('/users', ''),
      req.body,
      this.extractHeaders(req),
      tenantId,
    );
    res.json(result);
  }

  @All('whatsapp/*')
  async proxyWhatsApp(@Req() req: Request, @Res() res: Response) {
    const result = await this.proxyService.proxyRequest(
      'whatsapp',
      req.method,
      req.path.replace('/whatsapp', ''),
      req.body,
      this.extractHeaders(req),
    );
    res.json(result);
  }

  @All('chat/*')
  @UseGuards(JwtAuthGuard)
  async proxyChat(@Req() req: Request, @Res() res: Response) {
    const tenantId = req.user?.tenantId;
    const result = await this.proxyService.proxyRequest(
      'chat',
      req.method,
      req.path.replace('/chat', ''),
      req.body,
      this.extractHeaders(req),
      tenantId,
    );
    res.json(result);
  }

  @All('calendar/*')
  @UseGuards(JwtAuthGuard)
  async proxyCalendar(@Req() req: Request, @Res() res: Response) {
    const tenantId = req.user?.tenantId;
    const result = await this.proxyService.proxyRequest(
      'calendar',
      req.method,
      req.path.replace('/calendar', ''),
      req.body,
      this.extractHeaders(req),
      tenantId,
    );
    res.json(result);
  }

  @All('customers/*')
  @UseGuards(JwtAuthGuard)
  async proxyCRM(@Req() req: Request, @Res() res: Response) {
    const tenantId = req.user?.tenantId;
    const result = await this.proxyService.proxyRequest(
      'crm',
      req.method,
      req.path.replace('/customers', ''),
      req.body,
      this.extractHeaders(req),
      tenantId,
    );
    res.json(result);
  }

  @All('knowledge/*')
  @UseGuards(JwtAuthGuard)
  async proxyKnowledge(@Req() req: Request, @Res() res: Response) {
    const tenantId = req.user?.tenantId;
    const result = await this.proxyService.proxyRequest(
      'knowledge',
      req.method,
      req.path.replace('/knowledge', ''),
      req.body,
      this.extractHeaders(req),
      tenantId,
    );
    res.json(result);
  }

  @All('analytics/*')
  @UseGuards(JwtAuthGuard)
  async proxyAnalytics(@Req() req: Request, @Res() res: Response) {
    const tenantId = req.user?.tenantId;
    const result = await this.proxyService.proxyRequest(
      'analytics',
      req.method,
      req.path.replace('/analytics', ''),
      req.body,
      this.extractHeaders(req),
      tenantId,
    );
    res.json(result);
  }

  @All('notifications/*')
  @UseGuards(JwtAuthGuard)
  async proxyNotifications(@Req() req: Request, @Res() res: Response) {
    const tenantId = req.user?.tenantId;
    const result = await this.proxyService.proxyRequest(
      'notifications',
      req.method,
      req.path.replace('/notifications', ''),
      req.body,
      this.extractHeaders(req),
      tenantId,
    );
    res.json(result);
  }

  @All('payment/*')
  @UseGuards(JwtAuthGuard)
  async proxyPayment(@Req() req: Request, @Res() res: Response) {
    const tenantId = req.user?.tenantId;
    const result = await this.proxyService.proxyRequest(
      'payment',
      req.method,
      req.path.replace('/payment', ''),
      req.body,
      this.extractHeaders(req),
      tenantId,
    );
    res.json(result);
  }

  private extractHeaders(req: Request): Record<string, string> {
    return {
      authorization: req.headers.authorization || '',
      'x-request-id': (req.headers['x-request-id'] as string) || '',
    };
  }
}
