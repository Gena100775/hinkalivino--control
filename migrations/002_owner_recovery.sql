CREATE TABLE IF NOT EXISTS owner_recovery (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    token_hash VARCHAR(64),
    expires BIGINT NOT NULL
);
INSERT INTO schema_migrations(version) VALUES(2) ON CONFLICT(version) DO NOTHING;
