-- The default index name was over Postgres's 63-character limit, so Postgres truncated it
-- and Prisma saw a mismatch. Give it an explicit short name.
ALTER INDEX IF EXISTS "pharmacy_controlled_register_branch_id_medicine_id_created_at_i"
  RENAME TO "pharmacy_controlled_register_branch_medicine_created_idx";
