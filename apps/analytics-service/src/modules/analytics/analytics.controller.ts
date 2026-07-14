import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import {
  DashboardQueryDto,
  DateRangeQueryDto,
  TrackEventDto,
} from './dto';

@ApiTags('analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Get dashboard overview metrics' })
  @ApiResponse({ status: 200, description: 'Dashboard data retrieved' })
  async getDashboard(
    @Query('tenantId') tenantId: string,
    @Query('start') start?: string,
    @Query('end') end?: string,
    @Query('period') period?: string,
  ) {
    return this.analyticsService.getDashboard(tenantId, { start, end, period });
  }

  @Get('conversations')
  @ApiOperation({ summary: 'Get conversation analytics' })
  @ApiResponse({ status: 200, description: 'Conversation metrics retrieved' })
  async getConversationMetrics(
    @Query('tenantId') tenantId: string,
    @Query('start') start?: string,
    @Query('end') end?: string,
    @Query('period') period?: string,
  ) {
    return this.analyticsService.getConversationMetrics(tenantId, { start, end, period });
  }

  @Get('agents')
  @ApiOperation({ summary: 'Get agent performance metrics' })
  @ApiResponse({ status: 200, description: 'Agent metrics retrieved' })
  async getAgentMetrics(
    @Query('tenantId') tenantId: string,
    @Query('start') start?: string,
    @Query('end') end?: string,
    @Query('period') period?: string,
  ) {
    return this.analyticsService.getAgentMetrics(tenantId, { start, end, period });
  }

  @Get('channels')
  @ApiOperation({ summary: 'Get channel performance metrics' })
  @ApiResponse({ status: 200, description: 'Channel metrics retrieved' })
  async getChannelMetrics(
    @Query('tenantId') tenantId: string,
    @Query('start') start?: string,
    @Query('end') end?: string,
    @Query('period') period?: string,
  ) {
    return this.analyticsService.getChannelMetrics(tenantId, { start, end, period });
  }

  @Get('customers')
  @ApiOperation({ summary: 'Get customer analytics' })
  @ApiResponse({ status: 200, description: 'Customer metrics retrieved' })
  async getCustomerMetrics(
    @Query('tenantId') tenantId: string,
    @Query('start') start?: string,
    @Query('end') end?: string,
    @Query('period') period?: string,
  ) {
    return this.analyticsService.getCustomerMetrics(tenantId, { start, end, period });
  }

  @Get('revenue')
  @ApiOperation({ summary: 'Get revenue analytics' })
  @ApiResponse({ status: 200, description: 'Revenue metrics retrieved' })
  async getRevenueMetrics(
    @Query('tenantId') tenantId: string,
    @Query('start') start?: string,
    @Query('end') end?: string,
    @Query('period') period?: string,
  ) {
    return this.analyticsService.getRevenueMetrics(tenantId, { start, end, period });
  }

  @Get('realtime')
  @ApiOperation({ summary: 'Get real-time metrics' })
  @ApiResponse({ status: 200, description: 'Real-time metrics retrieved' })
  async getRealtimeMetrics(@Query('tenantId') tenantId: string) {
    return this.analyticsService.getRealtimeMetrics(tenantId);
  }

  @Post('events')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Track an analytics event' })
  @ApiResponse({ status: 201, description: 'Event tracked' })
  async trackEvent(@Body() body: TrackEventDto) {
    return this.analyticsService.trackEvent(
      body.tenantId,
      body.eventType,
      body.entity,
      body.entityId,
      body.properties,
    );
  }
}
