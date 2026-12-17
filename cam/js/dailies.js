/* 21 Cam: dailies.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Dailies: loops that last 24 hours, shown in a tray at the top of Following and as rings around avatars.
   The database decides who can see what (cam_dailies + cam_daily_* functions): 24 hours, then only the owner
   (in their archive); never across blocks or bans. Views, likes and counts are written only by its functions.
   =================================================================== */
const DAILY = { cam: false };   // the camera's "Daily" switch: the review screen then defaults to Dailies
const DL_COLS = "id, user_id, path, poster, clip, width, height, frames, fps, bounce, playback, timing, look, grade, adjust, layout, mode, border, created_at, expires_at";

/* ---------- rings: white = something you haven't seen, grey = all seen ---------- */
const DR = { state: new Map(), want: new Set(), tmr: 0, seen: new Set() };   // seen: Daily ids this page has shown (for visitors)
const DR_TTL = 90000;
function drQueue(uid){
  if (!uid) return;
  const s = DR.state.get(uid);
  if (s && Date.now() - s.at < DR_TTL) return;
  DR.want.add(uid); clearTimeout(DR.tmr); DR.tmr = setTimeout(drFetch, 120);
}
async function drFetch(){
  const ids = [...DR.want].slice(0, 300); ids.forEach(i => DR.want.delete(i));
  if (!ids.length) return;
  const { data, error } = await sb.rpc("cam_daily_rings", { p_ids: ids });
  if (error) return;
  const got = new Map((data || []).map(r => [r.user_id, r]));
  ids.forEach(id => { const r = got.get(id); drSet(id, !!r, !!(r && r.unseen)); });
  if (DR.want.size) drFetch();
}
function drSet(uid, has, unseen){ DR.state.set(uid, { has, unseen, at: Date.now() }); drPaint(uid); }
function drPaint(uid){
  const s = DR.state.get(uid), on = !!(s && s.has), un = on && s.unseen;
  document.querySelectorAll('.av[data-avuid="' + uid + '"]').forEach(a => {
    if (a.closest("[data-noring]")) return;
    a.classList.toggle("dr-on", on); a.classList.toggle("dr-un", un);
  });
  document.querySelectorAll('.dr-btn[data-druid="' + uid + '"]').forEach(b => b._dr && b._dr(on, un));
}
function drScan(node){
  if (!node || node.nodeType !== 1) return;
  const list = node.matches && node.matches(".av[data-avuid]") ? [node] : node.querySelectorAll ? node.querySelectorAll(".av[data-avuid]") : [];
  list.forEach(a => {
    if (a.closest("[data-noring]")) return;
    const uid = a.dataset.avuid, s = DR.state.get(uid);
    if (s){ a.classList.toggle("dr-on", s.has); a.classList.toggle("dr-un", s.has && s.unseen); }
    drQueue(uid);
  });
}
if ("MutationObserver" in window) new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(drScan))).observe(document.body, { childList: true, subtree: true });

/* Tap a ringed avatar: their Dailies. Press and hold (or tap the name beside it): their profile, as before. */
let drHeld = false, drLp = 0, drSkip = false;
document.addEventListener("pointerdown", e => {
  const a = e.target.closest && e.target.closest(".av.dr-on"); drHeld = false; clearTimeout(drLp);
  if (!a || a.closest(".dv, [data-noring]")) return;
  drLp = setTimeout(() => {
    drHeld = true;
    if (a.closest(".dtray")){ if (a.dataset.avname) go("u/" + a.dataset.avname); return; }
    const b = a.closest("button, a");
    if (b){ drSkip = true; b.click(); drSkip = false; }
    else if (a.dataset.avname) go("u/" + a.dataset.avname);
  }, 520);
}, true);
["pointerup", "pointercancel", "pointermove"].forEach(k => document.addEventListener(k, e => { if (k !== "pointermove" || Math.abs(e.movementX) + Math.abs(e.movementY) > 6) clearTimeout(drLp); }, true));
document.addEventListener("contextmenu", e => { if (e.target.closest && e.target.closest(".av.dr-on")) e.preventDefault(); }, true);
document.addEventListener("click", e => {
  if (drSkip) return;
  const t = e.target.closest ? e.target : null; if (!t) return;
  let a = t.closest(".av.dr-on");
  if (!a){ const b = t.closest(".dr-btn"); if (b && b.querySelector(".av.dr-on")) a = b.querySelector(".av.dr-on"); }
  if (!a || a.closest(".dv, [data-noring]")) return;
  if (a.closest(".dtray")){ if (drHeld){ drHeld = false; e.preventDefault(); e.stopPropagation(); } return; }   // the tray's own buttons open the whole tray
  e.preventDefault(); e.stopPropagation();
  if (drHeld){ drHeld = false; return; }
  dvOpen([{ id: a.dataset.avuid, username: a.dataset.avname || "" }], 0);
}, true);

