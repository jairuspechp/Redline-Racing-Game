/* Redline API: saves bot-race runs, practice runs and tournament rankings in a SQLite database.

   Start it from the project folder:   npm run dev      (Node 22.5+ needs nothing else)
   Then open  http://localhost:3000/index.html

   This one process serves BOTH the game (static files) and the database API,
   so Live Server is not needed. (Live Server on :5500 still works too.)  */
const http = require("http");
const fs   = require("fs");
const path = require("path");
const crypto = require("crypto");

let Database;
try { Database = require("node:sqlite").DatabaseSync; }   // built into Node 22.5+
catch (e) { Database = require("better-sqlite3"); }       // older Node: npm install

const PORT   = Number(process.env.PORT) || 3000;
const DB_DIR = [__dirname, path.join(__dirname, ".."), path.join(__dirname, "..", "database"),
                path.join(__dirname, "database")]
  .find(d => fs.existsSync(path.join(d, "schema.sql")));
if (!DB_DIR) throw new Error("schema.sql not found next to server.js or in a database folder");

/* The game's files (index.html, race.html, css/, js/, img/) are served from the project root. */
const ROOT = path.resolve(process.env.ROOT || [path.join(__dirname, ".."), path.join(__dirname, "..", ".."), __dirname]
  .find(d => fs.existsSync(path.join(d, "index.html"))) || path.join(__dirname, ".."));
const DB_PATH = path.resolve(process.env.DB_FILE || path.join(DB_DIR, "redline.db"));
const db     = new Database(DB_PATH);
db.exec(fs.readFileSync(path.join(DB_DIR, "schema.sql"), "utf8"));
try { db.exec("ALTER TABLE tournaments DROP COLUMN champion"); } catch (e) { /* already removed */ }

/* existing databases: add the user_id column (fails harmlessly if it is already there) */
try { db.exec("ALTER TABLE bot_races  ADD COLUMN user_id INTEGER REFERENCES users(id)"); } catch (e) {}
try { db.exec("ALTER TABLE tournaments ADD COLUMN user_id INTEGER REFERENCES users(id)"); } catch (e) {}
db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());

/* one-time repair: an older "users" table with the wrong columns blocks registration */
(function () {
  const cols = db.prepare("PRAGMA table_info(users)").all().map(c => c.name);
  if (cols.includes("password_salt")) return;                       // already correct
  const n = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
  if (n > 0) {
    console.warn("users table has " + n + " row(s) and different columns (" + cols.join(", ") + "); not touching it.");
    return;
  }
  db.exec("DROP TABLE IF EXISTS sessions; DROP TABLE users;");
  db.exec(fs.readFileSync(path.join(DB_DIR, "schema.sql"), "utf8"));
  console.log("Recreated the users table.");
})();

/* ---------- guests + practice runs (migrations) ---------- */
try { db.exec("ALTER TABLE users ADD COLUMN is_guest INTEGER NOT NULL DEFAULT 0"); } catch (e) {}
try { db.exec("ALTER TABLE users ADD COLUMN nickname TEXT"); } catch (e) {}
db.exec(`CREATE TABLE IF NOT EXISTS practice_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  player     TEXT NOT NULL,
  level      TEXT NOT NULL,
  time_ms    INTEGER NOT NULL,
  wpm        INTEGER NOT NULL DEFAULT 0,
  accuracy   INTEGER NOT NULL DEFAULT 0,
  chars      INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`);
/* finger training: which quest a run belonged to (older databases get the columns added) */
try { db.exec("ALTER TABLE practice_runs ADD COLUMN training TEXT NOT NULL DEFAULT 'words'"); } catch (e) {}   // 'words' | 'finger'
try { db.exec("ALTER TABLE practice_runs ADD COLUMN quest_no INTEGER"); } catch (e) {}
try { db.exec("ALTER TABLE practice_runs ADD COLUMN quest_name TEXT"); } catch (e) {}
try { db.exec("ALTER TABLE practice_runs ADD COLUMN passed INTEGER NOT NULL DEFAULT 0"); } catch (e) {}
/* one row per user and quest: tries, best result, stars */
db.exec(`CREATE TABLE IF NOT EXISTS finger_progress (
  user_id    INTEGER NOT NULL REFERENCES users(id),
  quest_no   INTEGER NOT NULL,
  tries      INTEGER NOT NULL DEFAULT 0,
  best_wpm   INTEGER NOT NULL DEFAULT 0,
  best_acc   INTEGER NOT NULL DEFAULT 0,
  stars      INTEGER NOT NULL DEFAULT 0,
  passed     INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, quest_no)
)`);

