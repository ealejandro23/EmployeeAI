import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Twilio from 'twilio';
import * as amqplib from 'amqplib';
import { PrismaService } from '../../common/database/prisma.service';

@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);
  private twilioClient: Twilio.Twilio | null = null;
  private rabbitConnection: amqplib.Connection | null = null;
  private rabbitChannel: amqplib.Channel | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  private getTwilioClient(): Twilio.Twilio {
    if (this.twilioClient) return this.twilioClient;
    const accountSid = this.config.get<string>('TWILIO_ACCOUNT_SID');
    const authToken = this.config.get<string>('TWILIO_AUTH_TOKEN');
    this.twilioClient = Twilio(accountSid, authToken);
    return this.twilioClient;
  }

  private async getRabbitChannel(): Promise<amqplib.Channel> {
    if (this.rabbitChannel) return this.rabbitChannel;
    const url = this.config.get<string>('RABBITMQ_URL', 'amqp://localhost:5672');
    this.rabbitConnection = await amqplib.connect(url);
    this.rabbitChannel = await this.rabbitConnection.createChannel();
    return this.rabbitChannel;
  }

  private async publishEvent(routingKey: string, data: Record<string, unknown>) {
    try {
      const channel = await this.getRabbitChannel();
      const exchange = 'voice_events';
      await channel.assertExchange(exchange, 'topic', { durable: true });
      channel.publish(exchange, routingKey, Buffer.from(JSON.stringify(data)));
    } catch (error) {
      this.logger.error(`Failed to publish event to ${routingKey}`, error);
    }
  }

  private async getTwilioCredentials(tenantId: string) {
    const integration = await this.prisma.integration.findFirst({
      where: {
        tenantId,
        type: 'TWILIO',
        isActive: true,
      },
    });

    if (!integration) {
      throw new Error(`No active Twilio integration found for tenant ${tenantId}`);
    }

    return {
      accountSid: integration.config?.accountSid as string,
      authToken: integration.config?.authToken as string,
      phoneNumber: integration.config?.phoneNumber as string,
    };
  }

  async createCall(
    from: string,
    to: string,
    tenantId: string,
  ): Promise<{ callSid: string; status: string }> {
    const credentials = await this.getTwilioCredentials(tenantId);
    const baseUrl = this.config.get<string>('BASE_URL', 'http://localhost:3012');
    const client = Twilio(credentials.accountSid, credentials.authToken);

    const call = await client.calls.create({
      to,
      from,
      url: `${baseUrl}/api/v1/voice/webhook/voice`,
      statusCallback: `${baseUrl}/api/v1/voice/webhook/status`,
      statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
      statusCallbackMethod: 'POST',
      machineDetection: 'DetectMessageEnd',
      record: true,
    });

    await this.prisma.voiceCall.create({
      data: {
        tenantId,
        from,
        to,
        direction: 'OUTBOUND',
        twilioCallSid: call.sid,
        status: 'INITIATED',
        metadata: {
          startTime: new Date().toISOString(),
        },
      },
    });

    await this.publishEvent('call.initiated', {
      tenantId,
      callSid: call.sid,
      from,
      to,
      direction: 'OUTBOUND',
      timestamp: new Date().toISOString(),
    });

    this.logger.log(`Call initiated: ${call.sid} from ${from} to ${to}`);

    return { callSid: call.sid, status: 'initiated' };
  }

  async handleIncomingCall(
    from: string,
    to: string,
    callSid: string,
  ): Promise<string> {
    this.logger.log(`Incoming call from ${from} to ${to}: ${callSid}`);

    const integration = await this.prisma.integration.findFirst({
      where: {
        type: 'TWILIO',
        isActive: true,
        config: { path: ['phoneNumber'], equals: to },
      },
    });

    const tenantId = integration?.tenantId || 'unknown';

    await this.prisma.voiceCall.create({
      data: {
        tenantId,
        from,
        to,
        direction: 'INBOUND',
        twilioCallSid: callSid,
        status: 'ANSWERED',
        metadata: {
          startTime: new Date().toISOString(),
        },
      },
    });

    await this.publishEvent('call.received', {
      tenantId,
      callSid,
      from,
      to,
      direction: 'INBOUND',
      timestamp: new Date().toISOString(),
    });

    return this.generateTwiMLResponse(
      'Bienvenido. Por favor, díganos en qué podemos ayudarle.',
      callSid,
    );
  }

  generateTwiMLResponse(speech: string, conversationId: string): string {
    const baseUrl = this.config.get<string>('BASE_URL', 'http://localhost:3012');
    const gatherUrl = `${baseUrl}/api/v1/voice/webhook/gather`;

    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="alice" language="es">${this.escapeXml(speech)}</Say>
  <Gather input="speech" action="${gatherUrl}" method="POST" language="es-AR" speechTimeout="auto" enhanced="true">
    <Say voice="alice" language="es">Por favor, hable ahora.</Say>
  </Gather>
  <Say voice="alice" language="es">No detectamos audio. Intente nuevamente.</Say>
  <Redirect>${gatherUrl}?CallSid=${conversationId}</Redirect>
</Response>`;

    return twiml;
  }

  async processSpeechResult(
    conversationId: string,
    speechResult: string,
    confidence: number,
  ): Promise<string> {
    this.logger.log(`Speech result for ${conversationId}: "${speechResult}" (confidence: ${confidence})`);

    const call = await this.prisma.voiceCall.findFirst({
      where: { twilioCallSid: conversationId },
    });

    if (!call) {
      this.logger.warn(`No call found for ${conversationId}`);
      return this.generateTwiMLResponse(
        'Disculpe, no pudimos procesar su llamada. Intente más tarde.',
        conversationId,
      );
    }

    await this.prisma.voiceCall.update({
      where: { id: call.id },
      data: {
        metadata: {
          ...(call.metadata as Record<string, unknown> || {}),
          speechResults: [
            ...((call.metadata as Record<string, unknown>)?.speechResults as Array<{ text: string; confidence: number }> || []),
            { text: speechResult, confidence },
          ],
        },
      },
    });

    await this.publishEvent('speech.received', {
      tenantId: call.tenantId,
      callSid: conversationId,
      speechResult,
      confidence,
      timestamp: new Date().toISOString(),
    });

    const aiResponse = await this.getAIResponse(call.tenantId, speechResult, conversationId);

    return this.generateTwiMLResponse(aiResponse, conversationId);
  }

  async handleCallStatus(data: {
    CallSid: string;
    CallStatus: string;
    CallDuration?: string;
  }): Promise<void> {
    this.logger.log(`Call status update: ${data.CallSid} -> ${data.CallStatus}`);

    const statusMap: Record<string, string> = {
      initiatied: 'INITIATED',
      ringing: 'RINGING',
      'in-progress': 'ANSWERED',
      completed: 'COMPLETED',
      busy: 'BUSY',
      'no-answer': 'NO_ANSWER',
      failed: 'FAILED',
      canceled: 'CANCELED',
      'machine-detected': 'VOICEMAIL',
    };

    const mappedStatus = statusMap[data.CallStatus] || data.CallStatus.toUpperCase();

    const call = await this.prisma.voiceCall.findFirst({
      where: { twilioCallSid: data.CallSid },
    });

    if (call) {
      const metadata = (call.metadata as Record<string, unknown>) || {};
      await this.prisma.voiceCall.update({
        where: { id: call.id },
        data: {
          status: mappedStatus,
          duration: data.CallDuration ? parseInt(data.CallDuration, 10) : null,
          endTime: ['COMPLETED', 'BUSY', 'NO_ANSWER', 'FAILED', 'CANCELED'].includes(mappedStatus)
            ? new Date()
            : undefined,
          metadata: {
            ...metadata,
            statusUpdates: [
              ...(metadata.statusUpdates as Array<{ status: string; timestamp: string }> || []),
              { status: data.CallStatus, timestamp: new Date().toISOString() },
            ],
          },
        },
      });

      await this.publishEvent('call.status', {
        tenantId: call.tenantId,
        callSid: data.CallSid,
        status: mappedStatus,
        duration: data.CallDuration,
        timestamp: new Date().toISOString(),
      });
    }
  }

  private async getAIResponse(tenantId: string, speech: string, conversationId: string): Promise<string> {
    try {
      const clientServiceUrl = this.config.get<string>('AI_AGENT_SERVICE_URL', 'http://localhost:3005');
      const response = await fetch(`${clientServiceUrl}/api/v1/ai-agent/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-id': tenantId,
          'x-conversation-id': conversationId,
        },
        body: JSON.stringify({
          message: speech,
          channel: 'voice',
          conversationId,
        }),
      });

      if (!response.ok) {
        throw new Error(`AI Agent responded with ${response.status}`);
      }

      const data = await response.json() as { reply?: string; response?: string };
      return data.reply || data.response || 'Disculpe, no pude procesar su solicitud.';
    } catch (error) {
      this.logger.error('Failed to get AI response', error);
      return 'Disculpe, tuvimos un problema al procesar su mensaje. Por favor, intente nuevamente.';
    }
  }

  private escapeXml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }
}
