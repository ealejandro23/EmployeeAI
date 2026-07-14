import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { Prisma, ConversationStatus } from '@prisma/client';

@Injectable()
export class ChatService {
  constructor(private prisma: PrismaService) {}

  async sendMessage(
    conversationId: string,
    content: string,
    senderType: string,
    senderId?: string,
    tenantId?: string,
  ) {
    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        ...(tenantId ? { tenantId } : {}),
      },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    if (conversation.status === ConversationStatus.CLOSED) {
      throw new BadRequestException('Cannot send message to closed conversation');
    }

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        content,
        senderType,
        senderId: senderId || null,
      },
    });

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    return message;
  }

  async createConversation(
    tenantId: string,
    agentId: string | undefined,
    customerId: string,
    channel: string = 'web',
  ) {
    const conversation = await this.prisma.conversation.create({
      data: {
        tenantId,
        agentId: agentId || null,
        customerId,
        channel,
        status: ConversationStatus.OPEN,
      },
      include: {
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    return conversation;
  }

  async closeConversation(conversationId: string, tenantId?: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        ...(tenantId ? { tenantId } : {}),
      },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    return this.prisma.conversation.update({
      where: { id: conversationId },
      data: { status: ConversationStatus.CLOSED },
    });
  }

  async getConversation(conversationId: string, tenantId?: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        ...(tenantId ? { tenantId } : {}),
      },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 50,
        },
      },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    return conversation;
  }

  async getConversationMessages(
    conversationId: string,
    pagination: { page?: number; limit?: number },
  ) {
    const page = pagination.page || 1;
    const limit = pagination.limit || 50;
    const skip = (page - 1) * limit;

    const [messages, total] = await Promise.all([
      this.prisma.message.findMany({
        where: { conversationId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.message.count({ where: { conversationId } }),
    ]);

    return {
      data: messages.reverse(),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getConversations(
    tenantId: string,
    filters: {
      status?: string;
      agentId?: string;
      customerId?: string;
    },
    pagination: { page?: number; limit?: number },
  ) {
    const page = pagination.page || 1;
    const limit = pagination.limit || 20;
    const skip = (page - 1) * limit;

    const where: Prisma.ConversationWhereInput = {
      tenantId,
      ...(filters.status ? { status: filters.status as ConversationStatus } : {}),
      ...(filters.agentId ? { agentId: filters.agentId } : {}),
      ...(filters.customerId ? { customerId: filters.customerId } : {}),
    };

    const [conversations, total] = await Promise.all([
      this.prisma.conversation.findMany({
        where,
        include: {
          messages: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
        orderBy: { updatedAt: 'desc' },
        skip,
        take: limit,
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

  async markAsRead(conversationId: string, senderType: string) {
    const oppositeSenderType = senderType === 'agent' ? 'customer' : 'agent';

    await this.prisma.message.updateMany({
      where: {
        conversationId,
        senderType: oppositeSenderType,
        read: false,
      },
      data: { read: true },
    });

    return { success: true };
  }

  async getOnlineConversations(tenantId: string) {
    const conversations = await this.prisma.conversation.findMany({
      where: {
        tenantId,
        status: ConversationStatus.OPEN,
      },
      include: {
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return conversations;
  }

  async getConversationById(conversationId: string, tenantId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    return conversation;
  }
}
