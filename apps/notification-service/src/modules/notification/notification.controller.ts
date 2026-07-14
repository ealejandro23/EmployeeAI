import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { NotificationService, NotificationFilters } from './notification.service';
import {
  GetNotificationsDto,
  SendEmailDto,
} from './dto';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  @ApiOperation({ summary: 'Get notifications' })
  @ApiResponse({ status: 200, description: 'Notifications retrieved successfully' })
  async getNotifications(
    @Query('tenantId') tenantId: string,
    @Query('userId') userId?: string,
    @Query('type') type?: string,
    @Query('isRead') isRead?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    const filters: NotificationFilters = {
      type: type as any,
      isRead: isRead !== undefined ? isRead === 'true' : undefined,
      page,
      limit,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
    };

    return this.notificationService.getNotifications(tenantId, userId, filters);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get unread notification count' })
  @ApiResponse({ status: 200, description: 'Unread count retrieved' })
  async getUnreadCount(
    @Query('tenantId') tenantId: string,
    @Query('userId') userId?: string,
  ) {
    return this.notificationService.getUnreadCount(tenantId, userId);
  }

  @Put(':id/read')
  @ApiOperation({ summary: 'Mark notification as read' })
  @ApiResponse({ status: 200, description: 'Notification marked as read' })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  async markAsRead(
    @Param('id') id: string,
    @Query('tenantId') tenantId: string,
  ) {
    return this.notificationService.markAsRead(id, tenantId);
  }

  @Put('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all notifications as read' })
  @ApiResponse({ status: 200, description: 'All notifications marked as read' })
  async markAllAsRead(
    @Query('tenantId') tenantId: string,
    @Query('userId') userId?: string,
  ) {
    return this.notificationService.markAllAsRead(tenantId, userId);
  }

  @Post('send-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send an email notification' })
  @ApiResponse({ status: 200, description: 'Email sent successfully' })
  async sendEmail(@Body() body: SendEmailDto) {
    if (!body.to || !body.subject || !body.html) {
      throw new BadRequestException('to, subject, and html are required');
    }

    return this.notificationService.sendEmail(body.to, body.subject, body.html, body.text);
  }
}
