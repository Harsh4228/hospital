-- CreateEnum
CREATE TYPE "beds_ward_gender" AS ENUM ('MALE', 'FEMALE');

-- AlterTable
ALTER TABLE "beds_ward" ADD COLUMN     "gender" "beds_ward_gender";
