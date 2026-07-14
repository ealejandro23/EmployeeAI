import { Controller, Get, Put, Post, Body, Param, Query, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { NotificationService } from './notification.service';
import { QueryNotificationDto, SendEmailDto } from './dto';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  @ApiOperation({ summary: 'Get paginated list of notifications' })
  async getAll(@Query() query: QueryNotificationDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    return this.notificationService.getAll(tenantId, userId, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get unread notification count' })
  async getUnreadCount(@Req() req: any) {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    return this.notificationService.getUnreadCount(tenantId, userId);
  }

  @Put(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  async markAsRead(@Param('id') id: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.notificationService.markAsRead(id, tenantId);
  }

  @Put('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  async markAllAsRead(@Req() req: any) {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    return this.notificationService.markAllAsRead(tenantId, userId);
  }

  @Post('send-email')
  @ApiOperation({ summary: 'Send an email notification' })
  async sendEmail(@Body() data: SendEmailDto) {
    return this.notificationService.sendEmail(data.to, data.subject, data.html);
  }
}
