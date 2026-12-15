/* Game state and flow: start, countdown, typing, finish. */
Race.wpm = function (correct, errs, ms) {
  const min = Math.max(ms, 1000) / 60000;   // min 1s, avoids absurd early spikes
  return Math.max(0, Math.round(correct / 5 / min));
};

Race.state = {
  
  lvl: 1, text: "", pos: 0, errs: 0, keys: 0,
  running: false, t0: 0, bots: [], finished: [], tick: null,
  timeLimit: 120000,   
  timerId: null,
  done: false,         
  playerMs: 0,         
  shown: 0, 
  raceLvl: 1, 
  ending: false,
  raceId: 0, 
  saved: false,
  endMs: 0,
  recRes: null          
};

Race.game = {
  newRound() {  
    const s = Race.state;
    s.text = Race.makeText();
    Race.rollBots();
    Race.game.resetRound();
  },

    /* Time the player has used: finished time, the fixed limit, or (practice) time until stopped. */
  elapsed() {
  const s = Race.state;
  return s.done ? s.playerMs : (s.endMs || (s.running ? performance.now() - s.t0 : 0));
  },

  fmtTime(ms) {
    const t = Math.round(ms / 100) / 10, m = Math.floor(t / 60);
    return m + ":" + (t - m * 60).toFixed(1).padStart(4, "0");
  },

  resetRound() {
    const s = Race.state;
    s.timeLimit = Race.mode === "solo"
  ? (Race.fingers && Race.fingers.active() && Race.fingers.timeLimit ? Race.fingers.timeLimit() : 0)
  : Race.isShort ? 60000 : 120000;   
    s.pos = 0; s.errs = 0; s.keys = 0; s.finished = [];
    s.done = false; s.playerMs = 0; s.shown = 0; s.endMs = 0;
    s.saved = false; s.recRes = null;
    Race.ui.buildTrack();
    Race.ui.renderText();
    Race.ui.fitText();
    Race.ui.updateStats();
    Race.game.renderTimer(s.timeLimit, !s.timeLimit);
    for (let i = 0; i <= Race.BOTS.length; i++) Race.ui.setProgress(i, 0);
  },

    renderTimer(ms, up) {
    const el = Race.ui.ensureTimer();
    const secs = up ? Math.floor(Math.max(0, ms) / 1000) : Math.ceil(Math.max(0, ms) / 1000);
    el.textContent = Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0");
    el.style.color = !up && secs <= 10 ? "#e63946" : "";
  },

  tickTimer() {
  const s = Race.state;
  if (!s.running) return;

  if (!s.timeLimit) {                       // practice stopwatch: counts up, never times out
    Race.game.renderTimer(s.done ? s.playerMs : performance.now() - s.t0, true);
    return;
  }

  const left = s.t0 + s.timeLimit - performance.now();
  if (left <= 0) {
    Race.game.renderTimer(0, false);
    Race.game.end(true);
    return;
  }
  Race.game.renderTimer(left, false);       // was: renderTimer(s.timeLimit, ...)  <- the bug
  Race.game.checkAllDone();
  if (s.running && s.done && s.finished.length !== s.shown) {
    const t = Race.$("rtable");
    if (t) { t.innerHTML = Race.game.tableHtml(false); s.shown = s.finished.length; Race.ui.fitBox(); }
  }
},

  finishSoon() {
  const s = Race.state;
  if (s.ending) return;
  s.ending = true;
  const id = s.raceId;
  setTimeout(() => {
    if (s.running && s.raceId === id) Race.game.end(false);
  }, 1500);
},

  checkAllDone() {
  const s = Race.state;
  if (s.running && s.done && !s.ending && s.finished.length >= Race.BOTS.length + 1) {
    Race.game.finishSoon();
  }
},

  start() {
    const s = Race.state;
    if (s.running || s.starting) return;   // a second start during the countdown would double every timer
    s.starting = true;
    Race.ui.raceControls(true);
    if (!s.text) Race.game.newRound();   
    else Race.game.resetRound();         
    let n = 3;
    Race.ui.showOverlay(`<div id="cd">3</div>`);
    clearInterval(s.cdId);
    const c = s.cdId = setInterval(() => {
      n--;
      const cd = Race.$("cd");
      if (n > 0 && cd) cd.textContent = n;
      else if (n === 0 && cd) cd.textContent = "GO";
      else { clearInterval(c); s.cdId = null; s.starting = false; Race.ui.hideOverlay(); Race.game.go(); }
    }, 800);
  },

  go() {
    const s = Race.state;
    clearInterval(s.tick);
    s.running = true;
    s.raceLvl = s.lvl;  
    s.t0 = performance.now();
    Race.ui.setRacing(true);
    Race.$("inp").focus();
    s.bots = Race.bots.spawn();
    s.tick = setInterval(Race.ui.updateStats, 200);
    Race.game.renderTimer(s.timeLimit);
    clearInterval(s.timerId);
    s.timerId = setInterval(Race.game.tickTimer, 100);
  },

  typed(ch) {
    const s = Race.state;
    if (!s.running || s.done) return;
    s.keys++;
    if (ch === s.text[s.pos]) {
      s.pos++;
      Race.ui.setProgress(0, s.pos / s.text.length);
      Race.ui.renderText();
      if (s.pos >= s.text.length) Race.game.playerFinish();
    } else {
      s.errs++;
      Race.ui.flashWrong();
    }
    Race.ui.updateStats();
  },

    playerFinish() {
    const s = Race.state;
    s.done = true;
    s.playerMs = performance.now() - s.t0;
    s.finished.push("You");
    Race.game.saveResult();
    Race.ui.updateStats();
    if (s.finished.length >= Race.BOTS.length + 1) Race.game.finishSoon();
    else Race.game.showResults(false);

    /* Practice: the result popup must always appear. Show it right away, then double-check once more. */
    if (Race.mode === "solo") {
      const id = s.raceId;
      const ensure = () => {
        if (s.raceId !== id) return;                                  // a new run has started: leave it alone
        if (s.running) Race.game.end(false);
        else if (!Race.$("ov").classList.contains("on")) Race.game.safeResults();
      };
      setTimeout(ensure, 300);
      setTimeout(ensure, 1800);
    }

    /* practice: save the run for the database; never let this block the popups */
    try {
      if (Race.mode === "solo" && Race.db && Race.db.savePractice) Race.db.savePractice();
    } catch (e) {
      console.warn("Could not save practice run:", e);
    }
  },

  saveResult() {
  const s = Race.state;
  if (s.saved || s.pos < 1) return;
  s.saved = true;
  try {
    const ms = Race.game.elapsed();
    s.recRes = Race.records.add({
      wpm: Race.wpm(s.pos, s.errs, ms),
      acc: s.keys ? Math.round((s.keys - s.errs) / s.keys * 100) : 100,
      mode: Race.mode, lvl: s.raceLvl, done: s.done,
      place: s.done ? s.finished.indexOf("You") + 1 : 0
    });
    Race.ui.updateBest();
  } catch (err) {
    console.error("Could not save record:", err);
  } 
  }, 

  setMode(m) {
  if (Race.state.running || Race.mode === m) return;
  Race.ui.applyMode(m);
  Race.game.newRound();
  },

  abort() {
    const s = Race.state;
    s.running = false;
    s.starting = false;
    clearInterval(s.cdId); s.cdId = null;
    clearInterval(s.tick);
    clearInterval(s.timerId);
    Race.bots.stopAll();
    Race.ui.setRacing(false);
    s.raceId++;
    s.ending = false;
  },

    /* Stats for one racer by name ("You" or a bot name), or null if not known yet. */
  racerInfo(name) {
    const s = Race.state;
    if (name === "You") {
      const ms = Race.game.elapsed(); 
      return {
        wpm: s.pos ? Race.wpm(s.pos, s.errs, ms) : 0,
        acc: s.keys ? Math.round((s.keys - s.errs) / s.keys * 100) : 100,
        lvl: Race.LEVELS[s.raceLvl].n,
        best: Race.records.best()
      };
    }
    const b = s.bots[Race.BOTS.findIndex(x => x.n === name)];
    return b && b.fin ? { wpm: b.wpm, acc: b.acc, lvl: b.lvl, best: b.best } : null;
  },

  infoHtml(name) {
    const i = Race.game.racerInfo(name);
    return i ? `${i.wpm} WPM, ${i.acc}% accuracy, ${i.lvl}<br><span class="best">Best: ${i.best} WPM</span>` : "";
  },

  tableHtml(final) {
    const s = Race.state;
    const rows = s.finished.map((n, i) => [i + 1, n, n]);          // [place, label, name]
    Race.BOTS.forEach(b => {
      if (!s.finished.includes(b.n)) rows.push(["–", b.n + (final ? " (DNF)" : " …"), b.n]);
    });
    if (!s.done) rows.push(["–", final ? "You (DNF)" : "You …", "You"]);
    return rows.map(r => {
      const showInfo = r[2] !== "You" || s.done || final;
      return `<tr${r[2] === "You" ? ' class="me-row"' : ""}><td>${r[0]}</td><td>${r[1]}</td>` +
             `<td class="detail">${showInfo ? Race.game.infoHtml(r[2]) : ""}</td></tr>`;
    }).join("");
  },

  startMode(m) {
  Race.game.abort();
  Race.ui.hideOverlay();
  Race.ui.applyMode(m);
  Race.game.newRound();
  Race.game.start();
},

/* Practice mode: "Practice again" asks what to do next. */
chooseNext(fromRace) {
  Race.ui.showOverlay(
    `<h2>What next?</h2>
     <div style="color:var(--mute);margin-bottom:14px">Pick your next match.</div>
     <button class="go" id="nxSolo">Practice again</button>
     <button class="ghost" id="nxBack">${fromRace ? "Cancel" : "Back to results"}</button>`);
  Race.$("nxSolo").onclick = () => Race.game.startMode("solo");
  Race.$("nxBack").onclick = () => {
    if (fromRace) { Race.ui.hideOverlay(); Race.$("inp").focus(); }
    else Race.game.showResults(true);
  };  
  Race.$("nxSolo").focus();
},
  
  showResults(final) {
    const s = Race.state;

    /* Practice has ONE popup (result + stars + what next), built by Race.game.practiceResults in js/fingers.js */
    if (Race.mode === "solo" && final && Race.game.practiceResults) {
      if (s.done) Race.$("swpm").textContent = Race.wpm(s.pos, s.errs, s.playerMs);
      Race.game.practiceResults();
      return;
    }

    const ms = s.done ? s.playerMs : final ? Race.game.elapsed() : performance.now() - s.t0;
    const wpm = Race.wpm(s.pos, s.errs, ms);
    const acc = s.keys ? Math.round((s.keys - s.errs) / s.keys * 100) : 100;

    let title;
        if (s.done) {
          const place = s.finished.indexOf("You") + 1;
          const sfx = (place % 100 >= 11 && place % 100 <= 13) ? "th" : ({1: "st", 2: "nd", 3: "rd"}[place % 10] || "th");
          title = Race.mode === "solo" ? "Finished!" : place === 1 ? "You win!" : place + sfx + " place";
          } else { title = Race.mode === "solo" ? "Stopped" : "Time's up!"; }

    s.shown = s.finished.length;
    Race.ui.showOverlay(
      `<h2>${title}</h2>
     <div style="color:var(--mute)">${wpm} WPM, ${acc}% accuracy, ${Race.LEVELS[s.raceLvl].n}</div>
     ${Race.mode === "solo" && s.done ? `<div style="color:var(--mute)">Time: ${Race.game.fmtTime(s.playerMs)}</div>` : ""}
     ${s.recRes && s.recRes.isBest ? '<div class="pb">New personal best!</div>' : ""}
     <div style="color:var(--mute);font-size:.85rem;margin-top:4px">Best: ${Race.records.best()} WPM</div>
     <div style="color:var(--mute);font-size:.85rem;margin-top:6px">${final ? "" : "Bots are still racing…"}</div>
     <table id="rtable">${Race.game.tableHtml(final)}</table>
     <button class="go" id="again">${Race.mode === "solo" ? "Practice again" : "Race again"}</button>
     <a class="menu backarrow" href="index.html" aria-label="Back to menu" data-tip="Back to menu"><svg viewBox="0 0 40 24" width="40" height="24" aria-hidden="true"><path d="M35 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`, !final);


        Race.$("again").onclick = () => {
      if (Race.mode === "solo") { Race.game.chooseNext(); return; }   // practice: ask first
      Race.game.abort();
      Race.ui.hideOverlay();
      Race.game.newRound();
      Race.game.start();
    };

    if (s.done || final) Race.$("again").focus();
    else Race.$("inp").focus();
    if (s.done) Race.$("swpm").textContent = wpm;
  },

  /* showResults(true), but if anything in the (many) hooks throws, still show a basic popup. */
  safeResults() {
    try { Race.game.showResults(true); }
    catch (err) {
      console.error("Redline: result popup failed, showing the simple one:", err);
      const s = Race.state, ms = s.done ? s.playerMs : Race.game.elapsed();
      Race.ui.showOverlay(
        `<h2>${s.done ? "Finished!" : "Time's up!"}</h2>
         <div style="color:var(--mute)">${Race.wpm(s.pos, s.errs, ms)} WPM, ${s.keys ? Math.round((s.keys - s.errs) / s.keys * 100) : 100}% accuracy</div>
         <button class="go" id="fbAgain">Practice again</button>
         <a class="menu backarrow" href="index.html" aria-label="Back to menu" data-tip="Back to menu">&larr;</a>`);
      Race.$("fbAgain").onclick = () => location.reload();
    }
  },

  end(timedOut = false) {
    const s = Race.state;
    if (!s.running) return;
    s.endMs = performance.now() - s.t0;
    Race.game.abort();
    try { Race.game.saveResult(); Race.ui.raceControls(false); Race.ui.updateStats(); }
    catch (err) { console.error("Redline: end-of-run step failed:", err); }
    Race.game.safeResults();
  }
};
