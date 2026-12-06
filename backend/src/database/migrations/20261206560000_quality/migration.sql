-- CreateEnum
CREATE TYPE "quality_incident_type" AS ENUM ('MEDICATION_ERROR', 'FALL', 'NEEDLE_STICK', 'NEAR_MISS', 'ADVERSE_DRUG_REACTION', 'EQUIPMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "quality_incident_severity" AS ENUM ('NO_HARM', 'MILD', 'MODERATE', 'SEVERE', 'DEATH');

-- CreateEnum
CREATE TYPE "quality_incident_status" AS ENUM ('REPORTED', 'UNDER_REVIEW', 'RCA', 'CLOSED');

-- CreateEnum
CREATE TYPE "quality_indicator_direction" AS ENUM ('HIGHER_BETTER', 'LOWER_BETTER');

-- CreateEnum
CREATE TYPE "quality_audit_result" AS ENUM ('YES', 'NO', 'NOT_APPLICABLE');

-- CreateTable
CREATE TABLE "quality_incident" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "incident_number" TEXT NOT NULL,
    "type" "quality_incident_type" NOT NULL,
    "severity" "quality_incident_severity" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "location" TEXT NOT NULL,
    "patient_id" UUID,
    "description" TEXT NOT NULL,
    "is_anonymous" BOOLEAN NOT NULL DEFAULT false,
    "reported_by" UUID,
    "status" "quality_incident_status" NOT NULL DEFAULT 'REPORTED',
    "rca_notes" TEXT,
    "closed_at" TIMESTAMPTZ(3),
    "closed_by" UUID,
    "closure_note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "quality_incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quality_capa" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "incident_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "due_on" DATE NOT NULL,
    "done_at" TIMESTAMPTZ(3),
    "done_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "quality_capa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quality_indicator" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "numerator_definition" TEXT NOT NULL,
    "denominator_definition" TEXT NOT NULL,
    "multiplier" INTEGER NOT NULL DEFAULT 100,
    "unit" TEXT NOT NULL,
    "target" DECIMAL(12,2) NOT NULL,
    "direction" "quality_indicator_direction" NOT NULL DEFAULT 'HIGHER_BETTER',
    "frequency" TEXT NOT NULL DEFAULT 'MONTHLY',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "quality_indicator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quality_indicator_value" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "indicator_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "numerator" INTEGER NOT NULL,
    "denominator" INTEGER NOT NULL,
    "rate" DECIMAL(14,4),
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "quality_indicator_value_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quality_checklist" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "quality_checklist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quality_checklist_item" (
    "id" UUID NOT NULL,
    "checklist_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quality_checklist_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quality_audit" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "checklist_id" UUID NOT NULL,
    "checklist_name" TEXT NOT NULL,
    "department_id" UUID NOT NULL,
    "audit_date" DATE NOT NULL,
    "audited_by" UUID NOT NULL,
    "compliant_count" INTEGER NOT NULL,
    "applicable_count" INTEGER NOT NULL,
    "compliance_pct" DECIMAL(5,2),
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "quality_audit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quality_audit_response" (
    "id" UUID NOT NULL,
    "audit_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "item_text" TEXT NOT NULL,
    "result" "quality_audit_result" NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quality_audit_response_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quality_incident_branch_id_incident_number_key" ON "quality_incident"("branch_id", "incident_number");

-- CreateIndex
CREATE INDEX "quality_incident_branch_id_status_severity_idx" ON "quality_incident"("branch_id", "status", "severity");

-- CreateIndex
CREATE INDEX "quality_incident_branch_id_occurred_at_idx" ON "quality_incident"("branch_id", "occurred_at");

-- CreateIndex
CREATE INDEX "quality_incident_patient_id_idx" ON "quality_incident"("patient_id");

-- CreateIndex
CREATE INDEX "quality_capa_incident_id_idx" ON "quality_capa"("incident_id");

-- CreateIndex
CREATE INDEX "quality_capa_branch_id_done_at_due_on_idx" ON "quality_capa"("branch_id", "done_at", "due_on");

-- CreateIndex
CREATE UNIQUE INDEX "quality_indicator_branch_id_code_key" ON "quality_indicator"("branch_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "quality_indicator_value_indicator_id_month_key" ON "quality_indicator_value"("indicator_id", "month");

-- CreateIndex
CREATE UNIQUE INDEX "quality_checklist_branch_id_name_key" ON "quality_checklist"("branch_id", "name");

-- CreateIndex
CREATE INDEX "quality_checklist_item_checklist_id_position_idx" ON "quality_checklist_item"("checklist_id", "position");

-- CreateIndex
CREATE INDEX "quality_audit_branch_id_audit_date_idx" ON "quality_audit"("branch_id", "audit_date");

-- CreateIndex
CREATE INDEX "quality_audit_branch_id_department_id_audit_date_idx" ON "quality_audit"("branch_id", "department_id", "audit_date");

-- CreateIndex
CREATE INDEX "quality_audit_checklist_id_idx" ON "quality_audit"("checklist_id");

-- CreateIndex
CREATE INDEX "quality_audit_response_audit_id_position_idx" ON "quality_audit_response"("audit_id", "position");

-- AddForeignKey
ALTER TABLE "quality_capa" ADD CONSTRAINT "quality_capa_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "quality_incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quality_indicator_value" ADD CONSTRAINT "quality_indicator_value_indicator_id_fkey" FOREIGN KEY ("indicator_id") REFERENCES "quality_indicator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quality_checklist_item" ADD CONSTRAINT "quality_checklist_item_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "quality_checklist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quality_audit_response" ADD CONSTRAINT "quality_audit_response_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "quality_audit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
