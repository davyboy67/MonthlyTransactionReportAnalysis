CREATE TABLE IF NOT EXISTS feedback_log (
  id       SERIAL       PRIMARY KEY,
  user_id  INTEGER      NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  sent_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_feedback_log_user_sent_at ON feedback_log(user_id, sent_at);
