import { Controller, Get, Post, Req, Query, Body, Logger } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { WhatsAppService } from './whatsapp.service';
import { Request } from 'express';

@ApiTags('WhatsApp Webhook')
@Controller('webhook/whatsapp')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(private whatsappService: WhatsAppService) {}

  @Get()
  verify(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ) {
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
    if (mode === 'subscribe' && token === verifyToken) {
      return challenge;
    }
    throw new Error('Verification failed');
  }

  @Post()
  async handleWebhook(@Req() req: Request) {
    const body = req.body;
    if (body.object === 'whatsapp_business_account') {
      const entry = body.entry?.[0];
      const changes = entry?.changes?.[0];
      if (changes?.field === 'messages' && changes.value.messages) {
        for (const message of changes.value.messages) {
          try {
            await this.whatsappService.processIncomingMessage({
              from: message.from,
              id: message.id,
              timestamp: message.timestamp,
              type: message.type,
              text: message.text,
              image: message.image,
              audio: message.audio,
              context: message.context,
              phoneNumberId: changes.value.metadata?.phone_number_id,
            });
          } catch (error) {
            this.logger.error(`Failed to process WhatsApp message: ${error.message}`);
          }
        }
      }
    }
    return { status: 'ok' };
  }
}
