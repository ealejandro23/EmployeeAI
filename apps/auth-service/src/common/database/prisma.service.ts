import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  async cleanDatabase() {
    if (process.env.NODE_ENV === 'production') return;
    // Clean in reverse order of foreign keys
    await this.$transaction([
      this.auditLog.deleteMany(),
      this.refreshToken.deleteMany(),
      this.userSession.deleteMany(),
      this.invitation.deleteMany(),
      this.user.deleteMany(),
      this.tenant.deleteMany(),
    ]);
  }
}
