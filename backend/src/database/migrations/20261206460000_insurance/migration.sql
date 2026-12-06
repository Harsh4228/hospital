-- CreateEnum
CREATE TYPE "insurance_payer_kind" AS ENUM ('INSURER', 'TPA', 'CORPORATE', 'SCHEME');

-- CreateEnum
CREATE TYPE "insurance_relationship" AS ENUM ('SELF', 'SPOUSE', 'CHILD', 'PARENT', 'OTHER');

-- CreateEnum
CREATE TYPE "insurance_preauth_status" AS ENUM ('DRAFT', 'SUBMITTED', 'QUERY', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "insurance_enhancement_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "insurance_claim_status" AS ENUM ('SUBMITTED', 'QUERY', 'SETTLED', 'PARTIALLY_SETTLED', 'REJECTED');

-- CreateTable
CREATE TABLE "insurance_payer" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "kind" "insurance_payer_kind" NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "contact_name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "insurance_payer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurance_policy" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "insurer_id" UUID NOT NULL,
    "tpa_id" UUID,
    "policy_number_encrypted" TEXT NOT NULL,
    "policy_number_last4" TEXT NOT NULL,
    "policy_number_hash" TEXT NOT NULL,
    "member_id" TEXT,
    "sum_insured_minor" INTEGER NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE NOT NULL,
    "relationship" "insurance_relationship" NOT NULL DEFAULT 'SELF',
    "primary_holder_name" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "insurance_policy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurance_preauth" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "preauth_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "policy_id" UUID NOT NULL,
    "admission_id" UUID,
    "admission_number" TEXT,
    "diagnosis" TEXT NOT NULL,
    "planned_procedure" TEXT,
    "requested_minor" INTEGER NOT NULL,
    "approved_minor" INTEGER,
    "status" "insurance_preauth_status" NOT NULL DEFAULT 'DRAFT',
    "payer_reference" TEXT,
    "query_note" TEXT,
    "decision_note" TEXT,
    "submitted_at" TIMESTAMPTZ(3),
    "decided_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "insurance_preauth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurance_enhancement" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "preauth_id" UUID NOT NULL,
    "requested_minor" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "insurance_enhancement_status" NOT NULL DEFAULT 'PENDING',
    "approved_minor" INTEGER,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "insurance_enhancement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurance_claim" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "claim_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "policy_id" UUID NOT NULL,
    "preauth_id" UUID,
    "bill_id" UUID NOT NULL,
    "bill_number" TEXT NOT NULL,
    "bill_total_minor" INTEGER NOT NULL,
    "claimed_minor" INTEGER NOT NULL,
    "status" "insurance_claim_status" NOT NULL DEFAULT 'SUBMITTED',
    "submitted_at" TIMESTAMPTZ(3) NOT NULL,
    "query_note" TEXT,
    "settled_minor" INTEGER,
    "tds_minor" INTEGER,
    "disallowed_minor" INTEGER,
    "disallowance_reason" TEXT,
    "settled_on" DATE,
    "settlement_reference" TEXT,
    "rejection_reason" TEXT,
    "closed_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "insurance_claim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurance_document" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "preauth_id" UUID,
    "claim_id" UUID,
    "title" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_key" TEXT NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "insurance_document_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "insurance_payer_hospital_id_code_key" ON "insurance_payer"("hospital_id", "code");

-- CreateIndex
CREATE INDEX "insurance_payer_hospital_id_kind_name_idx" ON "insurance_payer"("hospital_id", "kind", "name");

-- CreateIndex
CREATE INDEX "insurance_policy_patient_id_idx" ON "insurance_policy"("patient_id");

-- CreateIndex
CREATE INDEX "insurance_policy_hospital_id_policy_number_hash_idx" ON "insurance_policy"("hospital_id", "policy_number_hash");

-- CreateIndex
CREATE UNIQUE INDEX "insurance_preauth_branch_id_preauth_number_key" ON "insurance_preauth"("branch_id", "preauth_number");

-- CreateIndex
CREATE INDEX "insurance_preauth_branch_id_status_created_at_idx" ON "insurance_preauth"("branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "insurance_preauth_patient_id_idx" ON "insurance_preauth"("patient_id");

-- CreateIndex
CREATE INDEX "insurance_preauth_admission_id_idx" ON "insurance_preauth"("admission_id");

-- CreateIndex
CREATE INDEX "insurance_enhancement_preauth_id_created_at_idx" ON "insurance_enhancement"("preauth_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "insurance_claim_branch_id_claim_number_key" ON "insurance_claim"("branch_id", "claim_number");

-- CreateIndex
CREATE INDEX "insurance_claim_branch_id_status_submitted_at_idx" ON "insurance_claim"("branch_id", "status", "submitted_at");

-- CreateIndex
CREATE INDEX "insurance_claim_bill_id_idx" ON "insurance_claim"("bill_id");

-- CreateIndex
CREATE INDEX "insurance_claim_patient_id_idx" ON "insurance_claim"("patient_id");

-- CreateIndex
CREATE INDEX "insurance_document_preauth_id_idx" ON "insurance_document"("preauth_id");

-- CreateIndex
CREATE INDEX "insurance_document_claim_id_idx" ON "insurance_document"("claim_id");

-- CreateIndex
CREATE INDEX "insurance_document_patient_id_idx" ON "insurance_document"("patient_id");

-- AddForeignKey
ALTER TABLE "insurance_preauth" ADD CONSTRAINT "insurance_preauth_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "insurance_policy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_enhancement" ADD CONSTRAINT "insurance_enhancement_preauth_id_fkey" FOREIGN KEY ("preauth_id") REFERENCES "insurance_preauth"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_claim" ADD CONSTRAINT "insurance_claim_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "insurance_policy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_claim" ADD CONSTRAINT "insurance_claim_preauth_id_fkey" FOREIGN KEY ("preauth_id") REFERENCES "insurance_preauth"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_document" ADD CONSTRAINT "insurance_document_preauth_id_fkey" FOREIGN KEY ("preauth_id") REFERENCES "insurance_preauth"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_document" ADD CONSTRAINT "insurance_document_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "insurance_claim"("id") ON DELETE SET NULL ON UPDATE CASCADE;
