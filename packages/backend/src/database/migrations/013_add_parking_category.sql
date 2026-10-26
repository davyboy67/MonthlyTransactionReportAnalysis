BEGIN;

UPDATE category
   SET sort_order = 15
 WHERE name = 'Miscellaneous';

INSERT INTO category (name, display_name, sort_order) VALUES
  ('Parking', 'Parking', 14)
ON CONFLICT (name) DO NOTHING;

INSERT INTO merchant (name, default_category) VALUES
  ('Parking', 'Parking')
ON CONFLICT (name) DO NOTHING;

UPDATE merchant
   SET default_category = 'Parking'
 WHERE name = 'Sandton City Parking';

-- 'parkin' rather than 'park': descriptors are often truncated to PARKIN, while a bare
-- 'park' also matches place names such as Parkhurst, Parkview and Hyde Park.
INSERT INTO merchant_pattern (pattern, merchant_name) VALUES
  ('parkin', 'Parking')
ON CONFLICT (pattern) DO NOTHING;

UPDATE transaction
   SET category = 'Parking'
 WHERE category = 'Miscellaneous'
   AND description ILIKE '%parkin%';

COMMIT;