/* On a profile the big picture is a button: their Dailies when there are some (a looping picture still plays when not). */
function dailyProfAv(prof, pav){
  const b = pav.tagName === "BUTTON" ? pav : btn("prof-av", "", null); if (b !== pav) b.appendChild(pav);
  b.classList.add("dr-btn"); b.dataset.druid = prof.id;
  const base = b.getAttribute("aria-label");
  b._dr = (on, un) => {
    if (on) b.setAttribute("aria-label", "Watch @" + prof.username + "'s Dailies" + (un ? ", new" : ""));
    else if (base) b.setAttribute("aria-label", base); else b.removeAttribute("aria-label");
    if (b !== pav) b.tabIndex = on ? 0 : -1;
  };
  const s = DR.state.get(prof.id); b._dr(!!(s && s.has), !!(s && s.unseen));
  if (b !== pav && !(s && s.has)) b.tabIndex = -1;
  return b;
}

/* ---------- the tray at the top of Following ---------- */
function dailyTray(){
  const box = el("div", "dtray"); box.setAttribute("role", "list"); box.setAttribute("aria-label", "Dailies");
  const fill = async () => {
    const { data, error } = await sb.rpc("cam_daily_tray");
    if (!document.contains(box)) return;
    const rows = error ? [] : (data || []);
    const mine = rows.find(r => r.user_id === me.id), others = rows.filter(r => r.user_id !== me.id);
    rows.forEach(r => drSet(r.user_id, true, r.user_id !== me.id && r.unseen > 0));
    if (!mine) drSet(me.id, false, false);
    const item = (u, label, fn, aria) => {
      const li = el("div", "dt-item"); li.setAttribute("role", "listitem");
      const b = btn("dt-b", "", fn, aria); b.append(avatarEl(u, 64), el("span", "dt-n", label)); li.appendChild(b); return li;
    };
    const queue = (mine ? [mine] : []).concat(others).map(r => ({ id: r.user_id, username: r.username, avatar: r.avatar, member_no: r.member_no, name_style: r.name_style }));
    const meU = { id: me.id, username: me.username, avatar: me.avatar };
    const own = item(meU, "Your Daily", () => mine ? dvOpen(queue, 0, { tray: true }) : dailyCamera(), mine ? "Your Dailies" : "Add to your Dailies");
    const plus = btn("dt-plus", "+", dailyCamera, "Add to your Dailies"); own.appendChild(plus);
    box.replaceChildren(own, ...others.map((r, i) => item(queue[(mine ? 1 : 0) + i], r.username,
      () => dvOpen(queue, (mine ? 1 : 0) + i, { tray: true }), "@" + r.username + "'s Dailies" + (r.unseen ? ", new" : ""))));
  };
  box._refresh = fill;
  fill();
  return box;
}
function dailyCamera(){ DAILY.cam = true; if (location.hash === "#camera") route(); else go("camera"); }

