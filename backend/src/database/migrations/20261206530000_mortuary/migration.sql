-- CreateEnum
CREATE TYPE "mortuary_chamber_status" AS ENUM ('FREE', 'OCCUPIED', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "mortuary_case_source" AS ENUM ('IPD_DEATH', 'EMERGENCY', 'BROUGHT_DEAD');

-- CreateEnum
CREATE TYPE "mortuary_case_status" AS ENUM ('IN_STORAGE', 'RELEASED');

-- CreateTable
CREATE TABLE "mortuary_chamber" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL DEFAULT 1,
    "status" "mortuary_chamber_status" NOT NULL DEFAULT 'FREE',
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "mortuary_chamber_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mortuary_case" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "case_number" TEXT NOT NULL,
    "patient_id" UUID,
    "unknown_description" TEXT,
    "time_of_death" TIMESTAMPTZ(3) NOT NULL,
    "cause_of_death" TEXT,
    "source" "mortuary_case_source" NOT NULL,
    "is_mlc" BOOLEAN NOT NULL DEFAULT false,
    "police_station" TEXT,
    "fir_number" TEXT,
    "emergency_case_id" UUID,
    "chamber_id" UUID,
    "admitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "mortuary_case_status" NOT NULL DEFAULT 'IN_STORAGE',
    "post_mortem_requested" BOOLEAN NOT NULL DEFAULT false,
    "post_mortem_done" BOOLEAN NOT NULL DEFAULT false,
    "released_at" TIMESTAMPTZ(3),
    "released_by" UUID,
    "receiver_name" TEXT,
    "receiver_relation" TEXT,
    "receiver_id_type" TEXT,
    "receiver_id_encrypted" TEXT,
    "receiver_id_last4" TEXT,
    "receiver_phone" TEXT,
    "witness_name" TEXT,
    "police_noc_reference" TEXT,
    "release_note" TEXT,
    "cert_immediate_cause" TEXT,
    "cert_immediate_interval" TEXT,
    "cert_antecedent_cause" TEXT,
    "cert_antecedent_interval" TEXT,
    "cert_underlying_cause" TEXT,
    "cert_underlying_interval" TEXT,
    "cert_other_conditions" TEXT,
    "cert_manner_of_death" TEXT,
    "cert_doctor_name" TEXT,
    "cert_doctor_reg_no" TEXT,
    "certified_at" TIMESTAMPTZ(3),
    "certified_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "mortuary_case_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mortuary_chamber_branch_id_code_key" ON "mortuary_chamber"("branch_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "mortuary_case_branch_id_case_number_key" ON "mortuary_case"("branch_id", "case_number");

-- CreateIndex
CREATE INDEX "mortuary_case_branch_id_status_admitted_at_idx" ON "mortuary_case"("branch_id", "status", "admitted_at");

-- CreateIndex
CREATE INDEX "mortuary_case_patient_id_idx" ON "mortuary_case"("patient_id");

-- CreateIndex
CREATE INDEX "mortuary_case_chamber_id_idx" ON "mortuary_case"("chamber_id");

-- AddForeignKey
ALTER TABLE "mortuary_case" ADD CONSTRAINT "mortuary_case_chamber_id_fkey" FOREIGN KEY ("chamber_id") REFERENCES "mortuary_chamber"("id") ON DELETE SET NULL ON UPDATE CASCADE;
