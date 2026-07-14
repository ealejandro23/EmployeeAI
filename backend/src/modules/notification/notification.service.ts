import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/database/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { NotificationType, QueryNotificationDto } from './dto';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private config: ConfigService,
  ) {}

  async create(
    tenantId: string,
    userId: string | undefined,
    type: NotificationType,
    title: string,
    message: string,
    data?: Record<string, any>,
  ) {
    const notification = await this.prisma.notification.create({
      data: {
        tenantId,
        userId: userId || undefined,
        type,
        title,
        message,
        data: data ? JSON.stringify(data) : undefined,
      },
    });

    if (userId) {
      await this.redis.incr(`notifications:unread:${tenantId}:${userId}`);
      await this.redis.del(`notifications:list:${tenantId}:${userId}`);
    } else {
      await this.redis.del(`notifications:unread:${tenantId}:all`);
      await this.redis.del(`notifications:list:${tenantId}:all`);
    }

    this.logger.log(`Notification created: ${type} for tenant ${tenantId}`);
    return notification;
  }

  async getAll(tenantId: string, userId: string | undefined, query: QueryNotificationDto) {
    const { page = 1, limit = 20, type, unreadOnly, userId: filterUserId } = query;
    const skip = (page - 1) * limit;
    const targetUserId = userId || filterUserId;

    const where: any = { tenantId };
    if (targetUserId) where.userId = targetUserId;
    if (type) where.type = type;
    if (unreadOnly) where.isRead = false;

    const [notifications, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notification.count({ where }),
    ]);

    return {
      data: notifications,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getUnreadCount(tenantId: string, userId: string) {
    if (userId) {
      const count = await this.prisma.notification.count({
        where: { tenantId, userId, isRead: false },
      });
      return { count };
    }

    const count = await this.prisma.notification.count({
      where: { tenantId, isRead: false },
    });
    return { count };
  }

  async markAsRead(id: string, tenantId: string) {
    const notification = await this.prisma.notification.findFirst({
      where: { id, tenantId },
    });
    if (!notification) throw new NotFoundException(`Notification ${id} not found`);

    const updated = await this.prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });

    if (notification.userId) {
      await this.redis.del(`notifications:unread:${tenantId}:${notification.userId}`);
    }

    return updated;
  }

  async markAllAsRead(tenantId: string, userId: string) {
    await this.prisma.notification.updateMany({
      where: {
        tenantId,
        userId: userId || undefined,
        isRead: false,
      },
      data: { isRead: true },
    });

    if (userId) {
      await this.redis.del(`notifications:unread:${tenantId}:${userId}`);
    }

    return { message: 'All notifications marked as read' };
  }

  async sendEmail(to: string, subject: string, html: string) {
    const smtpHost = this.config.get('SMTP_HOST');
    const smtpPort = this.config.get('SMTP_PORT');
    const smtpUser = this.config.get('SMTP_USER');
    const smtpPass = this.config.get('SMTP_PASS');

    if (!smtpHost || !smtpUser || !smtpPass) {
      this.logger.warn('SMTP not configured, email not sent');
      return { sent: false, message: 'SMTP not configured' };
    }

    try {
      const nodemailer = await import('nodemailer');
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(smtpPort) || 587,
        secure: Number(smtpPort) === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      await transporter.sendMail({
        from: this.config.get('SMTP_FROM', smtpUser),
        to,
        subject,
        html,
      });

      this.logger.log(`Email sent to ${to}: ${subject}`);
      return { sent: true, message: 'Email sent successfully' };
    } catch (error) {
      this.logger.error(`Failed to send email: ${error.message}`);
      return { sent: false, message: error.message };
    }
  }

  async handleConversationStarted(tenantId: string, conversationId: string, channel: string) {
    return this.create(
      tenantId,
      undefined,
      NotificationType.CONVERSATION_STARTED,
      'New Conversation',
      `New ${channel} conversation started`,
      { conversationId, channel },
    );
  }

  async handleAppointmentCreated(tenantId: string, appointmentId: string, title: string) {
    return this.create(
      tenantId,
      undefined,
      NotificationType.APPOINTMENT_CREATED,
      'Appointment Scheduled',
      `New appointment: ${title}`,
      { appointmentId },
    );
  }

  async handleQuoteSent(tenantId: string, quoteId: string, customerName: string) {
    return this.create(
      tenantId,
      undefined,
      NotificationType.QUOTE_SENT,
      'Quote Sent',
      `Quote sent to ${customerName}`,
      { quoteId, customerName },
    );
  }
}
