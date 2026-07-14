import { Injectable } from '@nestjs/common';
import { HealthCheckService, HealthCheck, HealthCheckResult, HealthIndicatorResult } from '@nestjs/terminus';
import { PrismaService } from '../../common/database/prisma.service';

@Injectable()
export class HealthIndicator {
  constructor(private readonly prisma: PrismaService) {}

  async isHealthy('database'): Promise<HealthIndicatorResult> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { database: { status: 'up' } };
    } catch (error) {
      return { database: { status: 'down', message: error.message } };
    }
  }
}

@Injectable()
export class CustomHealthService {
  constructor(
    private health: HealthCheckService,
    private prisma: PrismaService,
  ) {}

  @HealthCheck()
  check() {
    return this.health.check([() => this.ping()]);
  }

  private async ping(): Promise<HealthIndicatorResult> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { prisma: { status: 'up' } };
    } catch (error) {
      return { prisma: { status: 'down', message: error.message } };
    }
  }
}
