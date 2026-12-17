/* 21 Cam: streaks.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Streaks and "First to 21".
   A streak day = a post or a Daily (7+ frames) on that date where you are. The database keeps the count
   (security-definer triggers): nothing here can change a streak or a badge, it only reads them.
   - your timezone is sent once a session (cam_set_tz; the database allows a change every 12 hours)
   - profile: a film-roll icon with the number; camera: "Day 12. Keep it going"
   - milestones (7, 21, 50, 100) and the win arrive as notifications; this file shows the celebration
   - First to 21: the race page (#race), the gold badge, the one-time announcement and winner pop-up
   =================================================================== */
const STK = { mine: null, at: 0, f21: null, f21at: 0, tz: null, started: false };
const STK_MILES = [7, 21, 50, 100];
const F21_KEY = "race21";

function filmIcon(){
  return icon('<rect x="5" y="3.5" width="14" height="17" rx="1"/><path d="M8 3.5v17M16 3.5v17M5 7.5h3M5 11.5h3M5 15.5h3M16 7.5h3M16 11.5h3M16 15.5h3"/>');
}
const longDay = iso => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/* ---------- reading ---------- */
async function streakOf(uid){
  const { data, error } = await sb.rpc("cam_streak_of", { p_user: uid });
  if (error) return null;
  return (data && data[0]) || { current: 0, longest: 0, posted_today: false, challenge_current: 0 };
}
async function myStreak(fresh){
  if (!me) return null;
  if (!fresh && STK.mine && Date.now() - STK.at < 60000) return STK.mine;
  const s = await streakOf(me.id); if (s){ STK.mine = s; STK.at = Date.now(); }
  return STK.mine;
}
async function first21(fresh){
  if (!fresh && STK.f21 && Date.now() - STK.f21at < 120000) return STK.f21;
  const { data, error } = await sb.rpc("cam_first21_info");
  if (!error){ STK.f21 = (data && data[0]) || {}; STK.f21.retired = !!(STK.f21.winner_id && !STK.f21.winner_username); STK.f21at = Date.now(); f21Paint(); }
  return STK.f21 || {};
}
const raceOn = f => !!(f && f.starts_at && new Date(f.starts_at) <= new Date());

/* ---------- the gold badge: beside the early-member badge, never instead of it ---------- */
function isF21(u){ const f = STK.f21; return !!(u && f && f.winner_id && (u.id === f.winner_id || u.username === f.winner_username)); }
function f21Badge(u, opts){
  if (!isF21(u) || (opts && opts.size === "lg")) return null;   // the big profile name has no room: there it sits on the streak row below
  const say = "First to 21: first to a 21-day streak on 21 Cam";
  let b;
  if (opts && opts.inBtn){ b = el("span", "f21b", "First to 21"); b.setAttribute("role", "img"); b.setAttribute("aria-label", say); }
  else { b = el("button", "f21b", "First to 21"); b.type = "button"; b.setAttribute("aria-label", say); }
  if (opts && opts.size) b.classList.add(opts.size);
  b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); f21Sheet(); });
  return b;
}
function f21Sheet(){
  const f = STK.f21 || {};
  sheet("First to 21", card => {
    const b = el("div", "f21-big"); b.append(el("span", "f21b lg", "First to 21")); card.appendChild(b);
    card.appendChild(el("p", "", "First to a 21-day streak on 21 Cam" + (f.won_at ? " · won " + longDay(f.won_at) : "") + "."));
    card.appendChild(el("p", "f21-who", "@" + (f.winner_username || "")));
    card.appendChild(btn("btn", "See the race", () => { document.querySelectorAll("#sheetRoot .sheet").forEach(s => s.remove()); go("race"); }));
  });
}
/* names drawn before the winner was known get the badge now */
function f21Paint(){
  const f = STK.f21; if (!f || !f.winner_username) return;
  document.querySelectorAll(".uname").forEach(w => {
    if (w.querySelector(".f21b")) return;
    const t = w.querySelector(".un-t"); if (!t || t.textContent !== "@" + f.winner_username) return;
    const b = f21Badge({ username: f.winner_username }, { inBtn: !!w.closest("button") }); if (b) w.appendChild(b);
  });
}

