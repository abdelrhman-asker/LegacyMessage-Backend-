import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d)\S{8,64}$/;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(private readonly prisma: PrismaService) {}

  async register(dto: RegisterDto) {
    const name = this.validateAndNormalizeName(dto?.name);
    const email = this.validateAndNormalizeEmail(dto?.email);
    const password = this.validatePassword(dto?.password);

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      this.logger.warn(`Signup failed: email already registered (${email})`);
      throw new BadRequestException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await this.prisma.user.create({
      data: {
        name,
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

    this.logger.log(`Signup success: userId=${user.id}, email=${user.email}`);

    const token = this.signToken(user.id, user.email);

    return {
      token,
      user: this.safeUser(user),
    };
  }

  async login(dto: LoginDto) {
    const email = this.validateAndNormalizeEmail(dto?.email);
    const password = this.validatePassword(dto?.password);

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        credits: true,
      },
    });

    if (!user) {
      this.logger.warn(`Login failed: user not found (${email})`);
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await bcrypt.compare(
      password,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      this.logger.warn(`Login failed: wrong password (${email})`);
      throw new UnauthorizedException('Invalid email or password');
      
    }

    this.logger.log(`Login success: userId=${user.id}, email=${user.email}`);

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

  private validateAndNormalizeName(name: unknown) {
    if (typeof name !== 'string' || !name.trim()) {
      throw new BadRequestException('Name is required');
    }

    return name.trim();
  }

  private validateAndNormalizeEmail(email: unknown) {
    if (typeof email !== 'string') {
      throw new BadRequestException('Email is required');
    }

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      throw new BadRequestException('Email is required');
    }

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      throw new BadRequestException('Please enter a valid email address');
    }

    return normalizedEmail;
  }

  private validatePassword(password: unknown) {
    if (typeof password !== 'string' || !password.trim()) {
      throw new BadRequestException('Password is required');
    }

    if (!PASSWORD_REGEX.test(password)) {
      throw new BadRequestException(
        'Password must be 8-64 chars, include letters and numbers, and contain no spaces',
      );
    }

    return password;
  }
}