/* ---------- the viewer ---------- */
let DV = null;
async function dvOpen(people, start, o){
  o = o || {};
  if (DV) DV.close();
  const wrap = el("div", "dv"); wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true"); wrap.setAttribute("aria-label", "Dailies");
  const stage = el("div", "dv-stage"), bars = el("div", "dv-bars"), head = el("div", "dv-head"), media = el("div", "dv-media"), foot = el("div", "dv-foot");
  const spin = el("p", "dv-wait", "Loading…"); spin.setAttribute("role", "status");
  const prevB = btn("dv-nav dv-prev", "", () => step(-1), "Previous Daily"); prevB.appendChild(icon(IC.back));
  const nextB = btn("dv-nav dv-next", "", () => step(1), "Next Daily"); nextB.appendChild(icon(IC.back));
  const say = el("p", "vh"); say.setAttribute("aria-live", "polite");
  media.appendChild(spin); stage.append(bars, head, media, foot); wrap.append(prevB, stage, nextB, say);
  $("sheetRoot").appendChild(wrap); document.documentElement.classList.add("locked");   // in the sheet layer: above a sheet it was opened from, below sheets opened from it
  const last = document.activeElement;
  const st = { people, pi: start, list: [], di: 0, L: null, t: 0, dur: 4000, paused: 0, raf: 0, prev: 0, archive: !!o.archive, gen: 0, closed: false };
  const self = DV = { close: () => close(), st };
  const reduce = calmMotion();

  const close = () => {
    if (st.closed) return; st.closed = true; cancelAnimationFrame(st.raf); if (st.L) pauseL(st.L);
    document.removeEventListener("keydown", onKey, true); window.removeEventListener("hashchange", close);
    wrap.remove(); if ($("cam").hidden && $("review").hidden) document.documentElement.classList.remove("locked");
    if (DV === self) DV = null;
    if (o.tray) document.querySelectorAll(".dtray").forEach(t => t._refresh && t._refresh());
    if (o.onClose) o.onClose();
    if (last && last.focus && document.contains(last)) last.focus({ preventScroll: true });
  };
  window.addEventListener("hashchange", close);

  const person = () => st.people[st.pi];
  const loadPerson = async (dir) => {
    const my = ++st.gen; const u = person();
    if (st.L){ pauseL(st.L); st.L = null; }
    media.replaceChildren(spin); spin.hidden = false; spin.textContent = "Loading…"; bars.replaceChildren(); foot.replaceChildren(); head.replaceChildren();
    let list = o.list && st.pi === start ? o.list : null;
    if (!list){
      const { data, error } = await sb.rpc("cam_daily_list", { p_user: u.id, p_archive: st.archive });
      if (my !== st.gen || st.closed) return;
      if (error){ spin.textContent = "Couldn't load these Dailies."; return; }
      list = data || [];
    }
    if (!list.length){
      drSet(u.id, false, false);
      if (dir === -1 && st.pi > 0){ st.pi--; return loadPerson(-1); }
      if (st.pi < st.people.length - 1){ st.pi++; return loadPerson(1); }
      if (st.people.length === 1){ spin.textContent = "No Dailies right now."; setTimeout(close, 1200); return; }
      return close();
    }
    st.list = list;
    // whose they are: fill in the name if the ring only knew the id
    if (!u.username || u.avatar === undefined){
      const { data: p } = await sb.from("cam_profiles").select("id, username, avatar, member_no, name_style").eq("id", u.id).maybeSingle();
      if (p) Object.assign(u, p);
    }
    st.di = dir === -1 ? list.length - 1 : o.at != null && st.pi === start ? Math.min(o.at, list.length - 1) : Math.max(0, list.findIndex(d => !d.seen && !DR.seen.has(d.id)));
    o.at = null;
    bars.replaceChildren(...list.map(() => { const s = el("span"); s.appendChild(el("i")); return s; }));
    drawHead(); show();
  };
  const drawHead = () => {
    const u = person(), d = st.list[st.di];
    const who = btn("dv-who", "", () => { close(); go("u/" + u.username); }, "Open @" + u.username + "'s profile");
    const av = avatarEl(u, 32); who.append(av, nameEl("span", u, { inBtn: true }));
    const when = el("span", "dv-when", d ? ago(d.created_at) : "");
    const more = btn("icon-btn", "", () => menu(), "More options"); more.appendChild(icon(IC.dots));
    const x = btn("icon-btn", "", close, "Close Dailies"); x.appendChild(icon(IC.close));
    head.dataset.noring = "1";
    head.replaceChildren(who, when, more, x);
  };
  const mine = () => me && person().id === me.id;
  const show = () => {
    const d = st.list[st.di]; if (!d) return;
    if (st.L){ pauseL(st.L); st.L = null; }
    const u = person();
    const L = makeLoop(d, "Daily by @" + u.username + ", " + lookName(d.look, d.grade) + ", " + agoLong(d.created_at), false);
    L.start = performance.now(); st.L = L;
    media.replaceChildren(L.cv); playL(L); sndCard(d, L, media);
    const loop = L.seq.length / L.fps * 1000;
    st.dur = L.once ? Math.max(4000, loop + 1500) : Math.max(4000, loop * 2);
    st.t = 0; st.prev = performance.now();
    [...bars.children].forEach((b, i) => { b.firstChild.style.transform = "scaleX(" + (i < st.di ? 1 : 0) + ")"; });
    const w = head.querySelector(".dv-when"); if (w) w.textContent = st.archive ? new Date(d.created_at).toLocaleDateString([], { month: "short", day: "numeric" }) : ago(d.created_at);
    say.textContent = "Daily " + (st.di + 1) + " of " + st.list.length + " by @" + u.username + ", " + agoLong(d.created_at);
    drawFoot();
    // seen: once per Daily (yours don't count)
    if (!mine() && !st.archive && !d.seen && !DR.seen.has(d.id)){
      DR.seen.add(d.id); d.seen = true; hit("cam_daily_view");
      if (me) sb.rpc("cam_daily_seen", { p_id: d.id }).then(() => {}, () => {});
      if (st.list.every(x => x.seen || DR.seen.has(x.id))) drSet(u.id, true, false);
    }
    cancelAnimationFrame(st.raf); st.raf = requestAnimationFrame(frame);
  };
  const frame = now => {
    if (st.closed) return;
    st.raf = requestAnimationFrame(frame);
    const dt = now - st.prev; st.prev = now;
    if (st.paused || !st.L || !st.L.sheet) return;
    st.t += dt;
    const bar = bars.children[st.di]; if (bar) bar.firstChild.style.transform = "scaleX(" + Math.min(1, st.t / st.dur) + ")";
    if (st.t >= st.dur) step(1);
  };
  const step = d => {
    if (st.closed) return;
    const n = st.di + d;
    if (n >= 0 && n < st.list.length){ st.di = n; show(); return; }
    if (n < 0){ if (st.pi > 0){ st.pi--; loadPerson(-1); } else { st.t = 0; show(); } return; }
    if (st.pi < st.people.length - 1){ st.pi++; loadPerson(1); } else close();
  };
  const jump = d => { const n = st.pi + d; if (n < 0 || n >= st.people.length){ if (d > 0) close(); return; } st.pi = n; loadPerson(1); };
  const pause = on => {
    const was = !!st.paused; st.paused = on ? (st.paused | on) : 0;
    if (!!st.paused === was || !st.L) return;
    if (st.paused){ st.L.pausedAt = performance.now(); pauseL(st.L); wrap.classList.add("paused"); }
    else { st.L.start += performance.now() - (st.L.pausedAt || performance.now()); st.L.last = -1; playL(st.L); wrap.classList.remove("paused"); st.prev = performance.now(); }
  };
  self.pause = pause;

  /* the bottom row: reply and a heart for someone else's; Seen by and Delete for yours */
  const drawFoot = () => {
    const d = st.list[st.di], u = person();
    foot.replaceChildren();
    if (mine()){
      const n = d.view_count || 0;
      const sb_ = btn("dv-seen", n === 1 ? "Seen by 1" : "Seen by " + n, () => viewers(d));
      const del = btn("dv-del", "Delete", () => delDaily(d));
      foot.append(sb_, del); return;
    }
    const f = el("form", "dv-reply"), inp = el("input"); inp.type = "text"; inp.maxLength = 1000; inp.placeholder = "Reply…";
    inp.setAttribute("aria-label", "Reply to @" + u.username + "'s Daily"); inp.autocomplete = "off"; inp.enterKeyHint = "send";
    inp.addEventListener("focus", () => pause(2)); inp.addEventListener("blur", () => { if (!inp.value.trim()) pause(0); });
    const send = btn("dv-send", "Send"); send.type = "submit"; send.hidden = true;
    inp.addEventListener("input", () => { send.hidden = !inp.value.trim(); });
    f.addEventListener("submit", async e => {
      e.preventDefault(); const t = inp.value.trim(); if (!t) return;
      if (!(await needMe("Sign up to reply to Dailies."))) return;
      send.disabled = true;
      const c = await sb.rpc("cam_start_conversation", { other: u.id });
      const r = c.error ? c : await sb.from("cam_messages").insert({ conversation_id: c.data, body: t.slice(0, 1000), daily_id: d.id });
      send.disabled = false;
      if (r.error) return toast(dmErr(r.error, "Couldn't send your reply. Try again."));
      inp.value = ""; send.hidden = true; inp.blur(); pause(0); toast("Sent to @" + u.username);
    });
    const heart = btn("dv-heart", "", async () => {
      if (!(await needMe("Sign up to like Dailies."))) return;
      if (d.liked) return;
      d.liked = true; heart.classList.add("on"); heart.setAttribute("aria-pressed", "true"); announce("Liked");
      const { error } = await sb.rpc("cam_daily_like", { p_id: d.id });
      if (error){ d.liked = false; heart.classList.remove("on"); heart.setAttribute("aria-pressed", "false"); toast(/available/.test(error.message) ? error.message : "Couldn't save that like."); }
    }, "Like this Daily");
    heart.appendChild(icon(IC.heart)); heart.setAttribute("aria-pressed", String(!!d.liked)); heart.classList.toggle("on", !!d.liked);
    f.append(inp, send); foot.append(f, heart);
  };
  const viewers = d => {
    pause(4);
    sheet(d.view_count === 1 ? "Seen by 1" : "Seen by " + (d.view_count || 0), (card, closeS, onClose) => {
      onClose(() => pause(0));
      const ul = el("ul", "ulist"); card.appendChild(ul);
      const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); card.appendChild(ld);
      sb.rpc("cam_daily_viewers", { p_id: d.id }).then(async ({ data, error }) => {
        if (error){ ld.textContent = "Couldn't load who saw it."; return; }
        const list = data || []; ld.hidden = !!list.length; if (!list.length) ld.textContent = "No one has seen it yet.";
        await markFollowing(list.map(p => p.id));
        list.forEach(p => { const li = personRow(p, () => { closeS(); close(); });
          if (p.liked){ const h = icon(IC.heart, true); h.classList.add("dv-liked"); h.setAttribute("aria-hidden", "true"); li.querySelector(".who").appendChild(h); li.querySelector(".who").setAttribute("aria-label", "@" + p.username + ", liked it"); }
          ul.appendChild(li); });
      });
    });
  };
  const delDaily = d => {
    pause(4);
    let going = false;
    sheet("Delete this Daily?", (card, closeS, onClose) => {
      onClose(() => { if (!going) pause(0); });
      card.appendChild(el("p", "", "It's gone for good, for everyone."));
      const row = el("div", "twobtn"); row.append(btn("btn", "Cancel", closeS), btn("btn solid", "Delete", () => { going = true; closeS(); gone(); })); card.appendChild(row);
    });
    const gone = async () => {
      const ok = await dailyDelete(d);
      if (!ok){ pause(0); return; }
      st.list.splice(st.di, 1);
      if (!st.list.length){ drSet(me.id, false, false); if (o.onDelete) o.onDelete(d); return close(); }
      if (o.onDelete) o.onDelete(d);
      bars.lastChild.remove(); st.di = Math.min(st.di, st.list.length - 1); pause(0); show();
    };
  };
  const menu = () => {
    const d = st.list[st.di], u = person(); pause(4);
    sheet(mine() ? "Your Daily" : "@" + u.username + "'s Daily", (card, closeS, onClose) => {
      onClose(() => pause(0));
      const m = el("div", "menu"); card.appendChild(m);
      const add = (label, fn) => m.appendChild(btn("", label, () => { closeS(); fn(); }));
      if (mine()) add("Delete", () => delDaily(d));
      else {
        add("Go to @" + u.username + "'s profile", () => { close(); go("u/" + u.username); });
        add("Mute @" + u.username + "'s Dailies", async () => {
          if (!(await needMe("Sign up to mute Dailies."))) return;
          const { error } = await sb.from("cam_daily_mutes").insert({ muted_id: u.id });
          if (error && !/duplicate/i.test(error.message)) return toast(/muted a lot/.test(error.message) ? error.message : "Couldn't mute them.");
          toast("Muted. You won't see @" + u.username + "'s Dailies in your tray."); jump(1);
        });
        add("Report Daily", () => report({ daily_id: d.id }, "Daily"));
      }
      add("Cancel", () => {});
    });
  };

  /* taps, holds and swipes on the picture; arrow keys, space and Escape */
  let px = 0, py = 0, pt = 0, holdT = 0, held = false, down = false;
  stage.addEventListener("pointerdown", e => {
    if (e.target.closest("button, input, form, .dv-head")) return;
    down = true; held = false; px = e.clientX; py = e.clientY; pt = performance.now();
    clearTimeout(holdT); holdT = setTimeout(() => { held = true; pause(1); }, 220);
  });
  stage.addEventListener("pointerup", e => {
    if (!down) return; down = false; clearTimeout(holdT);
    const dx = e.clientX - px, dy = e.clientY - py;
    if (held){ held = false; pause(0); return; }
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.2){ jump(dx < 0 ? 1 : -1); return; }
    if (dy > 80 && dy > Math.abs(dx)){ close(); return; }
    if (performance.now() - pt < 400 && Math.abs(dx) < 12 && Math.abs(dy) < 12){
      const r = stage.getBoundingClientRect(); step(e.clientX - r.left < r.width / 3 ? -1 : 1);
    }
  });
  stage.addEventListener("pointercancel", () => { down = false; clearTimeout(holdT); if (held){ held = false; pause(0); } });
  stage.addEventListener("contextmenu", e => { if (!e.target.closest("input")) e.preventDefault(); });
  if (!reduce) wrap.classList.add("dv-in");
  const onKey = e => {
    if ($("sheetRoot").lastElementChild !== wrap) return;   // a menu or list opened from here handles its own keys
    if (e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.target && e.target.tagName === "INPUT") return;
    if (e.key === "ArrowRight"){ e.preventDefault(); e.shiftKey ? jump(1) : step(1); }
    else if (e.key === "ArrowLeft"){ e.preventDefault(); e.shiftKey ? jump(-1) : step(-1); }
    else if (e.key === "ArrowDown"){ e.preventDefault(); jump(1); }
    else if (e.key === "ArrowUp"){ e.preventDefault(); jump(-1); }
    else if (e.key === " " && !(e.target && e.target.tagName === "BUTTON")){ e.preventDefault(); const p = !(st.paused & 8); pause(p ? 8 : 0); announce(p ? "Paused" : "Playing"); }
    else if (e.key === "Tab"){
      const f = [...wrap.querySelectorAll("button, input")].filter(x => !x.disabled && !x.hidden && x.offsetParent);
      if (!f.length) return; const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a){ e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z){ e.preventDefault(); a.focus(); }
    }
  };
  document.addEventListener("keydown", onKey, true);
  await loadPerson(1);
  setTimeout(() => { const x = head.querySelector('[aria-label="Close Dailies"]'); if (x && !st.closed) x.focus({ preventScroll: true }); }, 60);
  return self;
}

