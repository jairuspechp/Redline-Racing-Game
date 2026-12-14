/* ranks-config.js: the ONE place that defines the ranking system.
   It is loaded by the browser (index.html, race.html, profile.html) AND by database/server.js,
   so the game and the server can never disagree about a rank.

   How ranks work
   - Rank is earned by winning tournaments (finishing 1st).
   - "wins" is the TOTAL number of tournament wins needed to be ALLOWED to attempt the rank.
     The gap grows with every rank (1, 2, 3, 4, 5, 6 more wins), so higher ranks take longer.
   - Having enough wins is not enough: you must also pass a CALIBRATION (a timed typing test)
     for the new rank. Only one rank can be gained per calibration.
   - Tournament bots take their speed from your CURRENT rank: min..max WPM. Bots are never slower
     than the rank minimum and never faster than the rank maximum.
   Edit the numbers below to rebalance; nothing else needs to change. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RankConfig = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const RANKS = [
    { name: "Rookie",   wins: 0,  min: 20,  max: 30,  color: "#9aa3b2" },
    { name: "Rider",    wins: 1,  min: 30,  max: 40,  color: "#4aa3ff" },
    { name: "Racer",    wins: 3,  min: 40,  max: 52,  color: "#3ddbd0" },
    { name: "Veteran",  wins: 6,  min: 52,  max: 65,  color: "#5fd39a" },
    { name: "Elite",    wins: 10, min: 65,  max: 80,  color: "#b57bff" },
    { name: "Champion", wins: 15, min: 80,  max: 100, color: "#ff9f1c" },
    { name: "Legend",   wins: 21, min: 100, max: 125, color: "#e5383b" }
  ];

  /* Calibration test: a timed passage. To enter a rank you must type at least that rank's
     minimum bot speed (so you can keep up with its slowest riders) at CAL_ACCURACY or better. */
  const CAL_SECONDS  = 60;
  const CAL_ACCURACY = 92;
  const calTarget = level => RANKS[Math.max(0, Math.min(RANKS.length - 1, level))].min;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* Everything the UI needs to know about one player, from their stored rank and win count. */
  function status(level, wins) {
    level = clamp(Math.floor(Number(level) || 0), 0, RANKS.length - 1);
    wins = Math.max(0, Math.floor(Number(wins) || 0));
    const cur = RANKS[level], nxt = RANKS[level + 1] || null;
    const s = {
      level, wins,
      name: cur.name, color: cur.color, min: cur.min, max: cur.max,
      maxed: !nxt, next: null, winsToNext: 0, calibrationReady: false
    };
    if (nxt) {
      s.next = { level: level + 1, name: nxt.name, winsNeeded: nxt.wins,
                 calWpm: calTarget(level + 1), calAcc: CAL_ACCURACY, calSeconds: CAL_SECONDS };
      s.winsToNext = Math.max(0, nxt.wins - wins);
      s.calibrationReady = wins >= nxt.wins;
    }
    return s;
  }

  /* Typing error rate for a bot of a given speed: slower typists make more mistakes. */
  const errFor = wpm => clamp(0.10 * Math.exp(-(wpm - 20) / 60), 0.015, 0.10);

  /* A bot loses time fixing its mistakes, so on its own it would type slower than its target.
     This factor (>1) speeds up its keystrokes so the speed you actually SEE matches the target. */
  function boost(wpm, err) {
    const baseMs = 12000 / wpm;                 // ms per keystroke at the target speed
    return 1 + 0.8 * err * (2.81 + 475 / baseMs);    // measured: bots lose a little less time to typos than the raw estimate
  }

  return { RANKS, CAL_SECONDS, CAL_ACCURACY, calTarget, status, errFor, boost, clamp };
});
