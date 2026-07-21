import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CreditsModule } from './credits/credits.module';
import { MessagesModule } from './messages/messages.module';
import { TrustedContactsModule } from './trusted-contacts/trusted-contacts.module';
import { FriendsModule } from './friends/friends.module';
import { PaymentsModule } from './payments/payments.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    UsersModule,
    CreditsModule,
    FriendsModule,
    MessagesModule,
    TrustedContactsModule,
    PaymentsModule,
  ],
})
export class AppModule {}
