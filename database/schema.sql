-- Redline Typing Race: SQLite schema.
-- Run automatically by server/server.js every time it starts (safe to re-run).
PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS bot_race_results;
DROP TABLE IF EXISTS tournament_standings;

/* ---------- Race the bots (the "vs bots" runs) ---------- */
CREATE TABLE IF NOT EXISTS bot_races (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER REFERENCES users(id),
  played_at        TEXT    NOT NULL DEFAULT (datetime('now')),
  player           TEXT    NOT NULL,
  level            TEXT    NOT NULL,                       -- Easy / Medium / Hard / Insane
  racers           INTEGER NOT NULL,                       -- you + bots
  player_place     INTEGER,                                -- NULL if you did not finish
  player_wpm       INTEGER NOT NULL,
  player_accuracy  INTEGER NOT NULL,
  finished         INTEGER NOT NULL CHECK (finished IN (0, 1))
);

CREATE TABLE IF NOT EXISTS users (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  username         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_salt    TEXT    NOT NULL,
  password_hash    TEXT    NOT NULL,
  created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash       TEXT PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at       INTEGER    NOT NULL
);

/* ---------- Tournaments ---------- */
CREATE TABLE IF NOT EXISTS tournaments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  played_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  player        TEXT    NOT NULL,
  level         TEXT    NOT NULL,
  racers        INTEGER NOT NULL,
  rounds        INTEGER NOT NULL,                          -- elimination rounds played
  player_place  INTEGER NOT NULL                           
);


CREATE INDEX IF NOT EXISTS idx_bot_races_player    ON bot_races(player, player_wpm DESC);
CREATE INDEX IF NOT EXISTS idx_tournaments_player  ON tournaments(player, player_place);

/* ---------- Leaderboards ---------- */
CREATE VIEW IF NOT EXISTS v_tournament_leaderboard AS
  SELECT player,
         COUNT(*)                          AS tournaments,
         COALESCE(SUM(player_place = 1), 0) AS wins,
         MIN(player_place)                 AS best_place,
         ROUND(AVG(player_place), 1)       AS avg_place
  FROM tournaments
  GROUP BY player
  ORDER BY wins DESC, avg_place ASC;

CREATE VIEW IF NOT EXISTS v_bot_race_leaderboard AS
  SELECT player,
         COUNT(*)                          AS races,
         COALESCE(SUM(player_place = 1), 0) AS wins,
         MAX(player_wpm)                   AS best_wpm,
         ROUND(AVG(player_wpm), 1)         AS avg_wpm,
         ROUND(AVG(player_accuracy), 1)    AS avg_accuracy
  FROM bot_races
  GROUP BY player
  ORDER BY best_wpm DESC;
