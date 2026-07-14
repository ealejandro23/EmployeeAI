import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { AnalyticsEventType } from './dto';

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  private getDateRange(startDate?: string, endDate?: string) {
    const end = endDate ? new Date(endDate) : new Date();
    const start = startDate ? new Date(startDate) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  async getDashboard(tenantId: string, startDate?: string, endDate?: string) {
    const { start, end } = this.getDateRange(startDate, endDate);
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [
      activeConversations,
      totalCustomers,
      upcomingAppointments,
      totalConversations,
      resolvedConversations,
      messagesToday,
      newCustomersToday,
    ] = await Promise.all([
      this.prisma.conversation.count({
        where: { tenantId, status: 'open', updatedAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
      }),
      this.prisma.customer.count({ where: { tenantId } }),
      this.prisma.appointment.count({
        where: {
          tenantId,
          startTime: { gte: now },
          status: { not: 'CANCELLED' },
        },
      }),
      this.prisma.conversation.count({
        where: { tenantId, createdAt: { gte: start, lte: end } },
      }),
      this.prisma.conversation.count({
        where: { tenantId, status: 'closed', createdAt: { gte: start, lte: end } },
      }),
      this.prisma.message.count({
        where: {
          conversation: { tenantId },
          createdAt: { gte: todayStart },
        },
      }),
      this.prisma.customer.count({
        where: { tenantId, createdAt: { gte: todayStart } },
      }),
    ]);

    const resolutionRate = totalConversations > 0
      ? Math.round((resolvedConversations / totalConversations) * 100)
      : 0;

    return {
      activeConversations,
      totalCustomers,
      upcomingAppointments,
      totalConversations,
      resolvedConversations,
      resolutionRate,
      messagesToday,
      newCustomersToday,
      dateRange: { start: start.toISOString(), end: end.toISOString() },
    };
  }

  async getConversationMetrics(tenantId: string, startDate?: string, endDate?: string) {
    const { start, end } = this.getDateRange(startDate, endDate);

    const [total, byChannel, byStatus, avgMessages] = await Promise.all([
      this.prisma.conversation.count({
        where: { tenantId, createdAt: { gte: start, lte: end } },
      }),
      this.prisma.conversation.groupBy({
        by: ['channel'],
        where: { tenantId, createdAt: { gte: start, lte: end } },
        _count: true,
      }),
      this.prisma.conversation.groupBy({
        by: ['status'],
        where: { tenantId, createdAt: { gte: start, lte: end } },
        _count: true,
      }),
      this.prisma.$queryRaw<{avg: number}[]>`
        SELECT COALESCE(AVG(msg_count), 0) as avg
        FROM (
          SELECT c.id, COUNT(m.id) as msg_count
          FROM "Conversation" c
          LEFT JOIN "Message" m ON m."conversationId" = c.id
          WHERE c."tenantId" = ${tenantId}
            AND c."createdAt" >= ${start}
            AND c."createdAt" <= ${end}
          GROUP BY c.id
        ) sub
      `,
    ]);

    return {
      total,
      avgMessagesPerConversation: avgMessages[0]?.avg ? Number(avgMessages[0].avg) : 0,
      byChannel: byChannel.map((c) => ({ channel: c.channel, count: c._count })),
      byStatus: byStatus.map((s) => ({ status: s.status, count: s._count })),
      dateRange: { start: start.toISOString(), end: end.toISOString() },
    };
  }

  async getAgentMetrics(tenantId: string, startDate?: string, endDate?: string) {
    const { start, end } = this.getDateRange(startDate, endDate);

    const agents = await this.prisma.user.findMany({
      where: { tenantId, isActive: true },
      select: { id: true, firstName: true, lastName: true },
    });

    const metrics = await Promise.all(
      agents.map(async (agent) => {
        const [conversationsHandled, resolvedConversations, avgResponseTime] = await Promise.all([
          this.prisma.conversation.count({
            where: {
              tenantId,
              agentId: agent.id,
              createdAt: { gte: start, lte: end },
            },
          }),
          this.prisma.conversation.count({
            where: {
              tenantId,
              agentId: agent.id,
              status: 'closed',
              createdAt: { gte: start, lte: end },
            },
          }),
          this.prisma.$queryRaw<{avg_ms: number}[]>`
            SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (m."createdAt" - c."createdAt")) * 1000), 0) as avg_ms
            FROM "Conversation" c
            JOIN "Message" m ON m."conversationId" = c.id AND m."senderType" = 'agent'
            WHERE c."tenantId" = ${tenantId}
              AND c."agentId" = ${agent.id}
              AND c."createdAt" >= ${start}
              AND c."createdAt" <= ${end}
          `,
        ]);

        return {
          agentId: agent.id,
          name: `${agent.firstName} ${agent.lastName}`,
          conversationsHandled,
          resolvedConversations,
          resolutionRate: conversationsHandled > 0
            ? Math.round((resolvedConversations / conversationsHandled) * 100)
            : 0,
          avgResponseTimeMs: avgResponseTime[0]?.avg_ms ? Number(avgResponseTime[0].avg_ms) : 0,
        };
      }),
    );

    return {
      agents: metrics.filter((m) => m.conversationsHandled > 0),
      dateRange: { start: start.toISOString(), end: end.toISOString() },
    };
  }

  async getChannelMetrics(tenantId: string, startDate?: string, endDate?: string) {
    const { start, end } = this.getDateRange(startDate, endDate);

    const byChannel = await this.prisma.conversation.groupBy({
      by: ['channel'],
      where: { tenantId, createdAt: { gte: start, lte: end } },
      _count: true,
    });

    const channels = await Promise.all(
      byChannel.map(async (ch) => {
        const [avgMessages, resolvedCount] = await Promise.all([
          this.prisma.$queryRaw<{avg: number}[]>`
            SELECT COALESCE(AVG(msg_count), 0) as avg
            FROM (
              SELECT c.id, COUNT(m.id) as msg_count
              FROM "Conversation" c
              LEFT JOIN "Message" m ON m."conversationId" = c.id
              WHERE c."tenantId" = ${tenantId}
                AND c."channel" = ${ch.channel}
                AND c."createdAt" >= ${start}
                AND c."createdAt" <= ${end}
              GROUP BY c.id
            ) sub
          `,
          this.prisma.conversation.count({
            where: {
              tenantId,
              channel: ch.channel,
              status: 'closed',
              createdAt: { gte: start, lte: end },
            },
          }),
        ]);

        return {
          channel: ch.channel,
          totalConversations: ch._count,
          resolvedConversations: resolvedCount,
          resolutionRate: ch._count > 0 ? Math.round((resolvedCount / ch._count) * 100) : 0,
          avgMessagesPerConversation: avgMessages[0]?.avg ? Number(avgMessages[0].avg) : 0,
        };
      }),
    );

    return {
      channels,
      dateRange: { start: start.toISOString(), end: end.toISOString() },
    };
  }

  async getCustomerMetrics(tenantId: string, startDate?: string, endDate?: string) {
    const { start, end } = this.getDateRange(startDate, endDate);
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [newCustomers, byStage, returningCustomers, totalBefore] = await Promise.all([
      this.prisma.customer.count({
        where: { tenantId, createdAt: { gte: start, lte: end } },
      }),
      this.prisma.customer.groupBy({
        by: ['stage'],
        where: { tenantId },
        _count: true,
      }),
      this.prisma.customer.count({
        where: {
          tenantId,
          createdAt: { lte: thirtyDaysAgo },
          interactions: { some: { createdAt: { gte: thirtyDaysAgo } } },
        },
      }),
      this.prisma.customer.count({
        where: { tenantId, createdAt: { lt: start } },
      }),
    ]);

    return {
      newCustomers,
      returningCustomers,
      retentionRate: totalBefore > 0 ? Math.round((returningCustomers / totalBefore) * 100) : 0,
      byStage: byStage.map((s) => ({ stage: s.stage, count: s._count })),
      dateRange: { start: start.toISOString(), end: end.toISOString() },
    };
  }

  async getRevenueMetrics(tenantId: string, startDate?: string, endDate?: string) {
    const { start, end } = this.getDateRange(startDate, endDate);

    const [totalQuotes, acceptedQuotes, allQuotes] = await Promise.all([
      this.prisma.quote.count({
        where: { tenantId, createdAt: { gte: start, lte: end } },
      }),
      this.prisma.quote.count({
        where: { tenantId, status: 'ACCEPTED', createdAt: { gte: start, lte: end } },
      }),
      this.prisma.quote.findMany({
        where: { tenantId, createdAt: { gte: start, lte: end } },
        select: { total: true, status: true },
      }),
    ]);

    const totalValue = allQuotes.reduce((sum, q) => sum + (q.total || 0), 0);
    const acceptedValue = allQuotes
      .filter((q) => q.status === 'ACCEPTED')
      .reduce((sum, q) => sum + (q.total || 0), 0);

    return {
      totalQuotes,
      acceptedQuotes,
      rejectedQuotes: allQuotes.filter((q) => q.status === 'REJECTED').length,
      conversionRate: totalQuotes > 0 ? Math.round((acceptedQuotes / totalQuotes) * 100) : 0,
      totalValue,
      acceptedValue,
      dateRange: { start: start.toISOString(), end: end.toISOString() },
    };
  }

  async getRealtimeMetrics(tenantId: string) {
    const now = new Date();
    const oneMinuteAgo = new Date(now.getTime() - 60 * 1000);

    const [activeConversations, messagesThisMinute, totalMessagesToday] = await Promise.all([
      this.prisma.conversation.count({
        where: {
          tenantId,
          status: 'open',
          updatedAt: { gte: new Date(now.getTime() - 15 * 60 * 1000) },
        },
      }),
      this.prisma.message.count({
        where: {
          conversation: { tenantId },
          createdAt: { gte: oneMinuteAgo },
        },
      }),
      this.prisma.message.count({
        where: {
          conversation: { tenantId },
          createdAt: { gte: new Date(now.getFullYear(), now.getMonth(), now.getDate()) },
        },
      }),
    ]);

    const agentsOnline = await this.redis.get(`agents:online:${tenantId}`);
    const onlineCount = agentsOnline ? parseInt(agentsOnline, 10) : 0;

    return {
      activeConversations,
      messagesPerMinute: messagesThisMinute,
      messagesToday: totalMessagesToday,
      agentsOnline: onlineCount,
      timestamp: now.toISOString(),
    };
  }

  async trackEvent(
    tenantId: string,
    eventType: AnalyticsEventType,
    entity?: string,
    entityId?: string,
    properties?: Record<string, any>,
  ) {
    const event = await this.prisma.analyticsEvent.create({
      data: {
        tenantId,
        eventType,
        entity: entity || undefined,
        entityId: entityId || undefined,
        properties: properties ? JSON.stringify(properties) : undefined,
      },
    });

    await this.redis.incr(`analytics:events:${tenantId}:${eventType}`);
    await this.redis.expire(`analytics:events:${tenantId}:${eventType}`, 86400);

    this.logger.log(`Analytics event tracked: ${eventType} for tenant ${tenantId}`);
    return event;
  }
}
