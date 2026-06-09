import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CreditsModule } from './credits/credits.module';
import { MessagesModule } from './messages/messages.module';
import { TrustedContactsModule } from './trusted-contacts/trusted-contacts.module';
import { FriendsModule } from './friends/friends.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    UsersModule,
    CreditsModule,
    FriendsModule,
    MessagesModule,
    TrustedContactsModule,
  ],
})
export class AppModule {}
