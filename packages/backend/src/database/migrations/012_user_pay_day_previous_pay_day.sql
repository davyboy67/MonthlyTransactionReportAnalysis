-- Each row now describes one pay cycle: the pay date that opened it (in the month
-- before pay_month) and the one that closes it (in pay_month). Pay dates are entered
-- on every upload, so the users.pay_day default is dropped.
BEGIN;

ALTER TABLE user_pay_day RENAME COLUMN pay_day TO current_pay_day;

ALTER TABLE user_pay_day
  ADD COLUMN previous_pay_day SMALLINT CHECK (previous_pay_day BETWEEN 1 AND 31);

UPDATE user_pay_day upd
   SET previous_pay_day = COALESCE(
         (SELECT prev.current_pay_day
            FROM user_pay_day prev
           WHERE prev.user_id = upd.user_id
             AND prev.pay_month = (upd.pay_month - INTERVAL '1 month')::date),
         (SELECT u.pay_day FROM users u WHERE u.user_id = upd.user_id)
       );

ALTER TABLE user_pay_day ALTER COLUMN previous_pay_day SET NOT NULL;

ALTER TABLE users DROP COLUMN pay_day;

COMMIT;
