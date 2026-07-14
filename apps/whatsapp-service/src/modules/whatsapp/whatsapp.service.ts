import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import * as amqplib from 'amqplib';
import { PrismaService } from '../../common/database/prisma.service';

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);
  private readonly graphApiUrl = 'https://graph.facebook.com/v18.0';
  private rabbitConnection: amqplib.Connection | null = null;
  private rabbitChannel: amqplib.Channel | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  private async getRabbitChannel(): Promise<amqplib.Channel> {
    if (this.rabbitChannel) return this.rabbitChannel;
    const url = this.config.get<string>('RABBITMQ_URL', 'amqp://localhost:5672');
    this.rabbitConnection = await amqplib.connect(url);
    this.rabbitChannel = await this.rabbitConnection.createChannel();
    return this.rabbitChannel;
  }

  private async publishEvent(routingKey: string, data: Record<string, unknown>) {
    try {
      const channel = await this.getRabbitChannel();
      const exchange = 'whatsapp_events';
      await channel.assertExchange(exchange, 'topic', { durable: true });
      channel.publish(exchange, routingKey, Buffer.from(JSON.stringify(data)));
    } catch (error) {
      this.logger.error(`Failed to publish event to ${routingKey}`, error);
    }
  }

  async getAccessToken(tenantId: string): Promise<string> {
    const integration = await this.prisma.integration.findFirst({
      where: {
        tenantId,
        type: 'WHATSAPP',
        isActive: true,
      },
    });

    if (!integration) {
      throw new Error(`No active WhatsApp integration found for tenant ${tenantId}`);
    }

    return integration.config?.accessToken as string;
  }

  async getPhoneNumberId(tenantId: string): Promise<string> {
    const integration = await this.prisma.integration.findFirst({
      where: {
        tenantId,
        type: 'WHATSAPP',
        isActive: true,
      },
    });

    if (!integration) {
      throw new Error(`No active WhatsApp integration found for tenant ${tenantId}`);
    }

    return integration.config?.phoneNumberId as string;
  }

  async sendMessage(
    phoneNumber: string,
    templateName: string,
    parameters: Array<{ type: string; text: string }> | undefined,
    tenantId: string,
  ): Promise<{ messageId: string; status: string }> {
    const accessToken = await this.getAccessToken(tenantId);
    const phoneNumberId = await this.getPhoneNumberId(tenantId);

    const templateParams = parameters
      ? parameters.map((p) => ({ type: p.type, text: p.text }))
      : [];

    const payload = {
      messaging_product: 'whatsapp',
      to: phoneNumber,
      type: 'template',
      template: {
        name: templateName,
        language: { code: 'es' },
        components: templateParams.length > 0
          ? [{ type: 'body', parameters: templateParams }]
          : [],
      },
    };

    const response = await axios.post(
      `${this.graphApiUrl}/${phoneNumberId}/messages`,
      payload,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      },
    );

    const messageId = response.data.messages?.[0]?.id || 'unknown';

    await this.prisma.whatsappMessage.create({
      data: {
        tenantId,
        from: phoneNumberId,
        to: phoneNumber,
        direction: 'OUTBOUND',
        type: 'template',
        content: JSON.stringify(payload),
        whatsappMessageId: messageId,
        status: 'SENT',
        metadata: { templateName, parameters },
      },
    });

    await this.publishEvent('message.sent', {
      tenantId,
      messageId,
      to: phoneNumber,
      type: 'template',
      templateName,
      timestamp: new Date().toISOString(),
    });

    this.logger.log(`Template message sent to ${phoneNumber}: ${messageId}`);

    return { messageId, status: 'sent' };
  }

  async sendTextMessage(
    phoneNumber: string,
    text: string,
    tenantId: string,
  ): Promise<{ messageId: string; status: string }> {
    const accessToken = await this.getAccessToken(tenantId);
    const phoneNumberId = await this.getPhoneNumberId(tenantId);

    const payload = {
      messaging_product: 'whatsapp',
      to: phoneNumber,
      type: 'text',
      text: { body: text },
    };

    const response = await axios.post(
      `${this.graphApiUrl}/${phoneNumberId}/messages`,
      payload,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      },
    );

    const messageId = response.data.messages?.[0]?.id || 'unknown';

    await this.prisma.whatsappMessage.create({
      data: {
        tenantId,
        from: phoneNumberId,
        to: phoneNumber,
        direction: 'OUTBOUND',
        type: 'text',
        content: text,
        whatsappMessageId: messageId,
        status: 'SENT',
      },
    });

    await this.publishEvent('message.sent', {
      tenantId,
      messageId,
      to: phoneNumber,
      type: 'text',
      timestamp: new Date().toISOString(),
    });

    this.logger.log(`Text message sent to ${phoneNumber}: ${messageId}`);

    return { messageId, status: 'sent' };
  }

  async sendMediaMessage(
    phoneNumber: string,
    mediaType: string,
    mediaUrl: string,
    caption: string | undefined,
    tenantId: string,
  ): Promise<{ messageId: string; status: string }> {
    const accessToken = await this.getAccessToken(tenantId);
    const phoneNumberId = await this.getPhoneNumberId(tenantId);

    const mediaObject: Record<string, unknown> = { link: mediaUrl };
    if (caption) {
      mediaObject.caption = caption;
    }

    const payload = {
      messaging_product: 'whatsapp',
      to: phoneNumber,
      type: mediaType,
      [mediaType]: mediaObject,
    };

    const response = await axios.post(
      `${this.graphApiUrl}/${phoneNumberId}/messages`,
      payload,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      },
    );

    const messageId = response.data.messages?.[0]?.id || 'unknown';

    await this.prisma.whatsappMessage.create({
      data: {
        tenantId,
        from: phoneNumberId,
        to: phoneNumber,
        direction: 'OUTBOUND',
        type: mediaType,
        content: caption || mediaUrl,
        whatsappMessageId: messageId,
        status: 'SENT',
        metadata: { mediaUrl, caption },
      },
    });

    await this.publishEvent('message.sent', {
      tenantId,
      messageId,
      to: phoneNumber,
      type: mediaType,
      timestamp: new Date().toISOString(),
    });

    this.logger.log(`Media message sent to ${phoneNumber}: ${messageId}`);

    return { messageId, status: 'sent' };
  }

  async getMediaUrl(mediaId: string, tenantId: string): Promise<{ url: string; mimeType: string }> {
    const accessToken = await this.getAccessToken(tenantId);

    const response = await axios.get(`${this.graphApiUrl}/${mediaId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    return {
      url: response.data.url,
      mimeType: response.data.mime_type,
    };
  }

  async processIncomingMessage(data: {
    from: string;
    id: string;
    timestamp: string;
    type: string;
    text?: { body: string };
    image?: { id: string; mime_type: string };
    audio?: { id: string; mime_type: string };
    document?: { id: string; mime_type: string; filename: string };
    context?: { id: string };
    waId?: string;
    phoneNumberId?: string;
  }): Promise<void> {
    this.logger.log(`Incoming message from ${data.from}: ${data.type}`);

    let content = '';

    switch (data.type) {
      case 'text':
        content = data.text?.body || '';
        break;
      case 'image':
        content = `[Image: ${data.image?.id}]`;
        break;
      case 'audio':
        content = `[Audio: ${data.audio?.id}]`;
        break;
      case 'document':
        content = `[Document: ${data.document?.filename}]`;
        break;
      default:
        content = `[${data.type}]`;
    }

    const tenant = await this.prisma.integration.findFirst({
      where: {
        type: 'WHATSAPP',
        isActive: true,
        config: { path: ['phoneNumberId'], equals: data.phoneNumberId },
      },
    });

    const tenantId = tenant?.tenantId || 'unknown';

    const savedMessage = await this.prisma.whatsappMessage.create({
      data: {
        tenantId,
        from: data.from,
        to: data.phoneNumberId || '',
        direction: 'INBOUND',
        type: data.type,
        content,
        whatsappMessageId: data.id,
        status: 'RECEIVED',
        metadata: {
          timestamp: data.timestamp,
          context: data.context,
          raw: data,
        },
      },
    });

    await this.publishEvent('message.received', {
      tenantId,
      messageId: savedMessage.id,
      whatsappMessageId: data.id,
      from: data.from,
      type: data.type,
      content,
      timestamp: new Date().toISOString(),
    });
  }
}
