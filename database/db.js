Race.db = (function () {
  const API = "http://localhost:3000/api";   // same address whether you play on :3000 or Live Server
  const QUEUE_KEY = "race.dbQueue";
  const D = {};
  const log = (...a) => console.info("Redline DB:", ...a);

  /* Your name in the rankings: the logged-in username or the guest nickname */
  D.player = () => Auth.name();

  /* ---- offline queue ---- */
  const readQueue = () => { try { return JSON.parse(localStorage.getItem(QUEUE_KEY)) || []; } catch (e) { return []; } };
  const writeQueue = q => { try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-50))); } catch (e) {} };

  async function send(path, body, keepalive, retry = true) {
    const token = Auth.token() || await Auth.guestToken();      // guests get a temporary server session on first save
    if (!token) throw new Error("not logged in");
    const r = await fetch(API + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(body), keepalive: !!keepalive
    });
    if (r.status === 401 && retry && Auth.mode() === "guest") {   // old guest session expired: get a new one
      Auth.dropToken();
      return send(path, body, keepalive, false);
    }
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }

  D.lastError = "";
  const explain = m =>
    /HTTP 404/.test(m) ? "HTTP 404: restart the server with the new server.js" :
    /Failed to fetch|NetworkError|reach the server/i.test(m) ? "server not reachable (is npm run dev running?)" :
    /guestToken|dropToken/.test(m) ? "auth.js is the old version" :
    m;

  async function post(path, body, keepalive, allowGuest) {
    if (!Auth.isAccount() && !(allowGuest && Auth.mode() === "guest")) {
      D.lastError = "not logged in or guest (mode: " + Auth.mode() + ")";
      log("not saved:", D.lastError);
      return null;
    }
    try {
      const out = await send(path, body, keepalive);
      log("saved", path, "-> id", out.id);
      D.lastError = "";
      D.flush();
      return out;
    } catch (e) {
      D.lastError = explain(e.message);
      console.warn("Redline DB: could not save:", D.lastError);
      writeQueue(readQueue().concat([{ path, body, user: Auth.name() }]));
      return null;
    }
  }

  D.flush = async function () {
    if (!Auth.isAccount() && Auth.mode() !== "guest") return;
    const all = readQueue(), me = Auth.name();
    const mine = all.filter(i => !i.user || i.user === me);
    if (!mine.length) return;
    writeQueue(all.filter(i => i.user && i.user !== me));
    const failed = [];
    for (const item of mine) {
      try { await send(item.path, item.body); } catch (e) { failed.push(item); }
    }
    if (failed.length) writeQueue(failed.concat(readQueue()));
    else log("sent", mine.length, "result(s) that were waiting");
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

  /* ---- vs bots: only YOUR result (+ how many racers) is sent ---- */
  D.saveBotRace = function (keepalive) {
    try {
      const s = Race.state;
      if (D._savedRace === s.raceId) return;        // once per race
      D._savedRace = s.raceId;
      const order = D.ranking();
      const info = stats("You");
      log("saving race…");
      return post("/bot-races", {
        player: D.player(),
        level: (Race.LEVELS[s.raceLvl] || {}).n || "?",
        racers: order.length,
        place: order.indexOf("You") + 1,
        wpm: info.wpm || 0,
        accuracy: info.acc || 0,
        finished: !!s.done
      }, keepalive);
    } catch (e) {
      console.error("Redline DB: could not build the race result", e);
    }
  };

  /* ---- practice: one row per finished run, with its time (accounts AND guests) ---- */
  D.practiceStatus = "";
  const paint = () => {
    const e = document.getElementById("dbStatus");
    if (e) e.textContent = D.practiceStatus;
  };
  D.savePractice = function () {
    const s = Race.state;
    if (!s.done) { log("practice not saved: run not finished"); return; }
    if (D._savedPractice === s.raceId) return;        // once per run
    D._savedPractice = s.raceId;
    const info = stats("You");
    D.practiceStatus = "Saving this run…";
    log("saving practice run…");
    const meta = (Race.fingers && Race.fingers.runMeta) ? Race.fingers.runMeta() : { training: "words" };
    return post("/practice-runs", {
      player: D.player(),
      level: info.lvl || "?",
      timeMs: Math.round(s.playerMs),
      wpm: info.wpm || 0,
      accuracy: info.acc || 0,
      chars: s.text.length,
      training: meta.training,          // "words" or "finger"
      questNo: meta.questNo,
      questName: meta.questName,
      passed: !!meta.passed,
      stars: meta.stars || 0
    }, false, true).then(out => {
      D.practiceStatus = out ? "Run saved (time recorded)." : "Run NOT saved: " + D.lastError;
      paint();
      return out;
    });
  };

  /* ---- tournament (called by tournament.js): only YOUR placing is sent ---- */
  D.saveTournament = function (t) {
    log("saving tournament…");
    return post("/tournaments", {
      player: D.player(),
      level: t.level,
      racers: t.racers,
      rounds: t.rounds,
      playerPlace: t.playerPlace
    });
  };

  const inTournament = () => !!(Race.tournament && Race.tournament.active);

  /* ---- hook: save a run when a normal bot race ends; show the practice save status ---- */
  const baseShow = Race.game.showResults;
  Race.game.showResults = function (final) {
    const out = baseShow.apply(this, arguments);
    if (final && Race.BOTS.length > 0 && !inTournament()) D.saveBotRace();
    if (final && Race.mode === "solo" && Race.state.done && D.practiceStatus) {
      const t = document.getElementById("rtable");
      if (t && !document.getElementById("dbStatus"))
        t.insertAdjacentHTML("beforebegin", '<div id="dbStatus" style="color:var(--mute);font-size:.8rem;margin:4px 0"></div>');
      paint();
    }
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

  log("ready (results will be saved to " + API + ")");
  D.flush();                                         // send anything saved while the server was off
  return D;
})();