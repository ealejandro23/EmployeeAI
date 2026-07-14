import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { CreateAIAgentDto, UpdateAIAgentDto, ProcessMessageDto, QueryAgentDto } from './dto';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

@Injectable()
export class AIAgentService {
  private readonly logger = new Logger(AIAgentService.name);
  private readonly openaiBaseUrl: string;

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private config: ConfigService,
  ) {
    this.openaiBaseUrl = this.config.get('OPENAI_BASE_URL', 'https://api.openai.com/v1');
  }

  async getAll(tenantId: string, query: QueryAgentDto) {
    const { page = 1, limit = 20, search, isActive } = query;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (isActive !== undefined) {
      where.isActive = isActive;
    }

    const [agents, total] = await Promise.all([
      this.prisma.aIAgent.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.aIAgent.count({ where }),
    ]);

    return {
      data: agents,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getById(id: string, tenantId: string) {
    const agent = await this.prisma.aIAgent.findFirst({
      where: { id, tenantId },
    });
    if (!agent) {
      throw new NotFoundException(`AI Agent with ID ${id} not found`);
    }
    return agent;
  }

  async create(tenantId: string, data: CreateAIAgentDto) {
    return this.prisma.aIAgent.create({
      data: {
        tenantId,
        name: data.name,
        description: data.description,
        systemPrompt: data.systemPrompt,
        model: data.model || 'gpt-4o',
        temperature: data.temperature ?? 0.7,
        maxTokens: data.maxTokens ?? 4096,
        metadata: data.metadata || undefined,
        isActive: data.isActive ?? true,
        handoffThreshold: data.handoffThreshold ?? 3,
        handoffConfig: data.handoffConfig || undefined,
        knowledgeBaseConfig: data.knowledgeBaseConfig || undefined,
      },
    });
  }

  async update(id: string, tenantId: string, data: UpdateAIAgentDto) {
    const existing = await this.getById(id, tenantId);
    return this.prisma.aIAgent.update({
      where: { id: existing.id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.systemPrompt !== undefined && { systemPrompt: data.systemPrompt }),
        ...(data.model !== undefined && { model: data.model }),
        ...(data.temperature !== undefined && { temperature: data.temperature }),
        ...(data.maxTokens !== undefined && { maxTokens: data.maxTokens }),
        ...(data.metadata !== undefined && { metadata: data.metadata }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...(data.handoffThreshold !== undefined && { handoffThreshold: data.handoffThreshold }),
        ...(data.handoffConfig !== undefined && { handoffConfig: data.handoffConfig }),
        ...(data.knowledgeBaseConfig !== undefined && { knowledgeBaseConfig: data.knowledgeBaseConfig }),
      },
    });
  }

  async delete(id: string, tenantId: string) {
    const existing = await this.getById(id, tenantId);
    await this.prisma.aIAgent.delete({ where: { id: existing.id } });
    return { deleted: true };
  }

  async processMessage(data: ProcessMessageDto) {
    const { tenantId, agentId, conversationId, message, customerId, channel } = data;

    const agent = await this.getById(agentId, tenantId);
    if (!agent.isActive) {
      throw new BadRequestException('Agent is not active');
    }

    const history = await this.getConversationHistory(conversationId);
    const knowledgeContext = await this.searchKnowledgeBase(tenantId, agentId, message);

    const systemPrompt = this.buildSystemPrompt(agent, knowledgeContext);

    const messages = [
      { role: 'system' as const, content: systemPrompt },
      ...history.map((h: any) => ({
        role: h.role as 'user' | 'assistant',
        content: h.content,
      })),
      { role: 'user' as const, content: message },
    ];

    try {
      const apiKey = this.config.get('OPENAI_API_KEY');
      const response = await axios.post(
        `${this.openaiBaseUrl}/chat/completions`,
        {
          model: agent.model || 'gpt-4o',
          messages,
          temperature: agent.temperature ?? 0.7,
          max_tokens: agent.maxTokens ?? 4096,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
        },
      );

      const aiResponse = response.data.choices?.[0]?.message?.content;
      if (!aiResponse) {
        throw new BadRequestException('No response from AI model');
      }

      const intent = await this.detectIntent(message);
      const shouldHandoff = await this.checkHandoffConditions(
        conversationId,
        tenantId,
        agent,
        intent,
      );

      const result: any = {
        response: aiResponse,
        intent,
        handoff: shouldHandoff,
        agentId: agent.id,
        model: agent.model,
      };

      await this.redis.lpush(
        `conversation:${conversationId}:history`,
        JSON.stringify({ role: 'user', content: message, timestamp: new Date().toISOString() }),
      );
      await this.redis.lpush(
        `conversation:${conversationId}:history`,
        JSON.stringify({ role: 'assistant', content: aiResponse, timestamp: new Date().toISOString() }),
      );
      await this.redis.ltrim(`conversation:${conversationId}:history`, 0, 99);
      await this.redis.expire(`conversation:${conversationId}:history`, 86400);

      return result;
    } catch (error) {
      this.logger.error(`Failed to process message: ${error.message}`);
      if (error.response?.data) {
        this.logger.error(`OpenAI API error: ${JSON.stringify(error.response.data)}`);
      }
      throw new BadRequestException(`AI processing failed: ${error.message}`);
    }
  }

  async getAgentConfig(tenantId: string, agentId: string) {
    const agent = await this.getById(agentId, tenantId);
    return {
      id: agent.id,
      name: agent.name,
      model: agent.model,
      temperature: agent.temperature,
      maxTokens: agent.maxTokens,
      systemPrompt: agent.systemPrompt,
      handoffThreshold: agent.handoffThreshold,
      handoffConfig: agent.handoffConfig,
      knowledgeBaseConfig: agent.knowledgeBaseConfig,
    };
  }

  private async getConversationHistory(conversationId: string): Promise<any[]> {
    const raw = await this.redis.lrange(`conversation:${conversationId}:history`, 0, 19);
    return raw.reverse().map((r) => JSON.parse(r));
  }

  private async searchKnowledgeBase(tenantId: string, agentId: string, query: string): Promise<string> {
    try {
      const knowledgeServiceUrl = this.config.get('KNOWLEDGE_SERVICE_URL', 'http://localhost:3000');
      const response = await axios.post(`${knowledgeServiceUrl}/knowledge/search`, {
        tenantId,
        agentId,
        query,
        limit: 5,
      });
      const results = response.data?.data || [];
      if (results.length === 0) return '';
      return results.map((r: any) => r.content || r.text || '').filter(Boolean).join('\n\n');
    } catch (error) {
      this.logger.warn(`Knowledge base search failed: ${error.message}`);
      return '';
    }
  }

  private buildSystemPrompt(agent: any, knowledgeContext: string): string {
    let prompt = agent.systemPrompt;
    if (knowledgeContext) {
      prompt += `\n\n[Knowledge Base Context]\n${knowledgeContext}\n[End Context]`;
    }
    prompt += '\n\nRespond in a helpful, professional, and concise manner.';
    return prompt;
  }

  private async detectIntent(message: string): Promise<string> {
    const lowerMessage = message.toLowerCase();
    const intentPatterns: Record<string, string[]> = {
      greeting: ['hello', 'hi', 'hey', 'good morning', 'good afternoon'],
      farewell: ['bye', 'goodbye', 'see you', 'take care'],
      complaint: ['complaint', 'issue', 'problem', 'broken', 'angry', 'frustrated'],
      question: ['how', 'what', 'why', 'when', 'where', 'can you', 'could you'],
      purchase: ['buy', 'purchase', 'order', 'price', 'cost', 'discount'],
      support: ['help', 'support', 'assist', 'trouble'],
      handoff: ['speak to', 'talk to', 'human', 'agent', 'real person', 'manager'],
    };

    for (const [intent, keywords] of Object.entries(intentPatterns)) {
      if (keywords.some((kw) => lowerMessage.includes(kw))) {
        return intent;
      }
    }
    return 'general';
  }

  private async checkHandoffConditions(
    conversationId: string,
    tenantId: string,
    agent: any,
    intent: string,
  ): Promise<boolean> {
    if (intent === 'handoff') return true;

    if (intent === 'complaint') return true;

    const messageCount = await this.redis.lrange(`conversation:${conversationId}:history`, 0, -1);
    const threshold = agent.handoffThreshold || 3;
    if (messageCount.length >= threshold * 2) return true;

    return false;
  }
}
