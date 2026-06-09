-- Add username support for friend lookup.
ALTER TABLE "User" ADD COLUMN "username" TEXT;

UPDATE "User"
SET "username" =
  LEFT(
    LOWER(REGEXP_REPLACE(SPLIT_PART("email", '@', 1), '[^a-zA-Z0-9_]+', '_', 'g')),
    15
  ) || '_' || SUBSTRING(REPLACE("id", '-', ''), 1, 8)
WHERE "username" IS NULL;

ALTER TABLE "User" ALTER COLUMN "username" SET NOT NULL;

CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- Link new messages to recipient users while preserving legacy recipientEmail rows.
ALTER TABLE "Message" ADD COLUMN "recipientId" TEXT;

UPDATE "Message"
SET "recipientId" = "User"."id"
FROM "User"
WHERE LOWER("Message"."recipientEmail") = LOWER("User"."email");

-- Create bidirectional friendship rows used by the messaging system.
CREATE TABLE "Friendship" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "friendId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Friendship_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Friendship_no_self_friend" CHECK ("userId" <> "friendId")
);

CREATE UNIQUE INDEX "Friendship_userId_friendId_key" ON "Friendship"("userId", "friendId");
CREATE INDEX "Friendship_friendId_idx" ON "Friendship"("friendId");

ALTER TABLE "Message" ADD CONSTRAINT "Message_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Friendship" ADD CONSTRAINT "Friendship_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Friendship" ADD CONSTRAINT "Friendship_friendId_fkey" FOREIGN KEY ("friendId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