/* Deletes a guest and everything they saved. Only ever touches rows of guest users. */
function purgeGuest(id) {
  const g = db.prepare("SELECT 1 FROM users WHERE id = ? AND is_guest = 1").get(id);
  if (!g) return;
  tx(() => {
    for (const t of ["practice_runs", "finger_progress", "bot_races", "tournaments", "sessions"])
      db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(id);
    db.prepare("DELETE FROM users WHERE id = ? AND is_guest = 1").run(id);
  });
}
/* guests whose sessions have expired (or were never closed) disappear with their data */
for (const g of db.prepare("SELECT id FROM users WHERE is_guest = 1 AND id NOT IN (SELECT user_id FROM sessions)").all())
  purgeGuest(g.id);

/* ---------- helpers ---------- */
const int = v => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
const str = (v, max = 40) => String(v == null ? "" : v).trim().slice(0, max);
const bad = msg => Object.assign(new Error(msg), { status: 400 });

function tx(fn) {
  db.exec("BEGIN");
  try { const r = fn(); db.exec("COMMIT"); return r; }
  catch (e) { db.exec("ROLLBACK"); throw e; }
}

/* ---------- accounts ---------- */
const SESSION_DAYS = 30;
const sha    = s => crypto.createHash("sha256").update(s).digest("hex");
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString("hex");
const fail   = (status, msg) => Object.assign(new Error(msg), { status });

function newSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .run(sha(token), userId, Date.now() + SESSION_DAYS * 864e5);
  return token;
}

function authUser(req) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || "");
  if (!m) return null;
  const row = db.prepare(
    `SELECT u.id, u.username, u.nickname, u.is_guest, s.expires_at FROM sessions s
     JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).get(sha(m[1]));
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha(m[1]));
    return null;
  }
  return { id: row.id, username: row.nickname || row.username, guest: !!row.is_guest, token: m[1] };
}
const needUser = c => { if (!c.user) throw fail(401, "Please log in"); return c.user; };

function register(b) {
  const username = str(b.username, 20), password = String(b.password || "");
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) throw bad("Username must be 3-20 letters, numbers or _");
  if (/^guest_/i.test(username)) throw bad("That username is reserved");
  if (password.length < 8 || password.length > 100) throw bad("Password must be 8-100 characters");
  if (db.prepare("SELECT 1 FROM users WHERE username = ?").get(username)) throw fail(409, "Username already taken");
  const salt = crypto.randomBytes(16).toString("hex");
  const r = db.prepare("INSERT INTO users (username, password_salt, password_hash) VALUES (?, ?, ?)")
    .run(username, salt, hashPw(password, salt));
  return { token: newSession(Number(r.lastInsertRowid)), username };
}

const failures = new Map();                         // "ip|username" -> { n, until }
function login(b, ip) {
  const username = str(b.username, 20), password = String(b.password || "");
  const key = ip + "|" + username.toLowerCase(), f = failures.get(key);
  if (f && f.n >= 5 && Date.now() < f.until) throw fail(429, "Too many attempts. Try again in a few minutes.");
  const u = db.prepare("SELECT id, username, password_salt, password_hash FROM users WHERE username = ?").get(username);
  const given = Buffer.from(hashPw(password, u ? u.password_salt : "0".repeat(32)), "hex");   // same work either way
  if (!u || !crypto.timingSafeEqual(given, Buffer.from(u.password_hash, "hex"))) {
    failures.set(key, { n: (f && Date.now() < f.until ? f.n : 0) + 1, until: Date.now() + 10 * 60000 });
    throw fail(401, "Wrong username or password");
  }
  failures.delete(key);
  return { token: newSession(u.id), username: u.username };
}

/* A guest is a temporary user: random name, random password nobody knows, deleted on logout. */
function guestStart(b) {
  const nick = str(b.nickname, 20).replace(/[^\w ]/g, "") || "Guest";
  const salt = crypto.randomBytes(16).toString("hex");
  const r = db.prepare(
    "INSERT INTO users (username, password_salt, password_hash, is_guest, nickname) VALUES (?, ?, ?, 1, ?)"
  ).run("guest_" + crypto.randomBytes(6).toString("hex"), salt,
        hashPw(crypto.randomBytes(24).toString("hex"), salt), nick);
  return { token: newSession(Number(r.lastInsertRowid)), username: nick };
}

/* ---------- writes ---------- */
function saveBotRace(b, user) {
  if (Array.isArray(b.results)) {            // older queued format: keep only the player's row
    const i = b.results.findIndex(r => r.isPlayer);
    const me = b.results[i] || {};
    b = { player: b.player, level: b.level, racers: b.results.length,
          place: i + 1, wpm: me.wpm, accuracy: me.accuracy, finished: me.finished };
  }
  const finished = b.finished ? 1 : 0;
  const r = db.prepare(
    `INSERT INTO bot_races (user_id, player, level, racers, player_place, player_wpm, player_accuracy, finished)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(user.id, user.username, str(b.level, 20) || "?", int(b.racers) || 1,
        finished && int(b.place) > 0 ? int(b.place) : null,
        int(b.wpm) || 0, int(b.accuracy) || 0, finished);
  return Number(r.lastInsertRowid);
}

