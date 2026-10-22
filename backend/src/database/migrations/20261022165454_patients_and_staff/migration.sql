-- Trigram search on patient names (typo-tolerant, "contains" search that uses an index).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "patients_gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');

-- CreateEnum
CREATE TYPE "patients_blood_group" AS ENUM ('A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG');

-- CreateEnum
CREATE TYPE "patients_id_proof_type" AS ENUM ('AADHAAR', 'PAN', 'VOTER_ID', 'PASSPORT', 'DRIVING_LICENCE', 'ABHA', 'OTHER');

-- CreateEnum
CREATE TYPE "patients_allergy_severity" AS ENUM ('MILD', 'MODERATE', 'SEVERE');

-- CreateEnum
CREATE TYPE "patients_history_item_kind" AS ENUM ('CHRONIC_CONDITION', 'PAST_SURGERY');

-- CreateEnum
CREATE TYPE "patients_document_kind" AS ENUM ('PREVIOUS_REPORT', 'SCAN', 'CONSENT_FORM', 'ID_PROOF', 'OTHER');

-- CreateEnum
CREATE TYPE "staff_type" AS ENUM ('DOCTOR', 'NURSE', 'TECHNICIAN', 'PHARMACIST', 'ADMINISTRATIVE', 'OTHER');

-- CreateEnum
CREATE TYPE "staff_visit_type" AS ENUM ('NEW', 'FOLLOW_UP');

-- CreateTable
CREATE TABLE "patients_patient" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "mrn" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT,
    "full_name" TEXT NOT NULL,
    "gender" "patients_gender" NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "dob_is_estimated" BOOLEAN NOT NULL DEFAULT false,
    "phone" TEXT NOT NULL,
    "alternate_phone" TEXT,
    "email" TEXT,
    "address_line1" TEXT,
    "address_line2" TEXT,
    "city" TEXT,
    "state" TEXT,
    "postal_code" TEXT,
    "id_proof_type" "patients_id_proof_type",
    "id_proof_number_encrypted" TEXT,
    "id_proof_last4" TEXT,
    "id_proof_hash" TEXT,
    "emergency_contact_name" TEXT,
    "emergency_contact_relation" TEXT,
    "emergency_contact_phone" TEXT,
    "blood_group" "patients_blood_group",
    "no_known_allergies" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "patients_patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients_allergy" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "allergen" TEXT NOT NULL,
    "reaction" TEXT,
    "severity" "patients_allergy_severity" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "patients_allergy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients_history_item" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "kind" "patients_history_item_kind" NOT NULL,
    "description" TEXT NOT NULL,
    "year" INTEGER,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "patients_history_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients_vitals" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "systolic" INTEGER,
    "diastolic" INTEGER,
    "pulse" INTEGER,
    "respiratory_rate" INTEGER,
    "temperature_c" DECIMAL(4,1),
    "spo2" INTEGER,
    "weight_kg" DECIMAL(5,2),
    "height_cm" DECIMAL(5,1),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "patients_vitals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients_document" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "kind" "patients_document_kind" NOT NULL,
    "title" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "patients_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_member" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "staff_code" TEXT,
    "full_name" TEXT NOT NULL,
    "staff_type" "staff_type" NOT NULL,
    "designation" TEXT,
    "department_id" UUID,
    "specialty" TEXT,
    "qualifications" TEXT,
    "registration_number" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "user_id" UUID,
    "joined_on" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "staff_member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_consultation_fee" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "visit_type" "staff_visit_type" NOT NULL,
    "fee_minor" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "staff_consultation_fee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_schedule" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "day_of_week" INTEGER NOT NULL,
    "start_minute" INTEGER NOT NULL,
    "end_minute" INTEGER NOT NULL,
    "slot_minutes" INTEGER NOT NULL,
    "room" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "staff_schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_leave" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "staff_leave_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "patients_patient_hospital_id_phone_idx" ON "patients_patient"("hospital_id", "phone");

-- CreateIndex
CREATE INDEX "patients_patient_hospital_id_id_proof_hash_idx" ON "patients_patient"("hospital_id", "id_proof_hash");

-- CreateIndex
CREATE INDEX "patients_patient_full_name_trgm_idx" ON "patients_patient" USING GIN ("full_name" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "patients_patient_hospital_id_mrn_key" ON "patients_patient"("hospital_id", "mrn");

-- CreateIndex
CREATE INDEX "patients_allergy_patient_id_idx" ON "patients_allergy"("patient_id");

-- CreateIndex
CREATE INDEX "patients_history_item_patient_id_idx" ON "patients_history_item"("patient_id");

-- CreateIndex
CREATE INDEX "patients_vitals_patient_id_recorded_at_idx" ON "patients_vitals"("patient_id", "recorded_at");

-- CreateIndex
CREATE INDEX "patients_document_patient_id_idx" ON "patients_document"("patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_member_user_id_key" ON "staff_member"("user_id");

-- CreateIndex
CREATE INDEX "staff_member_hospital_id_staff_type_idx" ON "staff_member"("hospital_id", "staff_type");

-- CreateIndex
CREATE UNIQUE INDEX "staff_member_hospital_id_staff_code_key" ON "staff_member"("hospital_id", "staff_code");

-- CreateIndex
CREATE UNIQUE INDEX "staff_consultation_fee_staff_id_visit_type_key" ON "staff_consultation_fee"("staff_id", "visit_type");

-- CreateIndex
CREATE INDEX "staff_schedule_staff_id_day_of_week_idx" ON "staff_schedule"("staff_id", "day_of_week");

-- CreateIndex
CREATE INDEX "staff_leave_staff_id_start_date_idx" ON "staff_leave"("staff_id", "start_date");

-- AddForeignKey
ALTER TABLE "patients_allergy" ADD CONSTRAINT "patients_allergy_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients_patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients_history_item" ADD CONSTRAINT "patients_history_item_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients_patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients_vitals" ADD CONSTRAINT "patients_vitals_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients_patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients_document" ADD CONSTRAINT "patients_document_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients_patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_consultation_fee" ADD CONSTRAINT "staff_consultation_fee_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_schedule" ADD CONSTRAINT "staff_schedule_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_leave" ADD CONSTRAINT "staff_leave_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
