-- CreateEnum
CREATE TYPE "emergency_mlc_type" AS ENUM ('ROAD_ACCIDENT', 'ASSAULT', 'BURNS', 'POISONING', 'FALL', 'OTHER');

-- CreateEnum
CREATE TYPE "emergency_intimation_mode" AS ENUM ('PHONE', 'IN_PERSON', 'WRITTEN');

-- CreateTable
CREATE TABLE "emergency_mlc" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "mlc_number" TEXT NOT NULL,
    "case_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "type" "emergency_mlc_type" NOT NULL,
    "reason" TEXT NOT NULL,
    "injury_description" TEXT,
    "brought_by_name" TEXT,
    "brought_by_relation" TEXT,
    "brought_by_phone" TEXT,
    "marked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "marked_by" UUID NOT NULL,
    "entered_in_error" BOOLEAN NOT NULL DEFAULT false,
    "error_reason" TEXT,
    "error_at" TIMESTAMPTZ(3),
    "error_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "emergency_mlc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_police_intimation" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "mlc_id" UUID NOT NULL,
    "police_station" TEXT NOT NULL,
    "officer_name" TEXT,
    "officer_badge" TEXT,
    "intimated_at" TIMESTAMPTZ(3) NOT NULL,
    "mode" "emergency_intimation_mode" NOT NULL,
    "reference_number" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "emergency_police_intimation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "emergency_mlc_case_id_key" ON "emergency_mlc"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_mlc_branch_id_mlc_number_key" ON "emergency_mlc"("branch_id", "mlc_number");

-- CreateIndex
CREATE INDEX "emergency_mlc_branch_id_marked_at_idx" ON "emergency_mlc"("branch_id", "marked_at");

-- CreateIndex
CREATE INDEX "emergency_mlc_patient_id_idx" ON "emergency_mlc"("patient_id");

-- CreateIndex
CREATE INDEX "emergency_police_intimation_mlc_id_idx" ON "emergency_police_intimation"("mlc_id");

-- AddForeignKey
ALTER TABLE "emergency_police_intimation" ADD CONSTRAINT "emergency_police_intimation_mlc_id_fkey" FOREIGN KEY ("mlc_id") REFERENCES "emergency_mlc"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
