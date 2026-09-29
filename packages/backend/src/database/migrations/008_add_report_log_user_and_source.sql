-- source holds a ReportSource value: 1 = Manual, 2 = Scheduled.
ALTER TABLE report_log
  ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(user_id),
  ADD COLUMN IF NOT EXISTS source  SMALLINT CHECK (source IN (1, 2));

UPDATE report_log rl SET user_id = ra.user_id
  FROM reportanalysis ra
 WHERE rl.report_analysis_id = ra.id AND rl.user_id IS NULL;

-- Every earlier row came from /TriggerMonthlyReport, which only ever sent user 1's
-- report, on a schedule.
UPDATE report_log SET user_id = 1 WHERE user_id IS NULL;
UPDATE report_log SET source = 2 WHERE source IS NULL;

ALTER TABLE report_log
  ALTER COLUMN user_id SET NOT NULL,
  ALTER COLUMN source  SET NOT NULL;
