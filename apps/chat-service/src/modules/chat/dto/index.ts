import { IsString, IsOptional, IsEnum, IsNumber, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum SenderType {
  AGENT = 'agent',
  CUSTOMER = 'customer',
  SYSTEM = 'system',
}

export enum ConversationChannel {
  WEB = 'web',
  WHATSAPP = 'whatsapp',
  EMAIL = 'email',
  SMS = 'sms',
  API = 'api',
}

export enum ConversationStatus {
  OPEN = 'open',
  CLOSED = 'closed',
}

export class CreateConversationDto {
  @ApiProperty({ description: 'Tenant ID' })
  @IsString()
  tenantId: string;

  @ApiPropertyOptional({ description: 'Agent ID' })
  @IsString()
  @IsOptional()
  agentId?: string;

  @ApiProperty({ description: 'Customer ID' })
  @IsString()
  customerId: string;

  @ApiPropertyOptional({ enum: ConversationChannel, default: ConversationChannel.WEB })
  @IsEnum(ConversationChannel)
  @IsOptional()
  channel?: ConversationChannel;
}

export class SendMessageDto {
  @ApiProperty({ description: 'Message content' })
  @IsString()
  content: string;

  @ApiProperty({ enum: SenderType })
  @IsEnum(SenderType)
  senderType: SenderType;

  @ApiPropertyOptional({ description: 'Sender ID' })
  @IsString()
  @IsOptional()
  senderId?: string;
}

export class GetConversationsDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  status?: ConversationStatus;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  agentId?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  customerId?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsNumber()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number;
}

export class GetMessagesDto {
  @ApiPropertyOptional({ default: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ default: 50 })
  @IsNumber()
  @Min(1)
  @Max(200)
  @IsOptional()
  limit?: number;
}

export class ConversationResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tenantId: string;

  @ApiProperty()
  agentId: string | null;

  @ApiProperty()
  customerId: string;

  @ApiProperty({ enum: ConversationChannel })
  channel: ConversationChannel;

  @ApiProperty({ enum: ConversationStatus })
  status: ConversationStatus;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class MessageResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  conversationId: string;

  @ApiProperty()
  content: string;

  @ApiProperty({ enum: SenderType })
  senderType: SenderType;

  @ApiProperty()
  senderId: string | null;

  @ApiProperty()
  createdAt: Date;
}
