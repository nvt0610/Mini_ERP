-- AlterEnum
ALTER TYPE "notification_kind" ADD VALUE 'DATA_INTEGRITY';

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "token_version" INTEGER NOT NULL DEFAULT 0;
