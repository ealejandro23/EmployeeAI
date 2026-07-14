import { Controller, Post, Body, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { WhatsAppService } from './whatsapp.service';
import { SendTextDto, SendTemplateDto, SendMediaDto } from './dto';

@ApiTags('WhatsApp')
@ApiBearerAuth()
@Controller('whatsapp')
export class WhatsAppController {
  constructor(private readonly whatsappService: WhatsAppService) {}

  @Post('send')
  @ApiOperation({ summary: 'Send a text message via WhatsApp' })
  async sendText(@Body() data: SendTextDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.whatsappService.sendTextMessage(tenantId, data.to, data.text);
  }

  @Post('send-template')
  @ApiOperation({ summary: 'Send a template message via WhatsApp' })
  async sendTemplate(@Body() data: SendTemplateDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.whatsappService.sendTemplateMessage(
      tenantId,
      data.to,
      data.templateName,
      {
        languageCode: data.languageCode,
        components: data.components,
      },
    );
  }

  @Post('send-media')
  @ApiOperation({ summary: 'Send a media message via WhatsApp' })
  async sendMedia(@Body() data: SendMediaDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.whatsappService.sendMediaMessage(
      tenantId,
      data.to,
      data.type,
      data.url,
      data.caption,
    );
  }
}
