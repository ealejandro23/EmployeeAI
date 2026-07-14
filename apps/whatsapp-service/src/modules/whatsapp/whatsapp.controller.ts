import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../../libs/shared/src';
import { WhatsAppService } from './whatsapp.service';
import { SendWhatsAppDto, SendTextDto, SendMediaDto } from './dto';

@ApiTags('WhatsApp')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('whatsapp')
export class WhatsAppController {
  constructor(private readonly whatsappService: WhatsAppService) {}

  @Post('send')
  @ApiOperation({ summary: 'Send a WhatsApp template message' })
  async send(@Body() dto: SendWhatsAppDto) {
    return this.whatsappService.sendMessage(
      dto.to,
      dto.templateName,
      dto.parameters,
      dto.tenantId,
    );
  }

  @Post('send-template')
  @ApiOperation({ summary: 'Send a WhatsApp template message' })
  async sendTemplate(@Body() dto: SendWhatsAppDto) {
    return this.whatsappService.sendMessage(
      dto.to,
      dto.templateName,
      dto.parameters,
      dto.tenantId,
    );
  }

  @Post('send-media')
  @ApiOperation({ summary: 'Send a WhatsApp media message' })
  async sendMedia(@Body() dto: SendMediaDto) {
    return this.whatsappService.sendMediaMessage(
      dto.to,
      dto.type,
      dto.url,
      dto.caption,
      dto.tenantId,
    );
  }
}
