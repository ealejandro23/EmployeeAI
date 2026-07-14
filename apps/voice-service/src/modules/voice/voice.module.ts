import { Module } from '@nestjs/common';
import { VoiceController } from './voice.controller';
import { VoiceService } from './voice.service';
import { TwilioWebhookController } from './webhook/twilio-webhook.controller';

@Module({
  controllers: [VoiceController, TwilioWebhookController],
  providers: [VoiceService],
  exports: [VoiceService],
})
export class VoiceModule {}
