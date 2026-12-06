-- CreateTable
CREATE TABLE "icu_flowsheet_entry" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "admission_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "heart_rate" INTEGER,
    "systolic" INTEGER,
    "diastolic" INTEGER,
    "spo2" INTEGER,
    "resp_rate" INTEGER,
    "temperature_c" DECIMAL(4,1),
    "gcs" INTEGER,
    "urine_ml" INTEGER,
    "vent_mode" TEXT,
    "fio2" INTEGER,
    "peep" INTEGER,
    "tidal_volume_ml" INTEGER,
    "vent_rate" INTEGER,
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

    CONSTRAINT "icu_flowsheet_entry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "icu_flowsheet_entry_admission_id_recorded_at_idx" ON "icu_flowsheet_entry"("admission_id", "recorded_at");

-- CreateIndex
CREATE INDEX "icu_flowsheet_entry_patient_id_idx" ON "icu_flowsheet_entry"("patient_id");
