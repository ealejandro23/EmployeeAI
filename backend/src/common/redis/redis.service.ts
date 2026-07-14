import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private client: Redis;
  private readonly logger = new Logger(RedisService.name);

  constructor(private config: ConfigService) {}

  onModuleInit() {
    const host = this.config.get('REDIS_HOST');
    const port = this.config.get('REDIS_PORT', 6379);
    const password = this.config.get('REDIS_PASSWORD');
    const url = this.config.get('REDIS_URL');

    if (url) {
      this.client = new Redis(url, { retryDelayOnFailover: 100 });
    } else if (host) {
      this.client = new Redis({ host, port: Number(port), password, retryDelayOnFailover: 100 });
    } else {
      this.logger.warn('No Redis configured, using in-memory fallback');
    }
  }

  async onModuleDestroy() {
    if (this.client) await this.client.quit();
  }

  private getClient(): Redis {
    if (!this.client) throw new Error('Redis not configured');
    return this.client;
  }

  async get(key: string): Promise<string | null> {
    try { return await this.getClient().get(key); } catch { return null; }
  }

  async set(key: string, value: string, ...args: any[]) {
    try { return await this.getClient().set(key, value, ...args); } catch {}
  }

  async del(...keys: string[]) {
    try { return await this.getClient().del(...keys); } catch {}
  }

  async exists(key: string): Promise<boolean> {
    try { return (await this.getClient().exists(key)) === 1; } catch { return false; }
  }

  async incr(key: string): Promise<number> {
    try { return await this.getClient().incr(key); } catch { return 0; }
  }

  async expire(key: string, seconds: number) {
    try { return await this.getClient().expire(key, seconds); } catch {}
  }

  async hset(key: string, ...args: any[]) {
    try { return await this.getClient().hset(key, ...args); } catch {}
  }

  async hget(key: string, field: string): Promise<string | null> {
    try { return await this.getClient().hget(key, field); } catch { return null; }
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    try { return await this.getClient().hgetall(key); } catch { return {}; }
  }

  async lpush(key: string, ...values: string[]) {
    try { return await this.getClient().lpush(key, ...values); } catch {}
  }

  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    try { return await this.getClient().lrange(key, start, stop); } catch { return []; }
  }

  async ltrim(key: string, start: number, stop: number) {
    try { return await this.getClient().ltrim(key, start, stop); } catch {}
  }
}
