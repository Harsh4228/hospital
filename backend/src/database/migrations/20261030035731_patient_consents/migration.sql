-- CreateEnum
CREATE TYPE "patients_consent_type" AS ENUM ('GENERAL_TREATMENT', 'PROCEDURE', 'ANAESTHESIA', 'BLOOD_TRANSFUSION', 'HIGH_RISK', 'HIV_TEST', 'PHOTO_VIDEO', 'DATA_SHARING', 'OTHER');

-- CreateEnum
CREATE TYPE "patients_consent_given_by" AS ENUM ('PATIENT', 'GUARDIAN');

-- CreateEnum
CREATE TYPE "patients_consent_status" AS ENUM ('GIVEN', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "patients_consent" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "type" "patients_consent_type" NOT NULL,
    "details" TEXT,
    "given_by" "patients_consent_given_by" NOT NULL,
    "signer_name" TEXT NOT NULL,
    "signer_relation" TEXT,
    "witness_name" TEXT,
    "language" TEXT,
    "signature_key" TEXT,
    "document_id" UUID,
    "status" "patients_consent_status" NOT NULL DEFAULT 'GIVEN',
    "given_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(3),
    "withdrawn_by" UUID,
    "withdrawn_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "patients_consent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "patients_consent_patient_id_given_at_idx" ON "patients_consent"("patient_id", "given_at");

-- AddForeignKey
ALTER TABLE "patients_consent" ADD CONSTRAINT "patients_consent_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients_patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Signed on screen or on a scanned form; a guardian says how they are related; a withdrawal
-- has its time and reason.
ALTER TABLE "patients_consent" ADD CONSTRAINT "patients_consent_proof_check" CHECK ("signature_key" IS NOT NULL OR "document_id" IS NOT NULL);
ALTER TABLE "patients_consent" ADD CONSTRAINT "patients_consent_guardian_check" CHECK ("given_by" <> 'GUARDIAN' OR "signer_relation" IS NOT NULL);
ALTER TABLE "patients_consent" ADD CONSTRAINT "patients_consent_withdrawn_check" CHECK ("status" <> 'WITHDRAWN' OR ("withdrawn_at" IS NOT NULL AND "withdrawn_reason" IS NOT NULL));
