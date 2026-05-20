import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new BadRequestException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.user.create({
      data: {
        name: dto.name.trim(),
        email,
        passwordHash,
        credits: {
          create: {
            balance: 0,
          },
        },
      },
      include: {
        credits: true,
      },
    });

    const token = this.signToken(user.id, user.email);

    return {
      token,
      user: this.safeUser(user),
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.toLowerCase().trim();

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        credits: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await bcrypt.compare(
      dto.password,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const token = this.signToken(user.id, user.email);

    return {
      token,
      user: this.safeUser(user),
    };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        credits: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return {
      user: this.safeUser(user),
    };
  }

  verifyToken(token: string) {
    try {
      return jwt.verify(
        token,
        process.env.JWT_SECRET || 'change_this_secret_later',
      ) as {
        sub: string;
        email: string;
      };
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }

  private signToken(userId: string, email: string) {
    return jwt.sign(
      {
        sub: userId,
        email,
      },
      process.env.JWT_SECRET || 'change_this_secret_later',
      {
        expiresIn: '7d',
      },
    );
  }

  private safeUser(user: any) {
    const { passwordHash, ...safe } = user;
    return safe;
  }
}
