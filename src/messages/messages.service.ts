import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SendMessageDto } from './dto/send-message.dto';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

const userSelect = {
  id: true,
  name: true,
  email: true,
  username: true,
} as const;

@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService) {}

  async listMessages(userId: string, friendId?: string) {
    if (friendId) {
      await this.assertFriendship(userId, friendId);
    }

    const messages = await this.prisma.message.findMany({
      where: friendId
        ? {
            OR: [
              { senderId: userId, recipientId: friendId },
              { senderId: friendId, recipientId: userId },
            ],
          }
        : {
            OR: [{ senderId: userId }, { recipientId: userId }],
          },
      include: {
        sender: {
          select: userSelect,
        },
        recipient: {
          select: userSelect,
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 100,
    });

    return {
      messages: messages.map((message) => this.toMessageResponse(message, userId)),
    };
  }

  async sendMessage(userId: string, dto: SendMessageDto) {
    const recipient = await this.findRecipient(dto);

    if (recipient.id === userId) {
      throw new BadRequestException('You cannot message yourself');
    }

    await this.assertFriendship(userId, recipient.id);

    const content = this.validateContent(dto?.content);
    const title = this.validateTitle(dto?.title);

    const result = await this.prisma.$transaction(async (tx) => {
      const credit = await tx.credit.findUnique({
        where: { userId },
        select: { unlimited: true },
      });

      // Unlimited accounts send freely; everyone else spends one credit.
      if (!credit?.unlimited) {
        const creditUpdate = await tx.credit.updateMany({
          where: {
            userId,
            balance: {
              gte: 1,
            },
          },
          data: {
            balance: {
              decrement: 1,
            },
          },
        });

        if (creditUpdate.count === 0) {
          throw new BadRequestException(
            'You need at least 1 credit to send a message',
          );
        }
      }

      const message = await tx.message.create({
        data: {
          senderId: userId,
          recipientId: recipient.id,
          recipientEmail: recipient.email,
          title,
          encryptedContent: content,
        },
        include: {
          sender: {
            select: userSelect,
          },
          recipient: {
            select: userSelect,
          },
        },
      });

      const credits = await tx.credit.findUnique({
        where: { userId },
        select: {
          balance: true,
          unlimited: true,
        },
      });

      return {
        message,
        credits,
      };
    });

    return {
      message: this.toMessageResponse(result.message, userId),
      credits: result.credits,
    };
  }

  async markMessageRead(userId: string, messageId: string) {
    const message = await this.prisma.message.findUnique({
      where: { id: messageId },
      include: {
        sender: {
          select: userSelect,
        },
        recipient: {
          select: userSelect,
        },
      },
    });

    if (!message) {
      throw new NotFoundException('Message not found');
    }

    if (message.recipientId !== userId) {
      throw new ForbiddenException('You can only mark received messages as read');
    }

    const updatedMessage = await this.prisma.message.update({
      where: { id: messageId },
      data: {
        readAt: message.readAt ?? new Date(),
      },
      include: {
        sender: {
          select: userSelect,
        },
        recipient: {
          select: userSelect,
        },
      },
    });

    return {
      message: this.toMessageResponse(updatedMessage, userId),
    };
  }

  private async findRecipient(dto: SendMessageDto) {
    if (dto?.recipientId) {
      const recipient = await this.prisma.user.findUnique({
        where: { id: dto.recipientId },
        select: userSelect,
      });

      if (!recipient) {
        throw new NotFoundException('Recipient not found');
      }

      return recipient;
    }

    const rawIdentifier = dto?.recipientIdentifier;

    if (typeof rawIdentifier !== 'string' || !rawIdentifier.trim()) {
      throw new BadRequestException('Recipient is required');
    }

    const value = rawIdentifier.trim().replace(/^@+/, '').toLowerCase();
    const isEmail = EMAIL_REGEX.test(value);

    if (!isEmail && !USERNAME_REGEX.test(value)) {
      throw new BadRequestException('Enter a valid recipient');
    }

    const recipient = await this.prisma.user.findFirst({
      where: isEmail ? { email: value } : { username: value },
      select: userSelect,
    });

    if (!recipient) {
      throw new NotFoundException('Recipient not found');
    }

    return recipient;
  }

  private async assertFriendship(userId: string, friendId: string) {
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

    if (!friendship) {
      throw new ForbiddenException('Add this user as a friend before messaging');
    }
  }

  private validateContent(content: unknown) {
    if (typeof content !== 'string' || !content.trim()) {
      throw new BadRequestException('Message content is required');
    }

    const normalizedContent = content.trim();

    if (normalizedContent.length > 10000) {
      throw new BadRequestException('Message content is too long');
    }

    return normalizedContent;
  }

  private validateTitle(title: unknown) {
    if (title === undefined || title === null || title === '') {
      return 'Untitled message';
    }

    if (typeof title !== 'string') {
      throw new BadRequestException('Message title must be text');
    }

    const normalizedTitle = title.trim();

    if (!normalizedTitle) {
      return 'Untitled message';
    }

    if (normalizedTitle.length > 120) {
      throw new BadRequestException('Message title is too long');
    }

    return normalizedTitle;
  }

  private toMessageResponse(message: any, userId: string) {
    return {
      id: message.id,
      title: message.title,
      content: message.encryptedContent,
      status: message.status,
      releaseType: message.releaseType,
      createdAt: message.createdAt,
      releasedAt: message.releasedAt,
      readAt: message.readAt,
      unread: message.recipientId === userId && !message.readAt,
      direction: message.senderId === userId ? 'sent' : 'received',
      sender: message.sender,
      recipient:
        message.recipient ??
        (message.recipientEmail
          ? {
              id: message.recipientId,
              name: message.recipientEmail,
              email: message.recipientEmail,
              username: '',
            }
          : null),
    };
  }
}
