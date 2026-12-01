/* fingers.js: touch-typing trainer for PRACTICE mode.
   - On-screen keyboard coloured by finger, highlights the next key and the finger to use
   - Lessons follow the standard touch-typing method: home row first, then top/bottom rows,
     shift & capitals, numbers, then speed drills with WPM goals
   - Accuracy comes first: a lesson is passed at 95%+ accuracy (speed lessons also need the WPM goal)
   - Posture / safety tips and a 20-minute break reminder
   Load it LAST on race.html:  <script src="js/fingers.js"></script> */
Race.fingers = (function () {
  const F = {};
  const KEY = "race.fingerTraining";                       // starts with "race." so a guest's progress is wiped too
  let P = { on: false, lesson: 0, unlocked: 0, hide: false, stats: {} };   // stats[i] = { tries, wpm, acc, stars }
  try { P = Object.assign(P, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} };

  /* ---------- keyboard + finger map (QWERTY, standard touch-typing assignment) ---------- */
  const FINGERS = { lp: "Left pinky", lr: "Left ring", lm: "Left middle", li: "Left index",
                    th: "Thumb", ri: "Right index", rm: "Right middle", rr: "Right ring", rp: "Right pinky" };
  const CHIPS = [["lp", "L pinky"], ["lr", "L ring"], ["lm", "L middle"], ["li", "L index"], ["th", "Thumbs"],
                 ["ri", "R index"], ["rm", "R middle"], ["rr", "R ring"], ["rp", "R pinky"]];
  const ROWS = [
    [["`","lp"],["1","lp"],["2","lr"],["3","lm"],["4","li"],["5","li"],["6","ri"],["7","ri"],["8","rm"],["9","rr"],["0","rp"],["-","rp"],["=","rp"]],
    [["q","lp"],["w","lr"],["e","lm"],["r","li"],["t","li"],["y","ri"],["u","ri"],["i","rm"],["o","rr"],["p","rp"],["[","rp"],["]","rp"]],
    [["a","lp"],["s","lr"],["d","lm"],["f","li"],["g","li"],["h","ri"],["j","ri"],["k","rm"],["l","rr"],[";","rp"],["'","rp"]],
    [["shiftL","lp","Shift"],["z","lp"],["x","lr"],["c","lm"],["v","li"],["b","li"],["n","ri"],["m","ri"],[",","rm"],[".","rr"],["/","rp"],["shiftR","rp","Shift"]],
    [[" ","th","Space"]]
  ];
  const SHIFT = { "~":"`","!":"1","@":"2","#":"3","$":"4","%":"5","^":"6","&":"7","*":"8","(":"9",")":"0",
                  "_":"-","+":"=","{":"[","}":"]",":":";",'"':"'","<":",",">":".","?":"/" };
  const KEYS = {};
  ROWS.forEach(r => r.forEach(k => { KEYS[k[0]] = { finger: k[1] }; }));

  /* which key, which finger, and is Shift needed (always the opposite hand's pinky) */
  function info(ch) {
    if (ch === " ") return { id: " ", finger: "th", shift: null };
    let base = ch, shifted = false;
    if (/[A-Z]/.test(ch)) { base = ch.toLowerCase(); shifted = true; }
    else if (SHIFT[ch]) { base = SHIFT[ch]; shifted = true; }
    const k = KEYS[base];
    if (!k) return null;
    return { id: base, finger: k.finger, shift: shifted ? (k.finger[0] === "l" ? "shiftR" : "shiftL") : null };
  }

  /* ---------- lessons ---------- */
  const GROUPS = ["asdf", "jkl;", "gh", "qwert", "yuiop", "zxcvb", "nm,./"];
  const GNAMES = ["Home row: left hand (A S D F)", "Home row: right hand (J K L ;)", "Home row: index stretch (G H)",
                  "Top row: left (Q W E R T)", "Top row: right (Y U I O P)",
                  "Bottom row: left (Z X C V B)", "Bottom row: right (N M , . /)"];
  const LESSONS = GROUPS.map((g, i) => ({ n: GNAMES[i], keys: GROUPS.slice(0, i + 1).join(""), focus: g, len: 70 + i * 10 }));
  LESSONS.push(
    { n: "Shift, capitals & punctuation", kind: "caps",  len: 130 },
    { n: "Number row",                    kind: "nums",  len: 90 },
    { n: "Common words",                  kind: "words", len: 170 },
    { n: "Speed 1: 25 WPM",               kind: "speed", len: 180, goal: 25 },
    { n: "Speed 2: 35 WPM",               kind: "speed", len: 200, goal: 35 },
    { n: "Speed 3: 45 WPM",               kind: "speed", len: 230, goal: 45 },
    { n: "Speed 4: 60 WPM",               kind: "speed", len: 260, goal: 60 },
    { n: "Speed 5: 75 WPM",               kind: "speed", len: 300, goal: 75 }
  );
  const PASS_ACC = 95;

  const WORDS = ("the of and to in is you that it he was for on are as with his they at be this have from or one had by " +
    "word but not what all were we when your can said there use an each which she do how their if will up other about " +
    "out many then them these so some her would make like him into time has look two more write go see number no way " +
    "could people my than first water been call who its now find long down day did get come made may part").split(" ");
  const pick = a => a[Math.floor(Math.random() * a.length)];

  function drill(l) {                                      // letter drills: new keys come up most often
    const out = []; let len = 0;
    while (len < l.len) {
      let w = "";
      const n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) w += Math.random() < 0.6 ? pick(l.focus) : pick(l.keys);
      out.push(w); len += w.length + 1;
    }
    return out.join(" ");
  }
  function sentences(len) {                                // real words, capitals, commas and full stops
    let out = "", prev = "";
    while (out.length < len) {
      const ws = [], n = 5 + Math.floor(Math.random() * 5);
      for (let i = 0; i < n; i++) {
        let w; do { w = pick(WORDS); } while (w === prev);
        prev = w;
        ws.push(w + (i > 1 && i < n - 1 && Math.random() < 0.12 ? "," : ""));
      }
      ws[0] = ws[0][0].toUpperCase() + ws[0].slice(1);
      out += (out ? " " : "") + ws.join(" ") + pick([".", ".", ".", "?", "!"]);
    }
    return out;
  }
  function plainWords(len) {
    const ws = []; let n = 0, prev = "";
    while (n < len) { let w; do { w = pick(WORDS); } while (w === prev); prev = w; ws.push(w); n += w.length + 1; }
    return ws.join(" ");
  }
  function numbers(len) {
    const ws = []; let n = 0;
    while (n < len) { let w = ""; const k = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < k; i++) w += Math.floor(Math.random() * 10); ws.push(w); n += w.length + 1; }
    return ws.join(" ");
  }

  let errs = {};                                           // misses per finger in the current round
  F.makeLesson = function () {
    errs = {};
    const l = LESSONS[P.lesson] || LESSONS[0];
    if (l.kind === "caps")  return sentences(l.len);
    if (l.kind === "nums")  return numbers(l.len);
    if (l.kind === "words") return plainWords(l.len);
    if (l.kind === "speed") return sentences(l.len);
    return drill(l);
  };
  F.active = () => P.on && Race.mode === "solo";

  /* ---------- panel ---------- */
  const css = document.createElement("style");
  css.textContent = `
  #fgPanel{position:fixed;left:50%;transform:translateX(-50%);bottom:8px;width:min(880px,96vw);z-index:5;
    background:rgba(18,18,26,.94);color:#e6e6ee;border:1px solid rgba(255,255,255,.12);border-radius:12px;
    padding:8px 12px;font:13px system-ui,sans-serif}
  #fgPanel .fg-top{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
  #fgPanel select,#fgPanel button{font:inherit;padding:3px 8px;border-radius:6px;border:1px solid rgba(255,255,255,.25);
    background:rgba(255,255,255,.08);color:inherit;cursor:pointer}
  #fgPanel button:hover{background:rgba(255,255,255,.18)}
  #fgPanel [disabled]{opacity:.5;cursor:not-allowed}
  #fgPanel .fg-body,#fgPanel .fg-sel{display:none}
  #fgPanel.on .fg-body,#fgPanel.on .fg-sel{display:block}
  #fgPanel.on .fg-sel{display:inline}
  #fgPanel #fgGoal{color:#9aa0b4}
  #fgChips{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0 4px}
  .chip{padding:2px 8px;border-radius:999px;color:#111;font-weight:600;opacity:.45}
  .chip.next{opacity:1;box-shadow:0 0 0 2px #fff}
  #fgHint{min-height:1.4em;margin:2px 0 6px;font-weight:600}
  #fgKb{text-align:center}
  #fgPanel.hide-kb #fgKb{display:none}
  .fkrow{display:flex;justify-content:center;white-space:nowrap}
  .fk{display:inline-flex;align-items:center;justify-content:center;min-width:2.2em;height:2.2em;margin:2px;border-radius:6px;
    color:#111;font-weight:700;opacity:.5;text-transform:uppercase;transition:transform .08s}
  .fk[data-k=f],.fk[data-k=j]{border-bottom:4px solid rgba(0,0,0,.65)}
  .fk.wide{min-width:5em}.fk.space{min-width:18em}
  .fk.next{opacity:1;outline:3px solid #fff;transform:scale(1.12)}
  .f-lp{background:#ef476f}.f-lr{background:#f78c6b}.f-lm{background:#ffd166}.f-li{background:#06d6a0}
  .f-th{background:#adb5bd}.f-ri{background:#4cc9f0}.f-rm{background:#a78bfa}.f-rr{background:#f78fb3}.f-rp{background:#ff9f1c}
  #fgTipsBox,#fgBreak{margin:8px 0;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.07);line-height:1.45}
  #fgBreak{background:rgba(255,209,102,.18)}
  #fgTipsBox ul{margin:4px 0 0 18px;padding:0}
  .fg-res{margin:10px 0;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.08);font-size:.9rem;line-height:1.4;text-align:left}
  .qb{max-height:50vh;overflow:auto;text-align:left;margin-bottom:10px}
  .qbtn{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;margin:4px 0;padding:8px 10px;
    border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.07);color:inherit;font:inherit;
    cursor:pointer;text-align:left}
  .qbtn:hover:not([disabled]){background:rgba(255,255,255,.16)}
  .qbtn.cur{border-color:#06d6a0}
  .qbtn[disabled]{opacity:.45;cursor:not-allowed}
  `;
  document.head.appendChild(css);

  const panel = document.createElement("div");
  panel.id = "fgPanel";
  panel.innerHTML = `
    <div class="fg-top">
      <label><input type="checkbox" id="fgOn"> <b>Finger training</b></label>
      <span class="fg-sel"><select id="fgLesson"></select></span>
      <span id="fgGoal" class="fg-sel"></span>
      <label class="fg-sel"><input type="checkbox" id="fgHide"> Hide keyboard</label>
      <button id="fgBoard" type="button" class="fg-sel">Quest board</button>
      <button id="fgTips" type="button">Posture &amp; safety</button>
    </div>
    <div id="fgBreak" hidden>
      <b>Time for a short break.</b> You have practiced for about 20 minutes. Look at something far away for 20 seconds,
      shake out your hands, roll your shoulders and stretch your fingers.
      <button id="fgBreakOk" type="button">Done</button>
    </div>
    <div id="fgTipsBox" hidden>
      <b>Setup and safety</b> (general ergonomic guidance, not medical advice)
      <ul>
        <li>Sit upright with your back supported and feet flat. Elbows near 90 degrees and close to your body.</li>
        <li>Screen about an arm's length away, top edge at or slightly below eye level.</li>
        <li>Keep wrists straight and floating. Do not rest them on the desk edge while typing, and do not bend them up or sideways.</li>
        <li>Fingers curved and relaxed. Rest the index fingers on F and J (the bumps), the others on A S D and K L ;, thumbs on the space bar.</li>
        <li>Each finger owns its own columns. After every key, return to the home row.</li>
        <li>Tap lightly. Hammering the keys and tensing your shoulders cause strain.</li>
        <li>Look at the screen, not the keys. Use "Hide keyboard" once the layout feels familiar.</li>
        <li>Break every 20 to 30 minutes. Stop and rest if you feel pain, tingling or numbness.</li>
      </ul>
      <b>Getting faster</b>
      <ul>
        <li>Accuracy first. Speed comes by itself once the right finger moves without thinking.</li>
        <li>Keep an even rhythm. Slow and steady beats fast bursts followed by mistakes.</li>
        <li>Read a few characters ahead of the one you are typing.</li>
        <li>Short daily sessions (15 to 20 minutes) work better than one long session.</li>
        <li>Typical goals: 40 WPM is average, 60 to 75 WPM is a strong working speed.</li>
      </ul>
    </div>
    <div class="fg-body">
      <div id="fgChips"></div>
      <div id="fgHint">Start the round, then follow the highlighted key.</div>
      <div id="fgKb"></div>
    </div>`;
  document.body.appendChild(panel);
  const $ = id => panel.querySelector("#" + id);

  CHIPS.forEach(c => { $("fgChips").insertAdjacentHTML("beforeend", `<span class="chip f-${c[0]}" data-f="${c[0]}">${c[1]}</span>`); });
  const pads = [0, 1.2, 2, 0, 0];
  ROWS.forEach((row, i) => {
    $("fgKb").insertAdjacentHTML("beforeend", `<div class="fkrow" style="padding-left:${pads[i]}em">` +
      row.map(k => `<div class="fk f-${k[1]}${k[0] === " " ? " space" : k[0].startsWith("shift") ? " wide" : ""}" data-k="${k[0]}">${k[2] || k[0]}</div>`).join("") + `</div>`);
  });

  function refreshUI() {
    $("fgLesson").innerHTML = LESSONS.map((l, i) =>
      `<option value="${i}"${i > P.unlocked ? " disabled" : ""}${i === P.lesson ? " selected" : ""}>${i + 1}. ${l.n}${i > P.unlocked ? " (locked)" : ""}</option>`).join("");
    $("fgOn").checked = P.on;
    $("fgHide").checked = P.hide;
    const l = LESSONS[P.lesson] || LESSONS[0];
    $("fgGoal").textContent = "Quest " + (P.lesson + 1) + "/" + LESSONS.length + ". Pass: " + PASS_ACC + "% accuracy" +
                              (l.goal ? " and " + l.goal + " WPM" : "");
    panel.classList.toggle("on", P.on);
    panel.classList.toggle("hide-kb", P.hide);
  }

  function highlight() {
    panel.querySelectorAll(".next").forEach(e => e.classList.remove("next"));
    const s = Race.state, hint = $("fgHint");
    if (!F.active()) return;
    const ch = s.text ? s.text[s.pos] : null;
    if (s.done || !ch) { hint.textContent = s.done ? "Finished!" : "Start the round, then follow the highlighted key."; return; }
    const i = info(ch);
    if (!i) { hint.textContent = "Type the character shown."; return; }
    const mark = id => { const el = panel.querySelector('.fk[data-k="' + id + '"]'); if (el) el.classList.add("next"); };
    mark(i.id);
    if (i.shift) mark(i.shift);
    const chip = panel.querySelector('.chip[data-f="' + i.finger + '"]'); if (chip) chip.classList.add("next");
    const name = ch === " " ? "Space" : ch;
    hint.textContent = '"' + name + '" : ' + FINGERS[i.finger] +
      (i.shift ? " (hold Shift with " + (i.shift === "shiftR" ? "right" : "left") + " pinky)" : "");
  }

  /* ---------- hooks into the game ---------- */
  const baseMake = Race.makeText;
  Race.makeText = function () { return F.active() ? F.makeLesson() : baseMake.apply(this, arguments); };

  const baseRender = Race.ui.renderText;
  Race.ui.renderText = function () { const o = baseRender.apply(this, arguments); try { highlight(); } catch (e) {} return o; };

  const baseTyped = Race.game.typed;
  Race.game.typed = function () {
    const s = Race.state, exp = s.text ? s.text[s.pos] : null, before = s.errs;
    const o = baseTyped.apply(this, arguments);
    if (F.active() && exp && s.errs > before) { const i = info(exp); if (i) errs[i.finger] = (errs[i.finger] || 0) + 1; }
    return o;
  };

  const baseShow = Race.game.showResults;
  Race.game.showResults = function (final) {
    const o = baseShow.apply(this, arguments);
    try { if (final && F.active() && Race.state.done && F._rep !== Race.state.t0) { F._rep = Race.state.t0; report(); } }
    catch (e) { console.warn("Finger training report failed:", e); }
    return o;
  };

  function report() {
    const me = Race.game.racerInfo("You"), l = LESSONS[P.lesson];
    const ok = me.acc >= PASS_ACC && (!l.goal || me.wpm >= l.goal);
    const st = P.stats[P.lesson] = P.stats[P.lesson] || { tries: 0, wpm: 0, acc: 0, stars: 0 };
    st.tries++; st.wpm = Math.max(st.wpm, me.wpm); st.acc = Math.max(st.acc, me.acc);
    if (ok) st.stars = Math.max(st.stars, me.acc >= 100 ? 3 : me.acc >= 98 ? 2 : 1);
    F._ok = ok;
    let msg;
    if (ok) {
      const last = P.lesson >= LESSONS.length - 1;
      if (!last) P.unlocked = Math.max(P.unlocked, P.lesson + 1);
      msg = "<b>Quest complete!</b> " + stars(st.stars) + " " + (last ? "You completed the whole course. Keep drilling for speed."
                                              : "Next set unlocked: " + LESSONS[P.lesson + 1].n + ". Repeat this set or move on from the What next? menu.");
    } else {
      msg = "<b>Not yet.</b> You need " + PASS_ACC + "% accuracy" + (l.goal ? " and " + l.goal + " WPM" : "") + " (you got " +
            me.acc + "%, " + me.wpm + " WPM). Repeat this set as many times as you like.";
    }
    const weak = Object.entries(errs).sort((a, b) => b[1] - a[1])[0];
    if (weak) msg += "<br>Most missed: " + FINGERS[weak[0]] + " (" + weak[1] + " miss" + (weak[1] > 1 ? "es" : "") + ").";
    if (me.acc < PASS_ACC) msg += "<br>Slow down a little. Accuracy first, speed follows.";
    else if (l.goal && me.wpm < l.goal) msg += "<br>Accuracy is good. Keep an even rhythm and push the pace a bit.";
    save(); refreshUI();
    F._msg = msg;
  }

  /* ---------- quest flow: pick training type, quest board, "What next?" ---------- */
  const stars = n => "★".repeat(n || 0) + "☆".repeat(3 - (n || 0));
  const el = id => document.getElementById(id);
  const go = () => Race.game.startMode("solo");            // fresh round with the current settings
  F.picked = false;                                         // has the player chosen a training type for this practice session?

  /* 1) When practice starts: finger training or word training */
  function showChooser() {
    const l = LESSONS[P.lesson];
    Race.ui.showOverlay(
      `<h2>Choose your practice</h2>
       <div style="color:var(--mute);margin-bottom:12px">What do you want to train?</div>
       <button class="go" id="pcFinger">Finger training (quests)<br><small>Resume: Quest ${P.lesson + 1}, ${l.n}</small></button>
       <button class="ghost" id="pcWords">Word training<br><small>Real words and sentences</small></button>`);
    el("pcFinger").onclick = () => { P.on = true; save(); refreshUI(); showBoard(showChooser); };
    el("pcWords").onclick  = () => { P.on = false; save(); refreshUI(); F.picked = true; go(); };
    el("pcFinger").focus();
  }

  /* Quest briefing: the pass rules are shown BEFORE the quest starts */
  const reqText = l => PASS_ACC + "% accuracy" + (l.goal ? " + " + l.goal + " WPM" : ", no speed needed");
  function showBrief(i, back) {
    const l = LESSONS[i], st = P.stats[i] || {}, next = LESSONS[i + 1];
    Race.ui.showOverlay(
      `<h2>Quest ${i + 1}: ${l.n}</h2>
       <div class="fg-res"><b>To pass this quest:</b><br>
         &bull; Accuracy of at least ${PASS_ACC}% (every wrong key counts, even if you correct it)<br>
         ${l.goal ? `&bull; Speed of at least ${l.goal} WPM` : "&bull; No speed requirement. Take your time and aim for accuracy"}<br>
         ${next ? `<b>Passing unlocks:</b> Quest ${i + 2}, ${next.n}` : "This is the final quest."}
       </div>
       <div style="color:var(--mute);margin-bottom:10px">${st.tries
         ? `Your best: ${st.wpm} WPM, ${st.acc}% accuracy ${stars(st.stars)}` : "You have not tried this quest yet."}</div>
       <button class="go" id="bfStart">Start quest</button>
       <button class="ghost" id="bfBack">Back</button>`);
    el("bfStart").onclick = () => { P.on = true; P.lesson = i; save(); refreshUI(); F.picked = true; F.briefOk = true; go(); };
    el("bfBack").onclick = back;
    el("bfStart").focus();
  }

  /* 2) Quest board: any unlocked set, repeat as often as wanted */
  function showBoard(back) {
    const rows = LESSONS.map((l, i) => {
      const st = P.stats[i] || {}, locked = i > P.unlocked;
      return `<button class="qbtn${i === P.lesson ? " cur" : ""}" data-q="${i}"${locked ? " disabled" : ""}>` +
        `<span><b>${i + 1}.</b> ${l.n}<br><small style="opacity:.7">Needs ${reqText(l)}</small></span>` +
        `<span>${locked ? "pass quest " + i : stars(st.stars) + (st.tries ? " · " + st.tries + "x" : " · new")}</span></button>`;
    }).join("");
    Race.ui.showOverlay(
      `<h2>Quest board</h2>
       <div style="color:var(--mute);margin-bottom:8px">Pick a set. Repeat it as often as you like and move on when you are ready.</div>
       <div class="qb" id="qb">${rows}</div>
       <button class="ghost" id="qbBack">Back</button>`);
    el("qb").querySelectorAll("[data-q]").forEach(b => {
      b.onclick = () => showBrief(+b.dataset.q, () => showBoard(back));
    });
    el("qbBack").onclick = back;
  }

  /* 3) After a practice round: repeat, next set, quest board, or switch training type */
  function showNext(fromRace) {
    const l = LESSONS[P.lesson], st = P.stats[P.lesson] || {};
    const hasNext = P.lesson + 1 < LESSONS.length, nextOpen = hasNext && P.lesson + 1 <= P.unlocked;
    let h = `<h2>What next?</h2><div style="color:var(--mute);margin-bottom:12px">` +
            (P.on ? `Quest ${P.lesson + 1}: ${l.n} ${stars(st.stars)}` : "Word training") + `</div>`;
    if (P.on) {
      h += `<button class="go" id="nxRepeat">Repeat this set</button>` +
        (nextOpen ? `<button class="ghost" id="nxNext">Next set: ${LESSONS[P.lesson + 1].n}</button>`
         : hasNext ? `<button class="ghost" disabled>Next set (pass this one to unlock)</button>` : "") +
        `<button class="ghost" id="nxBoard">Quest board</button>` +
        `<button class="ghost" id="nxWords">Switch to word training</button>`;
    } else {
      h += `<button class="go" id="nxRepeat">Practice words again</button>` +
        `<button class="ghost" id="nxFinger">Switch to finger training</button>`;
    }
    h += `<button class="ghost" id="nxBots">Fight bots</button>` +
         `<button class="ghost" id="nxBack">${fromRace ? "Cancel" : "Back to results"}</button>`;
    Race.ui.showOverlay(h);
    const on = (id, fn) => { const b = el(id); if (b) b.onclick = fn; };
    on("nxRepeat", go);
    on("nxNext",   () => showBrief(P.lesson + 1, () => showNext(fromRace)));
    on("nxBoard",  () => showBoard(() => showNext(fromRace)));
    on("nxWords",  () => { P.on = false; save(); refreshUI(); go(); });
    on("nxFinger", () => { P.on = true; save(); refreshUI(); showBoard(() => showNext(fromRace)); });
    on("nxBots",   () => Race.game.startMode("bots"));
    on("nxBack",   () => { if (fromRace) { Race.ui.hideOverlay(); Race.$("inp").focus(); } else Race.game.showResults(true); });
    el("nxRepeat").focus();
  }

  const baseStart = Race.game.start;
  Race.game.start = function () {
    if (Race.mode === "solo" && !Race.state.running) {
      if (!F.picked) { showChooser(); return; }
      /* finger training: the pass rules are shown before EVERY start (first try, repeat, try again, next set) */
      if (P.on && !F.briefOk) { showBrief(P.lesson, () => showBoard(() => Race.ui.hideOverlay())); return; }
    }
    F.briefOk = false;
    return baseStart.apply(this, arguments);
  };

  const baseNext = Race.game.chooseNext;
  Race.game.chooseNext = function (fromRace) {
    if (Race.mode !== "solo") return baseNext.apply(this, arguments);
    showNext(fromRace);
  };

  /* results popup: relabel the button and show the quest result (re-added if the player comes back to it) */
  const baseShow2 = Race.game.showResults;
  Race.game.showResults = function (final) {
    const o = baseShow2.apply(this, arguments);
    if (Race.mode === "solo") {
      const failed = final && P.on && Race.state.done && F._rep === Race.state.t0 && F._ok === false;
      const b = el("again");
      if (b) b.textContent = failed ? "Try again" : "What next?";
      if (b && failed) {
        b.onclick = go;                                              // same quest, fresh text
        const h = (b.parentElement || document).querySelector("h2");
        if (h) h.textContent = "Failed";
      }
      const t = el("rtable");
      if (final && P.on && Race.state.done && F._msg && F._rep === Race.state.t0 && t)
        t.insertAdjacentHTML("beforebegin", '<div class="fg-res">' + F._msg + "</div>");
    }
    return o;
  };

  /* ---------- controls ---------- */
  const rebuild = () => { if (!Race.state.running) Race.game.newRound(); };
  $("fgOn").onchange     = e => { P.on = e.target.checked; save(); refreshUI(); rebuild(); };
  $("fgLesson").onchange = e => { P.lesson = +e.target.value; save(); refreshUI(); rebuild(); };
  $("fgHide").onchange   = e => { P.hide = e.target.checked; save(); refreshUI(); };
  $("fgTips").onclick    = () => { const b = $("fgTipsBox"); b.hidden = !b.hidden; };
  $("fgBoard").onclick   = () => { if (!Race.state.running) showBoard(() => Race.ui.hideOverlay()); };

  /* break reminder: counts only time spent racing in practice mode */
  let activeSec = 0;
  $("fgBreakOk").onclick = () => { activeSec = 0; $("fgBreak").hidden = true; };
  setInterval(() => {
    if (Race.state.running && Race.mode === "solo" && ++activeSec >= 20 * 60) $("fgBreak").hidden = false;
  }, 1000);

  /* only show in practice mode; lock lesson controls while a race is running */
  function sync() {
    const solo = Race.mode === "solo";
    panel.style.display = solo ? "" : "none";
    document.body.style.paddingBottom = solo ? panel.offsetHeight + 12 + "px" : "";
    const lock = !!Race.state.running;
    $("fgOn").disabled = $("fgLesson").disabled = $("fgBoard").disabled = lock;
  }
  const baseMode = Race.ui.applyMode;
  Race.ui.applyMode = function () {
    const prev = Race.mode, o = baseMode.apply(this, arguments);
    if (Race.mode === "solo" && prev !== "solo") F.picked = false;      // entering practice: ask again
    sync();
    return o;
  };
  setInterval(sync, 700);

  refreshUI();
  sync();
  if (F.active() && !Race.state.running) Race.game.newRound();    // saved setting: start with a lesson
  return F;
})();