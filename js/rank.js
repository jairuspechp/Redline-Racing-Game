/* rank.js: the player's rank in the browser.
   - Race.rank.current()  -> { name, min, max, wins, ... } of the signed-in player (guests are always Rookie)
   - Race.rank.ready()    -> asks the server for the newest rank (falls back to the saved copy if it is off)
   - Calibration: race.html?calibrate=1 runs the timed test that is required to move up a rank.
   Load order: config.js, ranks-config.js, auth.js, then this file (race.html: LAST, after fingers.js). */
window.Race = window.Race || {};
Race.rank = (function () {
  const R = {};
  const C = window.RankConfig;
  const API = "http://localhost:3000/api";
  const KEY = "race.rank";                       // starts with "race." so a guest's copy is wiped on leaving

  /* badge styles live here so every page that loads rank.js gets them */
  (function () {
    const st = document.createElement("style");
    st.textContent =
      ".rank-pill{display:inline-block;padding:2px 10px;border-radius:999px;border:1px solid var(--rc,#9aa3b2);" +
      "color:var(--rc,#9aa3b2);font-size:.78rem;font-weight:700;font-style:normal;letter-spacing:.5px;line-height:1.5;white-space:nowrap}" +
      ".rk-note{margin:10px auto 0;max-width:380px;color:var(--mute,#8b92a1);font-size:.9rem;line-height:1.45}" +
      ".rk-note.ok{color:var(--ink,#e8ebf0)}" +
      ".rk-note .go{margin-top:10px;width:100%}";
    (document.head || document.documentElement).appendChild(st);
  })();

  const guestStatus = () => Object.assign(C.status(0, 0), { guest: true });

  /* ---------- stored copy ---------- */
  R.current = function () {
    if (!Auth.isAccount()) return guestStatus();
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (d && d.user === Auth.name() && d.status) return C.status(d.status.level, d.status.wins);
    } catch (e) {}
    return C.status(0, 0);
  };
  R.update = function (status) {
    if (!status || !Auth.isAccount()) return;
    try { localStorage.setItem(KEY, JSON.stringify({ user: Auth.name(), status: { level: status.level, wins: status.wins } })); }
    catch (e) {}
  };

  /* ---------- server ---------- */
  R.refresh = async function () {
    if (!Auth.isAccount()) return guestStatus();
    try {
      const r = await fetch(API + "/rank", { headers: { Authorization: "Bearer " + Auth.token() } });
      if (r.ok) R.update(await r.json());
    } catch (e) { /* server off: keep the saved copy */ }
    return R.current();
  };
  /* Newest rank, but never wait more than `ms` for a slow or missing server. */
  R.ready = (ms = 1500) =>
    Promise.race([R.refresh(), new Promise(res => setTimeout(() => res(R.current()), ms))]);

  /* ---------- small bits of HTML ---------- */
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  R.pill = st =>
    `<span class="rank-pill" style="--rc:${st.color}">${esc(st.name)}</span>`;
  R.botRange = st => `${st.min}–${st.max} WPM`;

  /* What to tell the player after a tournament result. */
  R.noticeHtml = function (st, justWon) {
    if (!Auth.isAccount())
      return `<div class="rk-note">Guest wins do not count towards rank. Create an account to climb the ranks.</div>`;
    const w = `${st.wins} tournament win${st.wins === 1 ? "" : "s"}`;
    if (st.maxed)
      return `<div class="rk-note">${R.pill(st)} top rank reached · ${w}</div>`;
    if (st.calibrationReady)
      return `<div class="rk-note ok">🎯 ${justWon ? "That win unlocks" : "You have unlocked"} the <b>${esc(st.next.name)}</b> calibration.<br>` +
             `Type ${st.next.calWpm}+ WPM at ${st.next.calAcc}%+ accuracy in ${st.next.calSeconds} s to rank up.` +
             `<button class="go" id="rkCal" type="button">Take the calibration</button></div>`;
    return `<div class="rk-note">${R.pill(st)} · ${w} · ${st.winsToNext} more win${st.winsToNext === 1 ? "" : "s"} ` +
           `to unlock the ${esc(st.next.name)} calibration (${st.next.winsNeeded} total)</div>`;
  };
  R.bindNotice = function () {
    const b = document.getElementById("rkCal");
    if (b) b.onclick = () => { location.href = "race.html?calibrate=1"; };
  };

  /* ================= Calibration test (race.html only) ================= */
  const CAL = { on: false };
  const q = new URLSearchParams(location.search);
  if (q.get("calibrate") === "1" && Race.game && Race.state && Race.ui && document.getElementById("track")) startCalibration();

  function calText(target) {
    const n = C.clamp(Math.round(target * 1.3), 25, 160);   // long enough that a fast typist cannot run out in time
    const W = Race.WORDS, out = [];
    for (let i = 0; i < n; i++) out.push(W[Math.floor(Math.random() * W.length)]);
    return out.join(" ");
  }

  async function startCalibration() {
    /* Calibration only exists for signed-in accounts. */
    if (!Auth.isAccount()) { location.replace("index.html"); return; }

    const st = await R.ready(2500);
    const box = (title, html) => {
      Race.ui.showOverlay(`<h2>${title}</h2>${html}<a class="menu backarrow" href="index.html" aria-label="Back to menu" data-tip="Back to menu"><svg viewBox="0 0 40 24" width="40" height="24" aria-hidden="true"><path d="M35 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`);
    };

    if (st.maxed) { box("Top rank", `<div style="color:var(--mute)">You are already ${esc(st.name)}. There is nothing left to calibrate for.</div>`); return; }
    if (!st.calibrationReady) {
      box("Not unlocked yet",
        `<div style="color:var(--mute);max-width:360px">You are <b>${esc(st.name)}</b> with ${st.wins} tournament win${st.wins === 1 ? "" : "s"}.<br>` +
        `Win ${st.winsToNext} more tournament${st.winsToNext === 1 ? "" : "s"} to unlock the ${esc(st.next.name)} calibration.</div>`);
      return;
    }

    const nx = st.next;
    CAL.on = true;
    CAL.target = nx.calWpm; CAL.acc = nx.calAcc; CAL.secs = nx.calSeconds;

    /* hide the buttons that would switch to another mode while calibrating */
    const css = document.createElement("style");
    css.textContent = "body.calib #trainBtns, body.calib #hist, body.calib #questBar{display:none!important}";
    document.head.appendChild(css);
    document.body.classList.add("calib");

    /* a normal no-bots round, with our own passage and time limit */
    const baseMake = Race.makeText, baseRoll = Race.rollBots, baseReset = Race.game.resetRound,
          baseSave = Race.game.saveResult, baseShow = Race.game.showResults;
    Race.makeText   = function () { return CAL.on ? calText(CAL.target) : baseMake.apply(this, arguments); };
    Race.rollBots   = function () { if (CAL.on) { Race.BOTS = []; return; } return baseRoll.apply(this, arguments); };
    Race.game.resetRound = function () {
      const o = baseReset.apply(this, arguments);
      if (CAL.on) { Race.state.timeLimit = CAL.secs * 1000; Race.game.renderTimer(Race.state.timeLimit, false); }
      return o;
    };
    Race.game.saveResult = function () { if (!CAL.on) return baseSave.apply(this, arguments); };   // not a normal record
    Race.game.showResults = function (final) {
      if (!CAL.on) return baseShow.apply(this, arguments);
      if (final) report();
    };

    Race.ui.applyMode("bots");
    Race.$("start").textContent = "Start calibration";
    const sub = document.querySelector(".sub");
    if (sub) sub.textContent = "Calibration for " + nx.name + ": " + nx.calWpm + "+ WPM at " + nx.calAcc + "%+ accuracy.";
    Race.game.newRound();

    const begin = () => { Race.game.abort(); Race.ui.hideOverlay(); Race.game.newRound(); Race.game.start(); };
    Race.ui.showOverlay(
      `<h2>Calibration</h2>
       <div style="color:var(--mute);max-width:380px;margin:0 auto 12px">
         You are <b>${esc(st.name)}</b> and have the wins for <b>${esc(nx.name)}</b>.
         Prove your speed to rank up. There are no bots: just you and the passage.</div>
       <table>
         <tr><td>Speed needed</td><td><b>${nx.calWpm}</b> WPM</td></tr>
         <tr><td>Accuracy needed</td><td><b>${nx.calAcc}%</b></td></tr>
         <tr><td>Time limit</td><td><b>${nx.calSeconds}</b> seconds</td></tr>
       </table>
       <button class="go" id="calGo">Begin</button>
       <a class="menu backarrow" href="index.html" aria-label="Back to menu" data-tip="Back to menu"><svg viewBox="0 0 40 24" width="40" height="24" aria-hidden="true"><path d="M35 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`);
    Race.$("calGo").onclick = begin;
    Race.$("calGo").focus();
    CAL.begin = begin;
    Race.$("start").onclick = begin;
  }

  async function report() {
    const s = Race.state;
    const ms = Math.max(1000, Math.round(s.done ? s.playerMs : (s.endMs || s.timeLimit)));
    const wpm = Race.wpm(s.pos, s.errs, ms);
    const acc = s.keys ? Math.round((s.keys - s.errs) / s.keys * 100) : 0;
    Race.ui.showOverlay(`<h2>Checking…</h2><div style="color:var(--mute)">${wpm} WPM, ${acc}% accuracy</div>`);

    let out = null, err = "";
    try {
      const r = await fetch(API + "/calibration", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + Auth.token() },
        body: JSON.stringify({ chars: s.pos, timeMs: ms, keys: s.keys, errs: s.errs })
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) out = d; else err = d.error || "The server refused this result (" + r.status + ").";
    } catch (e) { err = "Can't reach the server. Is it running?"; }

    if (!out) {
      Race.ui.showOverlay(
        `<h2>Could not check</h2><div style="color:var(--mute);max-width:360px">${esc(err)}</div>
         <button class="go" id="calAgain">Try again</button><a class="menu backarrow" href="index.html" aria-label="Back to menu" data-tip="Back to menu"><svg viewBox="0 0 40 24" width="40" height="24" aria-hidden="true"><path d="M35 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`);
      Race.$("calAgain").onclick = CAL.begin;
      return;
    }

    R.update(out.rank);
    if (out.passed) {
      const nr = out.rank;
      const more = nr.maxed ? "You reached the top rank."
        : nr.calibrationReady ? `You already have the wins for <b>${esc(nr.next.name)}</b>. Take that calibration next.`
        : `Next: <b>${esc(nr.next.name)}</b> at ${nr.next.winsNeeded} tournament wins (${nr.winsToNext} to go).`;
      Race.ui.showOverlay(
        `<h2>🏁 Calibrated!</h2>
         <div style="color:var(--mute)">${out.wpm} WPM, ${out.accuracy}% accuracy</div>
         <div style="margin:12px 0 4px;font-size:1.3rem">You are now ${R.pill(nr)}</div>
         <div style="color:var(--mute);max-width:360px;margin:0 auto">Tournament bots now race at ${R.botRange(nr)}.<br>${more}</div>
         ${nr.calibrationReady && !nr.maxed ? '<button class="go" id="calNext">Next calibration</button>' : '<button class="go" id="calTour">Start a tournament</button>'}
         <a class="menu backarrow" href="index.html" aria-label="Back to menu" data-tip="Back to menu"><svg viewBox="0 0 40 24" width="40" height="24" aria-hidden="true"><path d="M35 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`);
      const n = Race.$("calNext"), t = Race.$("calTour");
      if (n) n.onclick = () => { location.href = "race.html?calibrate=1"; };
      if (t) t.onclick = () => { location.href = "race.html?mode=bots&tournament=1"; };
      return;
    }
    const okW = out.wpm >= out.needWpm, okA = out.accuracy >= out.needAcc;
    Race.ui.showOverlay(
      `<h2>Not quite</h2>
       <table>
         <tr><td>Speed</td><td><b>${out.wpm}</b> / ${out.needWpm} WPM</td><td>${okW ? "✅" : "❌"}</td></tr>
         <tr><td>Accuracy</td><td><b>${out.accuracy}%</b> / ${out.needAcc}%</td><td>${okA ? "✅" : "❌"}</td></tr>
       </table>
       <div style="color:var(--mute);max-width:340px;margin:0 auto">${okW ? "Slow down a little: a wrong key costs more than it saves." : "Keep a steady rhythm and read ahead."} You can retry as often as you like.</div>
       <button class="go" id="calAgain">Try again</button>
       <a class="menu backarrow" href="index.html" aria-label="Back to menu" data-tip="Back to menu"><svg viewBox="0 0 40 24" width="40" height="24" aria-hidden="true"><path d="M35 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`);
    Race.$("calAgain").onclick = CAL.begin;
    Race.$("calAgain").focus();
  }

  return R;
})();
