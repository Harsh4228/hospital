-- CreateEnum
CREATE TYPE "specialty_pregnancy_status" AS ENUM ('ONGOING', 'DELIVERED', 'CLOSED');

-- CreateEnum
CREATE TYPE "specialty_dialysis_access" AS ENUM ('AV_FISTULA', 'AV_GRAFT', 'CATHETER');

-- CreateEnum
CREATE TYPE "specialty_physio_plan_status" AS ENUM ('ACTIVE', 'COMPLETED', 'DISCONTINUED');

-- CreateTable
CREATE TABLE "specialty_pregnancy" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "lmp" DATE NOT NULL,
    "edd" DATE NOT NULL,
    "gravida" INTEGER NOT NULL,
    "para" INTEGER NOT NULL,
    "living" INTEGER NOT NULL,
    "abortions" INTEGER NOT NULL,
    "risk_flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "specialty_pregnancy_status" NOT NULL DEFAULT 'ONGOING',
    "ended_on" DATE,
    "outcome_note" TEXT,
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

    CONSTRAINT "specialty_pregnancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "specialty_anc_visit" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "pregnancy_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "visit_date" DATE NOT NULL,
    "bp_systolic" INTEGER,
    "bp_diastolic" INTEGER,
    "weight_kg" DECIMAL(5,1),
    "fundal_height_cm" INTEGER,
    "fetal_heart_rate" INTEGER,
    "presentation" TEXT,
    "oedema" TEXT,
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

    CONSTRAINT "specialty_anc_visit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "specialty_dialysis_session" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "session_date" DATE NOT NULL,
    "machine" TEXT,
    "access_type" "specialty_dialysis_access" NOT NULL,
    "pre_weight_kg" DECIMAL(5,1) NOT NULL,
    "post_weight_kg" DECIMAL(5,1),
    "pre_bp_systolic" INTEGER,
    "pre_bp_diastolic" INTEGER,
    "post_bp_systolic" INTEGER,
    "post_bp_diastolic" INTEGER,
    "uf_goal_ml" INTEGER,
    "uf_removed_ml" INTEGER,
    "duration_minutes" INTEGER,
    "heparin_units" INTEGER,
    "complications" TEXT,
    "nurse_id" UUID NOT NULL,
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

    CONSTRAINT "specialty_dialysis_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "specialty_physio_plan" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "diagnosis" TEXT NOT NULL,
    "goals" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "planned_sessions" INTEGER NOT NULL,
    "start_date" DATE NOT NULL,
    "status" "specialty_physio_plan_status" NOT NULL DEFAULT 'ACTIVE',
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

    CONSTRAINT "specialty_physio_plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "specialty_physio_session" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "session_date" DATE NOT NULL,
    "modalities" TEXT NOT NULL,
    "exercises" TEXT,
    "pain_before" INTEGER,
    "pain_after" INTEGER,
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

    CONSTRAINT "specialty_physio_session_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "specialty_pregnancy_branch_id_status_edd_idx" ON "specialty_pregnancy"("branch_id", "status", "edd");

-- CreateIndex
CREATE INDEX "specialty_pregnancy_patient_id_created_at_idx" ON "specialty_pregnancy"("patient_id", "created_at");

-- CreateIndex
CREATE INDEX "specialty_anc_visit_pregnancy_id_visit_date_idx" ON "specialty_anc_visit"("pregnancy_id", "visit_date");

-- CreateIndex
CREATE INDEX "specialty_anc_visit_patient_id_idx" ON "specialty_anc_visit"("patient_id");

-- CreateIndex
CREATE INDEX "specialty_dialysis_session_branch_id_session_date_idx" ON "specialty_dialysis_session"("branch_id", "session_date");

-- CreateIndex
CREATE INDEX "specialty_dialysis_session_patient_id_session_date_idx" ON "specialty_dialysis_session"("patient_id", "session_date");

-- CreateIndex
CREATE INDEX "specialty_physio_plan_branch_id_status_created_at_idx" ON "specialty_physio_plan"("branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "specialty_physio_plan_patient_id_created_at_idx" ON "specialty_physio_plan"("patient_id", "created_at");

-- CreateIndex
CREATE INDEX "specialty_physio_session_plan_id_session_date_idx" ON "specialty_physio_session"("plan_id", "session_date");

-- CreateIndex
CREATE INDEX "specialty_physio_session_patient_id_idx" ON "specialty_physio_session"("patient_id");

-- AddForeignKey
ALTER TABLE "specialty_anc_visit" ADD CONSTRAINT "specialty_anc_visit_pregnancy_id_fkey" FOREIGN KEY ("pregnancy_id") REFERENCES "specialty_pregnancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "specialty_physio_session" ADD CONSTRAINT "specialty_physio_session_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "specialty_physio_plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
