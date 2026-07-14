import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/database/prisma.service';
import * as nodemailer from 'nodemailer';
import { v4 as uuidv4 } from 'uuid';

export type NotificationType =
  | 'CONVERSATION_STARTED'
  | 'CONVERSATION_RECEIVED'
  | 'CONVERSATION_ESCALATED'
  | 'CONVERSATION_RESOLVED'
  | 'APPOINTMENT_CREATED'
  | 'APPOINTMENT_CONFIRMED'
  | 'APPOINTMENT_CANCELLED'
  | 'APPOINTMENT_REMINDER'
  | 'QUOTE_SENT'
  | 'QUOTE_ACCEPTED'
  | 'QUOTE_EXPIRED'
  | 'SYSTEM_ALERT'
  | 'PAYMENT_RECEIVED'
  | 'PAYMENT_FAILED'
  | 'SUBSCRIPTION_EXPIRING'
  | 'CUSTOM';

export interface NotificationFilters {
  type?: NotificationType;
  isRead?: boolean;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private readonly transporter: nodemailer.Transporter;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.transporter = nodemailer.createTransport({
      host: this.config.get('SMTP_HOST', 'smtp.gmail.com'),
      port: parseInt(this.config.get('SMTP_PORT', '587')),
      secure: this.config.get('SMTP_SECURE', 'false') === 'true',
      auth: {
        user: this.config.get('SMTP_USER'),
        pass: this.config.get('SMTP_PASS'),
      },
      tls: {
        rejectUnauthorized: this.config.get('SMTP_TLS_REJECT_UNAUTHORIZED', 'true') === 'true',
      },
    });
  }

  async createNotification(
    tenantId: string,
    userId: string | null,
    type: NotificationType,
    title: string,
    message: string,
    data?: Record<string, any>,
  ) {
    this.logger.log(`Creating notification: ${type} for tenant: ${tenantId}`);

    const notification = await this.prisma.notification.create({
      data: {
        id: uuidv4(),
        tenantId,
        userId,
        type,
        title,
        message,
        data: data || {},
        isRead: false,
        createdAt: new Date(),
      },
    });

    // Update unread count in Redis
    await this.updateUnreadCount(tenantId, userId);

    return notification;
  }

  async getNotifications(tenantId: string, userId?: string, filters?: NotificationFilters) {
    const page = filters?.page || 1;
    const limit = filters?.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };

    if (userId) {
      where.userId = userId;
    }

    if (filters?.type) {
      where.type = filters.type;
    }

    if (filters?.isRead !== undefined) {
      where.isRead = filters.isRead;
    }

    if (filters?.startDate || filters?.endDate) {
      where.createdAt = {};
      if (filters.startDate) where.createdAt.gte = filters.startDate;
      if (filters.endDate) where.createdAt.lte = filters.endDate;
    }

    const [notifications, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({
        where: { ...where, isRead: false },
      }),
    ]);

    return {
      notifications,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      unreadCount,
    };
  }

  async markAsRead(id: string, tenantId: string) {
    const notification = await this.prisma.notification.findFirst({
      where: { id, tenantId },
    });

    if (!notification) {
      throw new NotFoundException(`Notification ${id} not found`);
    }

    const updated = await this.prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
    });

    await this.updateUnreadCount(tenantId, notification.userId);

    return updated;
  }

  async markAllAsRead(tenantId: string, userId?: string) {
    const where: any = { tenantId, isRead: false };
    if (userId) where.userId = userId;

    await this.prisma.notification.updateMany({
      where,
      data: { isRead: true, readAt: new Date() },
    });

    await this.updateUnreadCount(tenantId, userId);

    return { updated: true };
  }

  async getUnreadCount(tenantId: string, userId?: string) {
    const where: any = { tenantId, isRead: false };
    if (userId) where.userId = userId;

    const count = await this.prisma.notification.count({ where });
    return { count };
  }

  async sendEmail(to: string, subject: string, html: string, text?: string) {
    this.logger.log(`Sending email to: ${to}`);

    try {
      const result = await this.transporter.sendMail({
        from: this.config.get('SMTP_FROM', 'AI Employee <noreply@ai-employee.com>'),
        to,
        subject,
        html,
        text,
      });

      this.logger.log(`Email sent: ${result.messageId}`);
      return { success: true, messageId: result.messageId };
    } catch (error) {
      this.logger.error(`Failed to send email:`, error);
      return { success: false, error: error.message };
    }
  }

  async processEvent(event: {
    type: string;
    tenantId: string;
    userId?: string;
    data: Record<string, any>;
  }) {
    this.logger.log(`Processing event: ${event.type}`);

    const notificationMap: Record<string, { title: string; message: string; type: NotificationType }> = {
      'conversation.started': {
        title: 'New Conversation',
        message: `A new conversation has started on ${event.data.channel || 'webchat'}`,
        type: 'CONVERSATION_STARTED',
      },
      'conversation.received': {
        title: 'New Message',
        message: `New message from ${event.data.customerName || 'customer'}`,
        type: 'CONVERSATION_RECEIVED',
      },
      'conversation.escalated': {
        title: 'Conversation Escalated',
        message: `A conversation has been escalated to human agent`,
        type: 'CONVERSATION_ESCALATED',
      },
      'conversation.resolved': {
        title: 'Conversation Resolved',
        message: `A conversation has been resolved`,
        type: 'CONVERSATION_RESOLVED',
      },
      'appointment.created': {
        title: 'Appointment Created',
        message: `New appointment scheduled for ${event.data.date || 'TBD'}`,
        type: 'APPOINTMENT_CREATED',
      },
      'appointment.confirmed': {
        title: 'Appointment Confirmed',
        message: `Appointment has been confirmed`,
        type: 'APPOINTMENT_CONFIRMED',
      },
      'appointment.cancelled': {
        title: 'Appointment Cancelled',
        message: `An appointment has been cancelled`,
        type: 'APPOINTMENT_CANCELLED',
      },
      'appointment.reminder': {
        title: 'Appointment Reminder',
        message: `Reminder: Appointment in ${event.data.timeUntil || '1 hour'}`,
        type: 'APPOINTMENT_REMINDER',
      },
      'quote.sent': {
        title: 'Quote Sent',
        message: `A quote has been sent to ${event.data.customerName || 'customer'}`,
        type: 'QUOTE_SENT',
      },
      'quote.accepted': {
        title: 'Quote Accepted',
        message: `A quote has been accepted by ${event.data.customerName || 'customer'}`,
        type: 'QUOTE_ACCEPTED',
      },
      'quote.expired': {
        title: 'Quote Expired',
        message: `A quote has expired`,
        type: 'QUOTE_EXPIRED',
      },
      'payment.received': {
        title: 'Payment Received',
        message: `Payment of ${event.data.amount || 'N/A'} received`,
        type: 'PAYMENT_RECEIVED',
      },
      'payment.failed': {
        title: 'Payment Failed',
        message: `Payment processing failed`,
        type: 'PAYMENT_FAILED',
      },
      'subscription.expiring': {
        title: 'Subscription Expiring',
        message: `Your subscription will expire in ${event.data.daysLeft || 'N/A'} days`,
        type: 'SUBSCRIPTION_EXPIRING',
      },
    };

    const mapping = notificationMap[event.type];
    if (!mapping) {
      this.logger.warn(`No notification mapping for event type: ${event.type}`);
      return null;
    }

    return this.createNotification(
      event.tenantId,
      event.userId || null,
      mapping.type,
      mapping.title,
      mapping.message,
      event.data,
    );
  }

  private async updateUnreadCount(tenantId: string, userId?: string | null) {
    try {
      const where: any = { tenantId, isRead: false };
      if (userId) where.userId = userId;

      const count = await this.prisma.notification.count({ where });

      // Store in Redis for fast access
      const redisKey = userId
        ? `unread:${tenantId}:${userId}`
        : `unread:${tenantId}`;

      // Redis would be set here if Redis client was injected
      this.logger.debug(`Unread count for ${redisKey}: ${count}`);
    } catch (error) {
      this.logger.error('Failed to update unread count:', error);
    }
  }
}
