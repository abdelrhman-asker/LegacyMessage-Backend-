import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreditsService } from '../credits/credits.service';
import { findCreditPackage } from '../credits/credit-packages';
import { PaymobProvider } from './providers/paymob.provider';
import { VerifiedTransaction } from './providers/payment-provider.interface';
import { CreateCheckoutDto } from './dto/create-checkout.dto';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly credits: CreditsService,
    private readonly paymob: PaymobProvider,
  ) {}

  private get webAppUrl() {
    return (process.env.WEB_APP_URL || 'http://localhost:3001').replace(
      /\/+$/,
      '',
    );
  }

  private get apiPublicUrl() {
    return (process.env.API_PUBLIC_URL || 'http://localhost:3000').replace(
      /\/+$/,
      '',
    );
  }

  async createCheckout(userId: string, dto: CreateCheckoutDto) {
    const pkg = dto?.packageId ? findCreditPackage(dto.packageId) : undefined;

    if (!pkg) {
      throw new BadRequestException('Unknown credit package');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Record the intent first so the webhook has something to reconcile against.
    const payment = await this.prisma.payment.create({
      data: {
        userId: user.id,
        packageId: pkg.id,
        credits: pkg.credits,
        unlimited: pkg.unlimited,
        amountCents: pkg.amountCents,
        currency: pkg.currency,
        provider: this.paymob.name,
        status: 'PENDING',
      },
    });

    try {
      const { checkoutUrl, providerRef } = await this.paymob.createCheckout({
        paymentId: payment.id,
        amountCents: pkg.amountCents,
        currency: pkg.currency,
        packageLabel: pkg.label,
        user: { name: user.name, email: user.email },
        redirectUrl: `${this.webAppUrl}/billing/callback?paymentId=${payment.id}`,
        notificationUrl: `${this.apiPublicUrl}/payments/webhook`,
      });

      if (providerRef) {
        await this.prisma.payment.update({
          where: { id: payment.id },
          data: { providerRef },
        });
      }

      return { paymentId: payment.id, checkoutUrl };
    } catch (error) {
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'FAILED' },
      });
      throw error;
    }
  }

  /**
   * Gateway server-to-server callback. Grants credits exactly once by moving
   * the Payment from PENDING to PAID inside a transaction — repeat deliveries
   * of the same webhook are no-ops.
   */
  async handleWebhook(query: Record<string, any>, body: any) {
    // The webhook body carries the gateway transaction id. Instead of trusting
    // Paymob's (unreliable, undocumented for Unified Checkout) HMAC, we take the
    // id and re-fetch the transaction straight from Paymob — that response is
    // the source of truth for whether/how much was paid.
    const transactionId = body?.obj?.id;
    if (transactionId == null) {
      this.logger.warn('Payment webhook missing transaction id');
      return { received: true };
    }

    const txn = await this.paymob.verifyTransaction(transactionId);
    if (!txn) {
      this.logger.warn(
        `Payment webhook: transaction ${transactionId} not verifiable`,
      );
      return { received: true };
    }

    return this.settleTransaction(txn);
  }

  /**
   * Grants credits for an authoritative (server-verified) transaction exactly
   * once by moving the Payment from PENDING to PAID inside a single atomic
   * claim — repeat deliveries are no-ops.
   */
  private async settleTransaction(txn: VerifiedTransaction) {
    if (!txn.paymentId) {
      this.logger.warn('Verified transaction has no merchant_order_id');
      return { received: true };
    }

    const payment = await this.prisma.payment.findUnique({
      where: { id: txn.paymentId },
    });
    if (!payment) {
      this.logger.warn(`Verified transaction for unknown payment ${txn.paymentId}`);
      return { received: true };
    }

    if (!txn.success) {
      if (payment.status === 'PENDING') {
        await this.prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'FAILED', providerRef: txn.transactionId },
        });
      }
      return { received: true };
    }

    // Reject amount tampering — never grant on a mismatch.
    if (txn.amountCents !== payment.amountCents) {
      this.logger.warn(
        `Amount mismatch for payment ${payment.id}: gateway=${txn.amountCents} expected=${payment.amountCents}`,
      );
      return { received: true };
    }

    // Atomically claim the PENDING -> PAID transition; count === 0 means it was
    // already processed by an earlier delivery, so we must not grant again.
    const claim = await this.prisma.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: { status: 'PAID', providerRef: txn.transactionId },
    });
    if (claim.count === 0) {
      return { received: true, alreadyProcessed: true };
    }

    const pkg = findCreditPackage(payment.packageId);
    if (pkg) {
      await this.credits.grantPackage(payment.userId, pkg);
      this.logger.log(
        `Granted package ${pkg.id} to user ${payment.userId} (payment ${payment.id})`,
      );
    }

    return { received: true };
  }

  /** Lets the callback page poll for the outcome without trusting the browser. */
  async getStatus(userId: string, paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        userId: true,
        packageId: true,
        credits: true,
        unlimited: true,
        amountCents: true,
        currency: true,
        status: true,
        createdAt: true,
      },
    });

    if (!payment || payment.userId !== userId) {
      throw new NotFoundException('Payment not found');
    }

    const { userId: _ignored, ...safe } = payment;
    return { payment: safe };
  }
}
