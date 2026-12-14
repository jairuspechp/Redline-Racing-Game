/* auth.js: who is playing. Mode is "account" (logged in) or "guest" (nothing sent to the database). */
window.Auth = (function () {
  const API = "http://localhost:3000/api";
  const A = {};
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const del = k => { try { localStorage.removeItem(k); } catch (e) {} };


  A.mode      = () => get("race.authMode");                    // "account" | "guest" | null
  A.name      = () => get("race.playerName") || "Guest";
  A.token     = () => get("race.token");
  A.isAccount = () => A.mode() === "account" && !!A.token();

    /* Everything this game keeps in the browser (records, queue, name...) */
  const wipeLocal = () => {
    try { Object.keys(localStorage).filter(k => k.startsWith("race.")).forEach(k => localStorage.removeItem(k)); }
    catch (e) {}
  };
  const tellLogout = t => {
    try { fetch(API + "/logout", { method: "POST", headers: { Authorization: "Bearer " + t }, keepalive: true }).catch(() => {}); }
    catch (e) {}
  };

  async function call(path, body) {
    let r;
    try {
      r = await fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify(body) });
    } catch (e) { throw new Error("Can't reach the server. Is it running?"); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "Something went wrong (" + r.status + ")");
    return data;
  }
  function start(d) {
    set("race.authMode", "account"); set("race.token", d.token); set("race.playerName", d.username);
    /* keep the player's rank so the game knows which bots to race before it asks the server */
    if (d.rank) set("race.rank", JSON.stringify({ user: d.username, status: { level: d.rank.level, wins: d.rank.wins } }));
  }

  A.register = async (u, p) => start(await call("/register", { username: u, password: p }));
  A.login    = async (u, p) => start(await call("/login",    { username: u, password: p }));
   A.guest = nick => {
    const old = A.token();
    wipeLocal();
    if (old) tellLogout(old);
    const n = String(nick || "").trim().replace(/[^\w ]/g, "").slice(0, 20);
    set("race.authMode", "guest");
    set("race.playerName", n || "Guest" + (1000 + Math.floor(Math.random() * 9000)));
  };

  let pendingGuest = null;
  A.guestToken = async () => {
    if (A.mode() !== "guest") return null;
    if (A.token()) return A.token();
    pendingGuest = pendingGuest || call("/guest", { nickname: A.name() })
      .then(d => { set("race.token", d.token); return d.token; })
      .finally(() => { pendingGuest = null; });
    return pendingGuest;
  };
  A.dropToken = () => del("race.token");

  /* Clears the session in this browser first, then tells the server in the background. */
  A.logout = () => {
    const t = A.token(), wasGuest = A.mode() === "guest";
    if (wasGuest) wipeLocal();                       // guest leaves: progress is lost
    else ["race.authMode", "race.token", "race.playerName", "race.rank"].forEach(del);
    if (t) tellLogout(t);                            // server deletes a guest's data
    location.href = "index.html";
  };
  /* Game page: sends you to the login page if you haven't chosen yet. */
  A.require = () => {
    if (A.mode()) return true;
    location.replace("login.html?next=" + encodeURIComponent(location.pathname.split("/").pop() + location.search));
    return false;
  };

  /* Account sessions: if the server says the token expired, sign out. Offline is fine. */
  A.verify = async (redirect) => {
    if (A.mode() !== "account") return;
    try {
      const r = await fetch(API + "/me", { headers: { Authorization: "Bearer " + A.token() } });
      if (r.status === 401) {
        del("race.authMode"); del("race.token");
        if (redirect) A.require(); else location.reload();
      }
    } catch (e) { /* server off: keep playing */ }
  };

  return A;
})();