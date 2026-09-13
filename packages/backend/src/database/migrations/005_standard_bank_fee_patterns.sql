-- The descriptions are matched in full because a bare 'fee' is a substring of 'coffee'.
INSERT INTO merchant_pattern (pattern, merchant_name) VALUES
  ('fee-electronic account payment', 'Bank Fees'),
  ('fee: payment confirm', 'Bank Fees'),
  ('monthly management fee', 'Bank Fees')
ON CONFLICT (pattern) DO NOTHING;
