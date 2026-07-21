import {
  Controller,
  Get,
  Headers,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { CreditsService } from './credits.service';

@Controller('credits')
export class CreditsController {
  constructor(
    private readonly creditsService: CreditsService,
    private readonly authService: AuthService,
  ) {}

  /** Public: the packages a user can buy. */
  @Get('packages')
  listPackages() {
    return this.creditsService.listPackages();
  }

  /** Current balance for the signed-in user. */
  @Get()
  getBalance(@Headers('authorization') authorization?: string) {
    return this.creditsService.getBalance(this.getUserId(authorization));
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
