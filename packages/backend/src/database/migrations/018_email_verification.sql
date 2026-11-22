-- Email verification at signup and on every email change (PROJECT_CONTEXT.md §6, §11).
-- Additive, so it is safe to apply before deploying; the new authenticate fails every request
-- without it.
BEGIN;

-- Everyone already using the app is treated as verified. The backfill runs only in the step that
-- adds the column, so running this file again cannot verify a newer, unconfirmed signup.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'users'
       AND column_name = 'email_verified_at'
  ) THEN
    ALTER TABLE users ADD COLUMN email_verified_at TIMESTAMPTZ NULL;
    UPDATE users SET email_verified_at = NOW();
  END IF;
END $$;

-- The purge reads it to find unverified accounts older than 7 days. Existing rows get the
-- migration time, which is harmless because they are all verified above. SET DEFAULT covers a
-- users table that already had the column without a default.
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE users ALTER COLUMN created_at SET DEFAULT NOW();

-- One row per link sent. email is the address being confirmed: the account's own address at
-- signup, or the requested new address on a change. A pending address lives only here, so it
-- reserves nothing in users.
CREATE TABLE IF NOT EXISTS email_verifications (
  id          SERIAL        PRIMARY KEY,
  user_id     INTEGER       NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  token_hash  CHAR(64)      NOT NULL,
  email       VARCHAR(256)  NOT NULL CHECK (email = LOWER(TRIM(email))),
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  expires_at  TIMESTAMPTZ   NOT NULL,
  used_at     TIMESTAMPTZ   NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_verifications_token_hash
  ON email_verifications(token_hash);
CREATE INDEX IF NOT EXISTS idx_email_verifications_user_id ON email_verifications(user_id);

COMMIT;
