import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { ConfigService } from '@nestjs/config';
import { CreateAIAgentDto } from '../ai-agent/dto';
import axios, { AxiosInstance } from 'axios';
import * as crypto from 'crypto';

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);
  private readonly graphApiVersion: string;
  private readonly baseUrl = 'https://graph.facebook.com';

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private config: ConfigService,
  ) {
    this.graphApiVersion = this.config.get('WHATSAPP_API_VERSION', 'v19.0');
  }

  async sendTextMessage(tenantId: string, to: string, text: string) {
    const accessToken = await this.getAccessToken(tenantId);
    const phoneNumberId = await this.getPhoneNumberId(tenantId);

    const client = this.createClient(accessToken);
    const response = await client.post(`/${this.graphApiVersion}/${phoneNumberId}/messages`, {
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text },
    });

    this.logger.log(`Text message sent to ${to} for tenant ${tenantId}`);
    return response.data;
  }

  async sendTemplateMessage(
    tenantId: string,
    to: string,
    templateName: string,
    params?: any,
  ) {
    const accessToken = await this.getAccessToken(tenantId);
    const phoneNumberId = await this.getPhoneNumberId(tenantId);

    const template: any = {
      name: templateName,
      language: { code: params?.languageCode || 'en' },
    };

    if (params?.components && params.components.length > 0) {
      template.components = params.components;
    }

    const client = this.createClient(accessToken);
    const response = await client.post(`/${this.graphApiVersion}/${phoneNumberId}/messages`, {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template,
    });

    this.logger.log(`Template message sent to ${to} for tenant ${tenantId}`);
    return response.data;
  }

  async sendMediaMessage(
    tenantId: string,
    to: string,
    type: string,
    url: string,
    caption?: string,
  ) {
    const accessToken = await this.getAccessToken(tenantId);
    const phoneNumberId = await this.getPhoneNumberId(tenantId);

    const mediaObject: any = { link: url };
    if (caption && (type === 'image' || type === 'video')) {
      mediaObject.caption = caption;
    }

    const client = this.createClient(accessToken);
    const response = await client.post(`/${this.graphApiVersion}/${phoneNumberId}/messages`, {
      messaging_product: 'whatsapp',
      to,
      type,
      [type]: mediaObject,
    });

    this.logger.log(`Media message (${type}) sent to ${to} for tenant ${tenantId}`);
    return response.data;
  }

  async processIncomingMessage(data: {
    from: string;
    id: string;
    timestamp: string;
    type: string;
    text?: { body: string };
    image?: any;
    audio?: any;
    context?: any;
    phoneNumberId?: string;
  }) {
    const { from, id, timestamp, type, text, image, audio, phoneNumberId } = data;

    const tenant = await this.findTenantByPhoneNumber(phoneNumberId);
    if (!tenant) {
      this.logger.warn(`No tenant found for phone number ID: ${phoneNumberId}`);
      return;
    }

    const customer = await this.findOrCreateCustomer(tenant.id, from);
    const conversation = await this.findOrCreateConversation(
      tenant.id,
      customer.id,
      from,
    );

    let messageContent = '';
    switch (type) {
      case 'text':
        messageContent = text?.body || '';
        break;
      case 'image':
        messageContent = '[Image received]';
        break;
      case 'audio':
        messageContent = '[Audio received]';
        break;
      default:
        messageContent = `[${type} message received]`;
    }

    if (!messageContent) return;

    await this.prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderId: customer.id,
        senderType: 'customer',
        content: messageContent,
        channel: 'whatsapp',
        externalId: id,
        metadata: JSON.parse(JSON.stringify({ type, timestamp })),
      },
    });

    try {
      const agentConfig = await this.getAgentForConversation(tenant.id, conversation.id);
      if (agentConfig) {
        const aiResponse = await this.callAIAgent(tenant.id, agentConfig.id, conversation.id, messageContent, customer.id);
        if (aiResponse?.response) {
          await this.sendTextMessage(tenant.id, from, aiResponse.response);

          await this.prisma.message.create({
            data: {
              conversationId: conversation.id,
              senderId: agentConfig.id,
              senderType: 'agent',
              content: aiResponse.response,
              channel: 'whatsapp',
              metadata: JSON.parse(JSON.stringify({ intent: aiResponse.intent, handoff: aiResponse.handoff })),
            },
          });

          if (aiResponse.handoff) {
            await this.handleHandoff(tenant.id, conversation.id);
          }
        }
      }
    } catch (error) {
      this.logger.error(`Failed to process with AI agent: ${error.message}`);
      await this.sendTextMessage(
        tenant.id,
        from,
        'Thank you for your message. Our team will get back to you shortly.',
      );
    }
  }

  async getAccessToken(tenantId: string): Promise<string> {
    const cacheKey = `whatsapp:access_token:${tenantId}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return cached;

    const integration = await this.prisma.integration.findFirst({
      where: {
        tenantId,
        provider: 'whatsapp',
        isActive: true,
      },
    });

    if (!integration || !integration.accessToken) {
      throw new BadRequestException(`No WhatsApp integration found for tenant ${tenantId}`);
    }

    await this.redis.set(cacheKey, integration.accessToken, 'EX', 3600);
    return integration.accessToken;
  }

  verifyWebhookSignature(
    body: string,
    signature: string,
  ): boolean {
    const appSecret = this.config.get('WHATSAPP_APP_SECRET');
    if (!appSecret) {
      this.logger.warn('WHATSAPP_APP_SECRET not configured, skipping signature verification');
      return true;
    }

    const expectedSignature = crypto
      .createHmac('sha256', appSecret)
      .update(body)
      .digest('hex');

    return signature === `sha256=${expectedSignature}`;
  }

  private createClient(accessToken: string): AxiosInstance {
    return axios.create({
      baseURL: this.baseUrl,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });
  }

  private async getPhoneNumberId(tenantId: string): Promise<string> {
    const integration = await this.prisma.integration.findFirst({
      where: {
        tenantId,
        provider: 'whatsapp',
        isActive: true,
      },
    });

    if (!integration?.config) {
      throw new BadRequestException(`No phone number ID found for tenant ${tenantId}`);
    }

    const config = integration.config as any;
    return config.phoneNumberId;
  }

  private async findTenantByPhoneNumber(phoneNumberId?: string): Promise<any> {
    if (!phoneNumberId) return null;

    const integration = await this.prisma.integration.findFirst({
      where: {
        provider: 'whatsapp',
        isActive: true,
        config: { path: ['phoneNumberId'], equals: phoneNumberId },
      },
    });

    return integration ? this.prisma.tenant.findUnique({ where: { id: integration.tenantId } }) : null;
  }

  private async findOrCreateCustomer(tenantId: string, phone: string): Promise<any> {
    const existing = await this.prisma.customer.findFirst({
      where: {
        tenantId,
        phone,
      },
    });

    if (existing) return existing;

    return this.prisma.customer.create({
      data: {
        tenantId,
        phone,
        name: `Customer ${phone}`,
        source: 'whatsapp',
      },
    });
  }

  private async findOrCreateConversation(
    tenantId: string,
    customerId: string,
    phone: string,
  ): Promise<any> {
    const existing = await this.prisma.conversation.findFirst({
      where: {
        tenantId,
        customerId,
        channel: 'whatsapp',
        status: 'open',
      },
    });

    if (existing) return existing;

    return this.prisma.conversation.create({
      data: {
        tenantId,
        customerId,
        channel: 'whatsapp',
        status: 'open',
        externalId: phone,
      },
    });
  }

  private async getAgentForConversation(tenantId: string, conversationId: string): Promise<any> {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { agent: true },
    });
    return conversation?.agent || null;
  }

  private async callAIAgent(
    tenantId: string,
    agentId: string,
    conversationId: string,
    message: string,
    customerId: string,
  ): Promise<any> {
    const backendUrl = this.config.get('BACKEND_URL', 'http://localhost:3000');
    const response = await axios.post(`${backendUrl}/ai-agents/process`, {
      tenantId,
      agentId,
      conversationId,
      message,
      customerId,
      channel: 'whatsapp',
    });
    return response.data;
  }

  private async handleHandoff(tenantId: string, conversationId: string): Promise<void> {
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { status: 'pending' },
    });

    await this.prisma.notification.create({
      data: {
        tenantId,
        type: 'handoff',
        title: 'Conversation requires human attention',
        message: `Conversation ${conversationId} has been flagged for handoff.`,
        metadata: JSON.parse(JSON.stringify({ conversationId })),
      },
    });
  }
}