/* ---------- profile: the film roll and the number ---------- */
function streakChip(prof){
  const row = el("span", "stk-row"), b = btn("stk-chip", "", () => streakSheet(prof, b._s)); b.hidden = true; row.appendChild(b);
  first21().then(() => { const g = f21Badge(prof, {}); if (g && document.contains(row)) row.appendChild(g); });
  streakOf(prof.id).then(s => {
    if (!s || !document.contains(b)) return;
    const mine = me && me.id === prof.id;
    if (!s.current && !mine) return;
    b._s = s; b.replaceChildren(filmIcon(), el("b", "", String(s.current)));
    b.setAttribute("aria-label", s.current ? s.current + "-day streak" + (s.longest > s.current ? ", longest " + s.longest : "") : "No streak right now");
    b.hidden = false;
  });
  return row;
}
function streakSheet(prof, s){
  s = s || { current: 0, longest: 0, posted_today: false };
  const mine = me && me.id === prof.id;
  sheet(mine ? "Your streak" : "@" + prof.username + "'s streak", card => {
    const big = el("div", "stk-big"); big.append(filmIcon(), el("b", "", String(s.current)), el("span", "", s.current === 1 ? "day" : "days")); card.appendChild(big);
    const lines = [];
    if (s.longest) lines.push("Longest: " + s.longest + (s.longest === 1 ? " day" : " days") + ".");
    if (mine) lines.push(s.posted_today ? "You've posted today. Keep it going tomorrow." : s.current ? "Post a loop or a Daily today to keep it going." : "Post a loop or a Daily every day to build a streak.");
    lines.push("A day counts when you post a loop or a Daily, midnight to midnight where you are.");
    lines.forEach(t => card.appendChild(el("p", "", t)));
    card.appendChild(btn("btn", "First to 21", () => { document.querySelectorAll("#sheetRoot .sheet").forEach(x => x.remove()); go("race"); }, "First to 21: the race to a 21-day streak"));
  });
}

/* ---------- camera: "Day 12. Keep it going" ---------- */
function camStreakLine(){
  let line = $("camStreak");
  if (!line){
    const top = document.querySelector("#cam .s-top"); if (!top) return;
    line = el("p", "cam-stk"); line.id = "camStreak"; line.hidden = true; line.setAttribute("aria-live", "polite");
    top.parentNode.insertBefore(line, top.nextSibling);
  }
  line.hidden = true;
  if (!me || AVCAM) return;
  myStreak(true).then(s => {
    if (!s || !s.current || $("cam").hidden) return;
    line.replaceChildren(filmIcon(), document.createTextNode(s.posted_today ? "Day " + s.current + ". Keep it going" : "Day " + (s.current + 1) + " if you post today"));
    line.hidden = false;
  });
}

/* ---------- celebrations: a milestone, and winning ---------- */
function stkCelebrate(n, opts){
  opts = opts || {};
  const k = "cam-stk-cel-" + (opts.win ? "win" : n) + "-" + new Date().toDateString();
  try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch (_){}
  document.querySelectorAll(".stk-cel").forEach(x => x.remove());
  const wrap = el("div", "stk-cel" + (calmMotion() ? " calm" : "")); wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true");
  const box = el("div", "stk-cel-in"); wrap.appendChild(box);
  const strip = el("div", "stk-strip"); strip.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 7; i++) strip.appendChild(el("span", "", ""));
  const h = el("h2", "", opts.win ? "You're the first to 21" : n + " days"); h.id = "stkCelH"; wrap.setAttribute("aria-labelledby", "stkCelH");
  box.append(strip, el("b", "stk-num", opts.win ? "21" : String(n)), h,
    el("p", "", opts.win ? "First to a 21-day streak on 21 Cam. The gold badge is yours, forever." : n === 21 ? "21 days in a row. Keep it going." : "A " + n + "-day streak. Keep it going."));
  if (opts.win){ const b = el("div", "f21-big"); b.appendChild(el("span", "f21b lg", "First to 21")); box.appendChild(b); }
  const last = document.activeElement;
  const close = () => { wrap.remove(); document.removeEventListener("keydown", onKey, true); if (last && last.focus && document.contains(last)) last.focus(); };
  const onKey = e => { if (e.key === "Escape" || e.key === "Enter"){ e.preventDefault(); e.stopPropagation(); close(); } };
  const ok = btn("btn solid", opts.win ? "See the race" : "Nice", () => { close(); if (opts.win) go("race"); });
  box.appendChild(ok);
  $("sheetRoot").appendChild(wrap); document.addEventListener("keydown", onKey, true);
  ok.focus();
  return wrap;
}
/* a notification arrived over Realtime: celebrate it right away */
(function wrapActEvent(){
  if (typeof actEvent !== "function") return;
  const base = actEvent;
  actEvent = function(row){
    base(row);
    if (!row || !me || row.user_id !== me.id) return;
    if (row.type === "streak"){ STK.at = 0; stkCelebrate(row.n || 0); }
    if (row.type === "first21"){ STK.f21at = 0; first21(true).then(() => stkCelebrate(21, { win: true })); }
  };
})();
/* after posting: refresh the count; celebrate a milestone even without Realtime */
async function streakAfterPost(){
  if (!me) return;
  const before = STK.mine && STK.mine.posted_today ? STK.mine.current : -1;
  const s = await myStreak(true);
  if (s && s.posted_today && s.current !== before && STK_MILES.includes(s.current)) stkCelebrate(s.current);
}

