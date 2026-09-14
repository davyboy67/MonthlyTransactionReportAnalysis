UPDATE category
   SET sort_order = 14
 WHERE name = 'Miscellaneous';

INSERT INTO category (name, display_name, sort_order) VALUES
  ('Credit Payments', 'Credit Payments', 13)
ON CONFLICT (name) DO NOTHING;

INSERT INTO merchant (name, default_category) VALUES
  ('Credit Payments', 'Credit Payments')
ON CONFLICT (name) DO NOTHING;

INSERT INTO merchant_pattern (pattern, merchant_name) VALUES
  ('credit', 'Credit Payments'),
  ('credit card', 'Credit Payments'),
  ('loan repayment', 'Credit Payments'),
  ('personal loan', 'Credit Payments'),
  ('mobicred', 'Credit Payments'),
  ('payjustnow', 'Credit Payments'),
  ('payflex', 'Credit Payments')
ON CONFLICT (pattern) DO NOTHING;
