/* tournament.js: elimination tournament.
   Load on race.html AFTER the game and bots scripts.

   Rules
   - You + 10 bots start (11 racers).
   - Every round, the moment only ONE racer is still typing, that racer is
     eliminated and the round ends (even if it is you, mid-word).
     If the timer runs out first, whoever got the least far is eliminated.
   - After each elimination the next round starts automatically.
   - Restarting / switching modes is locked until the tournament is over.
   - If you are eliminated the tournament ends for you (game over).
*/
Race.tournament = (function () {
  const NAMES  = ["Rex", "Nova", "Blitz", "Echo", "Vega", "Jett", "Kai", "Zara", "Ollie", "Pixel"];
  const COLORS = ["#e5383b", "#4cc9f0", "#5fd39a", "#b388ff", "#f72585",
                  "#ffd166", "#06d6a0", "#a0c4ff", "#ff7b54", "#c0c0c0"];
  const NEXT_ROUND_SECS = 5;

  const T = {
    active: false, round: 0, alive: [], out: [], youIn: true,
    allow: false,        // lets our own calls through the restart locks
    resolved: 0,         // last round whose result was processed
    timer: null, installed: false, baseSpeeds: null
  };

  const ord = n => {
    const m = n % 100;
    return n + ((m >= 11 && m <= 13) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"));
  };
  const racers = () => T.alive.length + (T.youIn ? 1 : 0);

  /* Only one racer still typing -> that racer is out. */
  function shouldCut() {
    const s = Race.state;
    return s.running && s.finished.length >= Race.BOTS.length;   // total racers - 1
  }

  /* Hide the difficulty controls ("- Easier", "Level: Medium", "Harder +", plain level
     buttons) and the "Start another race" button while a tournament runs. They are found
     by their text and re-checked a few times a second, because the race page may re-show
     them between rounds. Everything comes back when the tournament ends. */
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
        const box = allMatch ? par : el;               // hide the whole group when it holds only these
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

  /* Small banner showing the round and how many are left. */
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
    el.textContent = "🏆 Round " + T.round + " · " + racers() + " racers · last one still typing is out";
  }

  /* Hook into the existing engine (done once, when a tournament begins). */
  function install() {
    if (T.installed) return;
    T.installed = true;

    const baseSpeeds = Race.bots.speeds;
    const baseRoll   = Race.rollBots;
    const baseShow   = Race.game.showResults;
    const baseTick   = Race.game.tickTimer;
    T.baseSpeeds = baseSpeeds;

    // the surviving bots are this round's lanes
    Race.rollBots = function () {
      if (!T.active) return baseRoll();
      Race.BOTS = T.alive.map(b => ({ n: b.n, c: b.c }));
    };

    // each bot keeps a fixed strength (b.t, 0..1) all tournament, but its actual speed
    // follows the CURRENT difficulty level, so changing the level changes every bot
    Race.bots.speeds = function (count) {
      if (!T.active) return baseSpeeds(count);
      const L = Race.LEVELS, lvl = Race.state.lvl;
      const lo = L[Math.max(0, lvl - 1)], hi = L[Math.min(L.length - 1, lvl + 1)];
      return T.alive.map(b => ({
        wpm: (lo.wpm + (hi.wpm - lo.wpm) * b.t) * (0.94 + Math.random() * 0.12),
        err: lo.err + (hi.err - lo.err) * b.t
      }));
    };

    // replace the normal results overlay while a tournament runs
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

    // check every tick: is only one racer left typing?
    Race.game.tickTimer = function () {
      baseTick();
      if (T.active && shouldCut()) Race.game.end(false);
    };

    // lock restarts / mode switches until the tournament is over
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
    // fixed strengths 0..1, shuffled so the strongest bot is different each tournament
    const order = NAMES.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    T.alive = NAMES.map((n, i) => ({ n, c: COLORS[i], t: order[i] / (NAMES.length - 1) }));
    T.out = []; T.round = 0; T.youIn = true; T.resolved = 0; T.active = true;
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
    if (T.resolved === T.round) return;             // never process a round twice
    T.resolved = T.round;

    const s = Race.state;
    // order: finishers by finish time, then unfinished by progress
    const order = s.finished.slice();
    const rest = [];
    Race.BOTS.forEach((b, i) => {
      if (!order.includes(b.n)) rest.push({ n: b.n, pos: (s.bots[i] || {}).pos || 0 });
    });
    if (!order.includes("You")) rest.push({ n: "You", pos: s.pos });
    rest.sort((a, b) => b.pos - a.pos).forEach(r => order.push(r.n));

    const loser = order[order.length - 1];
    const place = racers();                         // overall placing of whoever goes out
    T.out.push({ n: loser, round: T.round, place });

    if (loser === "You") { T.youIn = false; T.showOut(order, place); return; }

    T.alive = T.alive.filter(b => b.n !== loser);
    if (racers() === 1) { T.showChampion(); return; }
    T.showRound(order, loser);
  };

  function tableRows(order, loser) {
    return order.map((n, i) =>
      `<tr class="${n === "You" ? "me-row" : ""}"><td>${i + 1}</td><td>${n}</td>` +
      `<td class="detail">${Race.game.infoHtml(n)}</td><td>${n === loser ? "❌ Out" : ""}</td></tr>`
    ).join("");
  }

  /* A bot was eliminated: show it briefly, then start the next round by itself. */
  T.showRound = function (order, loser) {
    banner();
    Race.ui.showOverlay(
      `<h2>❌ ${loser} is eliminated</h2>
       <div style="color:var(--mute);margin-bottom:6px">Round ${T.round} · ${racers()} racers left</div>
       <table id="rtable">${tableRows(order, loser)}</table>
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

  /* You were the last racer: the tournament is over for you. */
  T.showOut = function (order, place) {
    T.active = false; banner();
    Race.ui.showOverlay(
      `<h2>You're eliminated</h2>
       <div style="color:var(--mute);margin-bottom:6px">
         Round ${T.round}: you were the last racer and placed ${ord(place)} of ${NAMES.length + 1}.
       </div>
       <table id="rtable">${tableRows(order, "You")}</table>
       <button class="go" id="tNew">New tournament</button>
       <button class="ghost" id="tWatch">See who wins</button>
       <a class="menu" href="index.html">Back to menu</a>`);
    Race.$("tNew").onclick = T.begin;
    Race.$("tWatch").onclick = T.simulate;
    Race.$("tNew").focus();
  };

  /* After you're out: play out the remaining rounds by skill. */
  T.simulate = function () {
    while (racers() > 1) {
      let worst = null, ws = Infinity;
      T.alive.forEach(b => {
        const score = b.wpm * (0.94 + Math.random() * 0.12) * (1 - b.err);
        if (score < ws) { ws = score; worst = b; }
      });
      T.round++;
      T.out.push({ n: worst.n, round: T.round, place: racers() });
      T.alive = T.alive.filter(b => b !== worst);
    }
    T.showChampion();
  };

  T.showChampion = function () {
    T.active = false; banner();
    const champ = T.youIn ? "You" : T.alive[0].n;
    const rows = [`<tr class="me-row"><td>1st</td><td>${champ}</td><td>🏆 Champion</td></tr>`]
      .concat(T.out.slice().reverse().map(o =>
        `<tr class="${o.n === "You" ? "me-row" : ""}"><td>${ord(o.place)}</td><td>${o.n}</td><td>Out in round ${o.round}</td></tr>`));

    Race.ui.showOverlay(
      `<h2>${champ === "You" ? "🏆 You are the champion!" : "🏆 " + champ + " is the champion"}</h2>
       <div style="color:var(--mute);margin-bottom:6px">After ${T.out.length} elimination rounds.</div>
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
    setTimeout(() => {                               // let the race page finish its own setup first
      const lvl = parseInt(q.get("lvl"), 10);        // difficulty picked on the menu card
      if (!isNaN(lvl) && lvl >= 0 && lvl < Race.LEVELS.length) {
        Race.state.lvl = lvl;
        if (Race.ui.levelButtons) Race.ui.levelButtons();
      }
      Race.tournament.begin();
    }, 0);
  }
});  