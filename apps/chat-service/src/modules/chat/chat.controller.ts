import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { ChatService } from './chat.service';
import {
  CreateConversationDto,
  SendMessageDto,
  GetConversationsDto,
  GetMessagesDto,
} from './dto';

@ApiTags('chat')
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('conversations')
  @ApiOperation({ summary: 'Create a new conversation' })
  async createConversation(@Body() dto: CreateConversationDto) {
    return this.chatService.createConversation(
      dto.tenantId,
      dto.agentId,
      dto.customerId,
      dto.channel || 'web',
    );
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List conversations for a tenant' })
  @ApiQuery({ name: 'tenantId', required: true })
  async getConversations(
    @Query('tenantId') tenantId: string,
    @Query() filters: GetConversationsDto,
  ) {
    return this.chatService.getConversations(tenantId, filters, {
      page: filters.page,
      limit: filters.limit,
    });
  }

  @Get('conversations/online')
  @ApiOperation({ summary: 'Get online (open) conversations' })
  @ApiQuery({ name: 'tenantId', required: true })
  async getOnlineConversations(@Query('tenantId') tenantId: string) {
    return this.chatService.getOnlineConversations(tenantId);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'Get conversation by ID' })
  async getConversation(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('tenantId') tenantId?: string,
  ) {
    return this.chatService.getConversation(id, tenantId);
  }

  @Put('conversations/:id/close')
  @ApiOperation({ summary: 'Close a conversation' })
  async closeConversation(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('tenantId') tenantId?: string,
  ) {
    return this.chatService.closeConversation(id, tenantId);
  }

  @Get('conversations/:id/messages')
  @ApiOperation({ summary: 'Get messages for a conversation' })
  async getMessages(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() pagination: GetMessagesDto,
  ) {
    return this.chatService.getConversationMessages(id, {
      page: pagination.page,
      limit: pagination.limit,
    });
  }

  @Post('conversations/:id/messages')
  @ApiOperation({ summary: 'Send a message (HTTP alternative to WebSocket)' })
  async sendMessage(
    @Param('id', ParseUUIDPipe) conversationId: string,
    @Body() dto: SendMessageDto,
    @Query('tenantId') tenantId?: string,
  ) {
    return this.chatService.sendMessage(
      conversationId,
      dto.content,
      dto.senderType,
      dto.senderId,
      tenantId,
    );
  }

  @Put('conversations/:id/read')
  @ApiOperation({ summary: 'Mark conversation messages as read' })
  async markAsRead(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('senderType') senderType: string,
  ) {
    return this.chatService.markAsRead(id, senderType);
  }
}
