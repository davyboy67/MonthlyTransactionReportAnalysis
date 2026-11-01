-- Apply only after the code that no longer reads or purges user_invites is deployed.
-- idx_users_email (created in 004) stays: registration relies on it to reject duplicate emails.
DROP TABLE IF EXISTS user_invites;
