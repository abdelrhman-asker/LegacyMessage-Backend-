import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { SendMessageDto } from './dto/send-message.dto';
import { MessagesService } from './messages.service';

@Controller('messages')
export class MessagesController {
  constructor(
    private readonly messagesService: MessagesService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  listMessages(
    @Headers('authorization') authorization: string | undefined,
    @Query('friendId') friendId?: string,
  ) {
    return this.messagesService.listMessages(
      this.getUserId(authorization),
      friendId,
    );
  }

  @Post()
  sendMessage(
    @Headers('authorization') authorization: string | undefined,
    @Body() dto: SendMessageDto,
  ) {
    return this.messagesService.sendMessage(this.getUserId(authorization), dto);
  }

  @Post(':messageId/read')
  markMessageRead(
    @Headers('authorization') authorization: string | undefined,
    @Param('messageId') messageId: string,
  ) {
    return this.messagesService.markMessageRead(
      this.getUserId(authorization),
      messageId,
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