/* ---------- one-time things: once per account (cam_seen), once per device for visitors ---------- */
async function seenKeys(){
  if (!me) return null;
  const { data, error } = await sb.from("cam_seen").select("key").limit(200);
  return error ? null : new Set((data || []).map(r => r.key));
}
function seenLocal(k){ try { return !!localStorage.getItem("21cam-seen-" + k); } catch (_){ return false; } }
function markSeen(k){
  try { localStorage.setItem("21cam-seen-" + k, "1"); } catch (_){}
  if (me) sb.from("cam_seen").upsert({ key: k }, { onConflict: "user_id,key", ignoreDuplicates: true }).then(() => {}, () => {});   // already there: nothing happens
}
async function hasSeen(k, keys){
  if (me) keys = keys || await seenKeys();
  if (seenLocal(k)){ if (me && keys && !keys.has(k)) markSeen(k); return true; }   // seen here before signing in: remember it for the account too
  return !!(me && keys && keys.has(k));
}
function sendTz(){
  if (!me || STK.tz === me.id) return; STK.tz = me.id;
  let tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (_){}
  if (tz) sb.rpc("cam_set_tz", { p_tz: tz }).then(() => {}, () => {});
}

/* "The race to 21 is on" */
function raceAnnounce(onDone){
  hit("cam_challenge_view", "announce");
  markSeen(F21_KEY);
  const s = sheet("The race to 21 is on", (card, close, onClose) => {
    card.classList.add("race-ann");
    const st = el("div", "stk-strip still"); st.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 7; i++) st.appendChild(el("span", "", ""));
    card.insertBefore(st, card.firstChild);
    card.appendChild(el("p", "", "Post every day. The first person to reach a 21-day streak gets a one-of-a-kind badge, forever."));
    const row = el("div", "race-ann-b");
    row.append(btn("btn", "See the leaderboard", () => { close(); go("race"); }), btn("btn solid", "Next", () => { close(); if (onDone) onDone(); }));
    card.appendChild(row);
  });
  return s;
}
/* "@name is the first to 21!" for everyone else; the celebration for the winner */
function winnerPop(f){
  if (f.retired) return;   // the winner deleted their account: the badge is retired
  if (me && me.id === f.winner_id){ stkCelebrate(21, { win: true }); return; }
  sheet("@" + f.winner_username + " is the first to 21!", card => {
    const who = el("div", "race-win");
    who.append(avatarEl({ id: f.winner_id, username: f.winner_username, avatar: f.winner_avatar, member_no: f.winner_member_no, name_style: f.winner_name_style }, 64),
      el("span", "f21b lg", "First to 21"));
    card.appendChild(who);
    card.appendChild(el("p", "", "First to a 21-day streak on 21 Cam" + (f.won_at ? " · won " + longDay(f.won_at) : "") + ". Streaks keep counting for everyone."));
    card.appendChild(btn("btn", "See @" + f.winner_username, () => { document.querySelectorAll("#sheetRoot .sheet").forEach(x => x.remove()); go("u/" + f.winner_username); }));
  });
}
/* run once after we know who you are: announcement first, then the winner (each once) */
async function stkStart(){
  if (STK.started) return; STK.started = true;
  sendTz();
  const f = await first21(true);
  if (!raceOn(f)) return;
  if (location.hash === "#camera" || location.hash.startsWith("#messages/")) return;   // never over the camera or a chat
  const keys = await seenKeys();
  const winKey = f.winner_id ? "f21w-" + String(f.winner_id).slice(0, 8) : null;
  const after = async () => { if (winKey && !(await hasSeen(winKey, keys))){ markSeen(winKey); winnerPop(f); } else if (typeof whatsNewMaybe === "function") whatsNewMaybe(keys); };
  if (!(await hasSeen(F21_KEY, keys))) raceAnnounce(() => { if (typeof whatsNewStart === "function") whatsNewStart(); else after(); });
  else after();
}
/* sign-in later in the session: run it again for the account */
(function wrapLoadMe(){
  if (typeof loadMe !== "function") return;
  const base = loadMe;
  loadMe = async function(){ const r = await base.apply(this, arguments); if (r){ STK.mine = null; sendTz(); } return r; };
})();

