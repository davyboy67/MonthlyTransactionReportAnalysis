-- Login and registration look emails up in lowercase, so a row inserted by hand with capitals or
-- surrounding spaces could never sign in and would slip past idx_users_email.
-- Fails if any row breaks it; find them first with:
--   SELECT user_id, email FROM users WHERE email <> LOWER(TRIM(email));
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_normalised_check;
ALTER TABLE users ADD CONSTRAINT users_email_normalised_check CHECK (email = LOWER(TRIM(email)));
