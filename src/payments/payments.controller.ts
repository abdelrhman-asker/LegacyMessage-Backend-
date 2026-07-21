import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { PaymentsService } from './payments.service';
import { CreateCheckoutDto } from './dto/create-checkout.dto';

@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly authService: AuthService,
  ) {}

  /** Start a purchase — returns the hosted checkout URL to redirect to. */
  @Post('checkout')
  createCheckout(
    @Headers('authorization') authorization: string | undefined,
    @Body() dto: CreateCheckoutDto,
  ) {
    return this.paymentsService.createCheckout(
      this.getUserId(authorization),
      dto,
    );
  }

  /**
   * Gateway server-to-server callback. Public (the gateway is unauthenticated),
   * but the request signature is verified inside the service before anything
   * is granted.
   */
  @Post('webhook')
  @HttpCode(200)
  handleWebhook(@Query() query: Record<string, any>, @Body() body: any) {
    return this.paymentsService.handleWebhook(query, body);
  }

  /** Poll a payment's status (used by the post-checkout callback page). */
  @Get(':paymentId')
  getStatus(
    @Headers('authorization') authorization: string | undefined,
    @Param('paymentId') paymentId: string,
  ) {
    return this.paymentsService.getStatus(
      this.getUserId(authorization),
      paymentId,
    );
  }

  private getUserId(authorization?: string) {
    if (!authorization) {
      throw new UnauthorizedException('Missing authorization header');
    }

    const [type, token] = authorization.split(' ');

    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException('Invalid authorization header');
    }

    return this.authService.verifyToken(token).sub;
  }
}
