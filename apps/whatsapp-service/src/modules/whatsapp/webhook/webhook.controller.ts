import { Controller, Get, Post, Req, Query, Body } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Public } from '../../../../libs/shared/src';
import { WhatsAppService } from '../whatsapp.service';
import { Request } from 'express';

@ApiTags('WhatsApp Webhook')
@Controller('webhook/whatsapp')
export class WebhookController {
  constructor(private whatsappService: WhatsAppService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Webhook verification' })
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
  @Public()
  @ApiOperation({ summary: 'Webhook incoming messages' })
  async handleWebhook(@Req() req: Request) {
    const body = req.body;

    if (body.object === 'whatsapp_business_account') {
      const entry = body.entry?.[0];
      const changes = entry?.changes?.[0];

      if (changes?.field === 'messages') {
        const value = changes.value;

        if (value.messages) {
          for (const message of value.messages) {
            await this.whatsappService.processIncomingMessage({
              from: message.from,
              id: message.id,
              timestamp: message.timestamp,
              type: message.type,
              text: message.text,
              image: message.image,
              audio: message.audio,
              document: message.document,
              context: message.context,
              waId: value.metadata?.display_phone_number,
              phoneNumberId: value.metadata?.phone_number_id,
            });
          }
        }

        if (value.statuses) {
          for (const status of value.statuses) {
            // Handle status updates (sent, delivered, read)
          }
        }
      }
    }

    return { status: 'ok' };
  }
}
