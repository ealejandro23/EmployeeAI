import { Controller, Post, Get, Req, Res, Query, Body } from '@nestjs/common';
import { Response, Request } from 'express';
import { Public } from '../../../../libs/shared/src';
import { VoiceService } from '../voice.service';

@Controller('voice/webhook')
export class TwilioWebhookController {
  constructor(private voiceService: VoiceService) {}

  @Post('voice')
  @Public()
  async handleVoiceWebhook(@Req() req: Request, @Res() res: Response) {
    const { From, To, CallSid, CallStatus } = req.body;

    const twiml = await this.voiceService.handleIncomingCall(From, To, CallSid);

    res.type('text/xml');
    res.send(twiml);
  }

  @Post('gather')
  @Public()
  async handleGather(@Req() req: Request, @Res() res: Response) {
    const { SpeechResult, Confidence, CallSid } = req.body;

    const twiml = await this.voiceService.processSpeechResult(
      CallSid,
      SpeechResult,
      parseFloat(Confidence),
    );

    res.type('text/xml');
    res.send(twiml);
  }

  @Post('status')
  @Public()
  async handleStatus(@Req() req: Request) {
    const { CallSid, CallStatus, CallDuration } = req.body;
    await this.voiceService.handleCallStatus({ CallSid, CallStatus, CallDuration });
    return { status: 'ok' };
  }
}
