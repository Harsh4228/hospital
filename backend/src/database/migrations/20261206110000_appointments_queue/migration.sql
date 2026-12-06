-- CreateEnum
CREATE TYPE "appointments_channel" AS ENUM ('FRONT_DESK', 'WALK_IN', 'PHONE', 'ONLINE', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "appointments_mode" AS ENUM ('IN_PERSON', 'TELECONSULT');

-- CreateEnum
CREATE TYPE "notifications_channel" AS ENUM ('SMS', 'WHATSAPP', 'EMAIL');

-- CreateEnum
CREATE TYPE "notifications_outbound_status" AS ENUM ('QUEUED', 'SENT', 'FAILED', 'NOT_SENT_DISABLED');

-- AlterTable
ALTER TABLE "appointments_appointment" ADD COLUMN     "channel" "appointments_channel" NOT NULL DEFAULT 'FRONT_DESK',
ADD COLUMN     "mode" "appointments_mode" NOT NULL DEFAULT 'IN_PERSON',
ADD COLUMN     "video_link" TEXT,
ADD COLUMN     "reminded_at" TIMESTAMPTZ(3);

-- Existing walk-ins came in at the desk.
UPDATE "appointments_appointment" SET "channel" = 'WALK_IN' WHERE "kind" = 'WALK_IN';

-- CreateTable
CREATE TABLE "notifications_outbound_message" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "channel" "notifications_channel" NOT NULL,
    "recipient" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "notifications_outbound_status" NOT NULL DEFAULT 'QUEUED',
    "error" TEXT,
    "provider_ref" TEXT,
    "patient_id" UUID,
    "entity_type" TEXT,
    "entity_id" UUID,
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "notifications_outbound_message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_outbound_message_branch_id_created_at_idx" ON "notifications_outbound_message"("branch_id", "created_at");

-- CreateIndex
CREATE INDEX "notifications_outbound_message_branch_id_status_idx" ON "notifications_outbound_message"("branch_id", "status");

-- CreateIndex
CREATE INDEX "notifications_outbound_message_patient_id_idx" ON "notifications_outbound_message"("patient_id");
