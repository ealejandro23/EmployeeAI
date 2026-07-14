import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { CreateConversationDto, SendMessageDto, QueryConversationDto } from './dto';

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  async sendMessage(
    conversationId: string,
    content: string,
    senderType: string,
    senderId?: string,
    tenantId?: string,
  ) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
    });
    if (!conversation) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId: senderId || 'system',
        senderType,
        content,
        channel: conversation.channel || 'internal',
      },
    });

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    await this.redis.del(`conversation:${conversationId}:messages`);

    this.logger.log(`Message sent in conversation ${conversationId}`);
    return message;
  }

  async createConversation(
    tenantId: string,
    agentId?: string,
    customerId?: string,
    channel?: string,
  ) {
    return this.prisma.conversation.create({
      data: {
        tenantId,
        agentId: agentId || undefined,
        customerId: customerId || undefined,
        channel: channel || 'internal',
        status: 'open',
      },
      include: {
        agent: true,
        customer: true,
      },
    });
  }

  async closeConversation(conversationId: string, tenantId?: string) {
    const where: any = { id: conversationId };
    if (tenantId) where.tenantId = tenantId;

    const conversation = await this.prisma.conversation.findFirst({ where });
    if (!conversation) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }

    return this.prisma.conversation.update({
      where: { id: conversationId },
      data: { status: 'closed' },
    });
  }

  async getConversationMessages(
    conversationId: string,
    page: number = 1,
    limit: number = 50,
  ) {
    const skip = (page - 1) * limit;

    const [messages, total] = await Promise.all([
      this.prisma.message.findMany({
        where: { conversationId },
        skip,
        take: limit,
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.message.count({
        where: { conversationId },
      }),
    ]);

    return {
      data: messages,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getConversations(tenantId: string, filters?: QueryConversationDto) {
    const { page = 1, limit = 20, status, channel, search, customerId, agentId } = filters || {};
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (status) where.status = status;
    if (channel) where.channel = channel;
    if (customerId) where.customerId = customerId;
    if (agentId) where.agentId = agentId;
    if (search) {
      where.OR = [
        { customer: { name: { contains: search, mode: 'insensitive' } } },
        { externalId: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [conversations, total] = await Promise.all([
      this.prisma.conversation.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          agent: { select: { id: true, name: true } },
          customer: { select: { id: true, name: true, phone: true } },
          messages: {
            take: 1,
            orderBy: { createdAt: 'desc' },
          },
        },
      }),
      this.prisma.conversation.count({ where }),
    ]);

    return {
      data: conversations,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async markAsRead(conversationId: string) {
    await this.prisma.message.updateMany({
      where: {
        conversationId,
        isRead: false,
      },
      data: { isRead: true },
    });
    return { success: true };
  }
}
