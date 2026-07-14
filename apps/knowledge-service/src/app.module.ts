import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { PrismaModule } from './common/database/prisma.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
import { HealthModule } from './modules/health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    MulterModule.register({
      storage: undefined,
      limits: {
        fileSize: 50 * 1024 * 1024,
      },
    }),
    PrismaModule,
    KnowledgeModule,
    HealthModule,
  ],
})
export class AppModule {}
