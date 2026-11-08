-- CreateEnum
CREATE TYPE "opd_visit_status" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateTable
CREATE TABLE "opd_visit" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "visit_number" TEXT NOT NULL,
    "appointment_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "visit_type" TEXT NOT NULL,
    "status" "opd_visit_status" NOT NULL DEFAULT 'IN_PROGRESS',
    "complaints" TEXT,
    "examination" TEXT,
    "diagnosis" TEXT,
    "advice" TEXT,
    "follow_up_date" DATE,
    "admission_advised" BOOLEAN NOT NULL DEFAULT false,
    "admission_reason" TEXT,
    "bill_id" UUID,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),
    "completed_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "opd_visit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opd_prescription_item" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "medicine" TEXT NOT NULL,
    "dose" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "duration" TEXT NOT NULL,
    "instructions" TEXT,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "opd_prescription_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opd_order" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "note" TEXT,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "opd_order_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "opd_visit_appointment_id_key" ON "opd_visit"("appointment_id");

-- CreateIndex
CREATE INDEX "opd_visit_branch_id_started_at_idx" ON "opd_visit"("branch_id", "started_at");

-- CreateIndex
CREATE INDEX "opd_visit_branch_id_patient_id_started_at_idx" ON "opd_visit"("branch_id", "patient_id", "started_at");

-- CreateIndex
CREATE INDEX "opd_visit_branch_id_status_bill_id_idx" ON "opd_visit"("branch_id", "status", "bill_id");

-- CreateIndex
CREATE UNIQUE INDEX "opd_visit_branch_id_visit_number_key" ON "opd_visit"("branch_id", "visit_number");

-- CreateIndex
CREATE INDEX "opd_prescription_item_visit_id_idx" ON "opd_prescription_item"("visit_id");

-- CreateIndex
CREATE INDEX "opd_order_visit_id_idx" ON "opd_order"("visit_id");

-- AddForeignKey
ALTER TABLE "opd_prescription_item" ADD CONSTRAINT "opd_prescription_item_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "opd_visit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opd_order" ADD CONSTRAINT "opd_order_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "opd_visit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A finished visit has its diagnosis and time; advised admission has a reason.
ALTER TABLE "opd_visit" ADD CONSTRAINT "opd_visit_completed_check" CHECK ("status" <> 'COMPLETED' OR ("diagnosis" IS NOT NULL AND "completed_at" IS NOT NULL));
ALTER TABLE "opd_visit" ADD CONSTRAINT "opd_visit_admission_check" CHECK (NOT "admission_advised" OR "admission_reason" IS NOT NULL);
ALTER TABLE "opd_visit" ADD CONSTRAINT "opd_visit_type_check" CHECK ("visit_type" IN ('NEW', 'FOLLOW_UP'));
