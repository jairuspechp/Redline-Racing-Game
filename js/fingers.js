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

  /* ---------- star goals ----------
     1 star  = pass the quest (95% accuracy, plus the WPM goal on speed quests)
     2 stars = 97% accuracy + a WPM target + a finish-time target
     3 stars = 99% accuracy + a higher WPM target + a faster finish-time target
     A star needs every number in its row, and the lower stars first.
     Time targets are for the whole passage and scale with the passage length. */
  function tiers(i) {
    const l = LESSONS[i];
    let w2, w3;
    if (l.goal)                { w2 = Math.round(l.goal * 1.15); w3 = Math.round(l.goal * 1.3); }
    else if (l.kind === "caps")  { w2 = 25; w3 = 35; }
    else if (l.kind === "nums")  { w2 = 20; w3 = 30; }
    else if (l.kind === "words") { w2 = 30; w3 = 40; }
    else                         { w2 = 12 + 2 * i; w3 = 20 + 3 * i; }      // letter drills get harder with each quest
    const sec = w => Math.ceil(l.len / 5 / w * 60);
    return [
      { acc: PASS_ACC, wpm: l.goal || 0, sec: 0 },
      { acc: 97,       wpm: w2,          sec: sec(w2) },
      { acc: 99,       wpm: w3,          sec: sec(w3) }
    ];
  }
  function starsFor(i, acc, wpm, ms, chars) {
    const l = LESSONS[i]; let n = 0;
    tiers(i).forEach((c, k) => {
      const okTime = !c.sec || ms <= c.sec * 1000 * (chars / l.len);
      if (n === k && acc >= c.acc && wpm >= c.wpm && okTime) n = k + 1;
    });
    return n;
  }
  function starTable(i) {
    return tiers(i).map((c, k) => stars(k + 1) + " " + c.acc + "% accuracy" + (c.wpm ? ", " + c.wpm + " WPM" : "") +
      (c.sec ? ", finish within " + c.sec + " s" : "")).join("<br>") +
      "<br><small>Match every number in a row to earn that star. Stars stack, so you need each lower star first.</small>";
  }
  function starHint(i, me, ms, chars, earned) {              // after a run: what is still missing for the next star
    if (earned >= 3) return "Perfect run: all 3 stars!";
    const c = tiers(i)[earned], allowed = c.sec * 1000 * (chars / LESSONS[i].len);
    const row = (ok, txt) => (ok ? "✓ " : "✗ ") + txt;
    return "You earned " + stars(earned) + ". For " + stars(earned + 1) + ": " + [
      row(me.acc >= c.acc, c.acc + "% accuracy (you: " + me.acc + "%)"),
      row(me.wpm >= c.wpm, c.wpm + " WPM (you: " + me.wpm + ")"),
      row(ms <= allowed, "finish within " + Math.round(allowed / 1000) + " s (you: " + Math.round(ms / 1000) + " s)")
    ].join(", ") + ".";
  }
  /* ---------- end star goals ---------- */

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

  F.timeLimit = () => {
  const l = LESSONS[P.lesson];
  return l ? Math.ceil(l.len / 5 / 10 * 60) * 1000 : 0;   // example: allow time for a 10 WPM minimum
};

  /* ---------- panel ---------- */
  const css = document.createElement("style");
  css.textContent = `
  #fgPanel{position:relative;box-sizing:border-box;width:100%;max-width:880px;margin:10px auto 0;z-index:5;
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
  #fgChips{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0 4px}
  .chip{padding:2px 8px;border-radius:999px;color:#111;font-weight:600;opacity:.45}
  .chip.next{opacity:1;box-shadow:0 0 0 2px #fff}
  #fgHint{height:1.5em;line-height:1.5em;margin:2px 0 6px;font-weight:600;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  #fgKb{text-align:center}
  #fgPanel.hide-kb #fgKb{display:none}
  .fkrow{display:flex;justify-content:center;white-space:nowrap}
  .fk{display:inline-flex;align-items:center;justify-content:center;min-width:2em;height:2em;margin:1px;border-radius:6px;
    color:#111;font-weight:700;opacity:.5;text-transform:uppercase;transition:transform .08s}
  .fk[data-k=f],.fk[data-k=j]{border-bottom:4px solid rgba(0,0,0,.65)}
  .fk.wide{min-width:5em}.fk.space{min-width:18em}
  .fk.next{opacity:1;outline:3px solid #fff;transform:scale(1.12)}
  .f-lp{background:#ef476f}.f-lr{background:#f78c6b}.f-lm{background:#ffd166}.f-li{background:#06d6a0}
  .f-th{background:#adb5bd}.f-ri{background:#4cc9f0}.f-rm{background:#a78bfa}.f-rr{background:#f78fb3}.f-rp{background:#ff9f1c}
  #fgBreak{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:20;width:min(560px,92vw);margin:0;padding:8px 12px;border-radius:8px;
    background:rgba(70,56,20,.97);border:1px solid rgba(255,255,255,.15);line-height:1.45;color:#e6e6ee;font:13px/1.45 system-ui,sans-serif}
  .fg-tips{display:grid;grid-template-columns:1fr 1fr;gap:0 28px;text-align:left;width:min(800px,92vw);line-height:1.4;font-size:.92rem;margin:8px 0 14px}
  .fg-tips ul{margin:4px 0 8px 18px;padding:0}
  .fg-res{margin:10px 0;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.08);font-size:.9rem;line-height:1.4;text-align:left}
  .qw{width:min(780px,92vw)}
  .qb{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:left;margin-bottom:10px}
  .qbtn{display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:3px;width:100%;margin:0;padding:7px 10px;
    border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.07);color:inherit;font:inherit;
    cursor:pointer;text-align:left}
  .qbtn:hover:not([disabled]){background:rgba(255,255,255,.16)}
  .qbtn.cur{border-color:#06d6a0}
  .qbtn[disabled]{opacity:.45;cursor:not-allowed}
  .nxgrid{display:grid;grid-template-columns:repeat(var(--cols,2),1fr);gap:10px;margin:6px 0 4px}
  .nxtile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:84px;padding:10px 8px;
    border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.07);color:inherit;font:inherit;
    cursor:pointer;text-align:center}
  .nxtile:hover:not([disabled]){background:rgba(255,255,255,.16)}
  .nxtile.primary{background:#ff9f1c;color:#111;border-color:#ff9f1c}
  #ov .bfRow{display:flex;gap:10px;margin-top:10px}
  #ov #bfStart,#ov #bfBack{flex:1 1 0;display:block;box-sizing:border-box;width:auto;min-height:46px;margin:0;padding:10px 22px;border-radius:6px;font:inherit;font-size:1.05rem;font-weight:700;line-height:1.2;text-align:center}
  .nxtile small{opacity:.75;font-size:.75em;line-height:1.2}
  .nxtile[disabled]{opacity:.45;cursor:not-allowed}
  /* "Next set" heartbeat: pulses every 3 s while the next quest is open */
  @keyframes nxBeat{0%{transform:scale(1)}18%{transform:scale(1.1)}34%{transform:scale(1.02)}52%{transform:scale(1.07)}100%{transform:scale(1)}}
  .nxtile.beat{animation:nxBeat .75s ease-out;border-color:#06d6a0}
  /* "Repeat this set" loses its colour a step on every beat (--p: 1 = full colour, 0 = gone) */
  .nxtile.primary.fade{--p:1;
    background:color-mix(in srgb,#ff9f1c calc(var(--p)*100%),rgba(255,255,255,.07));
    color:color-mix(in srgb,#111 calc(var(--p)*100%),var(--ink,#e8ebf0));
    border-color:color-mix(in srgb,#ff9f1c calc(var(--p)*100%),rgba(255,255,255,.2));
    transition:background-color .6s,color .6s,border-color .6s}
  .nxtile.primary.fade:hover:not([disabled]){background:color-mix(in srgb,#ff9f1c calc(var(--p)*100%),rgba(255,255,255,.16))}
  @media (prefers-reduced-motion:reduce){.nxtile.beat{animation:none}}
  .pr{width:min(560px,86vw)}
  .pr-sub{color:var(--mute);margin-bottom:6px}
  .pr-line{color:var(--mute)}
  .pr-stars{margin:12px 0;padding:10px 12px;border-radius:10px;background:rgba(255,159,28,.08);border:1px solid rgba(255,159,28,.35)}
  .pr-big{font-size:2.4rem;line-height:1;letter-spacing:6px;color:var(--sun)}
  .pr-cap{color:var(--mute);font-size:.75rem;margin-top:4px;text-transform:uppercase;letter-spacing:2px}
  .pr-row{display:flex;justify-content:center;flex-wrap:wrap;gap:6px 22px;margin-top:8px;color:var(--mute);font-size:.88rem}
  .pr-row b{color:var(--ink)}
  .pr-next{margin:14px 0 4px;color:var(--mute);font-size:.75rem;text-transform:uppercase;letter-spacing:3px}
  .pr-db{color:var(--mute);font-size:.8rem;margin:4px 0}
  `;
  document.head.appendChild(css);

  const panel = document.createElement("div");
  panel.id = "fgPanel";
  panel.innerHTML = `
    <div class="fg-top">
      <label class="fg-sel"><input type="checkbox" id="fgHide"> Hide keyboard</label>
    </div>
    <div class="fg-body">
      <div id="fgChips"></div>
      <div id="fgHint">Start the round, then follow the highlighted key.</div>
      <div id="fgKb"></div>
    </div>`;
  /* in the page flow, right under the passage, so it can never cover the words */
  const textEl = document.getElementById("text");
  if (textEl && textEl.parentNode) textEl.parentNode.insertBefore(panel, textEl.nextSibling);
  else document.body.appendChild(panel);
  document.body.style.paddingBottom = "";
  document.body.insertAdjacentHTML("beforeend", `    <div id="fgBreak" hidden role="status">
      <b>Time for a short break.</b> You have practiced for about 20 minutes. Look at something far away for 20 seconds,
      shake out your hands, roll your shoulders and stretch your fingers.
      <button id="fgBreakOk" type="button">Done</button>
    </div>`);
  const $ = id => panel.querySelector("#" + id) || document.getElementById(id);

  CHIPS.forEach(c => { $("fgChips").insertAdjacentHTML("beforeend", `<span class="chip f-${c[0]}" data-f="${c[0]}">${c[1]}</span>`); });
  const pads = [0, 1.2, 2, 0, 0];
  ROWS.forEach((row, i) => {
    $("fgKb").insertAdjacentHTML("beforeend", `<div class="fkrow" style="padding-left:${pads[i]}em">` +
      row.map(k => `<div class="fk f-${k[1]}${k[0] === " " ? " space" : k[0].startsWith("shift") ? " wide" : ""}" data-k="${k[0]}">${k[2] || k[0]}</div>`).join("") + `</div>`);
  });

  function refreshUI() {
    $("fgHide").checked = P.hide;
    panel.classList.toggle("on", P.on);
    panel.classList.toggle("hide-kb", P.hide);
    paintQuestBar();
    paintTrainBtns();
  }

  /* The current quest, shown above the timer (#questBar lives in race.html) */
  /* Header buttons: highlight the training type in use */
  function paintTrainBtns() {
    const f = document.getElementById("btnFinger"), w = document.getElementById("btnWords");
    if (f) f.classList.toggle("on", P.on);
    if (w) w.classList.toggle("on", !P.on);
  }
  const questBar = document.getElementById("questBar");
  function paintQuestBar() {
    if (!questBar) return;
    const l = LESSONS[P.lesson] || LESSONS[0], st = P.stats[P.lesson] || {};
    const html = "<b>Quest " + (P.lesson + 1) + "/" + LESSONS.length + "</b> " + l.n + " &middot; Pass: " + PASS_ACC +
                 "% accuracy" + (l.goal ? " + " + l.goal + " WPM" : "") + '<span class="qstars">' + stars(st.stars) + "</span>";
    if (questBar._h !== html) { questBar.innerHTML = html; questBar._h = html; }
    questBar.classList.toggle("on", P.on && Race.mode === "solo");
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

  /* Practice: score the quest first, then game.js calls Race.game.practiceResults (the single popup) */
  const baseShow = Race.game.showResults;
  Race.game.showResults = function (final) {
    try { if (final && F.active() && F._rep !== Race.state.t0) { F._rep = Race.state.t0; report(); } }
    catch (e) { console.warn("Finger training report failed:", e); }
    return baseShow.apply(this, arguments);
  };

  function report() {
    const me = Race.game.racerInfo("You"), l = LESSONS[P.lesson];
    const run = Race.state, finished = run.done;                 // not finished = time ran out
    const ok = finished && me.acc >= PASS_ACC && (!l.goal || me.wpm >= l.goal);
    const earned = finished ? starsFor(P.lesson, me.acc, me.wpm, run.playerMs, run.text.length) : 0;
    const st = P.stats[P.lesson] = P.stats[P.lesson] || { tries: 0, wpm: 0, acc: 0, stars: 0 };
    st.tries++; st.wpm = Math.max(st.wpm, me.wpm); st.acc = Math.max(st.acc, me.acc);
    if (ok) {
      st.stars = Math.max(st.stars, earned);
      st.ms = st.ms ? Math.min(st.ms, run.playerMs) : run.playerMs;       // best finish time
    }
    F._ok = ok; F._earned = ok ? earned : 0;
    let msg;
    if (ok) {
      const last = P.lesson >= LESSONS.length - 1;
      if (!last) P.unlocked = Math.max(P.unlocked, P.lesson + 1);
      msg = last ? "You completed the whole course. Keep drilling for speed."
                 : "<b>Next set unlocked:</b> " + LESSONS[P.lesson + 1].n + ".";
    } else if (!finished) {
      const pct = run.text.length ? Math.round(run.pos / run.text.length * 100) : 0;
      msg = "<b>Time's up.</b> You reached " + pct + "% of the passage (" + me.acc + "% accuracy, " + me.wpm + " WPM). " +
            "Finish it within " + Math.round(run.timeLimit / 1000) + " s to pass. Repeat this set as many times as you like.";
    } else {
      msg = "<b>Not yet.</b> You need " + PASS_ACC + "% accuracy" + (l.goal ? " and " + l.goal + " WPM" : "") + " (you got " +
            me.acc + "%, " + me.wpm + " WPM). Repeat this set as many times as you like.";
    }
    if (ok) msg += "<br>" + starHint(P.lesson, me, run.playerMs, run.text.length, earned);
    const weak = Object.entries(errs).sort((a, b) => b[1] - a[1])[0];
    if (weak) msg += "<br>Most missed: " + FINGERS[weak[0]] + " (" + weak[1] + " miss" + (weak[1] > 1 ? "es" : "") + ").";
    if (me.acc < PASS_ACC) msg += "<br>Slow down a little. Accuracy first, speed follows.";
    else if (l.goal && me.wpm < l.goal) msg += "<br>Accuracy is good. Keep an even rhythm and push the pace a bit.";
    save(); refreshUI();
    F._msg = msg;
  }

  /* What db.js sends with each practice run so the database knows which quest it was */
  F.runMeta = function () {
    if (!F.active()) return { training: "words" };
    const me = Race.game.racerInfo("You"), l = LESSONS[P.lesson];
    const passed = me.acc >= PASS_ACC && (!l.goal || me.wpm >= l.goal);
    const run = Race.state;
    return { training: "finger", questNo: P.lesson + 1, questName: l.n, passed,
             stars: starsFor(P.lesson, me.acc, me.wpm, run.playerMs, run.text.length) };
  };

  /* Load quest progress saved in the database (new browser, new device) and merge it with the local copy */
  async function pull() {
    const t = (window.Auth && Auth.token) ? Auth.token() : null;
    if (!t) return;
    try {
      const r = await fetch("http://localhost:3000/api/finger-progress", { headers: { Authorization: "Bearer " + t } });
      if (!r.ok) return;
      (await r.json()).forEach(x => {
        const i = x.quest_no - 1;
        if (!LESSONS[i]) return;
        const s = P.stats[i] = P.stats[i] || { tries: 0, wpm: 0, acc: 0, stars: 0 };
        s.tries = Math.max(s.tries, x.tries); s.wpm = Math.max(s.wpm, x.best_wpm);
        s.acc = Math.max(s.acc, x.best_acc);  s.stars = Math.max(s.stars, x.stars);
        if (x.passed && i + 1 < LESSONS.length) P.unlocked = Math.max(P.unlocked, i + 1);
      });
      save(); refreshUI();
    } catch (e) { /* server off: local progress still works */ }
  }

  /* ---------- quest flow: pick training type, quest board, "What next?" ---------- */
  const stars = n => "★".repeat(n || 0) + "☆".repeat(3 - (n || 0));
  const el = id => document.getElementById(id);
  const go = () => Race.game.startMode("solo");            // fresh round with the current settings
  F.picked = true;                                          // the training type is chosen on the menu page (index.html), never inside the race page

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
       <div class="fg-res"><b>Star goals</b><br>${starTable(i)}</div>
       <div style="color:var(--mute);margin-bottom:10px">${st.tries
         ? `Your best: ${st.wpm} WPM, ${st.acc}% accuracy${st.ms ? ", best time " + (st.ms / 1000).toFixed(1) + " s" : ""} ${stars(st.stars)}`
         : "You have not tried this quest yet."}</div>
       <div class="bfRow"><button class="go" id="bfStart">Start quest</button><button class="ghost" id="bfBack">Back</button></div>`);
    el("bfStart").onclick = () => { P.on = true; P.lesson = i; save(); refreshUI(); F.picked = true; F.briefOk = true; go(); };
    el("bfBack").onclick = back;
    el("bfStart").focus();
  }

  /* 2) Quest board: any unlocked set, repeat as often as wanted */
  function showBoard(back, toMenu) {
    const rows = LESSONS.map((l, i) => {
      const st = P.stats[i] || {}, locked = i > P.unlocked;
      return `<button class="qbtn${i === P.lesson ? " cur" : ""}" data-q="${i}"${locked ? " disabled" : ""}>` +
        `<span><b>${i + 1}.</b> ${l.n}</span><small style="opacity:.7">Needs ${reqText(l)}</small>` +
        `<span>${locked ? "pass quest " + i : stars(st.stars) + (st.tries ? " · " + st.tries + "x" : " · new")}</span></button>`;
    }).join("");
    Race.ui.showOverlay(
      `<div class="qw"><h2>Finger training</h2>
       <div style="color:var(--mute);margin-bottom:8px">Pick a quest. Repeat it as often as you like and move on when you are ready.</div>
       <div class="qb" id="qb">${rows}</div>
       ${toMenu ? `<a class="menu backarrow" href="index.html" aria-label="Back to menu" data-tip="Back to menu"><svg viewBox="0 0 40 24" width="40" height="24" aria-hidden="true"><path d="M35 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></a>` : `<button type="button" class="menu backarrow" id="qbBack" aria-label="Back" data-tip="Back"><svg viewBox="0 0 40 24" width="40" height="24" aria-hidden="true"><path d="M35 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`}</div>`);
    el("qb").querySelectorAll("[data-q]").forEach(b => {
      b.onclick = () => showBrief(+b.dataset.q, () => showBoard(back));
    });
    if (!toMenu) el("qbBack").onclick = back;
  }

  /* 3) After a practice round: ONE popup = result + stars gathered + "What next?" */
  const totalStars = () => Object.keys(P.stats).reduce((n, k) => n + ((P.stats[k] && P.stats[k].stars) || 0), 0);

  /* The "What next?" tiles. fromRace = opened mid-race (adds a Cancel tile). */
  function nextTiles(fromRace) {
    const hasNext = P.lesson + 1 < LESSONS.length, nextOpen = hasNext && P.lesson + 1 <= P.unlocked;
    const tile = (id, title, sub, cls, disabled) =>
      `<button class="nxtile ${cls || ""}"${id ? ` id="${id}"` : ""}${disabled ? " disabled" : ""}><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</button>`;
    const tiles = [];
    if (P.on) {
      tiles.push(tile("nxRepeat", "Repeat this set", "Go for more stars", "primary"));
      tiles.push(nextOpen ? tile("nxNext", "Next set", LESSONS[P.lesson + 1].n)
                 : hasNext ? tile("", "Next set", "Pass this one to unlock", "", true) : "");
      tiles.push(tile("nxBoard", "Quest board", "Pick any unlocked set"));
      tiles.push(tile("nxWords", "Word training", "Switch to real words"));
    } else {
      tiles.push(tile("nxRepeat", "Practice again", "More word training", "primary"));
      tiles.push(tile("nxFinger", "Finger training", "Switch to quests"));
    }
    if (fromRace) tiles.push(tile("nxBack", "Cancel", ""));
    const shown = tiles.filter(Boolean), cols = shown.length === 3 ? 3 : shown.length <= 4 ? 2 : 3;
    return `<div class="nxgrid" style="--cols:${cols}">${shown.join("")}</div>`;
  }
  function bindTiles(fromRace, reopen) {
    const on = (id, fn) => { const b = el(id); if (b) b.onclick = fn; };
    on("nxRepeat", go);
    on("nxNext",   () => showBrief(P.lesson + 1, reopen));
    on("nxBoard",  () => showBoard(reopen));
    on("nxWords",  () => { P.on = false; save(); refreshUI(); go(); });
    on("nxFinger", () => { P.on = true; save(); refreshUI(); showBoard(reopen); });
    on("nxBack",   () => { Race.ui.hideOverlay(); Race.$("inp").focus(); });
    if (el("nxRepeat")) el("nxRepeat").focus();
    startNextBeat();
  }

  /* Heartbeat on "Next set" every 3 s; each beat drains one fifth of the colour from "Repeat this set" */
  const BEAT_MS = 3000, FADE_BEATS = 5;
  let beatTimer = null;
  function startNextBeat() {
    if (beatTimer) { clearInterval(beatTimer); clearTimeout(beatTimer); beatTimer = null; }
    const nx = el("nxNext"), rp = el("nxRepeat");
    if (!nx) return;
    if (rp && rp.classList.contains("primary")) rp.classList.add("fade");
    let beats = 0;
    const beat = () => {
      if (!document.body.contains(nx)) { clearInterval(beatTimer); beatTimer = null; return; }
      nx.classList.remove("beat"); void nx.offsetWidth; nx.classList.add("beat");
      if (rp && beats < FADE_BEATS) {
        beats++;
        rp.style.setProperty("--p", String(1 - beats / FADE_BEATS));
      }
    };
    // first beat shortly after the popup opens, then one every 3 s
    beatTimer = setTimeout(() => {
      if (!document.body.contains(nx)) { beatTimer = null; return; }
      beat();
      beatTimer = setInterval(beat, BEAT_MS);
    }, 600);
  }

  /* Mid-race menu (the "Start again practice" button while a run is on): just the choices, no result yet */
  function showNext(fromRace) {
    const l = LESSONS[P.lesson], st = P.stats[P.lesson] || {};
    Race.ui.showOverlay(
      `<h2>What next?</h2><div style="color:var(--mute);margin-bottom:12px">` +
      (P.on ? `Quest ${P.lesson + 1}: ${l.n} ${stars(st.stars)}` : "Word training") + `</div>` + nextTiles(fromRace));
    bindTiles(fromRace, () => showNext(fromRace));
  }

  /* End of a practice run (finger OR word training): result, stars and what to do next in one popup */
  function showPracticeResults() {
    const s = Race.state, me = Race.game.racerInfo("You");
    const fin = P.on && F._rep === s.t0;                 // this run was scored as a quest
    const l = LESSONS[P.lesson], st = P.stats[P.lesson] || {};
    const title = !s.done ? "Time's up!" : fin ? (F._ok ? "Quest complete!" : "Quest failed") : "Finished!";
    const sub = fin ? `Quest ${P.lesson + 1}: ${l.n}` : "Word training";
    const starBox = !fin ? "" :
      `<div class="pr-stars">
         <div class="pr-big">${stars(F._earned)}</div>
         <div class="pr-cap">Stars this run</div>
         <div class="pr-row"><span>Quest best <b>${stars(st.stars)}</b></span><span>All quests <b>${totalStars()}/${LESSONS.length * 3}</b></span></div>
       </div>`;
    const dbLine = s.done && Race.db ? `<div id="dbStatus" class="pr-db">${Race.db.practiceStatus || ""}</div>` : "";
    Race.ui.showOverlay(
      `<div class="pr">
         <h2>${title}</h2>
         <div class="pr-sub">${sub}</div>
         <div class="pr-line">${me.wpm} WPM, ${me.acc}% accuracy${s.done ? ", time " + Race.game.fmtTime(s.playerMs) : ""}</div>
         ${s.recRes && s.recRes.isBest ? '<div class="pb">New personal best!</div>' : ""}
         <div class="pr-line" style="font-size:.85rem;margin-top:4px">Best: ${Race.records.best()} WPM</div>
         ${starBox}
         ${fin && F._msg ? '<div class="fg-res">' + F._msg + "</div>" : ""}
         ${dbLine}
         <div class="pr-next">What next?</div>
         ${nextTiles(false)}
         <a class="menu backarrow" href="index.html" aria-label="Back to menu" data-tip="Back to menu"><svg viewBox="0 0 40 24" width="40" height="24" aria-hidden="true"><path d="M35 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
       </div>`);
    bindTiles(false, showPracticeResults);
  }
  Race.game.practiceResults = showPracticeResults;

  const baseStart = Race.game.start;
  Race.game.start = function () {
    if (Race.mode === "solo" && !Race.state.running) {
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

  /* ---------- controls ---------- */
  const rebuild = () => { if (!Race.state.running) Race.game.newRound(); };
  $("fgHide").onchange   = e => { P.hide = e.target.checked; save(); refreshUI(); };

  /* Header buttons (in race.html): Quest board and Posture & safety */
  const btnFinger = el("btnFinger"), btnWords = el("btnWords"), btnPosture = el("btnPosture");
  const TIPS_HTML = `<div><b>Setup and safety</b> (general ergonomic guidance, not medical advice)
      <ul>
        <li>Sit upright with your back supported and feet flat. Elbows near 90 degrees and close to your body.</li>
        <li>Screen about an arm's length away, top edge at or slightly below eye level.</li>
        <li>Keep wrists straight and floating. Do not rest them on the desk edge while typing, and do not bend them up or sideways.</li>
        <li>Fingers curved and relaxed. Rest the index fingers on F and J (the bumps), the others on A S D and K L ;, thumbs on the space bar.</li>
        <li>Each finger owns its own columns. After every key, return to the home row.</li>
        <li>Tap lightly. Hammering the keys and tensing your shoulders cause strain.</li>
        <li>Look at the screen, not the keys. Use "Hide keyboard" once the layout feels familiar.</li>
        <li>Break every 20 to 30 minutes. Stop and rest if you feel pain, tingling or numbness.</li>
      </ul></div><div><b>Getting faster</b>
      <ul>
        <li>Accuracy first. Speed comes by itself once the right finger moves without thinking.</li>
        <li>Keep an even rhythm. Slow and steady beats fast bursts followed by mistakes.</li>
        <li>Read a few characters ahead of the one you are typing.</li>
        <li>Short daily sessions (15 to 20 minutes) work better than one long session.</li>
        <li>Typical goals: 40 WPM is average, 60 to 75 WPM is a strong working speed.</li>
      </ul></div>`;
  function showPosture() {
    Race.ui.showOverlay(`<h2>Posture &amp; safety</h2><div class="fg-tips">${TIPS_HTML}</div><button class="go" id="tipClose">Close</button>`);
    el("tipClose").onclick = () => { Race.ui.hideOverlay(); };
    el("tipClose").focus();
  }
  /* Finger training: pick a quest. Word training: switch to real words (start with the Start button). */
  if (btnFinger)  btnFinger.onclick  = () => { if (!Race.state.running) showBoard(() => Race.ui.hideOverlay()); };
  if (btnWords)   btnWords.onclick   = () => { if (Race.state.running) return; P.on = false; save(); F.picked = true; refreshUI(); rebuild(); };
  if (btnPosture) btnPosture.onclick = () => { if (!Race.state.running) showPosture(); };

  /* break reminder: counts only time spent racing in practice mode */
  let activeSec = 0;
  $("fgBreakOk").onclick = () => { activeSec = 0; $("fgBreak").hidden = true; };
  setInterval(() => {
    if (Race.state.running && Race.mode === "solo" && ++activeSec >= 20 * 60) $("fgBreak").hidden = false;
  }, 1000);

  /* only show in practice mode; lock lesson controls while a race is running */
  let lastPad = -1;
  function sync() {
    const solo = Race.mode === "solo";
    panel.style.display = solo && P.on ? "" : "none";
    if (!Race.state.running) {                         // never resize anything while the player is typing
      const h = (solo && P.on ? panel.offsetHeight : 0) + (questBar ? questBar.offsetHeight : 0);
      if (Math.abs(h - lastPad) > 2) {
        lastPad = h;
        try { if (Race.state.text) Race.ui.fitText(); } catch (e) {}   // layout changed: refit the font so no text overflows
      }
    }
    const lock = !!Race.state.running;
    [btnFinger, btnWords, btnPosture].forEach(b => { if (b) b.disabled = lock; });
    paintQuestBar();
  }
  /* The passage box changes height when the keyboard panel is shown, hidden or resized: refit the font
     every time, so the passage never ends up with a scrollbar. */
  if (window.ResizeObserver && textEl) {
    let raf = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { try { if (Race.state.text) Race.ui.fitText(); } catch (e) {} });
    }).observe(textEl);
  }
  $("fgHide").addEventListener("change", () => requestAnimationFrame(() => { try { Race.ui.fitText(); } catch (e) {} }));

  const baseMode = Race.ui.applyMode;
  Race.ui.applyMode = function () {
    const prev = Race.mode, o = baseMode.apply(this, arguments);
    sync();
    return o;
  };
  setInterval(sync, 700);

  /* The menu page decides the training type: ?train=words or ?train=finger */
  const train = new URLSearchParams(location.search).get("train");
  if (Race.mode === "solo" && (train === "words" || train === "finger")) { P.on = train === "finger"; save(); }
  /* Auto-start only on arrival from the menu: drop ?train= so a reload or later run never starts by itself */
  if (train) { try { const u = new URL(location.href); u.searchParams.delete("train"); history.replaceState(null, "", u); } catch (e) {} }

  refreshUI();
  sync();
  pull();                                                          // restore quest progress from the database
  if (F.active() && !Race.state.running) Race.game.newRound();    // saved setting: start with a lesson
  if (Race.mode === "solo" && train === "words") Race.game.start();                 // word training starts at once
  else if (Race.mode === "solo" && train === "finger") showBoard(() => Race.ui.hideOverlay(), true);   // finger training: pick a quest (Back leads to the menu)
  return F;
})();