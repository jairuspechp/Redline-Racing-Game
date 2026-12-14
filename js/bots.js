Race.rollBots = function () {
  if (Race.mode === "solo") { Race.BOTS = []; return; }
  const names = ["Rex", "Nova", "Blitz", "Echo", "Vega", "Jett", "Kai", "Zara", "Ollie", "Pixel"];
  const colors = ["#e5383b", "#4cc9f0", "#5fd39a", "#b388ff", "#f72585",
                  "#ffd166", "#06d6a0", "#a0c4ff", "#ff7b54", "#c0c0c0"];
  const count = 1 + Math.floor(Math.random() * 10);   // 1..10

  const pool = names.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  Race.BOTS = pool.slice(0, count).map((n, i) => ({ n, c: colors[i] }));
};

Race.bots = {
  PROFILES: ["steady", "fade", "surge", "wave", "streaky"],

  /* One {wpm, err} per bot, spread across the range around the chosen level. */
  speeds(count) {
    const L = Race.LEVELS, lvl = Race.state.lvl;
    const lo = L[Math.max(0, lvl - 1)];
    const hi = L[Math.min(L.length - 1, lvl + 1)];

    const out = [];
    for (let i = 0; i < count; i++) {
      const t0 = count === 1 ? 0.5 : i / (count - 1);
      const jitter = (Math.random() - 0.5) / (count * 2);
      const t = Math.max(0, Math.min(1, t0 + jitter));
      out.push({
        wpm: lo.wpm + (hi.wpm - lo.wpm) * t,
        err: lo.err + (hi.err - lo.err) * t
      });
    }
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  },

  best: (() => {
    try { return JSON.parse(localStorage.getItem("race.botBest")) || {}; }
    catch (e) { return {}; }
  })(),

  spawn() {
    const sp = Race.bots.speeds(Race.BOTS.length);
    const P = Race.bots.PROFILES;
    return Race.BOTS.map((b, i) => {
      const o = {
        i: i + 1,
        name: b.n,
        target: sp[i].wpm,                       // used to label the bot's level
        base: 12 / sp[i].wpm * 1000 / (sp[i].boost || 1),   // ms per keystroke at target speed (boost: makes up time lost fixing typos)
        floor: sp[i].floor || 0,                 // rank bots: never type slower than this many WPM
        ceil: sp[i].ceil || 0,                   // rank bots: never type faster than this many WPM
        rankName: sp[i].rankName || "",          // rank bots: shown instead of Easy/Medium/Hard/Insane
        err: sp[i].err * (0.85 + Math.random() * 0.3),
        pos: 0, wrong: 0, fixing: false, t: 0,
        keys: 0, errs: 0, ms: 0, fin: false,
        profile: P[Math.floor(Math.random() * P.length)],
        phase: Math.random(),                    // wave offset
        cycles: 1.5 + Math.random() * 2.5,       // wave count over the race
        mom: 1                                   // streaky momentum
      };
      o.t = setTimeout(() => Race.bots.step(o), 600 + Math.random() * 500);
      return o;
    });
  },

  /* Speed multiplier (>1 = faster) for this bot right now. Averages ~1 over a race. */
  paceMult(b) {
    const s = Race.state;
    const p = s.text.length ? b.pos / s.text.length : 0;
    switch (b.profile) {
      case "fade":  return 1.3 - 0.6 * p;        // starts fast, slows down
      case "surge": return 0.7 + 0.6 * p;        // starts slow, speeds up
      case "wave":  return 1 + 0.3 * Math.sin((p * b.cycles + b.phase) * 2 * Math.PI);
      case "streaky":
        b.mom = Math.max(0.65, Math.min(1.35, b.mom + (Math.random() - 0.5) * 0.12));
        return b.mom;
      default:      return 1 + (Math.random() - 0.5) * 0.1;   // steady
    }
  },

  step(b) {
    const s = Race.state;
    if (!s.running) return;
    const pm = Race.bots.paceMult(b);
    let d = b.base * (0.55 + Math.random() * 0.9) / pm;

    /* Rank band (tournament bots only). A bot's final WPM must land between floor (the rank minimum)
       and ceil (the rank maximum), whatever its profile, typos or luck:
       - floor: work out the latest time the bot can finish and still average above the floor; if it is
         behind that schedule, type faster until it is back on it.
       - ceil: never be further along than the maximum speed allows at this moment. */
    let careful = false;                                             // true = no NEW typos this keystroke
    if (b.floor || b.ceil) {
      const len = s.text.length, el = performance.now() - s.t0;
      if (b.ceil) {                                                  // too fast for the rank maximum: wait, then try again
        const earliest = (b.pos + 1) / 5 / b.ceil * 60000;
        if (el < earliest) { b.t = setTimeout(() => Race.bots.step(b), earliest - el + 2); return; }
      }
      if (b.floor && el > 2500 && b.pos < len) {
        const rate = b.floor * 1.06 * 5 / 60000;                      // characters per ms that the floor requires
        const endBy = Math.min(len / rate, s.timeLimit || Infinity);  // the bot's race is over by then (finished or out of time)
        const goal = Math.min(len, endBy * rate) - b.pos;             // characters still to type to be above the floor at that point
        const need = goal > 0 ? (endBy - el) / goal : Infinity;       // ms per character
        const mean = b.base / pm;                                     // average delay at the current pace (not this keystroke's random one)
        const nat = mean * (1 + b.err * 2.81) + b.err * 475;          // what a character costs at that pace, typos included
        if (need < nat * 1.15) careful = true;                        // thin on time: a typo now could drop it under the floor
        if (need < nat) d *= Math.max(0.3, need / nat);
      }
    }

    if (b.wrong > 0) {
      if (!b.fixing && b.wrong < 3 && Math.random() < .45) {
        b.wrong++; b.keys++; b.errs++;
      } else {
        if (!b.fixing) { b.fixing = true; d += 250 + Math.random() * 450; }
        b.wrong--; d *= .7;
        if (!b.wrong) b.fixing = false;
      }
    } else if (!careful && Math.random() < b.err) {
      b.wrong = 1; b.keys++; b.errs++;
    } else {
      b.pos++; b.keys++;
      Race.ui.setProgress(b.i, b.pos / s.text.length);
      if (b.pos >= s.text.length) {
        s.finished.push(Race.BOTS[b.i - 1].n);
        Race.ui.setTypo(b.i, false);
        b.ms = performance.now() - s.t0;
        Race.bots.finalize(b);
        return;
      }
    }

    Race.ui.setTypo(b.i, b.wrong > 0);
    b.t = setTimeout(() => Race.bots.step(b), d);
  },

  finalize(b, now = performance.now()) {
    if (b.fin) return;
    const s = Race.state, L = Race.LEVELS;
    b.fin = true;
    b.ms = Math.max(b.ms || Math.min(now - s.t0, s.timeLimit), 1);
    b.wpm = Race.wpm(b.pos, b.errs, b.ms);
    b.acc = b.keys ? Math.round((b.keys - b.errs) / b.keys * 100) : 100;

    let li = 0;                                   // level closest to this bot's speed
    L.forEach((l, k) => { if (Math.abs(l.wpm - b.target) < Math.abs(L[li].wpm - b.target)) li = k; });
    b.lvl = b.rankName || L[li].n;

    const best = Race.bots.best;
    best[b.name] = Math.max(best[b.name] || 0, b.wpm);
    b.best = best[b.name];
    try { localStorage.setItem("race.botBest", JSON.stringify(best)); } catch (e) {}
  },

  stopAll() {
    const now = performance.now();
    Race.state.bots.forEach(b => { clearTimeout(b.t); Race.bots.finalize(b, now); });
  }
};  