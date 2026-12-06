-- CreateEnum
CREATE TYPE "emr_problem_status" AS ENUM ('ACTIVE', 'RESOLVED');

-- CreateTable
CREATE TABLE "emr_problem" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "icd10_code" TEXT,
    "onset_date" DATE,
    "status" "emr_problem_status" NOT NULL DEFAULT 'ACTIVE',
    "resolved_date" DATE,
    "notes" TEXT,
    "entered_in_error" BOOLEAN NOT NULL DEFAULT false,
    "error_reason" TEXT,
    "error_at" TIMESTAMPTZ(3),
    "error_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "emr_problem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "emr_problem_patient_id_status_idx" ON "emr_problem"("patient_id", "status");

-- A resolved problem has a resolved date; an active one has none.
ALTER TABLE "emr_problem" ADD CONSTRAINT "emr_problem_resolved_check" CHECK (
    ("status" = 'ACTIVE' AND "resolved_date" IS NULL) OR
    ("status" = 'RESOLVED' AND "resolved_date" IS NOT NULL)
);
