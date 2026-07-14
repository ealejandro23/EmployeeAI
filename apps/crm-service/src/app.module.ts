import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CrmModule } from './modules/crm/crm.module';
import { PrismaModule } from './common/database/prisma.module';
import { HealthModule } from './modules/health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    CrmModule,
    HealthModule,
  ],
})
export class AppModule {}
