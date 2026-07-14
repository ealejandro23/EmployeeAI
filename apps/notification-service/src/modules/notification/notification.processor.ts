import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as amqplib from 'amqplib';
import { NotificationService } from './notification.service';

@Injectable()
export class NotificationProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationProcessor.name);
  private connection: amqplib.Connection | null = null;
  private channel: amqplib.Channel | null = null;
  private readonly exchangeName = 'ai-employee-events';
  private readonly queueName = 'notification-service-queue';
  private readonly routingKeys = [
    'conversation.*',
    'appointment.*',
    'quote.*',
    'payment.*',
    'subscription.*',
  ];

  constructor(
    private readonly notificationService: NotificationService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit() {
    const rabbitmqUrl = this.config.get('RABBITMQ_URL', 'amqp://localhost:5672');

    try {
      this.connection = await amqplib.connect(rabbitmqUrl);
      this.channel = await this.connection.createChannel();

      await this.channel.assertExchange(this.exchangeName, 'topic', { durable: true });
      await this.channel.assertQueue(this.queueName, {
        durable: true,
        arguments: {
          'x-message-ttl': 86400000, // 24 hours
        },
      });

      for (const routingKey of this.routingKeys) {
        await this.channel.bindQueue(this.queueName, this.exchangeName, routingKey);
      }

      await this.channel.consume(this.queueName, async (msg) => {
        if (!msg) return;

        try {
          const content = JSON.parse(msg.content.toString());
          this.logger.log(`Received event: ${msg.fields.routingKey}`);

          await this.notificationService.processEvent({
            type: msg.fields.routingKey,
            tenantId: content.tenantId,
            userId: content.userId,
            data: content.data || content,
          });

          this.channel.ack(msg);
        } catch (error) {
          this.logger.error(`Failed to process message:`, error);
          // Nack and requeue with limit
          this.channel.nack(msg, false, false);
        }
      });

      this.logger.log('Notification processor started, consuming events from RabbitMQ');
    } catch (error) {
      this.logger.error('Failed to connect to RabbitMQ, processor will retry:', error.message);
      // Retry connection after delay
      setTimeout(() => this.onModuleInit(), 5000);
    }
  }

  async onModuleDestroy() {
    try {
      if (this.channel) await this.channel.close();
      if (this.connection) await this.connection.close();
    } catch (error) {
      this.logger.error('Error closing RabbitMQ connection:', error);
    }
  }
}
