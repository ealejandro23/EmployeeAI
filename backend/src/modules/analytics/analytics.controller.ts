import { Controller, Get, Post, Body, Query, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import { QueryDashboardDto, TrackEventDto, DateRangeDto } from './dto';

@ApiTags('Analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Get main dashboard metrics' })
  async getDashboard(@Query() query: QueryDashboardDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.analyticsService.getDashboard(tenantId, query.startDate, query.endDate);
  }

  @Get('conversations')
  @ApiOperation({ summary: 'Get conversation metrics' })
  async getConversationMetrics(@Query() query: DateRangeDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.analyticsService.getConversationMetrics(tenantId, query.startDate, query.endDate);
  }

  @Get('agents')
  @ApiOperation({ summary: 'Get per-agent performance metrics' })
  async getAgentMetrics(@Query() query: DateRangeDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.analyticsService.getAgentMetrics(tenantId, query.startDate, query.endDate);
  }

  @Get('channels')
  @ApiOperation({ summary: 'Get channel breakdown metrics' })
  async getChannelMetrics(@Query() query: DateRangeDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.analyticsService.getChannelMetrics(tenantId, query.startDate, query.endDate);
  }

  @Get('customers')
  @ApiOperation({ summary: 'Get customer metrics' })
  async getCustomerMetrics(@Query() query: DateRangeDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.analyticsService.getCustomerMetrics(tenantId, query.startDate, query.endDate);
  }

  @Get('revenue')
  @ApiOperation({ summary: 'Get revenue/quote metrics' })
  async getRevenueMetrics(@Query() query: DateRangeDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.analyticsService.getRevenueMetrics(tenantId, query.startDate, query.endDate);
  }

  @Get('realtime')
  @ApiOperation({ summary: 'Get live realtime metrics' })
  async getRealtimeMetrics(@Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.analyticsService.getRealtimeMetrics(tenantId);
  }

  @Post('events')
  @ApiOperation({ summary: 'Track an analytics event' })
  async trackEvent(@Body() data: TrackEventDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.analyticsService.trackEvent(
      tenantId,
      data.eventType,
      data.entity,
      data.entityId,
      data.properties,
    );
  }
}
