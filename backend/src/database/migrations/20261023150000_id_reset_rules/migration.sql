-- ID numbering: a reset rule (never, calendar year, financial year) instead of a yearly flag,
-- and a record of when the first number was issued, after which the format is locked.
CREATE TYPE "settings_id_reset_rule" AS ENUM ('NEVER', 'CALENDAR_YEAR', 'FINANCIAL_YEAR');

ALTER TABLE "settings_id_sequence"
  ADD COLUMN "reset_rule" "settings_id_reset_rule" NOT NULL DEFAULT 'NEVER',
  ADD COLUMN "last_issued_at" TIMESTAMPTZ(3);

UPDATE "settings_id_sequence" SET "reset_rule" = 'CALENDAR_YEAR' WHERE "reset_yearly";
-- A patient keeps one MRN for life; it never restarts.
UPDATE "settings_id_sequence" SET "reset_rule" = 'NEVER' WHERE "key" = 'patient_mrn';

ALTER TABLE "settings_id_sequence" RENAME COLUMN "current_year" TO "current_period";
-- current_year was set whenever a number was taken, so it marks sequences already in use.
UPDATE "settings_id_sequence" SET "last_issued_at" = "updated_at" WHERE "current_period" IS NOT NULL;
ALTER TABLE "settings_id_sequence" DROP COLUMN "reset_yearly";

-- Invoices (bills, pharmacy sales) and receipts are numbered per financial year, and GST allows
-- at most 16 characters: BILL-26-27-00001. Only formats nobody has used or edited yet.
UPDATE "settings_id_sequence" SET "reset_rule" = 'FINANCIAL_YEAR', "padding" = 5
  WHERE "key" = 'bill' AND "last_issued_at" IS NULL AND "version" = 1;
UPDATE "settings_id_sequence" SET "reset_rule" = 'FINANCIAL_YEAR'
  WHERE "key" IN ('pharmacy_sale', 'receipt') AND "last_issued_at" IS NULL AND "version" = 1;
