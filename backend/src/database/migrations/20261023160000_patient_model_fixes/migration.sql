-- CreateEnum
CREATE TYPE "patients_allergy_kind" AS ENUM ('DRUG', 'FOOD', 'OTHER');

-- AlterEnum
ALTER TYPE "patients_gender" ADD VALUE 'UNKNOWN';

-- AlterTable
ALTER TABLE "patients_allergy" ADD COLUMN     "kind" "patients_allergy_kind" NOT NULL DEFAULT 'OTHER';

-- AlterTable
ALTER TABLE "patients_history_item" ADD COLUMN     "icd10_code" TEXT;

-- AlterTable
ALTER TABLE "patients_patient" ADD COLUMN     "middle_name" TEXT;
