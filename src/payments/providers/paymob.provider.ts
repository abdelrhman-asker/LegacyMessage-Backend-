import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import * as crypto from 'crypto';
import {
  CheckoutRequest,
  CheckoutResult,
  PaymentProvider,
  WebhookResult,
} from './payment-provider.interface';

/**
 * Order of fields Paymob concatenates to produce the callback HMAC.
 * Must match exactly (see Paymob "HMAC Calculation" docs) or verification fails.
 */
const HMAC_FIELDS = [
  'amount_cents',
  'created_at',
  'currency',
  'error_occured',
  'has_parent_transaction',
  'id',
  'integration_id',
  'is_3d_secure',
  'is_auth',
  'is_capture',
  'is_refunded',
  'is_standalone_payment',
  'is_voided',
  'order.id',
  'owner',
  'source_data.pan',
  'source_data.sub_type',
  'source_data.type',
  'success',
];

@Injectable()
export class PaymobProvider implements PaymentProvider {
  readonly name = 'paymob';
  private readonly logger = new Logger(PaymobProvider.name);

  private get baseUrl() {
    return (process.env.PAYMOB_BASE_URL || 'https://accept.paymob.com').replace(
      /\/+$/,
      '',
    );
  }

  private get secretKey() {
    return process.env.PAYMOB_SECRET_KEY || '';
  }

  private get publicKey() {
    return process.env.PAYMOB_PUBLIC_KEY || '';
  }

  private get hmacSecret() {
    return process.env.PAYMOB_HMAC_SECRET || '';
  }

  private get integrationIds(): number[] {
    return (process.env.PAYMOB_INTEGRATION_IDS || '')
      .split(',')
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isInteger(value) && value > 0);
  }

  async createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    if (!this.secretKey || !this.publicKey) {
      throw new InternalServerErrorException(
        'Paymob is not configured (missing PAYMOB_SECRET_KEY / PAYMOB_PUBLIC_KEY)',
      );
    }
    if (this.integrationIds.length === 0) {
      throw new InternalServerErrorException(
        'Paymob is not configured (missing PAYMOB_INTEGRATION_IDS)',
      );
    }

    const [firstName, ...rest] = request.user.name.trim().split(/\s+/);
    const lastName = rest.join(' ') || firstName;

    const payload = {
      amount: request.amountCents,
      currency: request.currency,
      payment_methods: this.integrationIds,
      items: [
        {
          name: request.packageLabel,
          amount: request.amountCents,
          description: `${request.packageLabel} credit package`,
          quantity: 1,
        },
      ],
      billing_data: {
        first_name: firstName || 'Customer',
        last_name: lastName || 'Customer',
        email: request.user.email,
        phone_number: request.user.phone || '+201000000000',
        apartment: 'NA',
        floor: 'NA',
        street: 'NA',
        building: 'NA',
        city: 'NA',
        state: 'NA',
        country: 'EG',
      },
      special_reference: request.paymentId,
      notification_url: request.notificationUrl,
      redirection_url: request.redirectUrl,
    };

    const response = await fetch(`${this.baseUrl}/v1/intention/`, {
      method: 'POST',
      headers: {
        Authorization: `Token ${this.secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok || !data?.client_secret) {
      this.logger.error(
        `Paymob intention failed (${response.status}): ${JSON.stringify(data)}`,
      );
      throw new InternalServerErrorException(
        'Could not start the payment. Please try again.',
      );
    }

    const checkoutUrl = `${this.baseUrl}/unifiedcheckout/?publicKey=${encodeURIComponent(
      this.publicKey,
    )}&clientSecret=${encodeURIComponent(data.client_secret)}`;

    return {
      checkoutUrl,
      providerRef: data.id ? String(data.id) : undefined,
    };
  }

  parseWebhook(query: Record<string, any>, body: any): WebhookResult {
    const obj = body?.obj ?? {};
    const success = obj?.success === true || obj?.success === 'true';

    const providerRef = obj?.id != null ? String(obj.id) : null;
    const paymentId =
      obj?.order?.merchant_order_id ??
      obj?.payment_key_claims?.extra?.merchant_order_id ??
      null;

    const verified = this.verifyHmac(query?.hmac, obj);

    return {
      paymentId: paymentId ? String(paymentId) : null,
      providerRef,
      success,
      verified,
    };
  }

  private verifyHmac(received: unknown, obj: any): boolean {
    if (!this.hmacSecret || typeof received !== 'string' || !received) {
      return false;
    }

    const concatenated = HMAC_FIELDS.map((field) => {
      const value = field
        .split('.')
        .reduce((acc: any, key) => (acc == null ? acc : acc[key]), obj);

      if (value === true) return 'true';
      if (value === false) return 'false';
      if (value === null || value === undefined) return '';
      return String(value);
    }).join('');

    const expected = crypto
      .createHmac('sha512', this.hmacSecret)
      .update(concatenated)
      .digest('hex');

    try {
      return crypto.timingSafeEqual(
        Buffer.from(expected, 'hex'),
        Buffer.from(received.toLowerCase(), 'hex'),
      );
    } catch {
      return false;
    }
  }
}