function saveTournament(b, user) {
  if (Array.isArray(b.standings)) {          // older queued format: keep only the player's row
    const me = b.standings.find(s => s.isPlayer);
    b = { player: b.player, level: b.level, racers: b.standings.length, rounds: b.rounds,
          playerPlace: me ? int(me.place) : b.standings.length };
  }
  const racers = int(b.racers) || 0;
  if (racers < 2) throw bad("racers must be at least 2");
  const r = db.prepare(
    `INSERT INTO tournaments (user_id, player, level, racers, rounds, player_place) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(user.id, user.username, str(b.level, 20) || "?", racers,
        int(b.rounds) || racers - 1, int(b.playerPlace) || racers);
  return Number(r.lastInsertRowid);
}

function savePractice(b, user) {
  const t = int(b.timeMs);
  if (!t || t < 1000 || t > 864e5) throw bad("timeMs out of range");
  const training = b.training === "finger" ? "finger" : "words";
  const quest = training === "finger" ? int(b.questNo) : null;
  if (training === "finger" && !(quest >= 1 && quest <= 50)) throw bad("questNo out of range");
  const wpm = int(b.wpm) || 0, acc = int(b.accuracy) || 0, passed = b.passed ? 1 : 0;
  const stars = passed ? Math.min(3, Math.max(1, int(b.stars) || 1)) : 0;   // star rules live in fingers.js
  return tx(() => {
    const r = db.prepare(
      `INSERT INTO practice_runs (user_id, player, level, time_ms, wpm, accuracy, chars, training, quest_no, quest_name, passed)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(user.id, user.username, str(b.level, 20) || "?", t, wpm, acc, int(b.chars) || 0,
          training, quest, quest ? str(b.questName, 60) : null, passed);
    if (quest) {                                   // finger training: keep the per-quest summary up to date
      db.prepare(
        `INSERT INTO finger_progress (user_id, quest_no, tries, best_wpm, best_acc, stars, passed)
         VALUES (?, ?, 1, ?, ?, ?, ?)
         ON CONFLICT(user_id, quest_no) DO UPDATE SET
           tries = tries + 1,
           best_wpm = MAX(best_wpm, excluded.best_wpm),
           best_acc = MAX(best_acc, excluded.best_acc),
           stars = MAX(stars, excluded.stars),
           passed = MAX(passed, excluded.passed),
           updated_at = CURRENT_TIMESTAMP`
      ).run(user.id, quest, wpm, acc, stars, passed);
    }
    return Number(r.lastInsertRowid);
  });
}

/* ---------- reads ---------- */
const limit = url => Math.min(Math.max(int(url.searchParams.get("limit")) || 20, 1), 100);

