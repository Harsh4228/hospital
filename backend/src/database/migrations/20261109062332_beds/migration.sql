-- CreateEnum
CREATE TYPE "beds_bed_type" AS ENUM ('GENERAL', 'SEMI_PRIVATE', 'PRIVATE', 'ICU');

-- CreateEnum
CREATE TYPE "beds_bed_status" AS ENUM ('FREE', 'OCCUPIED', 'RESERVED', 'CLEANING');

-- CreateTable
CREATE TABLE "beds_ward" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "floor" TEXT,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "beds_ward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beds_room" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "ward_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "room_type" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "beds_room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beds_bed" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "room_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "bed_type" "beds_bed_type" NOT NULL DEFAULT 'GENERAL',
    "status" "beds_bed_status" NOT NULL DEFAULT 'FREE',
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "beds_bed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beds_tariff" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "bed_type" "beds_bed_type" NOT NULL,
    "daily_rate_minor" INTEGER NOT NULL,
    "tax_percent" INTEGER NOT NULL DEFAULT 0,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "beds_tariff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beds_assignment" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "bed_id" UUID NOT NULL,
    "admission_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "to" TIMESTAMPTZ(3),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "beds_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "beds_ward_branch_id_is_active_idx" ON "beds_ward"("branch_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "beds_ward_branch_id_code_key" ON "beds_ward"("branch_id", "code");

-- CreateIndex
CREATE INDEX "beds_room_branch_id_ward_id_is_active_idx" ON "beds_room"("branch_id", "ward_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "beds_room_ward_id_code_key" ON "beds_room"("ward_id", "code");

-- CreateIndex
CREATE INDEX "beds_bed_branch_id_status_is_active_idx" ON "beds_bed"("branch_id", "status", "is_active");

-- CreateIndex
CREATE INDEX "beds_bed_branch_id_room_id_idx" ON "beds_bed"("branch_id", "room_id");

-- CreateIndex
CREATE UNIQUE INDEX "beds_bed_branch_id_code_key" ON "beds_bed"("branch_id", "code");

-- CreateIndex
CREATE INDEX "beds_tariff_branch_id_bed_type_effective_from_idx" ON "beds_tariff"("branch_id", "bed_type", "effective_from");

-- CreateIndex
CREATE INDEX "beds_assignment_branch_id_admission_id_idx" ON "beds_assignment"("branch_id", "admission_id");

-- CreateIndex
CREATE INDEX "beds_assignment_branch_id_patient_id_idx" ON "beds_assignment"("branch_id", "patient_id");

-- CreateIndex
CREATE INDEX "beds_assignment_branch_id_bed_id_to_idx" ON "beds_assignment"("branch_id", "bed_id", "to");

-- AddForeignKey
ALTER TABLE "beds_room" ADD CONSTRAINT "beds_room_ward_id_fkey" FOREIGN KEY ("ward_id") REFERENCES "beds_ward"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beds_bed" ADD CONSTRAINT "beds_bed_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "beds_room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beds_assignment" ADD CONSTRAINT "beds_assignment_bed_id_fkey" FOREIGN KEY ("bed_id") REFERENCES "beds_bed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Business and Safety CHECK Constraints
ALTER TABLE "beds_ward" ADD CONSTRAINT "beds_ward_code_check" CHECK (char_length(trim("code")) >= 1);
ALTER TABLE "beds_room" ADD CONSTRAINT "beds_room_code_check" CHECK (char_length(trim("code")) >= 1);
ALTER TABLE "beds_bed" ADD CONSTRAINT "beds_bed_code_check" CHECK (char_length(trim("code")) >= 1);
ALTER TABLE "beds_tariff" ADD CONSTRAINT "beds_tariff_daily_rate_check" CHECK ("daily_rate_minor" >= 0);
ALTER TABLE "beds_tariff" ADD CONSTRAINT "beds_tariff_tax_percent_check" CHECK ("tax_percent" >= 0 AND "tax_percent" <= 28);
ALTER TABLE "beds_tariff" ADD CONSTRAINT "beds_tariff_effective_range_check" CHECK ("effective_to" IS NULL OR "effective_to" >= "effective_from");
ALTER TABLE "beds_assignment" ADD CONSTRAINT "beds_assignment_time_range_check" CHECK ("to" IS NULL OR "to" >= "from");

