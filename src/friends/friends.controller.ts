import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { AddFriendDto } from './dto/add-friend.dto';
import { FriendsService } from './friends.service';

@Controller('friends')
export class FriendsController {
  constructor(
    private readonly friendsService: FriendsService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  listFriends(@Headers('authorization') authorization?: string) {
    return this.friendsService.listFriends(this.getUserId(authorization));
  }

  @Post()
  addFriend(
    @Headers('authorization') authorization: string | undefined,
    @Body() dto: AddFriendDto,
  ) {
    return this.friendsService.addFriend(this.getUserId(authorization), dto);
  }

  @Delete(':friendId')
  removeFriend(
    @Headers('authorization') authorization: string | undefined,
    @Param('friendId') friendId: string,
  ) {
    return this.friendsService.removeFriend(
      this.getUserId(authorization),
      friendId,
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
