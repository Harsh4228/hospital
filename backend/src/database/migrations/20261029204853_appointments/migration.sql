-- CreateEnum
CREATE TYPE "appointments_status" AS ENUM ('BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'NO_SHOW', 'CANCELLED');

-- CreateEnum
CREATE TYPE "appointments_kind" AS ENUM ('SCHEDULED', 'WALK_IN');

-- CreateTable
CREATE TABLE "appointments_appointment" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "start_at" TIMESTAMPTZ(3),
    "slot_minutes" INTEGER,
    "room" TEXT,
    "kind" "appointments_kind" NOT NULL,
    "visit_type" TEXT NOT NULL,
    "token_number" INTEGER NOT NULL,
    "status" "appointments_status" NOT NULL DEFAULT 'BOOKED',
    "reason" TEXT,
    "note" TEXT,
    "cancel_reason" TEXT,
    "checked_in_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "appointments_appointment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "appointments_appointment_branch_id_date_doctor_id_idx" ON "appointments_appointment"("branch_id", "date", "doctor_id");

-- CreateIndex
CREATE INDEX "appointments_appointment_branch_id_patient_id_date_idx" ON "appointments_appointment"("branch_id", "patient_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_appointment_doctor_id_date_token_number_key" ON "appointments_appointment"("doctor_id", "date", "token_number");

-- A scheduled visit has its slot; a walk-in has none. Tokens start at 1.
ALTER TABLE "appointments_appointment" ADD CONSTRAINT "appointments_slot_check" CHECK (
  ("kind" = 'SCHEDULED' AND "start_at" IS NOT NULL AND "slot_minutes" > 0)
  OR ("kind" = 'WALK_IN' AND "start_at" IS NULL AND "slot_minutes" IS NULL)
);
ALTER TABLE "appointments_appointment" ADD CONSTRAINT "appointments_token_check" CHECK ("token_number" > 0);
ALTER TABLE "appointments_appointment" ADD CONSTRAINT "appointments_visit_type_check" CHECK ("visit_type" IN ('NEW', 'FOLLOW_UP'));
