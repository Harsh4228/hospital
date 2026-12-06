-- CreateEnum
CREATE TYPE "housekeeping_cleaning_type" AS ENUM ('ROUTINE', 'DISCHARGE', 'SPILL', 'ISOLATION');

-- CreateEnum
CREATE TYPE "housekeeping_priority" AS ENUM ('ROUTINE', 'URGENT', 'EMERGENCY');

-- CreateEnum
CREATE TYPE "housekeeping_status" AS ENUM ('OPEN', 'ASSIGNED', 'IN_PROGRESS', 'DONE', 'VERIFIED', 'CANCELLED');

-- CreateTable
CREATE TABLE "housekeeping_request" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "cleaning_type" "housekeeping_cleaning_type" NOT NULL,
    "priority" "housekeeping_priority" NOT NULL DEFAULT 'ROUTINE',
    "status" "housekeeping_status" NOT NULL DEFAULT 'OPEN',
    "bed_id" UUID,
    "bed_code" TEXT,
    "area" TEXT NOT NULL,
    "note" TEXT,
    "admission_id" UUID,
    "checklist" JSONB NOT NULL DEFAULT '[]',
    "assigned_staff_id" UUID,
    "assigned_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "done_at" TIMESTAMPTZ(3),
    "done_note" TEXT,
    "verified_at" TIMESTAMPTZ(3),
    "verified_by" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "housekeeping_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "housekeeping_checklist_template" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "cleaning_type" "housekeeping_cleaning_type" NOT NULL,
    "items" JSONB NOT NULL DEFAULT '[]',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "housekeeping_checklist_template_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "housekeeping_request_branch_id_status_created_at_idx" ON "housekeeping_request"("branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "housekeeping_request_branch_id_bed_id_status_idx" ON "housekeeping_request"("branch_id", "bed_id", "status");

-- CreateIndex
CREATE INDEX "housekeeping_request_branch_id_verified_at_idx" ON "housekeeping_request"("branch_id", "verified_at");

-- CreateIndex
CREATE UNIQUE INDEX "housekeeping_checklist_template_branch_id_cleaning_type_key" ON "housekeeping_checklist_template"("branch_id", "cleaning_type");