const routes = [
  ["GET",  /^\/api\/health$/,                    () => ({ ok: true })],
  ["POST", /^\/api\/register$/,                  (m, u, body)    => register(body)],
  ["POST", /^\/api\/login$/,                     (m, u, body, c) => login(body, c.ip)],
  ["POST", /^\/api\/guest$/,                     (m, u, body)    => guestStart(body)],
  ["POST", /^\/api\/logout$/,                    (m, u, body, c) => {
      if (c.user && c.user.guest) purgeGuest(c.user.id);          // guest leaves: all their data goes
      else if (c.user) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha(c.user.token));
      return { ok: true }; }],
  ["GET",  /^\/api\/me$/,                        (m, u, body, c) => ({ username: needUser(c).username })],
  ["POST", /^\/api\/bot-races$/,                 (m, u, body, c) => ({ id: saveBotRace(body, needUser(c)) })],
  ["POST", /^\/api\/tournaments$/,               (m, u, body, c) => ({ id: saveTournament(body, needUser(c)) })],
  ["POST", /^\/api\/practice-runs$/,             (m, u, body, c) => ({ id: savePractice(body, needUser(c)) })],
  ["GET",  /^\/api\/practice-runs$/,             (m, u, body, c) => db.prepare(
      "SELECT * FROM practice_runs WHERE user_id = ? ORDER BY id DESC LIMIT ?").all(needUser(c).id, limit(u))],
  ["GET",  /^\/api\/finger-progress$/,           (m, u, body, c) => db.prepare(
      "SELECT quest_no, tries, best_wpm, best_acc, stars, passed FROM finger_progress WHERE user_id = ? ORDER BY quest_no"
    ).all(needUser(c).id)],
  ["GET",  /^\/api\/bot-races$/,                 (m, u) => db.prepare("SELECT * FROM bot_races ORDER BY id DESC LIMIT ?").all(limit(u))],
  ["GET",  /^\/api\/bot-races\/(\d+)$/,          (m) => db.prepare("SELECT * FROM bot_races WHERE id = ?").get(+m[1]) || null],
  ["GET",  /^\/api\/tournaments$/,               (m, u) => db.prepare("SELECT * FROM tournaments ORDER BY id DESC LIMIT ?").all(limit(u))],
  ["GET",  /^\/api\/tournaments\/(\d+)$/,        (m) => db.prepare("SELECT * FROM tournaments WHERE id = ?").get(+m[1]) || null],
  ["GET",  /^\/api\/leaderboard\/tournaments$/,  () => db.prepare("SELECT * FROM v_tournament_leaderboard LIMIT 20").all()],
  ["GET",  /^\/api\/leaderboard\/bot-races$/,    () => db.prepare("SELECT * FROM v_bot_race_leaderboard LIMIT 20").all()]
];

/* ---------- server ---------- */
const CORS = {
  "Access-Control-Allow-Origin": "*",               // local dev: game may run on another port
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};
const send = (res, status, data) => {
  res.writeHead(status, { "Content-Type": "application/json", ...CORS });
  res.end(JSON.stringify(data));
};

const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

function serveStatic(url, res) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch (e) { rel = "/"; }
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(ROOT, rel));
  const blocked = !file.startsWith(ROOT + path.sep) ||            // no escaping the project folder
                  /node_modules|[\\/]\.|\.db(-\w+)?$/i.test(file);   // no dotfiles, no database files
  if (blocked) { res.writeHead(404); return res.end("Not found"); }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(url.pathname === "/favicon.ico" ? 204 : 404);
      return res.end(url.pathname === "/favicon.ico" ? "" : "Not found");
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(data);
  });
}

http.createServer((req, res) => {
  if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && !url.pathname.startsWith("/api/")) return serveStatic(url, res);
  const route = routes.map(r => ({ r, m: url.pathname.match(r[1]) }))
                      .find(x => x.m && x.r[0] === req.method);
  if (!route) return send(res, 404, { error: "not found" });

  let raw = "";
  req.on("data", c => { raw += c; if (raw.length > 100000) req.destroy(); });
  req.on("end", () => {
    try {
      const body = raw ? JSON.parse(raw) : {};
      send(res, 200, route.r[2](route.m, url, body, { user: authUser(req), ip: req.socket.remoteAddress }));
    } catch (e) {
      send(res, e.status || (e instanceof SyntaxError ? 400 : 500), { error: e.message });
    }
  });
}).listen(PORT, () => {
  console.log("Redline is running:");
  console.log("  Game (open this): http://localhost:" + PORT + "/login.html");
  console.log("  API:              http://localhost:" + PORT + "/api/health");
  console.log("  Game files from:  " + ROOT);
  console.log("  Database file:    " + DB_PATH);
  console.log("  Practice runs saved so far: " + db.prepare("SELECT COUNT(*) AS n FROM practice_runs").get().n);
});