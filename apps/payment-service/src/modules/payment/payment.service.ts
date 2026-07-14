import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/database/prisma.service';
import Stripe from 'stripe';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);
  private readonly stripe: Stripe;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.stripe = new Stripe(this.config.get('STRIPE_SECRET_KEY', ''), {
      apiVersion: '2024-02-15',
    });
  }

  private async getOrCreateStripeCustomer(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant ${tenantId} not found`);
    }

    if (tenant.stripeCustomerId) {
      return { customerId: tenant.stripeCustomerId, email: tenant.email };
    }

    // Create new Stripe customer
    const customer = await this.stripe.customers.create({
      email: tenant.email,
      name: tenant.name,
      metadata: {
        tenantId,
      },
    });

    // Update tenant with Stripe customer ID
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { stripeCustomerId: customer.id },
    });

    return { customerId: customer.id, email: tenant.email };
  }

  async createCheckoutSession(
    tenantId: string,
    planId: string,
    successUrl: string,
    cancelUrl: string,
  ) {
    this.logger.log(`Creating checkout session for tenant: ${tenantId}, plan: ${planId}`);

    const { customerId } = await this.getOrCreateStripeCustomer(tenantId);

    // Get plan details
    const plan = await this.prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) {
      throw new NotFoundException(`Plan ${planId} not found`);
    }

    if (!plan.stripePriceId) {
      throw new BadRequestException('Plan does not have a Stripe price configured');
    }

    const session = await this.stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [
        {
          price: plan.stripePriceId,
          quantity: 1,
        },
      ],
      success_url: `${successUrl}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: cancelUrl,
      metadata: {
        tenantId,
        planId,
      },
      subscription_data: {
        metadata: {
          tenantId,
          planId,
        },
        trial_period_days: plan.trialDays || 14,
      },
    });

    // Store payment record
    await this.prisma.payment.create({
      data: {
        id: uuidv4(),
        tenantId,
        stripeSessionId: session.id,
        amount: 0,
        currency: session.currency || 'usd',
        status: 'PENDING',
        type: 'CHECKOUT',
        metadata: { planId },
      },
    });

    return {
      sessionId: session.id,
      url: session.url,
    };
  }

  async createSubscription(tenantId: string, planId: string) {
    this.logger.log(`Creating subscription for tenant: ${tenantId}, plan: ${planId}`);

    const { customerId } = await this.getOrCreateStripeCustomer(tenantId);

    const plan = await this.prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) {
      throw new NotFoundException(`Plan ${planId} not found`);
    }

    if (!plan.stripePriceId) {
      throw new BadRequestException('Plan does not have a Stripe price configured');
    }

    // Check for existing active subscription
    const existing = await this.prisma.subscription.findFirst({
      where: {
        tenantId,
        status: { in: ['ACTIVE', 'TRIALING'] },
      },
    });

    if (existing) {
      throw new BadRequestException('Tenant already has an active subscription');
    }

    const subscription = await this.stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: plan.stripePriceId }],
      payment_behavior: 'default_incomplete',
      payment_settings: { save_default_payment_method: 'on_subscription' },
      expand: ['latest_invoice.payment_intent'],
      metadata: {
        tenantId,
        planId,
      },
      trial_period_days: plan.trialDays || 14,
    });

    // Store subscription in database
    const dbSubscription = await this.prisma.subscription.create({
      data: {
        id: uuidv4(),
        tenantId,
        planId,
        stripeSubscriptionId: subscription.id,
        stripeCustomerId: customerId,
        status: subscription.status.toUpperCase() as any,
        currentPeriodStart: new Date(subscription.current_period_start * 1000),
        currentPeriodEnd: new Date(subscription.current_period_end * 1000),
        trialEnd: subscription.trial_end ? new Date(subscription.trial_end * 1000) : null,
        cancelAtPeriodEnd: subscription.cancel_at_period_end,
      },
    });

    return {
      subscription: dbSubscription,
      clientSecret: (subscription.latest_invoice as any)?.payment_intent?.client_secret || null,
    };
  }

  async cancelSubscription(tenantId: string) {
    this.logger.log(`Cancelling subscription for tenant: ${tenantId}`);

    const subscription = await this.prisma.subscription.findFirst({
      where: {
        tenantId,
        status: { in: ['ACTIVE', 'TRIALING'] },
      },
    });

    if (!subscription) {
      throw new NotFoundException('No active subscription found');
    }

    // Cancel at period end (don't immediately revoke access)
    await this.stripe.subscriptions.update(subscription.stripeSubscriptionId, {
      cancel_at_period_end: true,
    });

    const updated = await this.prisma.subscription.update({
      where: { id: subscription.id },
      data: { cancelAtPeriodEnd: true },
    });

    return updated;
  }

  async changePlan(tenantId: string, newPlanId: string) {
    this.logger.log(`Changing plan for tenant: ${tenantId} to plan: ${newPlanId}`);

    const currentSubscription = await this.prisma.subscription.findFirst({
      where: {
        tenantId,
        status: { in: ['ACTIVE', 'TRIALING'] },
      },
    });

    if (!currentSubscription) {
      throw new NotFoundException('No active subscription found');
    }

    const newPlan = await this.prisma.plan.findUnique({ where: { id: newPlanId } });
    if (!newPlan) {
      throw new NotFoundException(`Plan ${newPlanId} not found`);
    }

    if (!newPlan.stripePriceId) {
      throw new BadRequestException('New plan does not have a Stripe price configured');
    }

    // Get current Stripe subscription to find the subscription item
    const stripeSubscription = await this.stripe.subscriptions.retrieve(
      currentSubscription.stripeSubscriptionId,
    );

    if (!stripeSubscription.items.data.length) {
      throw new BadRequestException('No subscription items found');
    }

    const subscriptionItemId = stripeSubscription.items.data[0].id;

    // Update subscription in Stripe
    const updatedStripe = await this.stripe.subscriptions.update(
      currentSubscription.stripeSubscriptionId,
      {
        items: [
          {
            id: subscriptionItemId,
            price: newPlan.stripePriceId,
          },
        ],
        proration_behavior: 'create_prorations',
        metadata: {
          tenantId,
          planId: newPlanId,
        },
      },
    );

    // Update in database
    const updated = await this.prisma.subscription.update({
      where: { id: currentSubscription.id },
      data: {
        planId: newPlanId,
        status: updatedStripe.status.toUpperCase() as any,
        currentPeriodStart: new Date(updatedStripe.current_period_start * 1000),
        currentPeriodEnd: new Date(updatedStripe.current_period_end * 1000),
        cancelAtPeriodEnd: updatedStripe.cancel_at_period_end,
      },
    });

    // Update tenant plan
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { planId: newPlanId },
    });

    return updated;
  }

  async handleWebhook(event: Stripe.Event) {
    this.logger.log(`Processing webhook event: ${event.type}`);

    switch (event.type) {
      case 'checkout.session.completed':
        return this.handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session);

      case 'invoice.paid':
        return this.handleInvoicePaid(event.data.object as Stripe.Invoice);

      case 'invoice.payment_failed':
        return this.handleInvoicePaymentFailed(event.data.object as Stripe.Invoice);

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        return this.handleSubscriptionUpdated(event.data.object as Stripe.Subscription);

      case 'customer.subscription.deleted':
        return this.handleSubscriptionDeleted(event.data.object as Stripe.Subscription);

      case 'payment_intent.succeeded':
        return this.handlePaymentIntentSucceeded(event.data.object as Stripe.PaymentIntent);

      case 'payment_intent.payment_failed':
        return this.handlePaymentIntentFailed(event.data.object as Stripe.PaymentIntent);

      default:
        this.logger.log(`Unhandled webhook event type: ${event.type}`);
        return { received: true };
    }
  }

  private async handleCheckoutCompleted(session: Stripe.Checkout.Session) {
    const tenantId = session.metadata?.tenantId;
    if (!tenantId) return;

    await this.prisma.payment.updateMany({
      where: { stripeSessionId: session.id },
      data: {
        status: 'COMPLETED',
        stripePaymentIntentId: session.payment_intent as string,
      },
    });

    this.logger.log(`Checkout completed for tenant: ${tenantId}`);
    return { processed: true };
  }

  private async handleInvoicePaid(invoice: Stripe.Invoice) {
    const subscriptionId = invoice.subscription as string;
    if (!subscriptionId) return;

    const subscription = await this.prisma.subscription.findFirst({
      where: { stripeSubscriptionId: subscriptionId },
    });

    if (!subscription) return;

    await this.prisma.payment.create({
      data: {
        id: uuidv4(),
        tenantId: subscription.tenantId,
        stripePaymentIntentId: invoice.payment_intent as string,
        amount: invoice.amount_paid / 100,
        currency: invoice.currency,
        status: 'COMPLETED',
        type: 'SUBSCRIPTION',
        metadata: {
          invoiceId: invoice.id,
          subscriptionId: subscription.id,
          periodStart: invoice.period_start,
          periodEnd: invoice.period_end,
        },
      },
    });

    this.logger.log(`Invoice paid for tenant: ${subscription.tenantId}`);
    return { processed: true };
  }

  private async handleInvoicePaymentFailed(invoice: Stripe.Invoice) {
    const subscriptionId = invoice.subscription as string;
    if (!subscriptionId) return;

    const subscription = await this.prisma.subscription.findFirst({
      where: { stripeSubscriptionId: subscriptionId },
    });

    if (!subscription) return;

    await this.prisma.payment.create({
      data: {
        id: uuidv4(),
        tenantId: subscription.tenantId,
        amount: invoice.amount_due / 100,
        currency: invoice.currency,
        status: 'FAILED',
        type: 'SUBSCRIPTION',
        metadata: {
          invoiceId: invoice.id,
          subscriptionId: subscription.id,
          failureReason: invoice.last_finalization_error?.message || 'Unknown',
        },
      },
    });

    this.logger.warn(`Invoice payment failed for tenant: ${subscription.tenantId}`);
    return { processed: true };
  }

  private async handleSubscriptionUpdated(stripeSubscription: Stripe.Subscription) {
    const tenantId = stripeSubscription.metadata?.tenantId;
    const planId = stripeSubscription.metadata?.planId;

    const subscription = await this.prisma.subscription.findFirst({
      where: { stripeSubscriptionId: stripeSubscription.id },
    });

    if (!subscription) {
      // Create new subscription record if it doesn't exist
      if (tenantId && planId) {
        await this.prisma.subscription.create({
          data: {
            id: uuidv4(),
            tenantId,
            planId,
            stripeSubscriptionId: stripeSubscription.id,
            stripeCustomerId: stripeSubscription.customer as string,
            status: stripeSubscription.status.toUpperCase() as any,
            currentPeriodStart: new Date(stripeSubscription.current_period_start * 1000),
            currentPeriodEnd: new Date(stripeSubscription.current_period_end * 1000),
            trialEnd: stripeSubscription.trial_end
              ? new Date(stripeSubscription.trial_end * 1000)
              : null,
            cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
          },
        });
      }
      return;
    }

    await this.prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        status: stripeSubscription.status.toUpperCase() as any,
        currentPeriodStart: new Date(stripeSubscription.current_period_start * 1000),
        currentPeriodEnd: new Date(stripeSubscription.current_period_end * 1000),
        trialEnd: stripeSubscription.trial_end
          ? new Date(stripeSubscription.trial_end * 1000)
          : null,
        cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
      },
    });

    this.logger.log(`Subscription updated: ${stripeSubscription.id}`);
    return { processed: true };
  }

  private async handleSubscriptionDeleted(stripeSubscription: Stripe.Subscription) {
    const subscription = await this.prisma.subscription.findFirst({
      where: { stripeSubscriptionId: stripeSubscription.id },
    });

    if (!subscription) return;

    await this.prisma.subscription.update({
      where: { id: subscription.id },
      data: { status: 'CANCELED' },
    });

    this.logger.log(`Subscription canceled: ${stripeSubscription.id}`);
    return { processed: true };
  }

  private async handlePaymentIntentSucceeded(paymentIntent: Stripe.PaymentIntent) {
    await this.prisma.payment.updateMany({
      where: { stripePaymentIntentId: paymentIntent.id },
      data: { status: 'COMPLETED' },
    });

    return { processed: true };
  }

  private async handlePaymentIntentFailed(paymentIntent: Stripe.PaymentIntent) {
    await this.prisma.payment.updateMany({
      where: { stripePaymentIntentId: paymentIntent.id },
      data: { status: 'FAILED' },
    });

    return { processed: true };
  }

  async getSubscriptionStatus(tenantId: string) {
    const subscription = await this.prisma.subscription.findFirst({
      where: {
        tenantId,
        status: { in: ['ACTIVE', 'TRIALING', 'PAST_DUE'] },
      },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });

    if (!subscription) {
      return { hasSubscription: false, status: null };
    }

    return {
      hasSubscription: true,
      subscription: {
        id: subscription.id,
        status: subscription.status,
        plan: subscription.plan
          ? {
              id: subscription.plan.id,
              name: subscription.plan.name,
              price: subscription.plan.price,
              interval: subscription.plan.interval,
            }
          : null,
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,
        trialEnd: subscription.trialEnd,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      },
    };
  }

  async getPaymentHistory(tenantId: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;

    const [payments, total] = await Promise.all([
      this.prisma.payment.findMany({
        where: { tenantId },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.payment.count({
        where: { tenantId },
      }),
    ]);

    return {
      payments,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async createPortalSession(tenantId: string, returnUrl: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant?.stripeCustomerId) {
      throw new BadRequestException('No Stripe customer found for this tenant');
    }

    const session = await this.stripe.billingPortal.sessions.create({
      customer: tenant.stripeCustomerId,
      return_url: returnUrl,
    });

    return {
      url: session.url,
    };
  }

  async verifyWebhookSignature(
    payload: Buffer,
    signature: string,
  ): Promise<Stripe.Event> {
    const webhookSecret = this.config.get('STRIPE_WEBHOOK_SECRET', '');

    return this.stripe.webhooks.constructEvent(
      payload,
      signature,
      webhookSecret,
    );
  }
}
