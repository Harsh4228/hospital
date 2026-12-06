-- CreateEnum
CREATE TYPE "patients_category" AS ENUM ('GENERAL', 'VIP', 'STAFF', 'CORPORATE', 'PMJAY', 'CGHS', 'ECHS', 'OTHER_SCHEME');

-- AlterEnum
ALTER TYPE "patients_document_kind" ADD VALUE 'INSURANCE_CARD';

-- AlterTable
ALTER TABLE "patients_patient" ADD COLUMN     "category" "patients_category" NOT NULL DEFAULT 'GENERAL',
ADD COLUMN     "category_card_number" TEXT,
ADD COLUMN     "corporate_name" TEXT,
ADD COLUMN     "abha_number" TEXT,
ADD COLUMN     "abha_address" TEXT,
ADD COLUMN     "abha_verified_at" TIMESTAMPTZ(3),
ADD COLUMN     "photo_key" TEXT,
ADD COLUMN     "insurer_name" TEXT,
ADD COLUMN     "insurance_policy_number" TEXT,
ADD COLUMN     "insurance_valid_until" DATE,
ADD COLUMN     "merged_into_id" UUID,
ADD COLUMN     "merged_at" TIMESTAMPTZ(3),
ADD COLUMN     "merge_reason" TEXT,
ADD COLUMN     "deceased_at" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "patients_patient_hospital_id_abha_number_idx" ON "patients_patient"("hospital_id", "abha_number");

-- CreateIndex
CREATE INDEX "patients_patient_merged_into_id_idx" ON "patients_patient"("merged_into_id");
