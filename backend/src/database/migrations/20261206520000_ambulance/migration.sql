-- CreateEnum
CREATE TYPE "ambulance_vehicle_type" AS ENUM ('BLS', 'ALS', 'TRANSPORT');

-- CreateEnum
CREATE TYPE "ambulance_vehicle_status" AS ENUM ('AVAILABLE', 'ON_TRIP', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "ambulance_crew_role" AS ENUM ('DRIVER', 'PARAMEDIC', 'NURSE', 'OTHER');

-- CreateEnum
CREATE TYPE "ambulance_trip_type" AS ENUM ('EMERGENCY_PICKUP', 'INTER_FACILITY', 'DISCHARGE_DROP');

-- CreateEnum
CREATE TYPE "ambulance_trip_status" AS ENUM ('REQUESTED', 'DISPATCHED', 'PATIENT_PICKED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "ambulance_vehicle" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "registration_no" TEXT NOT NULL,
    "vehicle_type" "ambulance_vehicle_type" NOT NULL,
    "status" "ambulance_vehicle_status" NOT NULL DEFAULT 'AVAILABLE',
    "fitness_expires_on" DATE,
    "insurance_expires_on" DATE,
    "odometer_km" INTEGER,
    "note" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ambulance_vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ambulance_crew" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "staff_id" UUID,
    "full_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "role" "ambulance_crew_role" NOT NULL DEFAULT 'DRIVER',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ambulance_crew_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ambulance_trip" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "trip_number" TEXT NOT NULL,
    "trip_type" "ambulance_trip_type" NOT NULL,
    "status" "ambulance_trip_status" NOT NULL DEFAULT 'REQUESTED',
    "caller_name" TEXT NOT NULL,
    "caller_phone" TEXT NOT NULL,
    "pickup_address" TEXT NOT NULL,
    "drop_to_hospital" BOOLEAN NOT NULL DEFAULT true,
    "drop_address" TEXT,
    "patient_id" UUID,
    "patient_name" TEXT,
    "service_id" UUID,
    "charge_minor" INTEGER NOT NULL DEFAULT 0,
    "vehicle_id" UUID,
    "driver_id" UUID,
    "attendant_id" UUID,
    "requested_at" TIMESTAMPTZ(3) NOT NULL,
    "dispatched_at" TIMESTAMPTZ(3),
    "picked_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "odometer_start_km" INTEGER,
    "odometer_end_km" INTEGER,
    "last_known_location" TEXT,
    "location_updated_at" TIMESTAMPTZ(3),
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ambulance_trip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ambulance_vehicle_branch_id_registration_no_key" ON "ambulance_vehicle"("branch_id", "registration_no");

-- CreateIndex
CREATE INDEX "ambulance_vehicle_branch_id_status_idx" ON "ambulance_vehicle"("branch_id", "status");

-- CreateIndex
CREATE INDEX "ambulance_crew_branch_id_full_name_idx" ON "ambulance_crew"("branch_id", "full_name");

-- CreateIndex
CREATE INDEX "ambulance_crew_staff_id_idx" ON "ambulance_crew"("staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "ambulance_trip_branch_id_trip_number_key" ON "ambulance_trip"("branch_id", "trip_number");

-- CreateIndex
CREATE INDEX "ambulance_trip_branch_id_status_requested_at_idx" ON "ambulance_trip"("branch_id", "status", "requested_at");

-- CreateIndex
CREATE INDEX "ambulance_trip_patient_id_idx" ON "ambulance_trip"("patient_id");

-- CreateIndex
CREATE INDEX "ambulance_trip_vehicle_id_idx" ON "ambulance_trip"("vehicle_id");

-- AddForeignKey
ALTER TABLE "ambulance_trip" ADD CONSTRAINT "ambulance_trip_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "ambulance_vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ambulance_trip" ADD CONSTRAINT "ambulance_trip_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "ambulance_crew"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ambulance_trip" ADD CONSTRAINT "ambulance_trip_attendant_id_fkey" FOREIGN KEY ("attendant_id") REFERENCES "ambulance_crew"("id") ON DELETE SET NULL ON UPDATE CASCADE;
