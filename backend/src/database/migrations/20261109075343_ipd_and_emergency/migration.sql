-- CreateEnum
CREATE TYPE "emergency_case_status" AS ENUM ('WAITING', 'IN_TREATMENT', 'ADMITTED', 'DISCHARGED', 'TRANSFERRED');

-- CreateEnum
CREATE TYPE "ipd_admission_status" AS ENUM ('ADMITTED', 'DISCHARGED');

-- CreateEnum
CREATE TYPE "ipd_note_kind" AS ENUM ('ROUND', 'PROGRESS', 'NURSING');

-- CreateEnum
CREATE TYPE "ipd_dose_status" AS ENUM ('GIVEN', 'HELD', 'MISSED');

-- CreateTable
CREATE TABLE "emergency_case" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "case_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "arrival_time" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "triage_level" INTEGER NOT NULL DEFAULT 3,
    "triage_notes" TEXT,
    "triaged_at" TIMESTAMPTZ(3),
    "triaged_by" UUID,
    "chief_complaint" TEXT NOT NULL,
    "assigned_doctor_id" UUID,
    "status" "emergency_case_status" NOT NULL DEFAULT 'WAITING',
    "disposition" TEXT,
    "disposition_notes" TEXT,
    "discharged_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "emergency_case_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_note" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "note" TEXT NOT NULL,
    "author_id" UUID NOT NULL,
    "author_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "emergency_note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ipd_admission" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "admission_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "admitting_doctor_id" UUID NOT NULL,
    "department_id" UUID,
    "source" TEXT NOT NULL DEFAULT 'DIRECT',
    "source_visit_id" UUID,
    "reason" TEXT NOT NULL,
    "bed_id" UUID NOT NULL,
    "bill_id" UUID,
    "status" "ipd_admission_status" NOT NULL DEFAULT 'ADMITTED',
    "admitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "discharged_at" TIMESTAMPTZ(3),
    "discharged_by" UUID,
    "discharge_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ipd_admission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ipd_note" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "admission_id" UUID NOT NULL,
    "kind" "ipd_note_kind" NOT NULL,
    "note" TEXT NOT NULL,
    "author_id" UUID NOT NULL,
    "author_name" TEXT NOT NULL,
    "is_entered_in_error" BOOLEAN NOT NULL DEFAULT false,
    "error_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ipd_note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ipd_medication_order" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "admission_id" UUID NOT NULL,
    "medicine_id" UUID,
    "medicine" TEXT NOT NULL,
    "dose" TEXT NOT NULL,
    "route" TEXT NOT NULL DEFAULT 'Oral',
    "frequency" TEXT NOT NULL,
    "instructions" TEXT,
    "start_date" DATE NOT NULL,
    "stop_date" DATE,
    "is_stopped" BOOLEAN NOT NULL DEFAULT false,
    "stopped_at" TIMESTAMPTZ(3),
    "stopped_by" UUID,
    "stop_reason" TEXT,
    "ordered_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ipd_medication_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ipd_medication_dose" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "admission_id" UUID NOT NULL,
    "due_time" TIMESTAMPTZ(3) NOT NULL,
    "status" "ipd_dose_status" NOT NULL,
    "given_at" TIMESTAMPTZ(3),
    "given_by" UUID,
    "given_by_name" TEXT,
    "notes" TEXT,
    "is_entered_in_error" BOOLEAN NOT NULL DEFAULT false,
    "error_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ipd_medication_dose_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ipd_discharge_summary" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "admission_id" UUID NOT NULL,
    "final_diagnosis" TEXT NOT NULL,
    "treatment_given" TEXT NOT NULL,
    "condition_at_discharge" TEXT NOT NULL,
    "follow_up_advice" TEXT,
    "medicines_advice" TEXT,
    "signed_by" UUID NOT NULL,
    "signed_by_name" TEXT NOT NULL,
    "signed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ipd_discharge_summary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "emergency_case_branch_id_status_triage_level_idx" ON "emergency_case"("branch_id", "status", "triage_level");

-- CreateIndex
CREATE INDEX "emergency_case_branch_id_patient_id_idx" ON "emergency_case"("branch_id", "patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_case_branch_id_case_number_key" ON "emergency_case"("branch_id", "case_number");

-- CreateIndex
CREATE INDEX "emergency_note_branch_id_case_id_created_at_idx" ON "emergency_note"("branch_id", "case_id", "created_at");

-- CreateIndex
CREATE INDEX "ipd_admission_branch_id_patient_id_status_idx" ON "ipd_admission"("branch_id", "patient_id", "status");

-- CreateIndex
CREATE INDEX "ipd_admission_branch_id_status_admitted_at_idx" ON "ipd_admission"("branch_id", "status", "admitted_at");

-- CreateIndex
CREATE UNIQUE INDEX "ipd_admission_branch_id_admission_number_key" ON "ipd_admission"("branch_id", "admission_number");

-- CreateIndex
CREATE INDEX "ipd_note_branch_id_admission_id_created_at_idx" ON "ipd_note"("branch_id", "admission_id", "created_at");

-- CreateIndex
CREATE INDEX "ipd_medication_order_branch_id_admission_id_is_stopped_idx" ON "ipd_medication_order"("branch_id", "admission_id", "is_stopped");

-- CreateIndex
CREATE INDEX "ipd_medication_dose_branch_id_admission_id_due_time_idx" ON "ipd_medication_dose"("branch_id", "admission_id", "due_time");

-- CreateIndex
CREATE INDEX "ipd_medication_dose_branch_id_order_id_due_time_idx" ON "ipd_medication_dose"("branch_id", "order_id", "due_time");

-- CreateIndex
CREATE UNIQUE INDEX "ipd_discharge_summary_admission_id_key" ON "ipd_discharge_summary"("admission_id");

-- AddForeignKey
ALTER TABLE "emergency_note" ADD CONSTRAINT "emergency_note_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "emergency_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ipd_note" ADD CONSTRAINT "ipd_note_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "ipd_admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ipd_medication_order" ADD CONSTRAINT "ipd_medication_order_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "ipd_admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ipd_medication_dose" ADD CONSTRAINT "ipd_medication_dose_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "ipd_medication_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ipd_discharge_summary" ADD CONSTRAINT "ipd_discharge_summary_admission_id_fkey" FOREIGN KEY ("admission_id") REFERENCES "ipd_admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Business and Safety CHECK Constraints
ALTER TABLE "emergency_case" ADD CONSTRAINT "emergency_case_triage_level_check" CHECK ("triage_level" >= 1 AND "triage_level" <= 5);
ALTER TABLE "emergency_case" ADD CONSTRAINT "emergency_case_complaint_check" CHECK (char_length(trim("chief_complaint")) >= 1);
ALTER TABLE "ipd_admission" ADD CONSTRAINT "ipd_admission_dates_check" CHECK ("discharged_at" IS NULL OR "discharged_at" >= "admitted_at");
ALTER TABLE "ipd_admission" ADD CONSTRAINT "ipd_admission_reason_check" CHECK (char_length(trim("reason")) >= 1);
ALTER TABLE "ipd_medication_order" ADD CONSTRAINT "ipd_medication_order_dates_check" CHECK ("stop_date" IS NULL OR "stop_date" >= "start_date");
ALTER TABLE "ipd_medication_order" ADD CONSTRAINT "ipd_medication_order_medicine_check" CHECK (char_length(trim("medicine")) >= 1);
ALTER TABLE "ipd_discharge_summary" ADD CONSTRAINT "ipd_discharge_summary_diagnosis_check" CHECK (char_length(trim("final_diagnosis")) >= 1);

