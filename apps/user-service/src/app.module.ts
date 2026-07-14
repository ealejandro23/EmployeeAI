import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { UserModule } from './modules/user/user.module';
import { InvitationModule } from './modules/invitation/invitation.module';
import { PrismaModule } from './common/database/prisma.module';
import { HealthModule } from './modules/health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    UserModule,
    InvitationModule,
    HealthModule,
  ],
})
export class AppModule {}
