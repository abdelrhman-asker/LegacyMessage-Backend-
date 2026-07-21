import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CREDIT_PACKAGES, CreditPackage } from './credit-packages';

@Injectable()
export class CreditsService {
  constructor(private readonly prisma: PrismaService) {}

  listPackages() {
    return {
      packages: CREDIT_PACKAGES.map((pkg) => ({
        id: pkg.id,
        label: pkg.label,
        credits: pkg.credits,
        unlimited: pkg.unlimited,
        amountCents: pkg.amountCents,
        // Convenience field for display (whole EGP).
        price: pkg.amountCents / 100,
        currency: pkg.currency,
      })),
    };
  }

  async getBalance(userId: string) {
    const credit = await this.prisma.credit.findUnique({
      where: { userId },
      select: { balance: true, unlimited: true },
    });

    return {
      credits: {
        balance: credit?.balance ?? 0,
        unlimited: credit?.unlimited ?? false,
      },
    };
  }

  /**
   * Apply a purchased package to the user's balance. Callers must run this only
   * after a payment has been verified as paid; idempotency is handled upstream
   * by the Payment row transition (PENDING -> PAID happens once).
   */
  async grantPackage(userId: string, pkg: CreditPackage) {
    if (pkg.unlimited) {
      return this.prisma.credit.upsert({
        where: { userId },
        create: { userId, balance: 0, unlimited: true },
        update: { unlimited: true },
        select: { balance: true, unlimited: true },
      });
    }

    return this.prisma.credit.upsert({
      where: { userId },
      create: { userId, balance: pkg.credits },
      update: { balance: { increment: pkg.credits } },
      select: { balance: true, unlimited: true },
    });
  }
}
