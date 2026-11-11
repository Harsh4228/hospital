-- AlterTable
ALTER TABLE "emergency_case" ADD COLUMN     "admission_id" UUID,
ADD COLUMN     "details_incomplete" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "treatment_started_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "emergency_note" ADD COLUMN     "error_marked_at" TIMESTAMPTZ(3),
ADD COLUMN     "error_marked_by" UUID,
ADD COLUMN     "error_reason" TEXT,
ADD COLUMN     "is_entered_in_error" BOOLEAN NOT NULL DEFAULT false;
