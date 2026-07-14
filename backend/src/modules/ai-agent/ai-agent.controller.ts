import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AIAgentService } from './ai-agent.service';
import { CreateAIAgentDto, UpdateAIAgentDto, ProcessMessageDto, QueryAgentDto } from './dto';

@ApiTags('AI Agents')
@ApiBearerAuth()
@Controller('ai-agents')
export class AIAgentController {
  constructor(private readonly aiAgentService: AIAgentService) {}

  @Get()
  @ApiOperation({ summary: 'List all AI agents for the tenant' })
  async getAll(@Query() query: QueryAgentDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.aiAgentService.getAll(tenantId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an AI agent by ID' })
  async getById(@Param('id') id: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.aiAgentService.getById(id, tenantId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new AI agent' })
  async create(@Body() data: CreateAIAgentDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.aiAgentService.create(tenantId, data);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update an AI agent' })
  async update(
    @Param('id') id: string,
    @Body() data: UpdateAIAgentDto,
    @Req() req: any,
  ) {
    const tenantId = req.user?.tenantId;
    return this.aiAgentService.update(id, tenantId, data);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an AI agent' })
  async delete(@Param('id') id: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.aiAgentService.delete(id, tenantId);
  }

  @Post('process')
  @ApiOperation({ summary: 'Process a message through the AI agent (internal)' })
  async processMessage(@Body() data: ProcessMessageDto) {
    return this.aiAgentService.processMessage(data);
  }
}
