-- CreateEnum
CREATE TYPE "frontdesk_pass_status" AS ENUM ('ISSUED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "frontdesk_pass_kind" AS ENUM ('VISITOR', 'ATTENDANT');

-- CreateTable
CREATE TABLE "frontdesk_visitor_pass" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "pass_number" TEXT NOT NULL,
    "kind" "frontdesk_pass_kind" NOT NULL DEFAULT 'VISITOR',
    "patient_id" UUID NOT NULL,
    "admission_id" UUID,
    "visitor_name" TEXT NOT NULL,
    "relation" TEXT,
    "visitor_phone" TEXT,
    "status" "frontdesk_pass_status" NOT NULL DEFAULT 'ISSUED',
    "valid_from" TIMESTAMPTZ(3) NOT NULL,
    "valid_until" TIMESTAMPTZ(3) NOT NULL,
    "checked_in_at" TIMESTAMPTZ(3),
    "checked_out_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "frontdesk_visitor_pass_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "frontdesk_visitor_pass_branch_id_pass_number_key" ON "frontdesk_visitor_pass"("branch_id", "pass_number");

-- CreateIndex
CREATE INDEX "frontdesk_visitor_pass_branch_id_status_valid_until_idx" ON "frontdesk_visitor_pass"("branch_id", "status", "valid_until");

-- CreateIndex
CREATE INDEX "frontdesk_visitor_pass_patient_id_status_idx" ON "frontdesk_visitor_pass"("patient_id", "status");
