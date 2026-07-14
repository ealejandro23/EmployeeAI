import { Module } from '@nestjs/common';
import { WhatsAppController } from './whatsapp.controller';
import { WebhookController } from './webhook.controller';
import { WhatsAppService } from './whatsapp.service';

@Module({
  controllers: [WhatsAppController, WebhookController],
  providers: [WhatsAppService],
  exports: [WhatsAppService],
})
export class WhatsAppModule {}
