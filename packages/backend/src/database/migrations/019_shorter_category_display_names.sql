-- Display names only: `name` is the key transactions, budgets and merchants reference, so nothing
-- else changes. Safe to apply before or after deploying.
UPDATE category SET display_name = 'Groceries' WHERE name = 'Groceries';
UPDATE category SET display_name = 'Subscriptions' WHERE name = 'Subscriptions';
