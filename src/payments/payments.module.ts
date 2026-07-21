import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CreditsModule } from '../credits/credits.module';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaymobProvider } from './providers/paymob.provider';

@Module({
  imports: [AuthModule, CreditsModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, PaymobProvider],
})
export class PaymentsModule {}
