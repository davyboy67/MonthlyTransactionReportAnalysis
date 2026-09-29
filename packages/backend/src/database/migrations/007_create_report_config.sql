-- send_period holds a ReportSendPeriod value: 1 = StartOfMonth, 2 = EndOfMonth.
CREATE TABLE IF NOT EXISTS report_config (
  user_id      INTEGER   PRIMARY KEY REFERENCES users(user_id),
  auto_send    BOOLEAN   NOT NULL DEFAULT FALSE,
  send_period  SMALLINT  NOT NULL DEFAULT 1 CHECK (send_period IN (1, 2))
);

-- Seeded so the owner's monthly report still goes out on the 1st.
INSERT INTO report_config (user_id, auto_send, send_period) VALUES (1, TRUE, 1)
ON CONFLICT (user_id) DO NOTHING;
