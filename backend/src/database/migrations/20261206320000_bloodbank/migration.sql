-- CreateEnum
CREATE TYPE "bloodbank_blood_group" AS ENUM ('A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG');

-- CreateEnum
CREATE TYPE "bloodbank_component" AS ENUM ('WHOLE_BLOOD', 'PRBC', 'FFP', 'PLATELETS', 'CRYO');

-- CreateEnum
CREATE TYPE "bloodbank_donation_kind" AS ENUM ('WHOLE_BLOOD', 'APHERESIS');

-- CreateEnum
CREATE TYPE "bloodbank_screening_status" AS ENUM ('PENDING', 'NON_REACTIVE', 'REACTIVE');

-- CreateEnum
CREATE TYPE "bloodbank_unit_status" AS ENUM ('QUARANTINE', 'AVAILABLE', 'ISSUED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "bloodbank_request_urgency" AS ENUM ('ROUTINE', 'URGENT', 'EMERGENCY');

-- CreateEnum
CREATE TYPE "bloodbank_request_status" AS ENUM ('OPEN', 'FULFILLED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "bloodbank_crossmatch_result" AS ENUM ('COMPATIBLE', 'INCOMPATIBLE');

-- CreateEnum
CREATE TYPE "bloodbank_reaction_severity" AS ENUM ('MILD', 'MODERATE', 'SEVERE');

-- CreateTable
CREATE TABLE "bloodbank_donor" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "donor_number" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "gender" TEXT,
    "blood_group" "bloodbank_blood_group" NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "last_donation_at" DATE,
    "deferred_until" DATE,
    "deferral_reason" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "bloodbank_donor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bloodbank_donation" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "donor_id" UUID NOT NULL,
    "kind" "bloodbank_donation_kind" NOT NULL DEFAULT 'WHOLE_BLOOD',
    "donated_at" TIMESTAMPTZ(3) NOT NULL,
    "volume_ml" INTEGER NOT NULL,
    "hemoglobin_gdl" DECIMAL(4,1),
    "weight_kg" DECIMAL(5,1),
    "screening_status" "bloodbank_screening_status" NOT NULL DEFAULT 'PENDING',
    "screened_at" TIMESTAMPTZ(3),
    "screened_by" UUID,
    "screening_note" TEXT,
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "bloodbank_donation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bloodbank_unit" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "donation_id" UUID NOT NULL,
    "bag_number" TEXT NOT NULL,
    "component" "bloodbank_component" NOT NULL,
    "blood_group" "bloodbank_blood_group" NOT NULL,
    "volume_ml" INTEGER NOT NULL,
    "collected_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "bloodbank_unit_status" NOT NULL DEFAULT 'QUARANTINE',
    "issued_at" TIMESTAMPTZ(3),
    "issued_by" UUID,
    "issued_to_patient_id" UUID,
    "request_id" UUID,
    "discarded_at" TIMESTAMPTZ(3),
    "discard_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "bloodbank_unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bloodbank_request" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "request_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "blood_group" "bloodbank_blood_group" NOT NULL,
    "component" "bloodbank_component" NOT NULL,
    "units_requested" INTEGER NOT NULL,
    "units_issued" INTEGER NOT NULL DEFAULT 0,
    "urgency" "bloodbank_request_urgency" NOT NULL DEFAULT 'ROUTINE',
    "status" "bloodbank_request_status" NOT NULL DEFAULT 'OPEN',
    "indication" TEXT,
    "required_by" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "bloodbank_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bloodbank_crossmatch" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "result" "bloodbank_crossmatch_result" NOT NULL,
    "tested_by" UUID NOT NULL,
    "tested_at" TIMESTAMPTZ(3) NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "bloodbank_crossmatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bloodbank_reaction" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "reaction" TEXT NOT NULL,
    "severity" "bloodbank_reaction_severity" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "bloodbank_reaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bloodbank_donor_branch_id_donor_number_key" ON "bloodbank_donor"("branch_id", "donor_number");

-- CreateIndex
CREATE INDEX "bloodbank_donor_branch_id_full_name_idx" ON "bloodbank_donor"("branch_id", "full_name");

-- CreateIndex
CREATE INDEX "bloodbank_donor_branch_id_phone_idx" ON "bloodbank_donor"("branch_id", "phone");

-- CreateIndex
CREATE INDEX "bloodbank_donation_branch_id_screening_status_donated_at_idx" ON "bloodbank_donation"("branch_id", "screening_status", "donated_at");

-- CreateIndex
CREATE INDEX "bloodbank_donation_donor_id_donated_at_idx" ON "bloodbank_donation"("donor_id", "donated_at");

-- CreateIndex
CREATE UNIQUE INDEX "bloodbank_unit_branch_id_bag_number_key" ON "bloodbank_unit"("branch_id", "bag_number");

-- CreateIndex
CREATE INDEX "bloodbank_unit_stock_idx" ON "bloodbank_unit"("branch_id", "status", "blood_group", "component", "expires_at");

-- CreateIndex
CREATE INDEX "bloodbank_unit_issued_to_patient_id_idx" ON "bloodbank_unit"("issued_to_patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "bloodbank_request_branch_id_request_number_key" ON "bloodbank_request"("branch_id", "request_number");

-- CreateIndex
CREATE INDEX "bloodbank_request_branch_id_status_created_at_idx" ON "bloodbank_request"("branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "bloodbank_request_patient_id_created_at_idx" ON "bloodbank_request"("patient_id", "created_at");

-- CreateIndex
CREATE INDEX "bloodbank_crossmatch_request_id_created_at_idx" ON "bloodbank_crossmatch"("request_id", "created_at");

-- CreateIndex
CREATE INDEX "bloodbank_crossmatch_unit_id_idx" ON "bloodbank_crossmatch"("unit_id");

-- CreateIndex
CREATE INDEX "bloodbank_reaction_request_id_idx" ON "bloodbank_reaction"("request_id");

-- CreateIndex
CREATE INDEX "bloodbank_reaction_patient_id_occurred_at_idx" ON "bloodbank_reaction"("patient_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "bloodbank_donation" ADD CONSTRAINT "bloodbank_donation_donor_id_fkey" FOREIGN KEY ("donor_id") REFERENCES "bloodbank_donor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bloodbank_unit" ADD CONSTRAINT "bloodbank_unit_donation_id_fkey" FOREIGN KEY ("donation_id") REFERENCES "bloodbank_donation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bloodbank_unit" ADD CONSTRAINT "bloodbank_unit_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "bloodbank_request"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bloodbank_crossmatch" ADD CONSTRAINT "bloodbank_crossmatch_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "bloodbank_request"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bloodbank_crossmatch" ADD CONSTRAINT "bloodbank_crossmatch_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "bloodbank_unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bloodbank_reaction" ADD CONSTRAINT "bloodbank_reaction_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "bloodbank_request"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bloodbank_reaction" ADD CONSTRAINT "bloodbank_reaction_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "bloodbank_unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
