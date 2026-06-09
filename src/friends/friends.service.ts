import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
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

const requestUserSelect = {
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

    const [incomingRequests, outgoingRequests] = await Promise.all([
      this.prisma.friendRequest.findMany({
        where: {
          recipientId: userId,
          status: 'PENDING',
        },
        include: {
          requester: {
            select: requestUserSelect,
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      }),
      this.prisma.friendRequest.findMany({
        where: {
          requesterId: userId,
          status: 'PENDING',
        },
        include: {
          recipient: {
            select: requestUserSelect,
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      }),
    ]);

    return {
      friends: friendships.map((friendship) =>
        this.toFriendResponse(friendship.friend, friendship.createdAt),
      ),
      incomingRequests: incomingRequests.map((request) =>
        this.toFriendRequestResponse(request, 'incoming'),
      ),
      outgoingRequests: outgoingRequests.map((request) =>
        this.toFriendRequestResponse(request, 'outgoing'),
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

    const existingFriendship = await this.prisma.friendship.findUnique({
      where: {
        userId_friendId: {
          userId,
          friendId: friend.id,
        },
      },
      include: {
        friend: {
          select: friendSelect,
        },
      },
    });

    if (existingFriendship) {
      return {
        status: 'accepted',
        friend: this.toFriendResponse(
          existingFriendship.friend,
          existingFriendship.createdAt,
        ),
      };
    }

    const reciprocalRequest = await this.prisma.friendRequest.findUnique({
      where: {
        requesterId_recipientId: {
          requesterId: friend.id,
          recipientId: userId,
        },
      },
    });

    if (reciprocalRequest?.status === 'PENDING') {
      return this.acceptFriendRequest(userId, reciprocalRequest.id);
    }

    const request = await this.prisma.friendRequest.upsert({
      where: {
        requesterId_recipientId: {
          requesterId: userId,
          recipientId: friend.id,
        },
      },
      update: {
        status: 'PENDING',
        respondedAt: null,
      },
      create: {
        requesterId: userId,
        recipientId: friend.id,
      },
      include: {
        recipient: {
          select: requestUserSelect,
        },
      },
    });

    return {
      status: 'pending',
      request: this.toFriendRequestResponse(request, 'outgoing'),
    };
  }

  async acceptFriendRequest(userId: string, requestId: string) {
    const request = await this.prisma.friendRequest.findUnique({
      where: { id: requestId },
      include: {
        requester: {
          select: requestUserSelect,
        },
      },
    });

    if (!request) {
      throw new NotFoundException('Friend request not found');
    }

    if (request.recipientId !== userId) {
      throw new ForbiddenException('You cannot respond to this request');
    }

    if (request.status !== 'PENDING') {
      throw new BadRequestException('This friend request is no longer pending');
    }

    const friendship = await this.prisma.$transaction(async (tx) => {
      await tx.friendRequest.update({
        where: { id: requestId },
        data: {
          status: 'ACCEPTED',
          respondedAt: new Date(),
        },
      });

      const acceptedFriendship = await tx.friendship.upsert({
        where: {
          userId_friendId: {
            userId,
            friendId: request.requesterId,
          },
        },
        update: {},
        create: {
          userId,
          friendId: request.requesterId,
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
            userId: request.requesterId,
            friendId: userId,
          },
        },
        update: {},
        create: {
          userId: request.requesterId,
          friendId: userId,
        },
      });

      return acceptedFriendship;
    });

    return {
      status: 'accepted',
      friend: this.toFriendResponse(friendship.friend, friendship.createdAt),
    };
  }

  async declineFriendRequest(userId: string, requestId: string) {
    const request = await this.prisma.friendRequest.findUnique({
      where: { id: requestId },
      include: {
        requester: {
          select: requestUserSelect,
        },
      },
    });

    if (!request) {
      throw new NotFoundException('Friend request not found');
    }

    if (request.recipientId !== userId) {
      throw new ForbiddenException('You cannot respond to this request');
    }

    if (request.status !== 'PENDING') {
      throw new BadRequestException('This friend request is no longer pending');
    }

    const declinedRequest = await this.prisma.friendRequest.update({
      where: { id: requestId },
      data: {
        status: 'DECLINED',
        respondedAt: new Date(),
      },
      include: {
        requester: {
          select: requestUserSelect,
        },
      },
    });

    return {
      status: 'declined',
      request: this.toFriendRequestResponse(declinedRequest, 'incoming'),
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

  private toFriendRequestResponse(
    request: any,
    direction: 'incoming' | 'outgoing',
  ) {
    return {
      id: request.id,
      status: request.status,
      direction,
      createdAt: request.createdAt,
      user: direction === 'incoming' ? request.requester : request.recipient,
    };
  }
}
