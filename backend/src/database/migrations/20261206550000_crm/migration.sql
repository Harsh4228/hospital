-- CreateEnum
CREATE TYPE "crm_lead_source" AS ENUM ('WALK_IN', 'PHONE', 'WEBSITE', 'CAMP', 'REFERRAL', 'CAMPAIGN');

-- CreateEnum
CREATE TYPE "crm_lead_status" AS ENUM ('NEW', 'CONTACTED', 'APPOINTMENT_BOOKED', 'CONVERTED', 'LOST');

-- CreateEnum
CREATE TYPE "crm_task_status" AS ENUM ('OPEN', 'DONE');

-- CreateEnum
CREATE TYPE "crm_campaign_channel" AS ENUM ('SMS', 'WHATSAPP', 'EMAIL', 'CAMP', 'SOCIAL', 'PRINT', 'OTHER');

-- CreateEnum
CREATE TYPE "crm_referral_kind" AS ENUM ('DOCTOR', 'AGENT', 'HOSPITAL', 'OTHER');

-- CreateEnum
CREATE TYPE "crm_complaint_category" AS ENUM ('CLINICAL_CARE', 'STAFF_BEHAVIOUR', 'BILLING', 'WAITING_TIME', 'FACILITIES', 'FOOD', 'OTHER');

-- CreateEnum
CREATE TYPE "crm_complaint_severity" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "crm_complaint_status" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- CreateTable
CREATE TABLE "crm_campaign" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "channel" "crm_campaign_channel" NOT NULL,
    "audience" TEXT,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "messages_queued" INTEGER NOT NULL DEFAULT 0,
    "last_sent_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "crm_campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_referral_source" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "crm_referral_kind" NOT NULL,
    "phone" TEXT,
    "organisation" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "crm_referral_source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_lead" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "source" "crm_lead_source" NOT NULL,
    "interest" TEXT,
    "department_id" UUID,
    "campaign_id" UUID,
    "referral_source_id" UUID,
    "status" "crm_lead_status" NOT NULL DEFAULT 'NEW',
    "lost_reason" TEXT,
    "owner_id" UUID,
    "next_follow_up_on" DATE,
    "patient_id" UUID,
    "converted_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "crm_lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_task" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "lead_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "due_on" DATE NOT NULL,
    "note" TEXT,
    "status" "crm_task_status" NOT NULL DEFAULT 'OPEN',
    "outcome" TEXT,
    "completed_at" TIMESTAMPTZ(3),
    "completed_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "crm_task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_complaint" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID,
    "complainant_name" TEXT NOT NULL,
    "complainant_phone" TEXT,
    "category" "crm_complaint_category" NOT NULL,
    "severity" "crm_complaint_severity" NOT NULL,
    "description" TEXT NOT NULL,
    "assigned_to" UUID,
    "status" "crm_complaint_status" NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "due_by" TIMESTAMPTZ(3) NOT NULL,
    "resolved_at" TIMESTAMPTZ(3),
    "resolved_by" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "crm_complaint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_campaign_branch_id_starts_on_idx" ON "crm_campaign"("branch_id", "starts_on");

-- CreateIndex
CREATE INDEX "crm_referral_source_branch_id_name_idx" ON "crm_referral_source"("branch_id", "name");

-- CreateIndex
CREATE INDEX "crm_lead_branch_id_status_created_at_idx" ON "crm_lead"("branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "crm_lead_branch_id_phone_idx" ON "crm_lead"("branch_id", "phone");

-- CreateIndex
CREATE INDEX "crm_lead_branch_id_owner_id_idx" ON "crm_lead"("branch_id", "owner_id");

-- CreateIndex
CREATE INDEX "crm_lead_campaign_id_idx" ON "crm_lead"("campaign_id");

-- CreateIndex
CREATE INDEX "crm_lead_referral_source_id_created_at_idx" ON "crm_lead"("referral_source_id", "created_at");

-- CreateIndex
CREATE INDEX "crm_lead_patient_id_idx" ON "crm_lead"("patient_id");

-- CreateIndex
CREATE INDEX "crm_task_branch_id_owner_id_status_due_on_idx" ON "crm_task"("branch_id", "owner_id", "status", "due_on");

-- CreateIndex
CREATE INDEX "crm_task_branch_id_status_due_on_idx" ON "crm_task"("branch_id", "status", "due_on");

-- CreateIndex
CREATE INDEX "crm_task_lead_id_idx" ON "crm_task"("lead_id");

-- CreateIndex
CREATE INDEX "crm_complaint_branch_id_status_created_at_idx" ON "crm_complaint"("branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "crm_complaint_branch_id_assigned_to_status_idx" ON "crm_complaint"("branch_id", "assigned_to", "status");

-- CreateIndex
CREATE INDEX "crm_complaint_patient_id_created_at_idx" ON "crm_complaint"("patient_id", "created_at");

-- AddForeignKey
ALTER TABLE "crm_lead" ADD CONSTRAINT "crm_lead_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "crm_campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_lead" ADD CONSTRAINT "crm_lead_referral_source_id_fkey" FOREIGN KEY ("referral_source_id") REFERENCES "crm_referral_source"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_task" ADD CONSTRAINT "crm_task_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "crm_lead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
