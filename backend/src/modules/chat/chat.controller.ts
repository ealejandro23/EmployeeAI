import { Controller, Get, Post, Put, Body, Param, Query, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ChatService } from './chat.service';
import { CreateConversationDto, SendMessageDto, QueryConversationDto } from './dto';

@ApiTags('Chat')
@ApiBearerAuth()
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('conversations')
  @ApiOperation({ summary: 'Create a new conversation' })
  async createConversation(@Body() data: CreateConversationDto, @Req() req: any) {
    const tenantId = data.tenantId || req.user?.tenantId;
    return this.chatService.createConversation(
      tenantId,
      data.agentId,
      data.customerId,
      data.channel,
    );
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List conversations for the tenant' })
  async getConversations(@Query() query: QueryConversationDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.chatService.getConversations(tenantId, query);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'Get a conversation by ID' })
  async getConversation(@Param('id') id: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.chatService.getConversations(tenantId, { page: 1, limit: 1 });
  }

  @Put('conversations/:id/close')
  @ApiOperation({ summary: 'Close a conversation' })
  async closeConversation(@Param('id') id: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.chatService.closeConversation(id, tenantId);
  }

  @Get('conversations/:id/messages')
  @ApiOperation({ summary: 'Get messages for a conversation' })
  async getMessages(
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.chatService.getConversationMessages(
      id,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 50,
    );
  }

  @Post('conversations/:id/messages')
  @ApiOperation({ summary: 'Send a message in a conversation' })
  async sendMessage(
    @Param('id') id: string,
    @Body() data: SendMessageDto,
    @Req() req: any,
  ) {
    const tenantId = req.user?.tenantId;
    return this.chatService.sendMessage(
      id,
      data.content,
      data.senderType,
      data.senderId,
      tenantId,
    );
  }
}
