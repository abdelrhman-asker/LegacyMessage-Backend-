import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AddFriendDto } from './dto/add-friend.dto';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

const friendSelect = {
  id: true,
  name: true,
  email: true,
  username: true,
} as const;

@Injectable()
export class FriendsService {
  constructor(private readonly prisma: PrismaService) {}

  async listFriends(userId: string) {
    const friendships = await this.prisma.friendship.findMany({
      where: { userId },
      include: {
        friend: {
          select: friendSelect,
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return {
      friends: friendships.map((friendship) =>
        this.toFriendResponse(friendship.friend, friendship.createdAt),
      ),
    };
  }

  async addFriend(userId: string, dto: AddFriendDto) {
    const identifier = this.normalizeIdentifier(dto);
    const friend = await this.prisma.user.findFirst({
      where: identifier.isEmail
        ? { email: identifier.value }
        : { username: identifier.value },
      select: friendSelect,
    });

    if (!friend) {
      throw new NotFoundException('No user found with that email or username');
    }

    if (friend.id === userId) {
      throw new BadRequestException('You cannot add yourself as a friend');
    }

    const friendship = await this.prisma.$transaction(async (tx) => {
      const currentUserFriendship = await tx.friendship.upsert({
        where: {
          userId_friendId: {
            userId,
            friendId: friend.id,
          },
        },
        update: {},
        create: {
          userId,
          friendId: friend.id,
        },
        include: {
          friend: {
            select: friendSelect,
          },
        },
      });

      await tx.friendship.upsert({
        where: {
          userId_friendId: {
            userId: friend.id,
            friendId: userId,
          },
        },
        update: {},
        create: {
          userId: friend.id,
          friendId: userId,
        },
      });

      return currentUserFriendship;
    });

    return {
      friend: this.toFriendResponse(friendship.friend, friendship.createdAt),
    };
  }

  async removeFriend(userId: string, friendId: string) {
    if (!friendId) {
      throw new BadRequestException('Friend id is required');
    }

    await this.prisma.$transaction([
      this.prisma.friendship.deleteMany({
        where: {
          userId,
          friendId,
        },
      }),
      this.prisma.friendship.deleteMany({
        where: {
          userId: friendId,
          friendId: userId,
        },
      }),
    ]);

    return { success: true };
  }

  async areFriends(userId: string, friendId: string) {
    const friendship = await this.prisma.friendship.findUnique({
      where: {
        userId_friendId: {
          userId,
          friendId,
        },
      },
      select: {
        id: true,
      },
    });

    return Boolean(friendship);
  }

  private normalizeIdentifier(dto: AddFriendDto) {
    const rawIdentifier = dto?.identifier ?? dto?.email ?? dto?.username;

    if (typeof rawIdentifier !== 'string' || !rawIdentifier.trim()) {
      throw new BadRequestException('Email or username is required');
    }

    const value = rawIdentifier.trim().replace(/^@+/, '').toLowerCase();
    const isEmail = EMAIL_REGEX.test(value);

    if (!isEmail && !USERNAME_REGEX.test(value)) {
      throw new BadRequestException(
        'Enter a valid email or a 3-24 character username',
      );
    }

    return {
      value,
      isEmail,
    };
  }

  private toFriendResponse(
    friend: { id: string; name: string; email: string; username: string },
    friendSince: Date,
  ) {
    return {
      ...friend,
      friendSince,
    };
  }
}
