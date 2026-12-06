-- CreateEnum
CREATE TYPE "hr_attendance_source" AS ENUM ('SELF', 'HR');

-- CreateEnum
CREATE TYPE "hr_leave_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "hr_payroll_status" AS ENUM ('DRAFT', 'FINALISED');

-- CreateTable
CREATE TABLE "hr_shift" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "start_minute" INTEGER NOT NULL,
    "end_minute" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "hr_shift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_roster_entry" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "shift_id" UUID NOT NULL,
    "duty_date" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "hr_roster_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_attendance" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "work_date" DATE NOT NULL,
    "check_in_at" TIMESTAMPTZ(3) NOT NULL,
    "check_out_at" TIMESTAMPTZ(3),
    "source" "hr_attendance_source" NOT NULL,
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "hr_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_leave_type" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "yearly_quota" INTEGER NOT NULL,
    "is_paid" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "hr_leave_type_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_leave_application" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "leave_type_id" UUID NOT NULL,
    "from_date" DATE NOT NULL,
    "to_date" DATE NOT NULL,
    "half_day" BOOLEAN NOT NULL DEFAULT false,
    "days" DECIMAL(5,1) NOT NULL,
    "reason" TEXT,
    "status" "hr_leave_status" NOT NULL DEFAULT 'PENDING',
    "applied_by" UUID NOT NULL,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "hr_leave_application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_credential" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "authority" TEXT NOT NULL,
    "issued_on" DATE,
    "expires_on" DATE,
    "document_key" TEXT,
    "document_name" TEXT,
    "document_mime_type" TEXT,
    "document_size" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "hr_credential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_salary_structure" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "basic_minor" INTEGER NOT NULL,
    "allowances" JSONB NOT NULL DEFAULT '[]',
    "deductions" JSONB NOT NULL DEFAULT '[]',
    "pf_rate_bp" INTEGER NOT NULL DEFAULT 0,
    "esi_rate_bp" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "hr_salary_structure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_payroll_run" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "run_number" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "status" "hr_payroll_status" NOT NULL DEFAULT 'DRAFT',
    "gross_minor" INTEGER NOT NULL DEFAULT 0,
    "net_minor" INTEGER NOT NULL DEFAULT 0,
    "finalised_at" TIMESTAMPTZ(3),
    "finalised_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "hr_payroll_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_payslip" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "staff_name" TEXT NOT NULL,
    "days_in_month" INTEGER NOT NULL,
    "absent_days" DECIMAL(5,1) NOT NULL,
    "unpaid_leave_days" DECIMAL(5,1) NOT NULL,
    "payable_days" DECIMAL(5,1) NOT NULL,
    "earnings" JSONB NOT NULL,
    "deductions" JSONB NOT NULL,
    "gross_minor" INTEGER NOT NULL,
    "total_deductions_minor" INTEGER NOT NULL,
    "net_minor" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "hr_payslip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "hr_shift_branch_id_name_key" ON "hr_shift"("branch_id", "name");

-- CreateIndex
CREATE INDEX "hr_roster_entry_branch_id_department_id_duty_date_idx" ON "hr_roster_entry"("branch_id", "department_id", "duty_date");

-- CreateIndex
CREATE INDEX "hr_roster_entry_staff_id_duty_date_idx" ON "hr_roster_entry"("staff_id", "duty_date");

-- CreateIndex
CREATE UNIQUE INDEX "hr_roster_entry_staff_id_shift_id_duty_date_key" ON "hr_roster_entry"("staff_id", "shift_id", "duty_date");

-- CreateIndex
CREATE INDEX "hr_attendance_branch_id_work_date_idx" ON "hr_attendance"("branch_id", "work_date");

-- CreateIndex
CREATE UNIQUE INDEX "hr_attendance_staff_id_work_date_key" ON "hr_attendance"("staff_id", "work_date");

-- CreateIndex
CREATE UNIQUE INDEX "hr_leave_type_branch_id_code_key" ON "hr_leave_type"("branch_id", "code");

-- CreateIndex
CREATE INDEX "hr_leave_application_branch_id_status_from_date_idx" ON "hr_leave_application"("branch_id", "status", "from_date");

-- CreateIndex
CREATE INDEX "hr_leave_application_staff_id_from_date_idx" ON "hr_leave_application"("staff_id", "from_date");

-- CreateIndex
CREATE INDEX "hr_credential_branch_id_expires_on_idx" ON "hr_credential"("branch_id", "expires_on");

-- CreateIndex
CREATE INDEX "hr_credential_staff_id_idx" ON "hr_credential"("staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_salary_structure_staff_id_key" ON "hr_salary_structure"("staff_id");

-- CreateIndex
CREATE INDEX "hr_salary_structure_branch_id_idx" ON "hr_salary_structure"("branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_payroll_run_branch_id_run_number_key" ON "hr_payroll_run"("branch_id", "run_number");

-- CreateIndex
CREATE UNIQUE INDEX "hr_payroll_run_branch_id_year_month_key" ON "hr_payroll_run"("branch_id", "year", "month");

-- CreateIndex
CREATE INDEX "hr_payslip_staff_id_idx" ON "hr_payslip"("staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "hr_payslip_run_id_staff_id_key" ON "hr_payslip"("run_id", "staff_id");

-- AddForeignKey
ALTER TABLE "hr_roster_entry" ADD CONSTRAINT "hr_roster_entry_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "hr_shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_leave_application" ADD CONSTRAINT "hr_leave_application_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "hr_leave_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_payslip" ADD CONSTRAINT "hr_payslip_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "hr_payroll_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
