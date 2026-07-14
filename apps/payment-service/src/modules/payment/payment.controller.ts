import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Req,
  HttpCode,
  HttpStatus,
  BadRequestException,
  RawBodyRequest,
} from '@nestjs/common';
import { Request } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { PaymentService } from './payment.service';
import {
  CreateCheckoutDto,
  CreateSubscriptionDto,
  ChangePlanDto,
  CreatePortalSessionDto,
} from './dto';

@ApiTags('payments')
@ApiBearerAuth()
@Controller('payment')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post('checkout')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a Stripe checkout session' })
  @ApiResponse({ status: 201, description: 'Checkout session created' })
  async createCheckoutSession(@Body() body: CreateCheckoutDto) {
    return this.paymentService.createCheckoutSession(
      body.tenantId,
      body.planId,
      body.successUrl,
      body.cancelUrl,
    );
  }

  @Post('subscription')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a subscription directly' })
  @ApiResponse({ status: 201, description: 'Subscription created' })
  async createSubscription(@Body() body: CreateSubscriptionDto) {
    return this.paymentService.createSubscription(body.tenantId, body.planId);
  }

  @Post('subscription/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel the current subscription' })
  @ApiResponse({ status: 200, description: 'Subscription canceled at period end' })
  async cancelSubscription(@Body() body: { tenantId: string }) {
    return this.paymentService.cancelSubscription(body.tenantId);
  }

  @Post('subscription/change-plan')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change subscription plan (upgrade/downgrade)' })
  @ApiResponse({ status: 200, description: 'Plan changed successfully' })
  async changePlan(@Body() body: ChangePlanDto) {
    return this.paymentService.changePlan(body.tenantId, body.newPlanId);
  }

  @Get('subscription/status')
  @ApiOperation({ summary: 'Get current subscription status' })
  @ApiResponse({ status: 200, description: 'Subscription status returned' })
  async getSubscriptionStatus(@Query('tenantId') tenantId: string) {
    return this.paymentService.getSubscriptionStatus(tenantId);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get payment history' })
  @ApiResponse({ status: 200, description: 'Payment history returned' })
  async getPaymentHistory(
    @Query('tenantId') tenantId: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.paymentService.getPaymentHistory(tenantId, page, limit);
  }

  @Post('portal')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a Stripe customer portal session' })
  @ApiResponse({ status: 201, description: 'Portal session created' })
  async createPortalSession(@Body() body: CreatePortalSessionDto) {
    return this.paymentService.createPortalSession(body.tenantId, body.returnUrl);
  }

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Handle Stripe webhook events' })
  @ApiResponse({ status: 200, description: 'Webhook processed' })
  async handleWebhook(@Req() req: RawBodyRequest<Request>) {
    const signature = req.headers['stripe-signature'] as string;

    if (!signature) {
      throw new BadRequestException('Missing stripe-signature header');
    }

    if (!req.rawBody) {
      throw new BadRequestException('Missing request body');
    }

    try {
      const event = await this.paymentService.verifyWebhookSignature(
        req.rawBody,
        signature,
      );

      const result = await this.paymentService.handleWebhook(event);

      return { received: true, ...result };
    } catch (error) {
      throw new BadRequestException(`Webhook verification failed: ${error.message}`);
    }
  }
}
