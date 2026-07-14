import { Injectable, HttpException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosRequestConfig } from 'axios';
import Redis from 'ioredis';

@Injectable()
export class ProxyService {
  private readonly logger = new Logger(ProxyService.name);
  private redis: Redis;
  private serviceUrls: Record<string, string>;

  constructor(private config: ConfigService) {
    this.redis = new Redis({
      host: config.get('REDIS_HOST', 'localhost'),
      port: config.get('REDIS_PORT', 6379),
      password: config.get('REDIS_PASSWORD'),
    });

    this.serviceUrls = {
      auth: config.get('AUTH_SERVICE_URL', 'http://localhost:3001'),
      users: config.get('USER_SERVICE_URL', 'http://localhost:3002'),
      tenants: config.get('TENANT_SERVICE_URL', 'http://localhost:3003'),
      whatsapp: config.get('WHATSAPP_SERVICE_URL', 'http://localhost:3004'),
      chat: config.get('CHAT_SERVICE_URL', 'http://localhost:3005'),
      calendar: config.get('CALENDAR_SERVICE_URL', 'http://localhost:3006'),
      crm: config.get('CRM_SERVICE_URL', 'http://localhost:3007'),
      knowledge: config.get('KNOWLEDGE_SERVICE_URL', 'http://localhost:3008'),
      analytics: config.get('ANALYTICS_SERVICE_URL', 'http://localhost:3009'),
      notifications: config.get('NOTIFICATION_SERVICE_URL', 'http://localhost:3010'),
      payment: config.get('PAYMENT_SERVICE_URL', 'http://localhost:3011'),
    };
  }

  private getRateLimitKey(service: string, tenantId?: string): string {
    return `ratelimit:${service}:${tenantId || 'global'}`;
  }

  async proxyRequest(
    service: string,
    method: string,
    path: string,
    body?: any,
    headers?: Record<string, string>,
    tenantId?: string,
  ): Promise<any> {
    const baseUrl = this.serviceUrls[service];
    if (!baseUrl) {
      throw new HttpException(`Unknown service: ${service}`, 404);
    }

    const rateLimitKey = this.getRateLimitKey(service, tenantId);
    const currentCount = await this.redis.incr(rateLimitKey);
    if (currentCount === 1) {
      await this.redis.expire(rateLimitKey, 60);
    }
    if (currentCount > 200) {
      throw new HttpException('Rate limit exceeded', 429);
    }

    const url = `${baseUrl}/api/v1${path}`;

    const axiosConfig: AxiosRequestConfig = {
      method: method as any,
      url,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      timeout: 30000,
    };

    if (body && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
      axiosConfig.data = body;
    }

    try {
      const response = await axios(axiosConfig);
      return response.data;
    } catch (error) {
      if (error.response) {
        throw new HttpException(
          error.response.data || { message: error.message },
          error.response.status,
        );
      }
      this.logger.error(`Proxy error for ${service}`, error.message);
      throw new HttpException('Service unavailable', 503);
    }
  }

  getServiceUrls(): Record<string, string> {
    return { ...this.serviceUrls };
  }
}
