export interface CheckoutRequest {
  /** Our Payment.id — sent to the gateway so the webhook can be correlated. */
  paymentId: string;
  amountCents: number;
  currency: string;
  packageLabel: string;
  user: { name: string; email: string; phone?: string };
  /** Where the gateway sends the customer's browser after paying. */
  redirectUrl: string;
  /** Server-to-server callback the gateway posts the result to. */
  notificationUrl: string;
}

export interface CheckoutResult {
  /** Hosted checkout page to redirect the browser to. */
  checkoutUrl: string;
  /** Gateway-side reference, if known at creation time. */
  providerRef?: string;
}

export interface WebhookResult {
  /** Our Payment.id, recovered from the gateway payload. */
  paymentId: string | null;
  /** Gateway transaction/order reference. */
  providerRef: string | null;
  /** Whether the transaction succeeded. */
  success: boolean;
  /** Whether the payload's signature was authentic. */
  verified: boolean;
}

/**
 * Authoritative transaction state fetched server-to-server from the gateway.
 * This is trusted (unlike a raw webhook body), because we asked the gateway
 * directly using our own credentials.
 */
export interface VerifiedTransaction {
  /** Gateway transaction id. */
  transactionId: string;
  /** Our Payment.id (the gateway's merchant_order_id / special_reference). */
  paymentId: string | null;
  /** Truly successful: paid, not pending, not voided, not refunded. */
  success: boolean;
  amountCents: number;
  currency: string;
  integrationId: number | null;
}

/**
 * A payment gateway. Adding a second provider (Kashier, Stripe, ...) means
 * implementing this interface and registering it in PaymentsModule — nothing
 * else in the payments flow needs to change.
 */
export interface PaymentProvider {
  readonly name: string;
  createCheckout(request: CheckoutRequest): Promise<CheckoutResult>;
  parseWebhook(query: Record<string, any>, body: any): WebhookResult;
}
