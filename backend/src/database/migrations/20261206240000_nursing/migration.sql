-- CreateEnum
CREATE TYPE "nursing_shift" AS ENUM ('MORNING', 'EVENING', 'NIGHT');

-- CreateEnum
CREATE TYPE "nursing_io_kind" AS ENUM ('INTAKE', 'OUTPUT');

-- CreateEnum
CREATE TYPE "nursing_io_route" AS ENUM ('ORAL', 'IV', 'TUBE', 'URINE', 'DRAIN', 'VOMIT', 'STOOL');

-- CreateTable
CREATE TABLE "nursing_handover" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "admission_id" UUID NOT NULL,
    "shift" "nursing_shift" NOT NULL,
    "shift_date" DATE NOT NULL,
    "ward_name" TEXT NOT NULL,
    "bed_code" TEXT NOT NULL,
    "situation" TEXT NOT NULL,
    "background" TEXT NOT NULL,
    "assessment" TEXT NOT NULL,
    "recommendation" TEXT NOT NULL,
    "handed_by_id" UUID NOT NULL,
    "received_by_id" UUID NOT NULL,
    "acknowledged_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "nursing_handover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nursing_io_entry" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "admission_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "kind" "nursing_io_kind" NOT NULL,
    "route" "nursing_io_route" NOT NULL,
    "volume_ml" INTEGER NOT NULL,
    "note" TEXT,
    "entered_in_error" BOOLEAN NOT NULL DEFAULT false,
    "error_reason" TEXT,
    "error_at" TIMESTAMPTZ(3),
    "error_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "nursing_io_entry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "nursing_handover_admission_id_shift_date_shift_key" ON "nursing_handover"("admission_id", "shift_date", "shift");

-- CreateIndex
CREATE INDEX "nursing_handover_branch_id_received_by_id_acknowledged_at_idx" ON "nursing_handover"("branch_id", "received_by_id", "acknowledged_at");

-- CreateIndex
CREATE INDEX "nursing_handover_patient_id_idx" ON "nursing_handover"("patient_id");

-- CreateIndex
CREATE INDEX "nursing_io_entry_admission_id_recorded_at_idx" ON "nursing_io_entry"("admission_id", "recorded_at");

-- CreateIndex
CREATE INDEX "nursing_io_entry_patient_id_idx" ON "nursing_io_entry"("patient_id");

-- Volumes are positive whole millilitres, and the route belongs to the kind.
ALTER TABLE "nursing_io_entry" ADD CONSTRAINT "nursing_io_entry_volume_ml_check" CHECK ("volume_ml" > 0 AND "volume_ml" <= 5000);
ALTER TABLE "nursing_io_entry" ADD CONSTRAINT "nursing_io_entry_route_kind_check" CHECK (
    ("kind" = 'INTAKE' AND "route" IN ('ORAL', 'IV', 'TUBE')) OR
    ("kind" = 'OUTPUT' AND "route" IN ('URINE', 'DRAIN', 'VOMIT', 'STOOL'))
);
