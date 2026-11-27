/* db.js: sends race results to the SQL database through the Redline API (server/server.js).
   Load on race.html AFTER the game and bots scripts (before or after tournament.js).

   - Every finished "Race the bots" run is saved (all racers: place, WPM, accuracy, level).
   - Every finished tournament is saved with its final ranking (see tournament.js).
   - If the server is not running, results are kept in the browser and sent next time.
   - Progress messages appear in the browser console, prefixed "Redline DB". */
Race.db = (function () {
  const API = "http://localhost:3000/api";   // same address whether you play on :3000 or Live Server
  const QUEUE_KEY = "race.dbQueue";
  const D = {};
  const log = (...a) => console.info("Redline DB:", ...a);

  /* Your name in the rankings. Change it with: Race.db.setPlayer("Ana") */
  D.player = function () {
    try { return localStorage.getItem("race.playerName") || "Player"; } catch (e) { return "Player"; }
  };
  D.setPlayer = function (name) {
    try { localStorage.setItem("race.playerName", String(name).trim().slice(0, 40)); } catch (e) {}
  };

  /* ---- offline queue ---- */
  const readQueue = () => { try { return JSON.parse(localStorage.getItem(QUEUE_KEY)) || []; } catch (e) { return []; } };
  const writeQueue = q => { try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-50))); } catch (e) {} };

  async function send(path, body, keepalive) {
    const r = await fetch(API + path, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), keepalive: !!keepalive
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }

  async function post(path, body, keepalive) {
    try {
      const out = await send(path, body, keepalive);
      log("saved", path, "-> id", out.id);
      D.flush();                                    // server is up: also send anything saved earlier
      return out;
    } catch (e) {
      console.warn("Redline DB: could not save (is the server running?)", e.message);
      writeQueue(readQueue().concat([{ path, body }]));
      return null;
    }
  }

  D.flush = async function () {
    const q = readQueue();
    if (!q.length) return;
    writeQueue([]);
    const failed = [];
    for (const item of q) {
      try { await send(item.path, item.body); } catch (e) { failed.push(item); }
    }
    if (failed.length) writeQueue(failed.concat(readQueue()));
    else log("sent", q.length, "result(s) that were waiting");
  };

  /* ---- final order of the current race: finishers, then the rest by progress ---- */
  D.ranking = function () {
    const s = Race.state;
    const order = s.finished.slice();
    const rest = [];
    Race.BOTS.forEach((b, i) => {
      if (!order.includes(b.n)) rest.push({ n: b.n, pos: (s.bots[i] || {}).pos || 0 });
    });
    if (!order.includes("You")) rest.push({ n: "You", pos: s.pos });
    rest.sort((a, b) => b.pos - a.pos).forEach(r => order.push(r.n));
    return order;
  };

  /* Stats for one racer. Uses the game's own helper when it exists, otherwise works them out. */
  function stats(name) {
    if (Race.game.racerInfo) {
      const i = Race.game.racerInfo(name);
      if (i) return { wpm: i.wpm, acc: i.acc, lvl: i.lvl };
    }
    const s = Race.state;
    const lvl = (Race.LEVELS[s.raceLvl] || {}).n || "";
    if (name === "You") {
      const ms = Math.max(s.done ? s.playerMs : s.timeLimit, 1);
      return { wpm: Math.round(s.pos / 5 / (ms / 60000)),
               acc: s.keys ? Math.round((s.keys - s.errs) / s.keys * 100) : 100, lvl };
    }
    const b = s.bots[Race.BOTS.findIndex(x => x.n === name)];
    if (!b) return { wpm: 0, acc: 0, lvl };
    if (b.wpm !== undefined) return { wpm: b.wpm, acc: b.acc, lvl: b.lvl || lvl };
    const ms = Math.max(b.ms || Math.min(performance.now() - s.t0, s.timeLimit), 1);
    return { wpm: Math.round(b.pos / 5 / (ms / 60000)), acc: 0, lvl };
  }

  /* ---- vs bots ---- */
  D.saveBotRace = function (keepalive) {
    try {
      const s = Race.state;
      if (D._savedRace === s.raceId) return;        // once per race
      D._savedRace = s.raceId;
      const me = D.player();
      const results = D.ranking().map((n, i) => {
        const info = stats(n);
        return {
          place: i + 1,
          racer: n === "You" ? me : n,
          isPlayer: n === "You",
          wpm: info.wpm || 0,
          accuracy: info.acc || 0,
          level: info.lvl || "",
          finished: n === "You" ? !!s.done : s.finished.includes(n)
        };
      });
      log("saving race…", results.length, "racers");
      return post("/bot-races", { player: me, level: (Race.LEVELS[s.raceLvl] || {}).n || "?", results }, keepalive);
    } catch (e) {
      console.error("Redline DB: could not build the race result", e);
    }
  };

  /* ---- tournament (called by tournament.js) ---- */
  D.saveTournament = function (t) {
    const me = D.player();
    log("saving tournament…");
    return post("/tournaments", {
      player: me,
      level: t.level,
      rounds: t.rounds,
      standings: t.standings.map(x => ({
        place: x.place,
        racer: x.racer === "You" ? me : x.racer,
        isPlayer: x.racer === "You",
        eliminatedRound: x.eliminatedRound
      }))
    });
  };

  const inTournament = () => !!(Race.tournament && Race.tournament.active);

  /* ---- hook: save a run when a normal bot race ends ---- */
  const baseShow = Race.game.showResults;
  Race.game.showResults = function (final) {
    const out = baseShow.apply(this, arguments);
    if (final && Race.BOTS.length > 0 && !inTournament()) D.saveBotRace();
    return out;
  };

  /* ---- you finished, then left the page before the bots did: save what we have ---- */
  window.addEventListener("pagehide", function () {
    const s = Race.state;
    if (s.done && D._savedRace !== s.raceId && Race.BOTS.length > 0 && !inTournament()) {
      if (Race.bots && Race.bots.stopAll) Race.bots.stopAll();     // lock in each bot's stats
      D.saveBotRace(true);
    }
  });

  log("ready (race results will be saved to " + API + ")");
  D.flush();                                         // send anything saved while the server was off
  return D;
})();