/* delete one of your own Dailies: the row, then its files */
async function dailyDelete(d){
  const { error } = await sb.from("cam_dailies").delete().eq("id", d.id);
  if (error){ toast("Couldn't delete it."); return false; }
  sb.storage.from("cam").remove([d.path, d.poster, d.clip].filter(Boolean)).then(() => {}, () => {});
  toast("Deleted"); return true;
}

/* ---------- posting: from the review screen ---------- */
function rvDest(){ const s = $("rvDest"); return s && !s.closest("[hidden]") && s.dataset.v ? s.dataset.v : "post"; }
function dailyAllowed(){ return !(ED && ED.sq) && !REMIX && !promptEntryId(); }
function destUI(){
  const box = $("rvDestBox"); if (!box) return;
  const ok = dailyAllowed(); box.hidden = !ok;
  const v = ok ? (box.dataset.pick || (DAILY.cam ? "daily" : "post")) : "post";
  const seg = $("rvDest"); seg.dataset.v = v;
  seg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
  const pb = $("rvPost"); if (!pb.disabled) pb.textContent = v === "daily" ? "Add to Dailies" : v === "both" ? "Post both" : "Post";
  $("rvPost").setAttribute("aria-label", v === "daily" ? "Add to your Dailies, for 24 hours" : v === "both" ? "Post it, and add it to your Dailies" : "Post");
  const capOn = v !== "daily";
  ["rvCapH"].forEach(id => { const n = $(id); if (n) n.hidden = !capOn; });
  const cap = document.querySelector("#review .rv-cap"); if (cap) cap.hidden = !capOn;
}
(function destSetup(){
  const panel = document.querySelector("#review .rv-panel"), capH = $("rvCapH"); if (!panel || !capH) return;
  const box = el("div", "rv-dest"); box.id = "rvDestBox";
  const h = el("h3", "", "Share to"); h.id = "rvDestH";
  const seg = el("div", "seg"); seg.id = "rvDest"; seg.setAttribute("role", "group"); seg.setAttribute("aria-labelledby", "rvDestH");
  [["post", "Feed"], ["daily", "Dailies"], ["both", "Both"]].forEach(([v, label]) => {
    const b = btn("", label, () => { box.dataset.pick = v; destUI(); announce(v === "daily" ? "Dailies: shown for 24 hours" : v === "both" ? "The feed and your Dailies" : "The feed"); });
    b.dataset.v = v; seg.appendChild(b);
  });
  const note = el("p", "rv-note dest-note", "Dailies show for 24 hours, then move to your private archive.");
  box.append(h, seg, note); panel.insertBefore(box, capH);
  // the review screen opens: start from the camera's choice. A remix, a 21² or a prompt entry is a post only.
  new MutationObserver(() => { if (!$("review").hidden){ delete box.dataset.pick; destUI(); } }).observe($("review"), { attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("change", e => { if (e.target && e.target.id === "rvPromptIn") destUI(); });
})();
/* the camera's Daily switch */
(function camSetup(){
  const bot = document.querySelector("#cam .s-bottom"); if (!bot) return;
  const b = btn("side cam-daily", "Daily", () => { DAILY.cam = !DAILY.cam; camDailyUI(); announce(DAILY.cam ? "Daily mode: your loop goes to your Dailies for 24 hours" : "Daily mode off"); });
  b.id = "camDaily"; b.setAttribute("aria-pressed", "false"); b.title = "Daily: share it for 24 hours";
  const top = document.querySelector("#cam .s-top .right");   // in the top bar, before the flash: the shutter row has no room on a phone
  if (top) top.insertBefore(b, top.firstChild); else bot.appendChild(b);
  new MutationObserver(() => { if (!$("cam").hidden) camDailyUI(); }).observe($("cam"), { attributes: true, attributeFilter: ["hidden"] });
  window.addEventListener("hashchange", () => { if (location.hash !== "#camera" && $("review").hidden) DAILY.cam = false; });
})();
function camDailyUI(){
  const b = $("camDaily"); if (!b) return;
  const ok = !AVCAM && !SQ && !REMIX; b.hidden = !ok; if (!ok) DAILY.cam = false;
  b.setAttribute("aria-pressed", String(DAILY.cam)); b.classList.toggle("solid", DAILY.cam);
  b.textContent = DAILY.cam ? "Daily ✓" : "Daily";
  b.setAttribute("aria-label", "Daily mode" + (DAILY.cam ? ", on" : ""));
}

/* upload the files and add the Daily. a: freshAssets(). Separate files from a post made at the same time,
   so deleting one never breaks the other. */
async function dailyFromAssets(a){
  const more = moreRow(a.n), ci = more.cover_frame || 0;
  const cover = canvas(W, H); cover.getContext("2d").drawImage(a.sheet, (ci % SX) * W, Math.floor(ci / SX) * H, W, H, 0, 0, W, H);
  const [sheetBlob, coverBlob] = await Promise.all([toBlob(a.sheet, "image/jpeg", .85), toBlob(cover, "image/jpeg", .88)]);
  const base = me.id + "/d-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const files = [[base + "-sheet.jpg", sheetBlob, "image/jpeg"], [base + "-cover.jpg", coverBlob, "image/jpeg"], [base + "-clip." + a.clip.ext, a.clip.blob, a.clip.type]];
  const up = []; let snd = {};
  try {
    for (const [path, blob, type] of files){
      const { error } = await sb.storage.from("cam").upload(path, blob, { contentType: type, cacheControl: "31536000", upsert: false });
      if (error) throw new Error(/size|large/i.test(error.message) ? "That Daily is too big to upload." : "Upload failed: " + error.message);
      up.push(path);
    }
    snd = await sndUpload(base); delete snd.sq_sound;
    const { error } = await sb.from("cam_dailies").insert({
      path: files[0][0], poster: files[1][0], clip: files[2][0], width: W, height: H, frames: a.n, fps: a.fps, bounce: a.bounce,
      playback: more.playback || "loop", timing: a.timing, look: a.st.look, grade: subOf(a.st), adjust: adjClean(a.st.adj),
      layout: ED.layout, mode: ED.mode, border: more.border || "none", ...snd
    });
    if (error) throw new Error(error.message);   // "You can add up to 30 Dailies a day…"
  } catch (e){ if (up.length) sb.storage.from("cam").remove(up); if (snd.sound) sb.storage.from("cam-sound").remove([snd.sound]); throw e; }
  hit("cam_daily_post", a.st.look);
  drSet(me.id, true, false);
}
async function postDaily(){
  const b = $("rvPost"); if (b.disabled) return;
  $("rvErr").textContent = "";
  if (!(await needMe("Sign up to add Dailies."))) return;
  busy(b, "Adding…");
  const panel = $("review").querySelector(".rv-panel"); panel.inert = true;
  try {
    const a = await freshAssets();
    await dailyFromAssets(a);
    busy(b); closeReview(); DAILY.cam = false; toast("Added to your Dailies");
    if (typeof streakAfterPost === "function") streakAfterPost();
    go("following");
  } catch (e){
    status(""); panel.inert = false;
    if (e.message !== "stale") $("rvErr").textContent = e.message || "Couldn't add it.";
    busy(b); destUI();
  }
}

/* ---------- your own: the archive and who you've muted (profile ⋯) ---------- */
function myMenu(){
  sheet("@" + me.username, (card, close) => {
    const m = el("div", "menu"); card.appendChild(m);
    const add = (label, fn) => m.appendChild(btn("", label, () => { close(); fn(); }));
    add("Settings", () => go("settings"));
    add("Dailies archive", dailyArchive);
    add("Muted Dailies", mutedSheet);
    (window.MY_MENU_MORE || []).forEach(([label, fn]) => add(label, fn));
    add("Cancel", () => {});
  });
}
function dailyArchive(){
  sheet("Dailies archive", (card) => {
    card.appendChild(el("p", "", "Only you can see these. Dailies come here after 24 hours."));
    const grid = el("div", "darch"); grid.setAttribute("role", "list"); card.appendChild(grid);
    const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); card.appendChild(ld);
    sb.rpc("cam_daily_list", { p_user: me.id, p_archive: true }).then(({ data, error }) => {
      if (error){ ld.textContent = "Couldn't load your archive."; return; }
      const list = data || []; ld.hidden = !!list.length; if (!list.length) ld.textContent = "Nothing here yet.";
      const draw = () => grid.replaceChildren(...list.map((d, i) => {
        const it = el("div"); it.setAttribute("role", "listitem");
        const date = new Date(d.created_at).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
        const t = btn("darch-t", "", () => dvOpen([{ id: me.id, username: me.username, avatar: me.avatar, member_no: me.member_no, name_style: me.name_style }], 0,
          { archive: true, list, at: i, onDelete: x => { const k = list.indexOf(x); if (k >= 0) list.splice(k, 1); draw(); if (!list.length){ ld.hidden = false; ld.textContent = "Nothing here yet."; } } }), "Daily from " + date);
        const im = el("img"); im.src = MEDIA + d.poster; im.alt = ""; im.loading = "lazy";
        t.append(im, el("span", "darch-d", new Date(d.created_at).toLocaleDateString([], { month: "short", day: "numeric" })));
        it.appendChild(t); return it;
      }));
      draw();
    });
  });
}
function mutedSheet(){
  peopleSheet("Muted Dailies", "You haven't muted anyone's Dailies.",
    (from, to) => sb.from("cam_daily_mutes").select("created_at, p:cam_profiles!cam_daily_mutes_muted_id_fkey(id, username, avatar, bio, member_no, name_style)").eq("user_id", me.id).order("created_at", { ascending: false }).range(from, to));
  // each row gets Unmute in place of Follow
  setTimeout(() => {
    const card = document.querySelector("#sheetRoot .sheet:last-child .card"); if (!card) return;
    const fix = () => card.querySelectorAll(".ulist li").forEach(li => {
      const f = li.querySelector(".fbtn"); if (!f || f._um) return;
      const uid = f.dataset.fuid, name = (li.querySelector(".un-t") || {}).textContent || "";
      const u = btn("btn fbtn", "Unmute", async () => {
        const { error } = await sb.from("cam_daily_mutes").delete().eq("user_id", me.id).eq("muted_id", uid);
        if (error) return toast("Couldn't unmute them.");
        li.remove(); toast("Unmuted " + name);
      }, "Unmute " + name + "'s Dailies"); u._um = true; f.replaceWith(u);
    });
    fix(); new MutationObserver(fix).observe(card, { childList: true, subtree: true });
  }, 0);
}
/* someone else's profile ⋯: mute or unmute their Dailies */
function dailyMuteItem(prof, close){
  const b = btn("", "Mute @" + prof.username + "'s Dailies"); b.hidden = !me;
  let on = false;
  if (me) sb.from("cam_daily_mutes").select("muted_id").eq("user_id", me.id).eq("muted_id", prof.id).maybeSingle().then(({ data }) => {
    on = !!data; b.textContent = (on ? "Unmute @" : "Mute @") + prof.username + "'s Dailies"; });
  b.addEventListener("click", async () => {
    close();
    const r = on ? await sb.from("cam_daily_mutes").delete().eq("user_id", me.id).eq("muted_id", prof.id) : await sb.from("cam_daily_mutes").insert({ muted_id: prof.id });
    if (r.error && !/duplicate/i.test(r.error.message)) return toast(on ? "Couldn't unmute them." : "Couldn't mute them.");
    toast(on ? "Unmuted @" + prof.username + "'s Dailies" : "Muted @" + prof.username + "'s Dailies");
  });
  return b;
}

/* ---------- a reply to a Daily, in messages ---------- */
function dailyBubble(m, mine, other){
  const d = m.daily, who = mine ? "You replied to @" + other.username + "'s Daily" : "Replied to your Daily";
  const box = el("div", "m-daily");
  box.appendChild(el("span", "m-dl", who));
  if (!d){ box.appendChild(el("span", "m-gone", "This Daily isn't available anymore.")); return box; }
  const own = me && d.user_id === me.id;
  const b = btn("m-dthumb", "", () => {
    if (own) dvOpen([{ id: me.id, username: me.username, avatar: me.avatar, member_no: me.member_no, name_style: me.name_style }], 0,
      new Date(d.expires_at) > new Date() ? {} : { archive: true });
    else dvOpen([{ id: d.user_id, username: other.username, avatar: other.avatar }], 0);
  }, "Open the Daily");
  b.dataset.noring = "1";
  const im = el("img"); im.src = MEDIA + d.poster; im.alt = ""; im.loading = "lazy"; b.appendChild(im);
  box.appendChild(b); return box;
}
