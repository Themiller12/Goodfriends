CREATE TABLE IF NOT EXISTS conversation_settings (
    user_id VARCHAR(50) NOT NULL,
    scope ENUM('dm', 'group') NOT NULL,
    target_id VARCHAR(50) NOT NULL,
    muted_until BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, scope, target_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
