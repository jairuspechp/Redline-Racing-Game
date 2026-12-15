Race.tournament = (function () {
  const NAMES  = ["Rex", "Nova", "Blitz", "Echo", "Vega", "Jett", "Kai", "Zara", "Ollie", "Pixel"];
  const COLORS = ["#e5383b", "#4cc9f0", "#5fd39a", "#b388ff", "#f72585",
                  "#ffd166", "#06d6a0", "#a0c4ff", "#ff7b54", "#c0c0c0"];
  const NEXT_ROUND_SECS = 5;

  const T = {
    active: false, round: 0, alive: [], out: [], youIn: true,
    allow: false, saved: false,
    resolved: 0,
    timer: null, installed: false, baseSpeeds: null
  };

  const ord = n => {
    const m = n % 100;
    return n + ((m >= 11 && m <= 13) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"));
  };
  const racers = () => T.alive.length + (T.youIn ? 1 : 0);

  /* There is no difficulty choice in a tournament: bots follow the player's RANK (see Race.rank).
     The only control to hide while a tournament runs is "Start another race". */
  (function () {
    const st = document.createElement("style");
    st.textContent = "body.in-tournament #another{display:none!important}";
    document.head.appendChild(st);
  })();

  /* Leaving a tournament (Back to menu, closing the tab) is a forfeit: the next time the player starts a
     tournament, the unfinished one is saved as a LOSS. Finishing or being eliminated clears the marker. */
  const PEND = "race.tournamentPending";
  const who = () => (window.Auth && Auth.name && Auth.name()) || "";
  const readPend = () => { try { return JSON.parse(localStorage.getItem(PEND)); } catch (e) { return null; } };
  const clearPend = () => { try { localStorage.removeItem(PEND); } catch (e) {} };
  const setPend = () => {
    try { localStorage.setItem(PEND, JSON.stringify({ user: who(), round: T.round, level: Race.rank.current().name })); } catch (e) {}
  };
  function toast(msg) {
    const el = document.createElement("div");
    el.textContent = msg;
    el.style.cssText = "position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:40;max-width:92vw;padding:10px 16px;" +
      "border-radius:8px;background:#1b1d23;border:2px solid #ff9f1c;color:#e8ebf0;font:600 .9rem system-ui,sans-serif;" +
      "box-shadow:0 14px 30px rgba(0,0,0,.6);opacity:0;transition:opacity .5s";
    document.body.appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = 1; });
    setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 600); }, 6000);
  }
  function settleForfeit() {
    const p = readPend();
    if (!p) return;
    clearPend();
    if (p.user !== who()) return;
    try {
      if (Race.db && Race.db.saveTournament) {
        Promise.resolve(Race.db.saveTournament({ level: p.level, racers: NAMES.length + 1, rounds: p.round, playerPlace: NAMES.length + 1 }))
          .catch(() => {});
      }
    } catch (e) { console.error("Could not save the forfeited tournament:", e); }
    toast("You left your last tournament, so it counted as a loss.");
  }

  function banner() {
    let el = document.getElementById("tBanner");
    document.body.classList.toggle("in-tournament", T.active);
    if (!T.active) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement("div");
      el.id = "tBanner";
      el.style.cssText = "position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:5;" +
        "padding:6px 14px;border-radius:999px;background:rgba(0,0,0,.55);color:#fff;" +
        "font:600 .85rem system-ui,sans-serif;pointer-events:none";
      document.body.appendChild(el);
    }
    const rk = Race.rank ? Race.rank.current() : null;
    el.textContent = "🏆 Round " + T.round + " · " + racers() + " racers" +
      (rk ? " · " + rk.name + " bots " + rk.min + "–" + rk.max + " WPM" : "") + " · finish before time runs out!";
  }

  function install() {
    if (T.installed) return;
    T.installed = true;

    const baseSpeeds = Race.bots.speeds;
    const baseRoll   = Race.rollBots;
    const baseShow   = Race.game.showResults;
    const baseTick   = Race.game.tickTimer;
    T.baseSpeeds = baseSpeeds;

    Race.rollBots = function () {
      if (!T.active) return baseRoll();
      Race.BOTS = T.alive.map(b => ({ n: b.n, c: b.c }));
    };

    /* Bot speed = the player's CURRENT RANK band. Each bot keeps its own strength b.t (0 = weakest,
       1 = strongest) and so sits somewhere between the rank minimum and maximum. It is clamped to that
       band, so a bot is never slower than the rank minimum and never faster than its maximum. */
    Race.bots.speeds = function (count) {
      if (!T.active) return baseSpeeds(count);
      const rk = Race.rank.current(), RC = window.RankConfig;
      return T.alive.map(b => {
        const wpm = RC.clamp(rk.min + (rk.max - rk.min) * b.t * (0.97 + Math.random() * 0.06), rk.min, rk.max);
        const err = RC.errFor(wpm);
        return { wpm, err, boost: RC.boost(wpm, err), floor: rk.min, ceil: rk.max, rankName: rk.name };
      });
    };

    /* results tables show the player's rank instead of Easy/Medium/Hard/Insane */
    const baseInfo = Race.game.racerInfo;
    Race.game.racerInfo = function (name) {
      const o = baseInfo.apply(this, arguments);
      if (o && T.active && name === "You") o.lvl = Race.rank.current().name;
      return o;
    };

    Race.game.showResults = function (final) {
      if (!T.active) return baseShow(final);
            if (!final) {                                  // you finished, others still racing
        if (shouldCut()) { Race.game.end(false); return; }
        Race.ui.showOverlay(
          `<h2>Finished!</h2><div style="color:var(--mute)">Waiting for the others…</div>`, true);
        return;
      }
      T.onRaceEnd();
    };

  Race.game.tickTimer = function () {
      baseTick();
      if (T.active && shouldCut()) Race.game.end(false);
    };

    ["start", "startMode", "setMode", "chooseNext"].forEach(k => {
      const base = Race.game[k];
      if (!base) return;
      Race.game[k] = function () {
        if (T.active && !T.allow) return;
        return base.apply(this, arguments);
      };
    });
  }

  /* ---- flow ---- */
  T.begin = function () {
    install();
    if (Race.state.running) return;
    clearInterval(T.timer);
    settleForfeit();
    const order = NAMES.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    T.alive = NAMES.map((n, i) => ({ n, c: COLORS[i], t: order[i] / (NAMES.length - 1) }));
    T.out = []; T.round = 0; T.youIn = true; T.resolved = 0; T.active = true; T.saved = false;
    T.nextRound();
  };

  T.nextRound = function () {
    clearInterval(T.timer);
    T.round++;
    setPend();
    banner();
    T.allow = true;
    try { Race.game.startMode("bots"); } finally { T.allow = false; }
  };

  T.onRaceEnd = function () {
    if (T.resolved === T.round) return;
    T.resolved = T.round;

    const s = Race.state;
    // order: finishers by finish time, then unfinished by progress
    const order = s.finished.slice();
    const rest = [];
    Race.BOTS.forEach((b, i) => {
      if (!order.includes(b.n)) rest.push({ n: b.n, pos: (s.bots[i] || {}).pos || 0 });
    });
    if (!order.includes("You")) rest.push({ n: "You", pos: s.pos });
    const unfinished = rest.length;
    rest.sort((a, b) => b.pos - a.pos).forEach(r => order.push(r.n));

    // survivors: all finishers; if nobody finished, the furthest racer;
    // if everyone finished, everyone except the last finisher
    const survivors = unfinished > 0
      ? Math.max(1, s.finished.length)
      : s.finished.length - 1;

    const outNames = order.slice(survivors);
    outNames.forEach((n, k) => {
      T.out.push({ n, round: T.round, place: survivors + k + 1 });
    });

    const outSet = new Set(outNames);
    T.alive = T.alive.filter(b => !outSet.has(b.n));

    if (outSet.has("You")) {
      T.youIn = false;
      const mine = T.out.find(o => o.n === "You" && o.round === T.round);
      T.showOut(order, outSet, mine.place, unfinished > 0 && !s.finished.includes("You"));
      return;
    }
    if (racers() === 1) { T.showChampion(); return; }
    T.showRound(order, outSet, unfinished > 0);
  };


    /* Everyone except one racer has finished -> that last racer is out, finished or not. */
  function shouldCut() {
    const s = Race.state;
    return s.running && Race.BOTS.length > 0 && s.finished.length >= Race.BOTS.length;
  }

  function tableRows(order, outSet) {
    const fin = new Set(Race.state.finished);
    return order.map((n, i) =>
      `<tr class="${n === "You" ? "me-row" : ""}"><td>${fin.has(n) ? i + 1 : "–"}</td><td>${n}${fin.has(n) ? "" : " (DNF)"}</td>` +
      `<td class="detail">${Race.game.infoHtml(n)}</td><td>${outSet.has(n) ? "❌ Out" : ""}</td></tr>`
    ).join("");
  }

  T.showRound = function (order, outSet, timedOut) {
    banner();
    const names = Array.from(outSet);
    const why = timedOut ? "didn't finish in time" : "finished last";
    Race.ui.showOverlay(
      `<h2>❌ ${names.join(", ")} eliminated</h2>
       <div style="color:var(--mute);margin-bottom:6px">Round ${T.round} · ${names.length > 1 ? "they" : "it"} ${why} · ${racers()} racers left</div>
       <table id="rtable">${tableRows(order, outSet)}</table>
       <div id="tCount" style="margin-top:10px;color:var(--mute)">Next round starts in <b>${NEXT_ROUND_SECS}</b>…</div>`);

    let n = NEXT_ROUND_SECS;
    clearInterval(T.timer);
    T.timer = setInterval(() => {
      n--;
      if (n <= 0) { clearInterval(T.timer); T.nextRound(); return; }
      const el = Race.$("tCount");
      if (el) el.innerHTML = `Next round starts in <b>${n}</b>…`;
    }, 1000);
  };

  /* "New tournament" must only start from a deliberate mouse/touch click. Keys the player is still
     hammering (Space, Enter) must never trigger it, so it takes no focus, is skipped by Tab, and any
     click that came from the keyboard (event.detail === 0) is ignored. */
  function clickOnly(btn, fn) {
    if (!btn) return;
    btn.tabIndex = -1;
    btn.onclick = e => { if (e.detail === 0) return; fn(); };
    ["keydown", "keypress", "keyup"].forEach(t =>
      btn.addEventListener(t, e => { if (e.key === " " || e.key === "Enter") e.preventDefault(); }));
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }

  T.showOut = function (order, outSet, place, dnf) {
    saveTournament(place);
    T.active = false; banner();
    Race.ui.showOverlay(
      `<h2>You're eliminated</h2>
       <div style="color:var(--mute);margin-bottom:6px">
         Round ${T.round}: ${dnf ? "you didn't finish in time" : "you were the last to finish"} and placed ${ord(place)} of ${NAMES.length + 1}.
       </div>
       <table id="rtable">${tableRows(order, outSet)}</table>
       <button class="go" id="tNew">New tournament</button>
       <button class="ghost" id="tWatch">See who wins</button>
       <a class="menu backarrow" href="index.html" aria-label="Back to menu" data-tip="Back to menu"><svg viewBox="0 0 40 24" width="40" height="24" aria-hidden="true"><path d="M35 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`);
    clickOnly(Race.$("tNew"), T.begin);
    Race.$("tWatch").onclick = T.simulate;
  };

  /* After you're out: play out the remaining rounds by bot strength. */
  T.simulate = function () {
    while (racers() > 1) {
      const scored = T.alive
        .map(b => ({ b, score: b.t + (Math.random() - 0.5) * 0.35 }))
        .sort((x, y) => x.score - y.score);               // weakest first
      const k = Math.min(Math.max(1, Math.floor(racers() * 0.3)), racers() - 1);
      T.round++;
      const left = racers();
      scored.slice(0, k).forEach((r, idx) => {
        T.out.push({ n: r.b.n, round: T.round, place: left - idx });
      });
      const gone = new Set(scored.slice(0, k).map(r => r.b));
      T.alive = T.alive.filter(b => !gone.has(b));
    }
    T.showChampion();
  };

    /* Save once per tournament: when you are eliminated, or when you win. */
  function saveTournament(place) {
    if (T.saved) return Promise.resolve(null);
    T.saved = true;
    clearPend();
    try {
      if (Race.db && Race.db.saveTournament) {
        return Promise.resolve(Race.db.saveTournament({
          level: Race.rank.current().name,               // the rank you played at
          racers: NAMES.length + 1,
          rounds: T.round,
          playerPlace: place
        })).then(out => { if (out && out.rank) Race.rank.update(out.rank); return out; });
      }
    } catch (e) { console.error("Could not save tournament:", e); }
    return Promise.resolve(null);
  }

  T.showChampion = function () {
    const saved = T.youIn ? saveTournament(1) : null;
    T.active = false; banner();
    const champ = T.youIn ? "You" : T.alive[0].n;
    const rows = [`<tr class="${champ === "You" ? "me-row" : ""}"><td>1st</td><td>${champ}</td><td>🏆 Champion</td></tr>`]
      .concat(T.out.slice().sort((a, b) => a.place - b.place).map(o =>
        `<tr class="${o.n === "You" ? "me-row" : ""}"><td>${ord(o.place)}</td><td>${o.n}</td><td>Out in round ${o.round}</td></tr>`));

    Race.ui.showOverlay(
      `<h2>${champ === "You" ? "🏆 You are the champion!" : "🏆 " + champ + " is the champion"}</h2>
       <div style="color:var(--mute);margin-bottom:6px">After ${T.round} rounds.</div>
       <table id="rtable">${rows.join("")}</table>
       <div id="rankNote"></div>
       <button class="go" id="tNew">New tournament</button>
       <a class="menu backarrow" href="index.html" aria-label="Back to menu" data-tip="Back to menu"><svg viewBox="0 0 40 24" width="40" height="24" aria-hidden="true"><path d="M35 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`);
    clickOnly(Race.$("tNew"), T.begin);
    if (saved) saved.then(out => {                              // you won: show where that leaves your rank
      const note = Race.$("rankNote");
      if (!note) return;
      note.innerHTML = Race.rank.noticeHtml(out && out.rank ? out.rank : Race.rank.current(), true);
      Race.rank.bindNotice();
      /* put "Take the calibration" and "New tournament" side by side under the note */
      const cal = Race.$("rkCal"), again = Race.$("tNew");
      if (cal && again) {
        const row = document.createElement("div");
        row.className = "tbRow";
        note.insertAdjacentElement("afterend", row);
        row.appendChild(cal);
        row.appendChild(again);
      }
      Race.ui.fitBox();
    });
  };

  return T;
})();

/* Start automatically when opened from the menu's Tournament card. */
window.addEventListener("load", () => {
  const q = new URLSearchParams(location.search);
  if (q.get("tournament") === "1") {
    (Race.rank ? Race.rank.ready() : Promise.resolve()).then(() => Race.tournament.begin());
  }
});   