/* ---------- the race page: #race ---------- */
async function renderRace(){
  const main = clearMain();
  hit("cam_challenge_view", "page");
  const head = el("section", "race"); main.appendChild(head);
  const h = el("h1", "", "First to 21"); head.appendChild(h);
  const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); head.appendChild(ld);
  const [f, board, mine] = await Promise.all([first21(true), sb.rpc("cam_first21_board"), me ? myStreak(true) : Promise.resolve(null)]);
  if (current !== "race") return;
  ld.remove();
  if (f.retired) head.appendChild(el("p", "lede", "The First to 21 badge was won and has been retired. Nobody else can get it, but your streak still counts."));
  else if (f.winner_id){
    const w = el("div", "race-won");
    const u = { id: f.winner_id, username: f.winner_username, avatar: f.winner_avatar, member_no: f.winner_member_no, name_style: f.winner_name_style };
    const b = btn("race-won-b", "", () => go("u/" + u.username), "@" + u.username + " is the first to 21. Open their profile");
    b.append(avatarEl(u, 56), el("span", "race-won-t", ""));
    b.lastChild.append(nameEl("b", u, { inBtn: true }), el("span", "", "First to a 21-day streak" + (f.won_at ? " · won " + longDay(f.won_at) : "")));
    w.appendChild(b); head.appendChild(w);
  } else if (!raceOn(f)) head.appendChild(el("p", "lede", "The race hasn't started yet."));
  else head.appendChild(el("p", "lede", "Post every day. The first person to reach a 21-day streak gets a one-of-a-kind badge, forever."));

  // your place
  if (me && raceOn(f) && !f.winner_id){
    const you = (board.data || []).find(r => r.me);
    const p = el("div", "race-you");
    p.append(filmIcon(), el("span", "", you ? "You're on day " + you.days + " · #" + you.rank : mine && mine.posted_today ? "Your race days start counting from your next day in a row." : "Post a loop or a Daily today to start."));
    head.appendChild(p);
  } else if (!me && raceOn(f) && !f.winner_id){
    head.appendChild(btn("btn solid", "Join 21 Cam to race", () => authSheet("Sign up to join the race to 21.")));
  }

  // top 10
  const rows = (board.data || []).filter(r => r.rank <= 10);
  const sec = el("section", "race-top"); sec.setAttribute("aria-labelledby", "raceTopH");
  const th = el("h2", "sec-h", f.winner_id ? "Longest streaks right now" : "Top 10"); th.id = "raceTopH"; sec.appendChild(th);
  if (!rows.length) sec.appendChild(el("p", "loading", raceOn(f) ? "No one yet. Post today to be first." : "The leaderboard opens when the race starts."));
  else {
    const ol = el("ol", "race-list");
    rows.forEach(r => {
      const li = el("li", r.me ? "me" : "");
      const u = { id: r.user_id, username: r.username, avatar: r.avatar, member_no: r.member_no, name_style: r.name_style };
      const b = btn("race-row", "", () => go("u/" + u.username), "#" + r.rank + ", @" + u.username + ", day " + r.days + (r.me ? ", you" : ""));
      b.append(el("span", "race-rk", String(r.rank)), avatarEl(u, 36), nameEl("span", u, { inBtn: true }), el("span", "race-d", "Day " + r.days));
      li.appendChild(b); ol.appendChild(li);
    });
    sec.appendChild(ol);
  }
  main.appendChild(sec);

  // rules
  const ru = el("section", "race-rules"); ru.setAttribute("aria-labelledby", "raceRulesH");
  const rh = el("h2", "sec-h", "How it works"); rh.id = "raceRulesH"; ru.appendChild(rh);
  const ul = el("ul", "");
  [ "Post a loop or a Daily every day. Days run midnight to midnight where you are.",
    raceOn(f) ? "Only days from " + longDay(f.starts_at) + " count toward the race." : "Only days after the race starts count.",
    "The first person to reach 21 days in a row wins a gold First to 21 badge, forever. It sits beside your early-member badge.",
    "If two people get there on the same day, the one who posted first wins.",
    "Posts taken down for breaking the community rules don't count.",
    "@21galleries can't win."
  ].forEach(t => ul.appendChild(el("li", "", t)));
  ru.appendChild(ul); main.appendChild(ru);
}

/* the race on Explore */
function raceBanner(){
  const box = el("div", "race-ban"); box.hidden = true;
  first21().then(f => {
    if (!raceOn(f) || !document.contains(box)) return;
    const t = btn("race-ban-t", "", () => go("race"), f.retired ? "First to 21: the badge is retired. See the streaks" : f.winner_id ? "First to 21: @" + f.winner_username + " won. See the race" : "First to 21: the race to a 21-day streak. See the leaderboard");
    t.append(filmIcon(), el("span", "race-ban-n", "First to 21"), el("span", "race-ban-e", f.retired ? "Badge retired" : f.winner_id ? "@" + f.winner_username + " won" : "See the leaderboard"));
    box.appendChild(t); box.hidden = false;
  });
  return box;
}

/* the camera opens: show the day */
(function camWatch(){
  const c = $("cam"); if (!c) return;
  new MutationObserver(() => { if (!c.hidden) camStreakLine(); }).observe(c, { attributes: true, attributeFilter: ["hidden"] });
})();
first21().catch(() => {});
