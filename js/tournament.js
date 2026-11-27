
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

  const HIDE_RE = /^(easy|medium|hard|insane|[\u2212\u2013-]\s*easier|harder\s*\+|level:?\s*(easy|medium|hard|insane)|start another race)$/i;
  const txt = el => el.textContent.replace(/\s+/g, " ").trim();
  function levelControls(show) {
    clearInterval(T.lvTimer);
    const apply = () => {
      document.querySelectorAll("button, [role='button'], a, label, span, b, small, div").forEach(el => {
        if (el.closest("#tBanner") || !HIDE_RE.test(txt(el))) return;
        const par = el.parentElement;
        const allMatch = par && par !== document.body &&
          Array.from(par.children).every(k => HIDE_RE.test(txt(k)));
        const box = allMatch ? par : el;
        if (show) {
          if (box.dataset.tHid !== undefined) { box.style.removeProperty("display"); delete box.dataset.tHid; }
        } else {
          box.dataset.tHid = "1";
          box.style.setProperty("display", "none", "important");
        }
      });
    };
    apply();
    if (!show) T.lvTimer = setInterval(apply, 200);
  }

  function banner() {
    let el = document.getElementById("tBanner");
    levelControls(!T.active);
    if (!T.active) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement("div");
      el.id = "tBanner";
      el.style.cssText = "position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:5;" +
        "padding:6px 14px;border-radius:999px;background:rgba(0,0,0,.55);color:#fff;" +
        "font:600 .85rem system-ui,sans-serif;pointer-events:none";
      document.body.appendChild(el);
    }
    el.textContent = "🏆 Round " + T.round + " · " + racers() + " racers · finish before time runs out!";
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

    Race.bots.speeds = function (count) {
      if (!T.active) return baseSpeeds(count);
      const L = Race.LEVELS, lvl = Race.state.lvl;
      const lo = L[Math.max(0, lvl - 1)], hi = L[Math.min(L.length - 1, lvl + 1)];
      return T.alive.map(b => ({
        wpm: (lo.wpm + (hi.wpm - lo.wpm) * b.t) * (0.94 + Math.random() * 0.12),
        err: lo.err + (hi.err - lo.err) * b.t
      }));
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
       <a class="menu" href="index.html">Back to menu</a>`);
    Race.$("tNew").onclick = T.begin;
    Race.$("tWatch").onclick = T.simulate;
    Race.$("tNew").focus();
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
    if (T.saved) return;
    T.saved = true;
    try {
      if (Race.db && Race.db.saveTournament) {
        Race.db.saveTournament({
          level: (Race.LEVELS[Race.state.lvl] || {}).n || "?",
          racers: NAMES.length + 1,
          rounds: T.round,
          playerPlace: place
        });
      }
    } catch (e) { console.error("Could not save tournament:", e); }
  }

  T.showChampion = function () {
    if (T.youIn) saveTournament(1);
    T.active = false; banner();
    const champ = T.youIn ? "You" : T.alive[0].n;
    const rows = [`<tr class="${champ === "You" ? "me-row" : ""}"><td>1st</td><td>${champ}</td><td>🏆 Champion</td></tr>`]
      .concat(T.out.slice().sort((a, b) => a.place - b.place).map(o =>
        `<tr class="${o.n === "You" ? "me-row" : ""}"><td>${ord(o.place)}</td><td>${o.n}</td><td>Out in round ${o.round}</td></tr>`));

    Race.ui.showOverlay(
      `<h2>${champ === "You" ? "🏆 You are the champion!" : "🏆 " + champ + " is the champion"}</h2>
       <div style="color:var(--mute);margin-bottom:6px">After ${T.round} rounds.</div>
       <table id="rtable">${rows.join("")}</table>
       <button class="go" id="tNew">New tournament</button>
       <a class="menu" href="index.html">Back to menu</a>`);
    Race.$("tNew").onclick = T.begin;
    Race.$("tNew").focus();
  };

  return T;
})();

/* Start automatically when opened from the menu's Tournament card. */
window.addEventListener("load", () => {
  const q = new URLSearchParams(location.search);
  if (q.get("tournament") === "1") {
    setTimeout(() => {
      const lvl = parseInt(q.get("lvl"), 10);
      if (!isNaN(lvl) && lvl >= 0 && lvl < Race.LEVELS.length) {
        Race.state.lvl = lvl;
        if (Race.ui.levelButtons) Race.ui.levelButtons();
      }
      Race.tournament.begin();
    }, 0);
  }
});