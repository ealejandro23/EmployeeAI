import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../../libs/shared/src';
import { VoiceService } from './voice.service';
import { CreateCallDto } from './dto';

@ApiTags('Voice')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('voice')
export class VoiceController {
  constructor(private readonly voiceService: VoiceService) {}

  @Post('call')
  @ApiOperation({ summary: 'Initiate an outbound voice call' })
  async createCall(@Body() dto: CreateCallDto) {
    return this.voiceService.createCall(dto.from, dto.to, dto.tenantId);
  }
}
