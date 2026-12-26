ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);
UPDATE "User" SET "tokenVersion" = "tokenVersion" + 1;
CREATE TABLE "EmailChallenge" (
  "key" TEXT PRIMARY KEY,
  "digest" TEXT NOT NULL,
  "expires" TIMESTAMP(3) NOT NULL,
  "retryAt" TIMESTAMP(3) NOT NULL,
  "remaining" INTEGER NOT NULL
);
