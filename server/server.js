/* Redline API: saves bot-race runs and tournament rankings in a SQLite database.

   Start it:   cd server && node server.js        (Node 22.5+ needs nothing else)
   Older Node: cd server && npm install && node server.js

   The browser game (any port, e.g. Live Server on :5500) talks to it at
   http://localhost:3000/api  */
const http = require("http");
const fs   = require("fs");
const path = require("path");

let Database;
try { Database = require("node:sqlite").DatabaseSync; }   // built into Node 22.5+
catch (e) { Database = require("better-sqlite3"); }       // older Node: npm install

const PORT   = Number(process.env.PORT) || 3000;
const DB_DIR = path.join(__dirname, "..", "database");
const db     = new Database(process.env.DB_FILE || path.join(DB_DIR, "redline.db"));
db.exec(fs.readFileSync(path.join(DB_DIR, "schema.sql"), "utf8"));

/* ---------- helpers ---------- */
const int = v => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
const str = (v, max = 40) => String(v == null ? "" : v).trim().slice(0, max);
const bad = msg => Object.assign(new Error(msg), { status: 400 });

function tx(fn) {
  db.exec("BEGIN");
  try { const r = fn(); db.exec("COMMIT"); return r; }
  catch (e) { db.exec("ROLLBACK"); throw e; }
}

/* ---------- writes ---------- */
function saveBotRace(b) {
  const results = Array.isArray(b.results) ? b.results.slice(0, 30) : [];
  if (!results.length) throw bad("results is required");
  const me = results.find(r => r.isPlayer) || {};
  return tx(() => {
    const r = db.prepare(
      `INSERT INTO bot_races (player, level, racers, player_place, player_wpm, player_accuracy, finished)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(str(b.player) || "Player", str(b.level, 20) || "?", results.length,
          me.finished ? results.findIndex(r => r.isPlayer) + 1 : null,
          int(me.wpm) || 0, int(me.accuracy) || 0, me.finished ? 1 : 0);
    const id = Number(r.lastInsertRowid);
    const ins = db.prepare(
      `INSERT INTO bot_race_results (race_id, place, racer, is_player, wpm, accuracy, level, finished)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    results.forEach((x, i) =>
      ins.run(id, i + 1, str(x.racer) || "?", x.isPlayer ? 1 : 0,
              int(x.wpm) || 0, int(x.accuracy) || 0, str(x.level, 20), x.finished ? 1 : 0));
    return id;
  });
}

function saveTournament(b) {
  const st = Array.isArray(b.standings) ? b.standings.slice(0, 30) : [];
  if (st.length < 2) throw bad("standings needs at least 2 racers");
  st.sort((x, y) => (int(x.place) || 0) - (int(y.place) || 0));
  const champion = str(st[0].racer);
  const mine = st.findIndex(s => s.isPlayer);
  return tx(() => {
    const r = db.prepare(
      `INSERT INTO tournaments (player, level, racers, rounds, champion, player_place)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(str(b.player) || "Player", str(b.level, 20) || "?", st.length,
          int(b.rounds) || st.length - 1, champion, mine >= 0 ? mine + 1 : st.length);
    const id = Number(r.lastInsertRowid);
    const ins = db.prepare(
      `INSERT INTO tournament_standings (tournament_id, place, racer, is_player, eliminated_round)
       VALUES (?, ?, ?, ?, ?)`);
    st.forEach((x, i) =>
      ins.run(id, i + 1, str(x.racer) || "?", x.isPlayer ? 1 : 0, int(x.eliminatedRound)));
    return id;
  });
}

/* ---------- reads ---------- */
const limit = url => Math.min(Math.max(int(url.searchParams.get("limit")) || 20, 1), 100);

const routes = [
  ["GET",  /^\/api\/health$/,                    () => ({ ok: true })],
  ["POST", /^\/api\/bot-races$/,                 (m, u, body) => ({ id: saveBotRace(body) })],
  ["POST", /^\/api\/tournaments$/,               (m, u, body) => ({ id: saveTournament(body) })],
  ["GET",  /^\/api\/bot-races$/,                 (m, u) => db.prepare("SELECT * FROM bot_races ORDER BY id DESC LIMIT ?").all(limit(u))],
  ["GET",  /^\/api\/bot-races\/(\d+)$/,          (m) => ({
      race: db.prepare("SELECT * FROM bot_races WHERE id = ?").get(+m[1]) || null,
      results: db.prepare("SELECT * FROM bot_race_results WHERE race_id = ? ORDER BY place").all(+m[1]) })],
  ["GET",  /^\/api\/tournaments$/,               (m, u) => db.prepare("SELECT * FROM tournaments ORDER BY id DESC LIMIT ?").all(limit(u))],
  ["GET",  /^\/api\/tournaments\/(\d+)$/,        (m) => ({
      tournament: db.prepare("SELECT * FROM tournaments WHERE id = ?").get(+m[1]) || null,
      standings: db.prepare("SELECT * FROM tournament_standings WHERE tournament_id = ? ORDER BY place").all(+m[1]) })],
  ["GET",  /^\/api\/leaderboard\/tournaments$/,  () => db.prepare("SELECT * FROM v_tournament_leaderboard LIMIT 20").all()],
  ["GET",  /^\/api\/leaderboard\/bot-races$/,    () => db.prepare("SELECT * FROM v_bot_race_leaderboard LIMIT 20").all()]
];

/* ---------- server ---------- */
const CORS = {
  "Access-Control-Allow-Origin": "*",               // local dev: game may run on another port
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
const send = (res, status, data) => {
  res.writeHead(status, { "Content-Type": "application/json", ...CORS });
  res.end(JSON.stringify(data));
};

http.createServer((req, res) => {
  if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }
  const url = new URL(req.url, "http://localhost");
  const route = routes.map(r => ({ r, m: url.pathname.match(r[1]) }))
                      .find(x => x.m && x.r[0] === req.method);
  if (!route) return send(res, 404, { error: "not found" });

  let raw = "";
  req.on("data", c => { raw += c; if (raw.length > 100000) req.destroy(); });
  req.on("end", () => {
    try {
      const body = raw ? JSON.parse(raw) : {};
      send(res, 200, route.r[2](route.m, url, body));
    } catch (e) {
      send(res, e.status || (e instanceof SyntaxError ? 400 : 500), { error: e.message });
    }
  });
}).listen(PORT, () => console.log("Redline API on http://localhost:" + PORT + "  (database: database/redline.db)"));
