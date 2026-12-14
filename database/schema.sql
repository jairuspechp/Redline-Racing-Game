-- Redline Typing Race: SQLite schema. This file is the one place to see every table.
-- server.js runs it on EVERY start, so it may only contain "IF NOT EXISTS" statements.
-- Changing a table that already exists is done with an ALTER line in server.js (see "migrate").
PRAGMA foreign_keys = ON;

/* ---------- Accounts ---------- */
CREATE TABLE IF NOT EXISTS users (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  username         TEXT    NOT NULL UNIQUE COLLATE NOCASE,   -- guests get "guest_" + random
  password_salt    TEXT    NOT NULL,
  password_hash    TEXT    NOT NULL,
  is_guest         INTEGER NOT NULL DEFAULT 0,               -- 1 = temporary guest, deleted on logout
  nickname         TEXT,                                     -- display name (guests)
  rank_level       INTEGER NOT NULL DEFAULT 0,               -- 0 = first rank; names and rules live in js/ranks-config.js
  created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash       TEXT PRIMARY KEY,                         -- sha256 of the token
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at       INTEGER NOT NULL                          -- ms since epoch
);

/* ---------- Race the bots ---------- */
CREATE TABLE IF NOT EXISTS bot_races (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER REFERENCES users(id),
  played_at        TEXT    NOT NULL DEFAULT (datetime('now')),
  player           TEXT    NOT NULL,
  level            TEXT    NOT NULL,                         -- Easy / Medium / Hard / Insane
  racers           INTEGER NOT NULL,                         -- you + bots
  player_place     INTEGER,                                  -- NULL if you did not finish
  player_wpm       INTEGER NOT NULL,
  player_accuracy  INTEGER NOT NULL,
  finished         INTEGER NOT NULL CHECK (finished IN (0, 1))
);

/* ---------- Tournaments ---------- */
CREATE TABLE IF NOT EXISTS tournaments (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER REFERENCES users(id),
  played_at        TEXT    NOT NULL DEFAULT (datetime('now')),
  player           TEXT    NOT NULL,
  level            TEXT    NOT NULL,
  racers           INTEGER NOT NULL,
  rounds           INTEGER NOT NULL,                         -- elimination rounds played
  player_place     INTEGER NOT NULL                          -- 1 = you won the tournament
);

/* ---------- Rank calibration: every attempt, passed or not ---------- */
CREATE TABLE IF NOT EXISTS calibrations (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  target_level     INTEGER NOT NULL,                         -- the rank being attempted
  wpm              INTEGER NOT NULL,                         -- worked out by the server, not trusted from the browser
  accuracy         INTEGER NOT NULL,
  passed           INTEGER NOT NULL CHECK (passed IN (0, 1)),
  created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);

/* ---------- Practice (no levels) ---------- */
CREATE TABLE IF NOT EXISTS practice_runs (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  player           TEXT    NOT NULL,
  time_ms          INTEGER NOT NULL,
  wpm              INTEGER NOT NULL DEFAULT 0,
  accuracy         INTEGER NOT NULL DEFAULT 0,
  chars            INTEGER NOT NULL DEFAULT 0,
  training         TEXT    NOT NULL DEFAULT 'words',         -- 'words' | 'finger'
  quest_no         INTEGER,                                  -- finger training only
  quest_name       TEXT,
  passed           INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS finger_progress (                -- one row per user and quest
  user_id          INTEGER NOT NULL REFERENCES users(id),
  quest_no         INTEGER NOT NULL,
  tries            INTEGER NOT NULL DEFAULT 0,
  best_wpm         INTEGER NOT NULL DEFAULT 0,
  best_acc         INTEGER NOT NULL DEFAULT 0,
  stars            INTEGER NOT NULL DEFAULT 0,
  passed           INTEGER NOT NULL DEFAULT 0,
  updated_at       TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, quest_no)
);

/* ---------- Indexes ---------- */
CREATE INDEX IF NOT EXISTS idx_bot_races_player    ON bot_races(player, player_wpm DESC);
CREATE INDEX IF NOT EXISTS idx_tournaments_player  ON tournaments(player, player_place);
CREATE INDEX IF NOT EXISTS idx_practice_runs_user  ON practice_runs(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_calibrations_user   ON calibrations(user_id, id DESC);

/* ---------- Leaderboards ---------- */
CREATE VIEW IF NOT EXISTS v_tournament_leaderboard AS
  SELECT player,
         COUNT(*)                           AS tournaments,
         COALESCE(SUM(player_place = 1), 0) AS wins,
         MIN(player_place)                  AS best_place,
         ROUND(AVG(player_place), 1)        AS avg_place
  FROM tournaments
  GROUP BY player
  ORDER BY wins DESC, avg_place ASC;

CREATE VIEW IF NOT EXISTS v_bot_race_leaderboard AS
  SELECT player,
         COUNT(*)                           AS races,
         COALESCE(SUM(player_place = 1), 0) AS wins,
         MAX(player_wpm)                    AS best_wpm,
         ROUND(AVG(player_wpm), 1)          AS avg_wpm,
         ROUND(AVG(player_accuracy), 1)     AS avg_accuracy
  FROM bot_races
  GROUP BY player
  ORDER BY best_wpm DESC;