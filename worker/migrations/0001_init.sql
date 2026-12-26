-- Absolverdle bot backend (Cloudflare D1 / SQLite)
-- One configuration per Discord server (guild). Nothing is shared across guilds.

CREATE TABLE IF NOT EXISTS guild_settings (
  guild_id TEXT PRIMARY KEY,
  channel_id TEXT,
  channel_name TEXT,
  enabled INTEGER NOT NULL DEFAULT 0,
  configured_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS results (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  puzzle_no INTEGER NOT NULL,
  length INTEGER NOT NULL,
  puzzle_date TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  rows_json TEXT NOT NULL,
  guesses_json TEXT NOT NULL,
  won INTEGER NOT NULL DEFAULT 0,
  guesses_used INTEGER NOT NULL DEFAULT 0,
  difficulty TEXT NOT NULL DEFAULT 'normal',
  hint_level INTEGER NOT NULL DEFAULT 0,
  gave_up INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (guild_id, user_id, puzzle_no, length)
);

CREATE INDEX IF NOT EXISTS idx_results_guild_puzzle ON results (guild_id, puzzle_no, length);
CREATE INDEX IF NOT EXISTS idx_results_guild_wins ON results (guild_id, won, puzzle_no);
CREATE INDEX IF NOT EXISTS idx_results_created ON results (created_at);

CREATE TABLE IF NOT EXISTS messages (
  guild_id TEXT NOT NULL,
  puzzle_no INTEGER NOT NULL,
  length INTEGER NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (guild_id, puzzle_no, length)
);

CREATE INDEX IF NOT EXISTS idx_messages_updated ON messages (updated_at);

CREATE TABLE IF NOT EXISTS user_prefs (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  auto_share INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (guild_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_prefs_updated ON user_prefs (updated_at);
