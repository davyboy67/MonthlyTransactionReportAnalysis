-- All nullable: reports saved before this migration have no balances, and neither do uploads whose
-- rows do not add up. Apply before deploying, because the entities select these columns.
BEGIN;

ALTER TABLE reportanalysis
  ADD COLUMN opening_balance NUMERIC(12, 2),
  ADD COLUMN closing_balance NUMERIC(12, 2);

ALTER TABLE transaction
  ADD COLUMN balance_change NUMERIC(12, 2),
  ADD COLUMN balance_after NUMERIC(12, 2);

COMMIT;
