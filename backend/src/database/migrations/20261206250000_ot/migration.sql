-- CreateEnum
CREATE TYPE "ot_surgery_status" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ot_priority" AS ENUM ('ELECTIVE', 'EMERGENCY');

-- CreateTable
CREATE TABLE "ot_theatre" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ot_theatre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ot_surgery" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "surgery_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "admission_id" UUID,
    "theatre_id" UUID NOT NULL,
    "surgeon_id" UUID NOT NULL,
    "anaesthetist_id" UUID,
    "procedure_name" TEXT NOT NULL,
    "anaesthesia_type" TEXT,
    "priority" "ot_priority" NOT NULL DEFAULT 'ELECTIVE',
    "planned_start" TIMESTAMPTZ(3) NOT NULL,
    "planned_minutes" INTEGER NOT NULL,
    "status" "ot_surgery_status" NOT NULL DEFAULT 'SCHEDULED',
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "checklist" JSONB NOT NULL DEFAULT '{}',
    "findings" TEXT,
    "procedure_done" TEXT,
    "implants" TEXT,
    "blood_loss_ml" INTEGER,
    "complications" TEXT,
    "asa_grade" INTEGER,
    "airway" TEXT,
    "anaesthesia_drugs" TEXT,
    "anaesthesia_start" TIMESTAMPTZ(3),
    "anaesthesia_end" TIMESTAMPTZ(3),
    "notes_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ot_surgery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ot_addendum" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "surgery_id" UUID NOT NULL,
    "note" TEXT NOT NULL,
    "author_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ot_addendum_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ot_theatre_branch_id_code_key" ON "ot_theatre"("branch_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ot_surgery_branch_id_surgery_number_key" ON "ot_surgery"("branch_id", "surgery_number");

-- CreateIndex
CREATE INDEX "ot_surgery_branch_id_theatre_id_planned_start_idx" ON "ot_surgery"("branch_id", "theatre_id", "planned_start");

-- CreateIndex
CREATE INDEX "ot_surgery_branch_id_planned_start_idx" ON "ot_surgery"("branch_id", "planned_start");

-- CreateIndex
CREATE INDEX "ot_surgery_patient_id_idx" ON "ot_surgery"("patient_id");

-- CreateIndex
CREATE INDEX "ot_addendum_surgery_id_idx" ON "ot_addendum"("surgery_id");

-- AddForeignKey
ALTER TABLE "ot_addendum" ADD CONSTRAINT "ot_addendum_surgery_id_fkey" FOREIGN KEY ("surgery_id") REFERENCES "ot_surgery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
