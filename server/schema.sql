-- Redline Typing Race: SQLite schema.
-- Run automatically by server/server.js every time it starts (safe to re-run).
PRAGMA foreign_keys = ON;

/* ---------- Race the bots (the "vs bots" runs) ---------- */
CREATE TABLE IF NOT EXISTS bot_races (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  played_at        TEXT    NOT NULL DEFAULT (datetime('now')),
  player           TEXT    NOT NULL,
  level            TEXT    NOT NULL,                       -- Easy / Medium / Hard / Insane
  racers           INTEGER NOT NULL,                       -- you + bots
  player_place     INTEGER,                                -- NULL if you did not finish
  player_wpm       INTEGER NOT NULL,
  player_accuracy  INTEGER NOT NULL,
  finished         INTEGER NOT NULL CHECK (finished IN (0, 1))
);

CREATE TABLE IF NOT EXISTS bot_race_results (              -- one row per racer in a run
  race_id    INTEGER NOT NULL REFERENCES bot_races(id) ON DELETE CASCADE,
  place      INTEGER NOT NULL,
  racer      TEXT    NOT NULL,
  is_player  INTEGER NOT NULL CHECK (is_player IN (0, 1)),
  wpm        INTEGER NOT NULL,
  accuracy   INTEGER NOT NULL,
  level      TEXT,
  finished   INTEGER NOT NULL CHECK (finished IN (0, 1)),
  PRIMARY KEY (race_id, place)
);

/* ---------- Tournaments ---------- */
CREATE TABLE IF NOT EXISTS tournaments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  played_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  player        TEXT    NOT NULL,
  level         TEXT    NOT NULL,
  racers        INTEGER NOT NULL,
  rounds        INTEGER NOT NULL,                          -- elimination rounds played
  champion      TEXT    NOT NULL,
  player_place  INTEGER NOT NULL                           -- 1 = you won the tournament
);

CREATE TABLE IF NOT EXISTS tournament_standings (          -- the final ranking
  tournament_id    INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  place            INTEGER NOT NULL,                       -- 1 = champion
  racer            TEXT    NOT NULL,
  is_player        INTEGER NOT NULL CHECK (is_player IN (0, 1)),
  eliminated_round INTEGER,                                -- NULL for the champion
  PRIMARY KEY (tournament_id, place)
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
