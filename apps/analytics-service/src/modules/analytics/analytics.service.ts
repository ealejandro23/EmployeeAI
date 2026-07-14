import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/database/prisma.service';
import { subDays, startOfDay, endOfDay, format, parseISO, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { v4 as uuidv4 } from 'uuid';

export interface DateRange {
  start: Date;
  end: Date;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private parseDateRange(dateRange?: { start?: string; end?: string; period?: string }): DateRange {
    if (dateRange?.start && dateRange?.end) {
      return {
        start: startOfDay(parseISO(dateRange.start)),
        end: endOfDay(parseISO(dateRange.end)),
      };
    }

    const period = dateRange?.period || '30d';
    const now = new Date();

    switch (period) {
      case '7d':
        return { start: startOfDay(subDays(now, 7)), end: endOfDay(now) };
      case '30d':
        return { start: startOfDay(subDays(now, 30)), end: endOfDay(now) };
      case '90d':
        return { start: startOfDay(subDays(now, 90)), end: endOfDay(now) };
      case 'this_week':
        return { start: startOfWeek(now, { weekStartsOn: 1 }), end: endOfWeek(now, { weekStartsOn: 1 }) };
      case 'this_month':
        return { start: startOfMonth(now), end: endOfMonth(now) };
      default:
        return { start: startOfDay(subDays(now, 30)), end: endOfDay(now) };
    }
  }

  async getDashboard(tenantId: string, dateRange?: { start?: string; end?: string; period?: string }) {
    const range = this.parseDateRange(dateRange);

    this.logger.log(`Getting dashboard for tenant: ${tenantId}, range: ${range.start.toISOString()} - ${range.end.toISOString()}`);

    const [
      conversationMetrics,
      agentMetrics,
      channelMetrics,
      customerMetrics,
      revenueMetrics,
    ] = await Promise.all([
      this.getConversationMetrics(tenantId, { start: range.start.toISOString(), end: range.end.toISOString() }),
      this.getAgentMetrics(tenantId, { start: range.start.toISOString(), end: range.end.toISOString() }),
      this.getChannelMetrics(tenantId, { start: range.start.toISOString(), end: range.end.toISOString() }),
      this.getCustomerMetrics(tenantId, { start: range.start.toISOString(), end: range.end.toISOString() }),
      this.getRevenueMetrics(tenantId, { start: range.start.toISOString(), end: range.end.toISOString() }),
    ]);

    const realtime = await this.getRealtimeMetrics(tenantId);

    return {
      dateRange: {
        start: range.start,
        end: range.end,
      },
      conversations: conversationMetrics,
      agents: agentMetrics,
      channels: channelMetrics,
      customers: customerMetrics,
      revenue: revenueMetrics,
      realtime,
    };
  }

  async getConversationMetrics(
    tenantId: string,
    dateRange?: { start?: string; end?: string; period?: string },
  ) {
    const range = this.parseDateRange(dateRange);

    // Get total conversations
    const totalConversations = await this.prisma.conversation.count({
      where: {
        tenantId,
        createdAt: { gte: range.start, lte: range.end },
      },
    });

    // Get conversations by status
    const conversationsByStatus = await this.prisma.conversation.groupBy({
      by: ['status'],
      where: {
        tenantId,
        createdAt: { gte: range.start, lte: range.end },
      },
      _count: true,
    });

    // Get conversations by channel
    const conversationsByChannel = await this.prisma.conversation.groupBy({
      by: ['channel'],
      where: {
        tenantId,
        createdAt: { gte: range.start, lte: range.end },
      },
      _count: true,
    });

    // Calculate average response time (in seconds)
    const messages = await this.prisma.message.findMany({
      where: {
        conversation: { tenantId },
        createdAt: { gte: range.start, lte: range.end },
        senderType: 'AGENT',
      },
      select: { responseTimeMs: true },
    });

    const avgResponseTime = messages.length > 0
      ? messages.reduce((sum, m) => sum + (m.responseTimeMs || 0), 0) / messages.length / 1000
      : 0;

    // Resolution rate
    const resolved = conversationsByStatus.find((s) => s.status === 'RESOLVED');
    const resolutionRate = totalConversations > 0
      ? ((resolved?._count || 0) / totalConversations) * 100
      : 0;

    // Daily conversation counts
    const dailyCounts = await this.getDailyCounts(tenantId, range);

    return {
      total: totalConversations,
      byStatus: conversationsByStatus.reduce((acc, item) => {
        acc[item.status] = item._count;
        return acc;
      }, {} as Record<string, number>),
      byChannel: conversationsByChannel.reduce((acc, item) => {
        acc[item.channel] = item._count;
        return acc;
      }, {} as Record<string, number>),
      avgResponseTimeSeconds: Math.round(avgResponseTime * 100) / 100,
      resolutionRate: Math.round(resolutionRate * 100) / 100,
      dailyCounts,
    };
  }

  async getAgentMetrics(
    tenantId: string,
    dateRange?: { start?: string; end?: string; period?: string },
  ) {
    const range = this.parseDateRange(dateRange);

    // Get conversations assigned to agents
    const agentConversations = await this.prisma.conversation.groupBy({
      by: ['assignedAgentId'],
      where: {
        tenantId,
        assignedAgentId: { not: null },
        createdAt: { gte: range.start, lte: range.end },
      },
      _count: true,
    });

    const agentMetrics = await Promise.all(
      agentConversations.map(async (ac) => {
        const agentId = ac.assignedAgentId;

        // Get agent's messages response time
        const messages = await this.prisma.message.findMany({
          where: {
            conversation: { tenantId, assignedAgentId: agentId },
            senderType: 'AGENT',
            createdAt: { gte: range.start, lte: range.end },
          },
          select: { responseTimeMs: true },
        });

        const avgResponseTime = messages.length > 0
          ? messages.reduce((sum, m) => sum + (m.responseTimeMs || 0), 0) / messages.length / 1000
          : 0;

        // Resolution rate for this agent
        const resolvedCount = await this.prisma.conversation.count({
          where: {
            tenantId,
            assignedAgentId: agentId,
            status: 'RESOLVED',
            createdAt: { gte: range.start, lte: range.end },
          },
        });

        const resolutionRate = ac._count > 0
          ? (resolvedCount / ac._count) * 100
          : 0;

        // Customer satisfaction
        const ratings = await this.prisma.conversation.findMany({
          where: {
            tenantId,
            assignedAgentId: agentId,
            rating: { not: null },
            createdAt: { gte: range.start, lte: range.end },
          },
          select: { rating: true },
        });

        const avgSatisfaction = ratings.length > 0
          ? ratings.reduce((sum, r) => sum + (r.rating || 0), 0) / ratings.length
          : null;

        return {
          agentId,
          conversationCount: ac._count,
          avgResponseTimeSeconds: Math.round(avgResponseTime * 100) / 100,
          resolutionRate: Math.round(resolutionRate * 100) / 100,
          avgSatisfaction: avgSatisfaction ? Math.round(avgSatisfaction * 100) / 100 : null,
          totalMessages: messages.length,
        };
      }),
    );

    // Sort by conversation count
    agentMetrics.sort((a, b) => b.conversationCount - a.conversationCount);

    return {
      agents: agentMetrics,
      topAgent: agentMetrics[0] || null,
      totalAgents: agentMetrics.length,
    };
  }

  async getChannelMetrics(
    tenantId: string,
    dateRange?: { start?: string; end?: string; period?: string },
  ) {
    const range = this.parseDateRange(dateRange);

    const channels = await this.prisma.conversation.groupBy({
      by: ['channel'],
      where: {
        tenantId,
        createdAt: { gte: range.start, lte: range.end },
      },
      _count: true,
    });

    const channelMetrics = await Promise.all(
      channels.map(async (ch) => {
        const channel = ch.channel;

        // Get resolution rate per channel
        const resolvedCount = await this.prisma.conversation.count({
          where: {
            tenantId,
            channel,
            status: 'RESOLVED',
            createdAt: { gte: range.start, lte: range.end },
          },
        });

        // Get satisfaction per channel
        const ratings = await this.prisma.conversation.findMany({
          where: {
            tenantId,
            channel,
            rating: { not: null },
            createdAt: { gte: range.start, lte: range.end },
          },
          select: { rating: true },
        });

        const avgSatisfaction = ratings.length > 0
          ? ratings.reduce((sum, r) => sum + (r.rating || 0), 0) / ratings.length
          : null;

        // Get messages per conversation
        const totalMessages = await this.prisma.message.count({
          where: {
            conversation: { tenantId, channel },
            createdAt: { gte: range.start, lte: range.end },
          },
        });

        const avgMessagesPerConversation = ch._count > 0
          ? totalMessages / ch._count
          : 0;

        return {
          channel,
          conversationCount: ch._count,
          resolutionRate: ch._count > 0 ? Math.round((resolvedCount / ch._count) * 10000) / 100 : 0,
          avgSatisfaction: avgSatisfaction ? Math.round(avgSatisfaction * 100) / 100 : null,
          avgMessagesPerConversation: Math.round(avgMessagesPerConversation * 100) / 100,
          totalMessages,
        };
      }),
    );

    return {
      channels: channelMetrics,
      primaryChannel: channelMetrics.sort((a, b) => b.conversationCount - a.conversationCount)[0]?.channel || null,
    };
  }

  async getCustomerMetrics(
    tenantId: string,
    dateRange?: { start?: string; end?: string; period?: string },
  ) {
    const range = this.parseDateRange(dateRange);

    // New customers in period
    const newCustomers = await this.prisma.customer.count({
      where: {
        tenantId,
        createdAt: { gte: range.start, lte: range.end },
      },
    });

    // Total customers
    const totalCustomers = await this.prisma.customer.count({
      where: { tenantId },
    });

    // Returning customers (had conversations both before and during period)
    const returningCustomers = await this.prisma.customer.count({
      where: {
        tenantId,
        conversations: {
          some: {
            createdAt: { lt: range.start },
          },
        },
        AND: {
          conversations: {
            some: {
              createdAt: { gte: range.start, lte: range.end },
            },
          },
        },
      },
    });

    // Average satisfaction across all conversations in period
    const ratings = await this.prisma.conversation.findMany({
      where: {
        tenantId,
        rating: { not: null },
        createdAt: { gte: range.start, lte: range.end },
      },
      select: { rating: true },
    });

    const avgSatisfaction = ratings.length > 0
      ? ratings.reduce((sum, r) => sum + (r.rating || 0), 0) / ratings.length
      : null;

    // Top customers by conversation count
    const topCustomers = await this.prisma.customer.findMany({
      where: { tenantId },
      include: {
        _count: {
          select: { conversations: true },
        },
      },
      orderBy: { conversations: { _count: 'desc' } },
      take: 10,
    });

    const retentionRate = totalCustomers > 0
      ? ((totalCustomers - newCustomers) / totalCustomers) * 100
      : 0;

    return {
      newCustomers,
      totalCustomers,
      returningCustomers,
      retentionRate: Math.round(retentionRate * 100) / 100,
      avgSatisfaction: avgSatisfaction ? Math.round(avgSatisfaction * 100) / 100 : null,
      totalRatings: ratings.length,
      topCustomers: topCustomers.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.email,
        conversationCount: c._count.conversations,
      })),
    };
  }

  async getRevenueMetrics(
    tenantId: string,
    dateRange?: { start?: string; end?: string; period?: string },
  ) {
    const range = this.parseDateRange(dateRange);

    // Get quotes in period
    const totalQuotes = await this.prisma.quote.count({
      where: {
        tenantId,
        createdAt: { gte: range.start, lte: range.end },
      },
    });

    // Accepted quotes
    const acceptedQuotes = await this.prisma.quote.count({
      where: {
        tenantId,
        status: 'ACCEPTED',
        createdAt: { gte: range.start, lte: range.end },
      },
    });

    // Total quote value
    const quoteValues = await this.prisma.quote.findMany({
      where: {
        tenantId,
        createdAt: { gte: range.start, lte: range.end },
      },
      select: { totalAmount: true, status: true },
    });

    const totalQuoteValue = quoteValues.reduce((sum, q) => sum + (q.totalAmount || 0), 0);
    const acceptedQuoteValue = quoteValues
      .filter((q) => q.status === 'ACCEPTED')
      .reduce((sum, q) => sum + (q.totalAmount || 0), 0);

    // Conversion rate
    const conversionRate = totalQuotes > 0
      ? (acceptedQuotes / totalQuotes) * 100
      : 0;

    // Revenue from payments
    const payments = await this.prisma.payment.findMany({
      where: {
        tenantId,
        status: 'COMPLETED',
        createdAt: { gte: range.start, lte: range.end },
      },
      select: { amount: true },
    });

    const totalRevenue = payments.reduce((sum, p) => sum + (p.amount || 0), 0);

    // Monthly revenue trend
    const monthlyRevenue = await this.getMonthlyRevenue(tenantId, range);

    return {
      totalQuotes,
      acceptedQuotes,
      totalQuoteValue,
      acceptedQuoteValue,
      conversionRate: Math.round(conversionRate * 100) / 100,
      totalRevenue,
      paymentCount: payments.length,
      avgPaymentValue: payments.length > 0 ? Math.round(totalRevenue / payments.length) : 0,
      monthlyRevenue,
    };
  }

  async trackEvent(
    tenantId: string,
    eventType: string,
    entity: string,
    entityId: string,
    properties?: Record<string, any>,
  ) {
    this.logger.log(`Tracking event: ${eventType} for ${entity}:${entityId}`);

    const event = await this.prisma.analyticsEvent.create({
      data: {
        id: uuidv4(),
        tenantId,
        eventType,
        entity,
        entityId,
        properties: properties || {},
        createdAt: new Date(),
      },
    });

    return event;
  }

  async getRealtimeMetrics(tenantId: string) {
    // Active conversations (last 5 minutes)
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    const activeConversations = await this.prisma.conversation.count({
      where: {
        tenantId,
        status: 'ACTIVE',
        updatedAt: { gte: fiveMinutesAgo },
      },
    });

    // Conversations started in last hour
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const conversationsLastHour = await this.prisma.conversation.count({
      where: {
        tenantId,
        createdAt: { gte: oneHourAgo },
      },
    });

    // Messages sent in last hour
    const messagesLastHour = await this.prisma.message.count({
      where: {
        conversation: { tenantId },
        createdAt: { gte: oneHourAgo },
      },
    });

    // Queue length (pending conversations)
    const pendingConversations = await this.prisma.conversation.count({
      where: {
        tenantId,
        status: 'PENDING',
      },
    });

    return {
      activeConversations,
      conversationsLastHour,
      messagesLastHour,
      pendingConversations,
      timestamp: new Date(),
    };
  }

  private async getDailyCounts(tenantId: string, range: DateRange) {
    const days = Math.ceil((range.end.getTime() - range.start.getTime()) / (1000 * 60 * 60 * 24));
    const dailyData: Array<{ date: string; count: number }> = [];

    for (let i = 0; i < Math.min(days, 90); i++) {
      const dayStart = startOfDay(new Date(range.start.getTime() + i * 24 * 60 * 60 * 1000));
      const dayEnd = endOfDay(dayStart);

      const count = await this.prisma.conversation.count({
        where: {
          tenantId,
          createdAt: { gte: dayStart, lte: dayEnd },
        },
      });

      dailyData.push({
        date: format(dayStart, 'yyyy-MM-dd'),
        count,
      });
    }

    return dailyData;
  }

  private async getMonthlyRevenue(tenantId: string, range: DateRange) {
    const months: Array<{ month: string; revenue: number }> = [];
    let currentDate = startOfMonth(range.start);

    while (currentDate <= range.end) {
      const monthEnd = endOfMonth(currentDate);

      const payments = await this.prisma.payment.findMany({
        where: {
          tenantId,
          status: 'COMPLETED',
          createdAt: { gte: currentDate, lte: monthEnd },
        },
        select: { amount: true },
      });

      const revenue = payments.reduce((sum, p) => sum + (p.amount || 0), 0);

      months.push({
        month: format(currentDate, 'yyyy-MM'),
        revenue,
      });

      currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1);
    }

    return months;
  }
}
