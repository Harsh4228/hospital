-- CreateEnum
CREATE TYPE "radiology_modality" AS ENUM ('XRAY', 'CT', 'MRI', 'USG', 'OTHER');

-- CreateEnum
CREATE TYPE "radiology_order_status" AS ENUM ('ORDERED', 'SCHEDULED', 'PERFORMED', 'REPORTED', 'VERIFIED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "radiology_order_source" AS ENUM ('OPD', 'IPD', 'WALK_IN');

-- CreateEnum
CREATE TYPE "radiology_priority" AS ENUM ('ROUTINE', 'URGENT', 'STAT');

-- CreateEnum
CREATE TYPE "radiology_report_status" AS ENUM ('DRAFT', 'FINAL');

-- CreateTable
CREATE TABLE "radiology_order" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "accession_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "source" "radiology_order_source" NOT NULL DEFAULT 'WALK_IN',
    "opd_visit_id" UUID,
    "admission_id" UUID,
    "service_id" UUID NOT NULL,
    "study_name" TEXT NOT NULL,
    "modality" "radiology_modality" NOT NULL,
    "body_part" TEXT,
    "priority" "radiology_priority" NOT NULL DEFAULT 'ROUTINE',
    "clinical_notes" TEXT,
    "ordering_doctor_id" UUID,
    "status" "radiology_order_status" NOT NULL DEFAULT 'ORDERED',
    "scheduled_at" TIMESTAMPTZ(3),
    "scheduled_room" TEXT,
    "performed_at" TIMESTAMPTZ(3),
    "performed_by" UUID,
    "technician_note" TEXT,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by" UUID,
    "cancel_reason" TEXT,
    "bill_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "radiology_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_report" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "findings" TEXT NOT NULL,
    "impression" TEXT NOT NULL,
    "status" "radiology_report_status" NOT NULL DEFAULT 'DRAFT',
    "reported_by" UUID,
    "reported_at" TIMESTAMPTZ(3) NOT NULL,
    "verified_by" UUID,
    "verified_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "radiology_report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "radiology_addendum" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "reason" TEXT,
    "added_by" UUID,
    "added_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "radiology_addendum_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "radiology_order_branch_id_accession_number_key" ON "radiology_order"("branch_id", "accession_number");

-- CreateIndex
CREATE INDEX "radiology_order_branch_id_status_created_at_idx" ON "radiology_order"("branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "radiology_order_branch_id_scheduled_at_idx" ON "radiology_order"("branch_id", "scheduled_at");

-- CreateIndex
CREATE INDEX "radiology_order_patient_id_created_at_idx" ON "radiology_order"("patient_id", "created_at");

-- CreateIndex
CREATE INDEX "radiology_order_opd_visit_id_service_id_idx" ON "radiology_order"("opd_visit_id", "service_id");

-- CreateIndex
CREATE UNIQUE INDEX "radiology_report_order_id_key" ON "radiology_report"("order_id");

-- CreateIndex
CREATE INDEX "radiology_report_branch_id_status_idx" ON "radiology_report"("branch_id", "status");

-- CreateIndex
CREATE INDEX "radiology_addendum_order_id_added_at_idx" ON "radiology_addendum"("order_id", "added_at");

-- AddForeignKey
ALTER TABLE "radiology_report" ADD CONSTRAINT "radiology_report_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "radiology_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "radiology_addendum" ADD CONSTRAINT "radiology_addendum_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "radiology_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
