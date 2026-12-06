-- CreateEnum
CREATE TYPE "portal_family_link_status" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "portal_feedback_kind" AS ENUM ('FEEDBACK', 'COMPLAINT');

-- CreateEnum
CREATE TYPE "portal_feedback_category" AS ENUM ('DOCTOR', 'NURSING', 'FRONT_DESK', 'BILLING', 'CLEANLINESS', 'FOOD', 'WAITING_TIME', 'OTHER');

-- CreateTable
CREATE TABLE "portal_family_link" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "account_patient_id" UUID NOT NULL,
    "member_patient_id" UUID NOT NULL,
    "relation" TEXT NOT NULL,
    "status" "portal_family_link_status" NOT NULL DEFAULT 'REQUESTED',
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),
    "decided_by" UUID,
    "decision_note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "portal_family_link_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_feedback" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "account_patient_id" UUID NOT NULL,
    "appointment_id" UUID,
    "kind" "portal_feedback_kind" NOT NULL,
    "category" "portal_feedback_category" NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "portal_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "portal_family_link_account_patient_id_member_patient_id_key" ON "portal_family_link"("account_patient_id", "member_patient_id");

-- CreateIndex
CREATE INDEX "portal_family_link_branch_id_status_requested_at_idx" ON "portal_family_link"("branch_id", "status", "requested_at");

-- CreateIndex
CREATE INDEX "portal_family_link_member_patient_id_idx" ON "portal_family_link"("member_patient_id");

-- CreateIndex
CREATE INDEX "portal_feedback_branch_id_created_at_idx" ON "portal_feedback"("branch_id", "created_at");

-- CreateIndex
CREATE INDEX "portal_feedback_patient_id_created_at_idx" ON "portal_feedback"("patient_id", "created_at");
