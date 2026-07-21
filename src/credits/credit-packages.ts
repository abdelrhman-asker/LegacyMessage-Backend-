export type CreditPackage = {
  /** Stable identifier sent by the client and stored on Payment. */
  id: string;
  /** Human-readable label shown in the UI. */
  label: string;
  /** Credits granted on success. Ignored when `unlimited` is true. */
  credits: number;
  /** When true, the purchase flips the account to unlimited credits. */
  unlimited: boolean;
  /** Price in the smallest currency unit (piastres) — 50 EGP => 5000. */
  amountCents: number;
  currency: 'EGP';
};

/**
 * Single source of truth for what a user can buy. Prices are defined here in
 * piastres so the amount charged is never derived from the (untrusted) client.
 */
export const CREDIT_PACKAGES: CreditPackage[] = [
  {
    id: '1',
    label: '1 credit',
    credits: 1,
    unlimited: false,
    amountCents: 50 * 100,
    currency: 'EGP',
  },
  {
    id: '2',
    label: '2 credits',
    credits: 2,
    unlimited: false,
    amountCents: 80 * 100,
    currency: 'EGP',
  },
  {
    id: '5',
    label: '5 credits',
    credits: 5,
    unlimited: false,
    amountCents: 180 * 100,
    currency: 'EGP',
  },
  {
    id: 'unlimited',
    label: 'Unlimited',
    credits: 0,
    unlimited: true,
    amountCents: 1000 * 100,
    currency: 'EGP',
  },
];

export function findCreditPackage(id: string): CreditPackage | undefined {
  return CREDIT_PACKAGES.find((pkg) => pkg.id === id);
}
