CREATE TABLE IF NOT EXISTS rate_limit(
    ip_address VARCHAR(45) PRIMARY KEY,
    failed_attempt_count INT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL DEFAULT NOW()
)   