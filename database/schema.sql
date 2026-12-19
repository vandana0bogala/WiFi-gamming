-- Vandana Wi-Fi Gaming Hub – Privacy-by-Design SQLite Schema
-- Zero Data-Mining Policy:
--   * NO phone numbers, emails, MAC addresses, IP histories, device IDs, or tracking profiles.
--   * Temporary session records expire automatically and are deleted by the cleanup scheduler.
--   * Completed game sessions record anonymous aggregate counts only.
--   * Trip leaderboard entries contain NO persistent player IDs and expire automatically.

PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

-- Strictly ephemeral session table (deleted on expiry or manual privacy cleanup)
CREATE TABLE IF NOT EXISTS players (
    player_id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    total_games INTEGER NOT NULL DEFAULT 0,
    total_wins INTEGER NOT NULL DEFAULT 0,
    total_score INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_players_expires_at ON players(expires_at);

-- Anonymous aggregate session metrics (NO room_id or player_id links)
CREATE TABLE IF NOT EXISTS game_sessions (
    session_id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'aborted')),
    player_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_sessions_game_id ON game_sessions(game_id);
CREATE INDEX IF NOT EXISTS idx_sessions_started_at ON game_sessions(started_at DESC);

-- Short-lived round leaderboard (NO player_id stored; auto-purged after trip TTL)
CREATE TABLE IF NOT EXISTS session_scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    game_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    rank INTEGER NOT NULL DEFAULT 0,
    is_winner INTEGER NOT NULL DEFAULT 0,
    recorded_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES game_sessions(session_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_scores_game_score ON session_scores(game_id, score DESC, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_scores_expires_at ON session_scores(expires_at);

-- Non-personal aggregate operational events (capped at 200 rows)
CREATE TABLE IF NOT EXISTS system_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    level TEXT NOT NULL,
    component TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_created_at ON system_events(created_at DESC);
