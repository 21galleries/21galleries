/* 21 Cam: people.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   People: profile photos, bios, follows
   =================================================================== */
/* A photo is saved twice: 400 × 400 for the profile page, and a 96 × 96 copy ("-s") for small spots. */
const smallAv = path => path.replace(/\.jpg$/, "-s.jpg");
/* ===================================================================
   Early-member badge: "21 · #002" after a username, for accounts made before launch
   =================================================================== */
const badgeNo = n => n < 1000 ? String(n).padStart(3, "0") : String(n);
const badgeSay = n => "early member number " + n;
function badgeSheet(n, u){
  sheet("Early member #" + badgeNo(n), (card) => {
    const box = el("div", "mb-sheet"), pill = el("span", "mbadge xl", "21 · #" + badgeNo(n)); pill.setAttribute("aria-hidden", "true");
    const p = el("p", "", "Joined …, before 21 launched."); box.append(pill, p); card.appendChild(box);
    const say = d => { p.textContent = "Joined " + new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) + ", before 21 launched."; };
    if (u && u.created_at) say(u.created_at);
    else sb.from("cam_profiles").select("username, created_at").eq("member_no", n).maybeSingle().then(({ data }) => {
      if (data){ u = Object.assign({}, u, data); say(data.created_at); } else p.textContent = "Joined before 21 launched."; });
  });
}
/* the pill itself. Inside another button it's a labelled span that still opens the sheet when tapped. */
function badgeEl(u, opts){
  const n = u && u.member_no; if (n == null) return null;
  opts = opts || {};
  const cls = "mbadge" + (opts.size ? " " + opts.size : ""), text = "21 · #" + badgeNo(n);
  let b;
  if (opts.inBtn){ b = el("span", cls, text); b.setAttribute("role", "img"); b.setAttribute("aria-label", badgeSay(n)); }
  else { b = el("button", cls, text); b.type = "button"; b.setAttribute("aria-label", badgeSay(n)); }
  b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); badgeSheet(n, u); });
  return b;
}
/* @username followed by the badge. The name gets cut short first; the badge never wraps or slides off. */
function nameEl(tag, u, opts){
  const w = el(tag, "uname" + (opts && opts.cls ? " " + opts.cls : "")), t = el("b", "un-t" + nsCls(u.name_style), "@" + u.username);
  if (opts && opts.motion) nsMove(t, u.name_style);
  w.appendChild(t); const b = badgeEl(u, opts); if (b) w.appendChild(b);
  const g = typeof f21Badge === "function" ? f21Badge(u, opts) : null; if (g) w.appendChild(g);   // the gold First to 21 badge sits beside it
  return w;
}
/* are badges still being handed out? (asked once in a while, for the sign-up sheet) */
let badgesOpenP = null, badgesOpenAt = 0;
function badgesOpen(){
  if (!badgesOpenP || Date.now() - badgesOpenAt > 5 * 60000){ badgesOpenAt = Date.now();
    badgesOpenP = sb.rpc("cam_badges_open").then(({ data, error }) => !error && data === true, () => false); }
  return badgesOpenP;
}

function avatarEl(u, size, opts){
  const s = el("span", "av"); s.style.width = s.style.height = size + "px"; s.style.fontSize = Math.round(size * .42) + "px";
  s.setAttribute("aria-hidden", "true"); s.dataset.size = size; if (u && u.id){ s.dataset.avuid = u.id; if (u.username) s.dataset.avname = u.username; } if (opts && opts.anim) s.dataset.anim = "1";
  const letter = () => { s.replaceChildren(document.createTextNode(((u && u.username) || "?").charAt(0).toUpperCase())); };
  if (u && u.avatar){
    const im = el("img"); im.alt = ""; im.loading = "lazy"; im.decoding = "async"; im.width = im.height = size;
    const small = size <= 48; let tries = small ? 2 : 1;
    const local = /^(blob|data):/.test(u.avatar); if (local) tries = 1;
    im.onerror = () => { if (--tries > 0) im.src = MEDIA + u.avatar; else letter(); };   // no small copy? use the big one, then the letter
    im.src = local ? u.avatar : MEDIA + (small ? smallAv(u.avatar) : u.avatar);
    s.appendChild(im);
    if (opts && opts.anim && isLoopAv(u)) s.appendChild(avLoop(u, size));
  } else letter();
  return s;
}
function refreshAvatars(u){ document.querySelectorAll('[data-avuid="' + u.id + '"]').forEach(n => n.replaceWith(avatarEl(u, +n.dataset.size, { anim: n.dataset.anim === "1" }))); }

/* Bios: plain text, with @names and web links made into links. Never inserted as HTML. */
const RICH = /(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+)|(^|[^a-z0-9_.@\/])@([a-z0-9_.]{2,20})/gi;
/* Links and @mentions, as elements (never HTML). @21 is the only name under 3 characters. mentionsOnly: captions and comments link @names but not web addresses. */
function richText(str, mentionsOnly){
  const f = document.createDocumentFragment(); let i = 0, m; RICH.lastIndex = 0; str = String(str || "");
  while ((m = RICH.exec(str))){
    if (m[1] && mentionsOnly) continue;
    if (m[1]){
      let url = m[1]; const t = url.match(/[.,!?;:)\]}'"]+$/); if (t) url = url.slice(0, -t[0].length);
      const href = /^www\./i.test(url) ? "https://" + url : url; let ok = false;
      try { const u = new URL(href); ok = (u.protocol === "https:" || u.protocol === "http:") && !!u.hostname; } catch (_){}
      f.append(str.slice(i, m.index));
      if (ok){ const a = el("a", "", url.replace(/^https?:\/\//i, "").replace(/\/$/, "")); a.href = href; a.target = "_blank"; a.rel = "noopener nofollow ugc"; f.append(a); }
      else f.append(url);
      i = m.index + url.length; RICH.lastIndex = Math.max(i, m.index + 1);
    } else {
      const at = m.index + m[2].length, name = m[3].toLowerCase().replace(/\.+$/, "");
      if (name.length < 3 && name !== "21"){ RICH.lastIndex = at + 1; continue; }
      f.append(str.slice(i, at));
      const a = el("a", "mention", "@" + name); a.href = "#u/" + encodeURIComponent(name); f.append(a);
      i = at + 1 + name.length; RICH.lastIndex = i;
    }
  }
  f.append(str.slice(i));
  return f;
}

/* Follows. `following` holds the people I follow that are on screen; every Follow button for a person updates together. */
const following = new Set();
async function markFollowing(ids){
  if (!me) return;
  ids = [...new Set(ids)].filter(id => id && id !== me.id);
  for (let k = 0; k < ids.length; k += 100){
    const { data } = await sb.from("cam_follows").select("followee_id").eq("follower_id", me.id).in("followee_id", ids.slice(k, k + 100));
    (data || []).forEach(r => following.add(r.followee_id));
  }
}
async function refreshFollows(){
  following.clear();
  const ids = [...new Set([...document.querySelectorAll("[data-fuid]")].map(b => b.dataset.fuid))];
  await markFollowing(ids); ids.forEach(syncFollow);
}
function syncFollow(uid){ document.querySelectorAll('[data-fuid="' + uid + '"]').forEach(b => b._sync && b._sync()); }
function bumpCount(uid, kind, d){
  document.querySelectorAll('[data-cnt="' + kind + ":" + uid + '"]').forEach(b => { b._n = Math.max(0, (b._n || 0) + d); b._draw(); });
}
function countBtn(uid, kind, n, fn){
  const b = btn("stat", "", fn); b.dataset.cnt = kind + ":" + uid; b._n = n || 0;
  b._draw = () => { const word = kind === "followers" ? (b._n === 1 ? "follower" : "followers") : "following";
    b.replaceChildren(el("b", "", String(b._n)), document.createTextNode(" "), el("span", "", word)); };
  b._draw(); return b;
}
/* kind: "feed" (small text, hidden once you follow), "list" (small button) or "prof" (big button) */
function followBtn(u, kind){
  const b = btn(kind === "feed" ? "p-follow" : kind === "list" ? "btn fbtn" : "btn", "", () => toggleFollow(u));
  b.dataset.fuid = u.id;
  b._sync = () => {
    const on = following.has(u.id), mine = me && me.id === u.id;
    b.hidden = mine || (kind === "feed" && on);
    b.textContent = on ? "Following" : "Follow";
    b.classList.toggle("solid", kind !== "feed" && !on);
    b.setAttribute("aria-label", (on ? "Following @" : "Follow @") + u.username);
    if (kind !== "feed") b.setAttribute("aria-pressed", String(on));
  };
  b._sync(); return b;
}
async function toggleFollow(u){
  const was = !!me;
  if (!(await needMe("Sign up to follow @" + u.username + "."))) return;
  // signed up or logged in just now: the app has gone to Following, so show it again once this follow is saved
  const home = () => { if (!was && current === "following") route(); };
  if (!was){ await markFollowing([u.id]); syncFollow(u.id); if (following.has(u.id) || u.id === me.id) return home(); }
  if (u.id === me.id) return;
  if (following.has(u.id)) confirmSheet("Unfollow @" + u.username + "?", "Their posts will stop showing in your Following feed.", "Unfollow", () => setFollow(u, false));
  else { await setFollow(u, true); home(); }
}
async function setFollow(u, on){
  if (following.has(u.id) === on) return;
  const apply = v => { if (v) following.add(u.id); else following.delete(u.id);
    const d = v ? 1 : -1; me.following_count = Math.max(0, (me.following_count || 0) + d);
    bumpCount(u.id, "followers", d); bumpCount(me.id, "following", d); syncFollow(u.id); };
  apply(on); announce(on ? "Following @" + u.username : "Unfollowed @" + u.username);
  const r = on ? await sb.from("cam_follows").insert({ follower_id: me.id, followee_id: u.id })
               : await sb.from("cam_follows").delete().eq("follower_id", me.id).eq("followee_id", u.id);
  if (r.error && !(on && /duplicate/i.test(r.error.message))){
    apply(!on);
    toast(/200 people/.test(r.error.message) ? "You can follow up to 200 people an hour. Try again later." : on ? "Couldn't follow @" + u.username + ". Try again." : "Couldn't unfollow @" + u.username + ". Try again.");
  }
}
function personRow(u, onOpen, counts){
  const li = el("li"), who = btn("who", "", () => { if (onOpen) onOpen(); go("u/" + u.username); });
  const txt = el("span"); txt.append(nameEl("span", u, { inBtn: true }));
  const n = u.follower_count || 0, line1 = (u.bio || "").split("\n")[0].trim();
  if (counts) txt.append(el("small", "", (n === 1 ? "1 follower" : n + " followers") + (line1 ? " · " + line1 : "")));
  else if (u.bio) txt.append(el("small", "", u.bio.replace(/\s+/g, " ")));
  who.append(avatarEl(u, 44), txt); li.append(who, followBtn(u, "list"));
  return li;
}
const LIST_PAGE = 30;
function followList(prof, which){
  const side = which === "followers" ? "follower" : "followee", key = which === "followers" ? "followee_id" : "follower_id";
  peopleSheet(which === "followers" ? "Followers" : "Following", which === "followers" ? "No followers yet." : "Not following anyone yet.",
    (from, to) => sb.from("cam_follows").select("created_at, p:cam_profiles!cam_follows_" + side + "_id_fkey(id, username, avatar, bio, member_no, name_style)").eq(key, prof.id).order("created_at", { ascending: false }).range(from, to));
}
function whoReposted(p){
  peopleSheet("Reposted by", "No reposts yet.",
    (from, to) => sb.from("cam_reposts").select("created_at, p:cam_profiles!cam_reposts_user_id_fkey(id, username, avatar, bio, member_no, name_style)").eq("post_id", p.id).order("created_at", { ascending: false }).range(from, to));
}
function peopleSheet(title, emptyText, fetchPage, opts){
  opts = opts || {};
  sheet(title, (card, close, onClose) => {
    const ul = el("ul", "ulist"); card.appendChild(ul);
    const st = el("p", "loading", "Loading…"); st.setAttribute("role", "status"); card.appendChild(st);
    const more = btn("btn block ulist-more", "Show more", () => load()); more.hidden = true; card.appendChild(more);
    let from = 0, busyL = false;
    const load = async () => {
      if (busyL) return; busyL = true; more.disabled = true;
      const { data, error } = await fetchPage(from, from + LIST_PAGE - 1);
      busyL = false; more.disabled = false;
      if (error){ st.hidden = false; st.textContent = "Couldn't load this list. "; st.appendChild(btn("link", "Try again", load)); return; }
      const people = (data || []).map(r => r.p).filter(Boolean);
      if (!opts.known) await markFollowing(people.map(p => p.id));   // known: the follow state came with the list
      people.forEach(p => ul.appendChild(personRow(p, close)));
      from += (data || []).length;
      st.hidden = from > 0; if (!from) st.textContent = emptyText;
      more.hidden = (data || []).length < LIST_PAGE;
      if (!more.hidden && io && more.getBoundingClientRect().top < card.getBoundingClientRect().bottom + 300) load();
    };
    // the next 30 load by themselves as you scroll near the end ("Show more" stays for keyboards and old browsers)
    const io = hasIO ? new IntersectionObserver(es => { if (es[0].isIntersecting && !more.hidden) load(); }, { root: card, rootMargin: "300px" }) : null;
    if (io){ io.observe(more); onClose(() => io.disconnect()); }
    load();
  });
}
/* For an empty Following feed: people who posted lately that you don't follow yet, with @21 always offered. */
async function suggestions(max){
  const PF = "id, username, avatar, bio, follower_count, member_no, name_style";
  const [{ data: recent }, { data: house }, { data: top }] = await Promise.all([
    sb.from("cam_posts").select("user_id, cam_profiles!cam_posts_user_id_fkey(" + PF + ")").eq("hidden", false).order("created_at", { ascending: false }).limit(80),
    sb.from("cam_profiles").select(PF).eq("id", HOUSE_ID).maybeSingle(),
    sb.from("cam_profiles").select(PF).gt("follower_count", 0).order("follower_count", { ascending: false }).limit(20),
  ]);
  const act = (recent || []).map(r => r.cam_profiles), popular = top || [], mix = [];
  for (let i = 0; i < Math.max(act.length, popular.length); i++){ if (popular[i]) mix.push(popular[i]); if (act[i]) mix.push(act[i]); }   // most followed and recently active, taking turns
  const seen = new Set(), list = [];
  [house, ...mix].forEach(p => { if (p && p.id && !seen.has(p.id) && (!me || p.id !== me.id)){ seen.add(p.id); list.push(p); } });
  await markFollowing(list.map(p => p.id));
  return list.filter(p => !following.has(p.id)).slice(0, max || 8);
}
/* Search for people: #search */
const RECENT = "cam-recent";
function recentGet(){ try { const l = JSON.parse(localStorage.getItem(RECENT) || "[]"); return Array.isArray(l) ? l : []; } catch (_){ return []; } }
function recentAdd(u){ const l = recentGet().filter(x => x.id !== u.id); l.unshift({ id: u.id, username: u.username, avatar: u.avatar || null, bio: u.bio || "", follower_count: u.follower_count || 0, name_style: u.name_style || null, member_no: u.member_no == null ? null : u.member_no });
  try { localStorage.setItem(RECENT, JSON.stringify(l.slice(0, 10))); } catch (_){} }
let searchText = "";
async function renderSearch(){
  const main = clearMain();
  main.appendChild(feedHead("search"));
  const form = el("form", "search-bar"); form.setAttribute("role", "search");
  const inp = el("input"); inp.type = "search"; inp.id = "searchIn"; inp.placeholder = "Search people"; inp.autocomplete = "off"; inp.setAttribute("autocapitalize", "none"); inp.spellcheck = false;
  inp.maxLength = 40; inp.enterKeyHint = "search"; inp.setAttribute("aria-label", "Search people by username"); inp.value = searchText;
  form.appendChild(inp); main.appendChild(form);
  const status = el("p", "vh"); status.setAttribute("role", "status"); main.appendChild(status);
  const box = el("div", "search-body"); main.appendChild(box);
  let tmr = 0, n = 0;
  const section = (title, extra) => { const h = el("div", "s-head"); h.appendChild(el("h2", "", title)); if (extra) h.appendChild(extra); box.appendChild(h); const ul = el("ul", "ulist"); box.appendChild(ul); return ul; };
  const idle = async my => {
    const rec = recentGet();
    const sg = await suggestions(10).catch(() => []);
    if (rec.length) await markFollowing(rec.map(r => r.id));
    if (my !== n || !main.contains(box)) return;
    box.replaceChildren(); status.textContent = "";
    if (rec.length){
      const ul = section("Recent", btn("link", "Clear", () => { try { localStorage.removeItem(RECENT); } catch (_){} idle(++n); announce("Recent searches cleared"); }));
      rec.forEach(u => ul.appendChild(personRow(u, () => recentAdd(u), true)));
    }
    if (sg.length){ const ul = section("Suggested"); sg.forEach(u => ul.appendChild(personRow(u, () => recentAdd(u), true))); }
    if (!rec.length && !sg.length){ const e = el("div", "empty"); e.appendChild(el("p", "", "Type a username to find someone.")); box.appendChild(e); }
  };
  const run = async () => {
    const q = inp.value.trim().replace(/^@+/, "").toLowerCase().slice(0, 30); searchText = inp.value; const my = ++n;
    if (!q) return idle(my);
    const { data, error } = await sb.rpc("cam_search_people", { q, p_limit: 20 });
    if (my !== n || !main.contains(box)) return;
    box.replaceChildren();
    if (error){ const e = el("p", "loading", "Couldn't search right now. "); e.appendChild(btn("link", "Try again", run)); box.appendChild(e); status.textContent = "Search failed."; return; }
    if (me) data.forEach(u => { if (u.following) following.add(u.id); else following.delete(u.id); });
    if (!data.length){ const e = el("div", "empty"); e.append(el("h2", "", "No one goes by that name"), el("p", "", "Check the spelling, or try part of the name.")); box.appendChild(e); status.textContent = "No results."; return; }
    const ul = el("ul", "ulist"); data.forEach(u => ul.appendChild(personRow(u, () => recentAdd(u), true))); box.appendChild(ul);
    status.textContent = data.length === 1 ? "1 result." : data.length + " results.";
  };
  inp.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(run, 250); });
  form.addEventListener("submit", e => { e.preventDefault(); clearTimeout(tmr); run(); });
  setTimeout(() => inp.focus({ preventScroll: true }), 30);
  await run();
}

/* Profile photo: pick or take one, then drag and pinch it into the circle. Gives a 400 × 400 JPEG. */
function cropPhoto(file){
  return new Promise(resolve => {
    if (!file) return resolve(null);
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); toast("Couldn't open that photo. Try a JPEG or PNG."); resolve(null); };
    img.onload = () => {
      let out = null;
      sheet("Move and scale", (card, close, onClose) => {
        onClose(() => { URL.revokeObjectURL(url); resolve(out); });
        card.appendChild(el("p", "", "Drag to move. Pinch, scroll or use the slider to zoom."));
        const S = 600, box = el("div", "crop"), cv = canvas(S, S), x = cv.getContext("2d");
        box.tabIndex = 0; box.setAttribute("role", "img"); box.setAttribute("aria-label", "Photo preview. Arrow keys move it, plus and minus zoom.");
        box.appendChild(cv); card.appendChild(box);
        const iw = img.naturalWidth, ih = img.naturalHeight, base = Math.min(iw, ih);
        let z = 1, cx = iw / 2, cy = ih / 2;
        const half = () => base / 2 / z;                       // half the visible square, in photo pixels
        const clamp = () => { const h = half(); cx = Math.min(Math.max(cx, h), iw - h); cy = Math.min(Math.max(cy, h), ih - h); };
        const draw = () => { clamp(); const h = half(); x.fillStyle = "#000"; x.fillRect(0, 0, S, S); x.drawImage(img, cx - h, cy - h, h * 2, h * 2, 0, 0, S, S); };
        const zr = el("div", "zoomrow"), zl = el("label", "", "Zoom"), zi = el("input"); zi.type = "range"; zi.min = "100"; zi.max = "500"; zi.value = "100"; zi.id = "cropZoom"; zl.htmlFor = "cropZoom";
        zr.append(zl, zi); card.appendChild(zr);
        const setZ = v => { z = Math.min(5, Math.max(1, v)); zi.value = String(Math.round(z * 100)); draw(); };
        zi.addEventListener("input", () => setZ(+zi.value / 100));
        const pts = new Map(); let last = null;
        const perPx = () => (half() * 2) / box.getBoundingClientRect().width;   // photo pixels per screen pixel
        const snap = () => { const a = [...pts.values()]; if (a.length === 1) return { x: a[0].x, y: a[0].y, d: 0 };
          return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) }; };
        box.addEventListener("pointerdown", e => { box.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = snap(); e.preventDefault(); });
        box.addEventListener("pointermove", e => {
          if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const now = snap(), k = perPx();
          cx -= (now.x - last.x) * k; cy -= (now.y - last.y) * k;
          if (now.d && last.d) z = Math.min(5, Math.max(1, z * now.d / last.d)), zi.value = String(Math.round(z * 100));
          last = now; draw();
        });
        const up = e => { pts.delete(e.pointerId); last = pts.size ? snap() : null; };
        box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
        box.addEventListener("wheel", e => { e.preventDefault(); setZ(z * Math.exp(-e.deltaY * .0015)); }, { passive: false });
        box.addEventListener("keydown", e => {
          const step = half() * .08, mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
          if (mv){ e.preventDefault(); cx += mv[0]; cy += mv[1]; draw(); }
          else if (e.key === "+" || e.key === "="){ e.preventDefault(); setZ(z * 1.1); }
          else if (e.key === "-"){ e.preventDefault(); setZ(z / 1.1); }
        });
        draw();
        const row = el("div", "twobtn"), use = btn("btn solid", "Use photo", async () => {
          use.disabled = true; clamp(); const h = half(), o = canvas(400, 400), ox = o.getContext("2d");
          ox.imageSmoothingQuality = "high"; ox.drawImage(img, cx - h, cy - h, h * 2, h * 2, 0, 0, 400, 400);
          try { out = await toBlob(o, "image/jpeg", .9); } catch (_){ out = null; }
          close();
        });
        row.append(btn("btn", "Cancel", close), use); card.appendChild(row);
      });
    };
    img.src = url;
  });
}
async function smallCopy(blob){
  const im = await createImageBitmap(blob), c = canvas(96, 96), x = c.getContext("2d");
  x.imageSmoothingQuality = "high"; x.drawImage(im, 0, 0, 96, 96); if (im.close) im.close();
  return toBlob(c, "image/jpeg", .86);
}
const setupKey = () => "cam-setup-" + me.id;
function needsSetup(){
  if (!me || me.avatar || me.bio) return false;
  try { if (localStorage.getItem(setupKey())) return false; } catch (_){ return false; }
  return Date.now() - new Date(me.created_at).getTime() < 7 * 864e5;   // only new accounts
}
/* Edit profile (and, for new accounts, "Set up your profile"): photo + bio. Nothing changes until Save. */
function editProfile(setup, start){
  if (setup){ try { localStorage.setItem(setupKey(), "1"); } catch (_){} }
  return new Promise(resolve => {
    sheet(setup ? "Set up your profile" : "Edit profile", (card, close, onClose) => {
      onClose(() => { AVS.cleanup(); if (bp && bp.url && bp.url.startsWith("blob:")) URL.revokeObjectURL(bp.url); resolve(); });
      if (setup) card.appendChild(el("p", "", "Add a photo and a few words about you. You can change both any time."));
      // the camera needs the whole screen: Edit profile closes, then comes back with the new picture
      const AVS = avatarSection(setup, () => close(), r => editProfile(setup, r), start); card.appendChild(AVS.el);
      const NS = setup ? null : nameStylePicker(me.name_style), UN = setup ? null : usernameField(v => NS.setName(v)); if (NS) card.append(UN.el, NS.el);
      let bp = null;   // a banner change waiting for Save: "remove", or { kind: "photo" | "video" | "post", ... }
      if (!setup){
        const bnBox = el("div", "ep-bn"), prev = el("div", "bn-prev"), bo = el("div", "opts");
        prev.setAttribute("role", "img");
        const bf = el("input"), vf = el("input");
        bf.type = vf.type = "file"; bf.accept = "image/*"; vf.accept = "video/*"; bf.hidden = vf.hidden = true;
        const setBp = r => { if (bp && bp.url && bp.url.startsWith("blob:")) URL.revokeObjectURL(bp.url); bp = r; showBn(); };
        bf.addEventListener("change", async () => { const f = bf.files && bf.files[0]; bf.value = ""; const r = await bannerPhoto(f); if (r) setBp(r); });
        vf.addEventListener("change", async () => { const f = vf.files && vf.files[0]; vf.value = ""; const r = await bannerVideo(f); if (r) setBp(r); });
        const bRmB = btn("link", "Remove banner", () => setBp("remove"));
        bo.append(btn("link", "Upload a photo", () => bf.click()),
          btn("link", "Upload a video", () => { if (!canEncode()) return toast("This browser can't make video banners. Use a photo or one of your posts."); vf.click(); }),
          btn("link", "Use one of my posts", async () => { const r = await bannerPost(); if (r) setBp(r); }), bRmB, bf, vf);
        const showBn = () => {
          const cur = bp === "remove" ? null : bp || (me.banner_kind ? { kind: me.banner_kind, focus: me.banner_focus,
            url: me.banner_kind === "photo" ? MEDIA + me.banner : me.banner_kind === "video" ? MEDIA + me.banner_poster : me.banner_post && me.banner_post.poster ? MEDIA + me.banner_post.poster : "" } : null);
          prev.replaceChildren(); bRmB.hidden = !cur;
          if (!cur){ prev.appendChild(el("span", "", "No banner")); prev.setAttribute("aria-label", "No banner"); return; }
          if (cur.url){ const im = el("img"); im.alt = ""; im.src = cur.url; im.style.objectPosition = focusPos(cur.focus); prev.appendChild(im); }
          const what = cur.kind === "photo" ? "Photo" : cur.kind === "video" ? "Video" + (cur.secs ? ", " + cur.secs.toFixed(1) + " s" : "") : "Your post, looping";
          prev.appendChild(el("span", "tag", what)); prev.setAttribute("aria-label", "Banner: " + what + (bp ? " (not saved yet)" : ""));
        };
        bnBox.append(el("h3", "", "Banner"), prev, bo); card.appendChild(bnBox); showBn();
      }
      let dmFrom = me.dm_from || "everyone", dmBox = null;   // who can message me
      let rmOff = !!me.remix_off, rmBox = null;              // can people remix my posts
      let sqPol = me.sq_policy || "everyone", sqBox = null;  // who can make a 21² with my posts
      if (!setup){
        dmBox = el("div", "ep-dm"); const h3 = el("h3", "", "Who can message me"), seg = el("div", "seg"), hint = el("p", "seg-l");
        h3.id = "dmFromH"; seg.setAttribute("role", "group"); seg.setAttribute("aria-labelledby", "dmFromH");
        [["everyone", "Everyone"], ["following", "Only people I follow"]].forEach(([k, l]) => { const b = btn("", l, () => { dmFrom = k; syncDm(); }); b.dataset.v = k; seg.appendChild(b); });
        const syncDm = () => { seg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === dmFrom)));
          hint.textContent = dmFrom === "everyone" ? "People you don't follow go to Requests and can send one message until you accept." : "Only people you follow can start a conversation with you."; };
        syncDm();
        dmBox.append(h3, seg, hint, btn("link", "Blocked accounts", () => blockedSheet()));
        rmBox = el("div", "ep-dm ep-rm"); const rh = el("h3", "", "Remixes"), rs = el("div", "seg"), rhint = el("p", "seg-l");
        rh.id = "rmH"; rs.setAttribute("role", "group"); rs.setAttribute("aria-labelledby", "rmH");
        [["on", "Allow remixes"], ["off", "Off"]].forEach(([k, l]) => { const b = btn("", l, () => { rmOff = k === "off"; syncRm(); }); b.dataset.v = k; rs.appendChild(b); });
        const syncRm = () => { rs.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String((b.dataset.v === "off") === rmOff)));
          rhint.textContent = rmOff ? "No one can remix your posts." : "People can use a post's look, layout and timing for their own, credited to you. You can turn it off on any post from its ⋯ menu."; };
        syncRm(); rmBox.append(rh, rs, rhint);
        sqBox = el("div", "ep-dm ep-sq"); const qh = el("h3"), qs = el("div", "seg"), qhint = el("p", "seg-l");
        qh.id = "sqPolH"; qh.append("Who can make a ", sqMark(), " with your posts"); qs.setAttribute("role", "group"); qs.setAttribute("aria-labelledby", "sqPolH");
        [["everyone", "Everyone"], ["following", "People you follow"], ["none", "No one"]].forEach(([k, l]) => { const b = btn("", l, () => { sqPol = k; syncSq(); }); b.dataset.v = k; qs.appendChild(b); });
        const syncSq = () => { qs.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === sqPol)));
          qhint.replaceChildren(sqPol === "none" ? "No one can make a 21² with your posts." : sqPol === "following" ? "Only people you follow can shoot their half beside your posts." : "Anyone can shoot their half beside your posts. You can turn it off on any post from its ⋯ menu."); };
        syncSq(); sqBox.append(qh, qs, qhint);
      }
      const f = el("form"), fl = el("div", "field"), lb = el("label", "", "Bio"), ta = el("textarea"), cnt = el("span", "bio-count");
      ta.id = "bioIn"; lb.htmlFor = "bioIn"; ta.maxLength = 150; ta.value = me.bio || ""; ta.rows = 3; ta.placeholder = "A few words about you";
      cnt.id = "bioCount"; cnt.setAttribute("aria-live", "polite"); ta.setAttribute("aria-describedby", "bioCount");
      const upd = () => { cnt.textContent = ta.value.length + " / 150"; }; ta.addEventListener("input", upd); upd();
      fl.append(lb, ta, cnt);
      const err = el("div", "err"); err.setAttribute("role", "alert");
      const save = el("button", "btn solid" + (setup ? "" : " block"), "Save"); save.type = "submit";
      f.append(fl); if (dmBox) f.appendChild(dmBox); if (rmBox) f.appendChild(rmBox); if (sqBox) f.appendChild(sqBox); f.appendChild(err);
      if (setup){ const row = el("div", "twobtn"); row.append(btn("btn", "Skip", close), save); f.appendChild(row); } else f.appendChild(save);
      card.appendChild(f);
      f.addEventListener("submit", async e => {
        e.preventDefault(); err.textContent = ""; save.disabled = true; save.textContent = "Saving…";
        const bio = ta.value.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 150);
        const oldAv = AVS.oldFiles(), put = [];
        try {
          if (UN) await UN.commit();   // first: if the name can't be used, nothing else has changed yet
          const row = { bio };
          if (!setup && dmFrom !== (me.dm_from || "everyone")) row.dm_from = dmFrom;
          if (!setup && rmOff !== !!me.remix_off) row.remix_off = rmOff;
          if (!setup && sqPol !== (me.sq_policy || "everyone")) row.sq_policy = sqPol;
          if (NS && NS.value !== (me.name_style || "plain")) row.name_style = NS.value;
          await AVS.commit(row, put);
          const oldBn = [me.banner, me.banner_poster].filter(Boolean);
          if (bp === "remove") Object.assign(row, { banner: null, banner_kind: null, banner_poster: null, banner_post_id: null, banner_focus: .5 });
          else if (bp){
            const base = me.id + "/banner-" + Date.now().toString(36);
            const up = async (p, b, type) => { const { error } = await sb.storage.from("cam").upload(p, b, { contentType: type, cacheControl: "31536000", upsert: false });
              if (error) throw new Error("Couldn't upload the banner. " + error.message); put.push(p); };
            if (bp.kind === "photo"){ await up(base + ".jpg", bp.blob, "image/jpeg"); Object.assign(row, { banner: base + ".jpg", banner_kind: "photo", banner_poster: null, banner_post_id: null }); }
            else if (bp.kind === "video"){ await up(base + "-poster.jpg", bp.poster, "image/jpeg"); await up(base + "." + bp.ext, bp.blob, bp.type);
              Object.assign(row, { banner: base + "." + bp.ext, banner_kind: "video", banner_poster: base + "-poster.jpg", banner_post_id: null }); }
            else Object.assign(row, { banner: null, banner_kind: "post", banner_poster: null, banner_post_id: bp.post.id });
            row.banner_focus = bp.focus;
          }
          const { error } = await sb.from("cam_profiles").update(row).eq("id", me.id);
          if (error) throw new Error(/own posts/.test(error.message) ? "You can only use one of your own posts as a banner." : "Couldn't save your profile. Try again.");
          if (bp && oldBn.length) sb.storage.from("cam").remove(oldBn);   // the old banner's files go
          if (oldAv.length) sb.storage.from("cam").remove(oldAv);   // the old picture's files go (cover, small cover, both sprite sheets)
          me.bio = bio; ["avatar", "name_style", "avatar_sprite", "avatar_sprite_sm", "avatar_frames", "avatar_fps", "avatar_bounce"].forEach(k => { if (k in row) me[k] = row[k]; }); if ("dm_from" in row) me.dm_from = row.dm_from; if ("remix_off" in row) me.remix_off = row.remix_off; if ("sq_policy" in row) me.sq_policy = row.sq_policy;
          if ("banner_kind" in row){ ["banner", "banner_kind", "banner_poster", "banner_post_id", "banner_focus"].forEach(k => { me[k] = row[k]; }); me.banner_post = bp && bp.kind === "post" ? bp.post : null; }
          if (AVS.pend) refreshAvatars(me);
          close(); toast(setup ? "Profile set up" : "Profile saved");
          if (!setup && (current === "me" || current === "u/" + me.username)) route();
        } catch (x){
          if (put.length) sb.storage.from("cam").remove(put);
          err.textContent = x.message || "Couldn't save your profile."; save.disabled = false; save.textContent = "Save";
        }
      });
    });
  });
}

/* ===================================================================
   Profile banner: a photo, a looping video, or one of your posts looping.
   Shown 16:9 behind the top of the profile; a little shorter on wide screens, where banner_focus picks the part kept in view.
   =================================================================== */
const BN_W = 1600, BN_H = 900, BN_VW = 1280, BN_VH = 720, BN_MAX = 6 * 1048576, BN_SECS = 10;
const BN_BAND = (16 / 9) / (560 / 260);   // share of the banner's height a wide screen shows
const calmMotion = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
const focusPos = f => "50% " + Math.round(Math.min(1, Math.max(0, f == null ? .5 : +f)) * 100) + "%";
const bnIO = hasIO ? new IntersectionObserver(es => es.forEach(e => { const v = e.target; if (e.isIntersecting) v._go && v._go(); else v.pause(); })) : null;
function bannerEl(u){
  const k = u.banner_kind, post = k === "post" ? u.banner_post : null;
  if (!k || (k === "post" ? !(post && post.path && post.kind === "loop") : !u.banner || (k === "video" && !u.banner_poster))) return null;
  const b = el("div", "bn"), pos = focusPos(u.banner_focus); b.setAttribute("aria-hidden", "true");
  const still = path => { const im = el("img"); im.alt = ""; im.decoding = "async"; im.setAttribute("fetchpriority", "high"); im.style.objectPosition = pos; im.src = MEDIA + path; return im; };
  if (k === "photo") b.appendChild(still(u.banner));
  else if (k === "video"){
    const im = still(u.banner_poster); b.appendChild(im);   // the poster frame shows at once; the video loads after it
    if (!calmMotion()){
      const v = el("video"); v.className = "bnv"; v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.controls = false; v.preload = "none"; v.tabIndex = -1;
      ["muted", "playsinline", "disablepictureinpicture", "disableremoteplayback"].forEach(a => v.setAttribute(a, ""));
      v.style.objectPosition = pos;
      let ready = false, want = !bnIO;
      v._go = () => { want = true; if (!ready) return; if (!v.getAttribute("src")){ v.preload = "auto"; v.src = MEDIA + u.banner; } const pr = v.play(); if (pr) pr.catch(() => {}); };
      v.addEventListener("playing", () => v.classList.add("on"));
      v.addEventListener("error", () => v.remove());   // can't play it: the poster stays
      const start = () => { if (ready) return; ready = true; if (want) v._go(); };
      im.addEventListener("load", start); im.addEventListener("error", start); setTimeout(start, 1500);
      b.appendChild(v); if (bnIO) bnIO.observe(v);
    }
  } else {
    const L = makeLoop(post, "", false); L.cv.removeAttribute("role"); L.cv.removeAttribute("aria-label"); L.cv.style.objectPosition = pos; b.appendChild(L.cv);
    if (!calmMotion()){ if (hasIO){ nearIO.observe(L.cv); seeIO.observe(L.cv); } else playL(L); }
  }
  return b;
}
function profMenu(prof){
  sheet("@" + prof.username, (card, close) => {
    const m = el("div", "menu"); card.appendChild(m);
    const blocked = dmBlocked.has(prof.id);
    m.append(btn("", (blocked ? "Unblock @" : "Block @") + prof.username, () => { close();
        if (blocked) setBlock(prof, false).then(done => { if (done) route(); }); else confirmBlock(prof, () => route()); }),
      dailyMuteItem(prof, close), btn("", "Report profile", () => { close(); report({ profile_id: prof.id }, "profile"); }), btn("", "Cancel", close));
  });
}
/* The 16:9 frame used to crop banner photos and videos: drag, pinch, scroll or slider to zoom, arrow keys too. */
function cropArea(card, src, iw, ih){
  const S = 800, SH = 450, box = el("div", "crop wide"), cv = canvas(S, SH), x = cv.getContext("2d"), band = el("div", "band");
  box.tabIndex = 0; box.setAttribute("role", "img"); box.setAttribute("aria-label", "Banner preview. Arrow keys move it, plus and minus zoom.");
  box.append(cv, band); card.appendChild(box);
  const bw = Math.min(iw, ih * 16 / 9), bh = bw * 9 / 16;
  let z = 1, cx = iw / 2, cy = ih / 2, fo = .5;
  const hw = () => bw / 2 / z, hh = () => bh / 2 / z;
  const clamp = () => { cx = Math.min(Math.max(cx, hw()), iw - hw()); cy = Math.min(Math.max(cy, hh()), ih - hh()); };
  const draw = () => { clamp(); x.fillStyle = "#000"; x.fillRect(0, 0, S, SH); try { x.drawImage(src, cx - hw(), cy - hh(), hw() * 2, hh() * 2, 0, 0, S, SH); } catch (_){} };
  const zr = el("div", "zoomrow"), zl = el("label", "", "Zoom"), zi = el("input"); zi.type = "range"; zi.min = "100"; zi.max = "500"; zi.value = "100"; zi.id = "bnZoom"; zl.htmlFor = "bnZoom";
  zr.append(zl, zi); card.appendChild(zr);
  const setZ = v => { z = Math.min(5, Math.max(1, v)); zi.value = String(Math.round(z * 100)); draw(); };
  zi.addEventListener("input", () => setZ(+zi.value / 100));
  const pts = new Map(); let last = null;
  const perPx = () => (hw() * 2) / box.getBoundingClientRect().width;
  const snap = () => { const a = [...pts.values()]; if (a.length === 1) return { x: a[0].x, y: a[0].y, d: 0 };
    return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) }; };
  box.addEventListener("pointerdown", e => { box.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = snap(); e.preventDefault(); });
  box.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = snap(), k = perPx(); cx -= (now.x - last.x) * k; cy -= (now.y - last.y) * k;
    if (now.d && last.d) z = Math.min(5, Math.max(1, z * now.d / last.d)), zi.value = String(Math.round(z * 100));
    last = now; draw();
  });
  const up = e => { pts.delete(e.pointerId); last = pts.size ? snap() : null; };
  box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
  box.addEventListener("wheel", e => { e.preventDefault(); setZ(z * Math.exp(-e.deltaY * .0015)); }, { passive: false });
  box.addEventListener("keydown", e => {
    const sx = hw() * .08, sy = hh() * .08, mv = { ArrowLeft: [-sx, 0], ArrowRight: [sx, 0], ArrowUp: [0, -sy], ArrowDown: [0, sy] }[e.key];
    if (mv){ e.preventDefault(); cx += mv[0]; cy += mv[1]; draw(); }
    else if (e.key === "+" || e.key === "="){ e.preventDefault(); setZ(z * 1.1); }
    else if (e.key === "-"){ e.preventDefault(); setZ(z / 1.1); }
  });
  card.appendChild(el("p", "seg-l", "Wide screens show a little less height (between the dashed lines). Keep in view:"));
  const seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Keep in view on wide screens");
  const setF = () => { seg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.f === fo))); band.style.top = ((1 - BN_BAND) * fo * 100) + "%"; band.style.height = (BN_BAND * 100) + "%"; };
  [["Top", 0], ["Middle", .5], ["Bottom", 1]].forEach(([l, v]) => { const b = btn("", l, () => { fo = v; setF(); }); b.dataset.f = String(v); seg.appendChild(b); });
  card.appendChild(seg); setF(); draw();
  return { draw, rect: () => { clamp(); return [cx - hw(), cy - hh(), hw() * 2, hh() * 2]; }, focus: () => fo };
}
/* Banner photo: crop to 16:9, saved as a 1600 × 900 JPEG */
function bannerPhoto(file){
  return new Promise(resolve => {
    if (!file) return resolve(null);
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); toast("Couldn't open that photo. Try a JPEG or PNG."); resolve(null); };
    img.onload = () => {
      let out = null;
      sheet("Banner photo", (card, close, onClose) => {
        onClose(() => { URL.revokeObjectURL(url); resolve(out); });
        card.appendChild(el("p", "", "Drag to position. Pinch, scroll or use the slider to zoom."));
        const A = cropArea(card, img, img.naturalWidth, img.naturalHeight);
        const row = el("div", "twobtn"), use = btn("btn solid", "Use photo", async () => {
          use.disabled = true; const r = A.rect(), o = canvas(BN_W, BN_H), ox = o.getContext("2d");
          ox.imageSmoothingQuality = "high"; ox.drawImage(img, r[0], r[1], r[2], r[3], 0, 0, BN_W, BN_H);
          try { const blob = await toBlob(o, "image/jpeg", .85); out = { kind: "photo", blob, url: URL.createObjectURL(blob), focus: A.focus() }; }
          catch (_){ toast("Couldn't make the banner. Try another photo."); }
          close();
        });
        row.append(btn("btn", "Cancel", close), use); card.appendChild(row);
      });
    };
    img.src = url;
  });
}
const canEncode = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && pickMime());
function seekTo(v, t){
  return new Promise(r => {
    if (Math.abs(v.currentTime - t) < .02 && v.readyState >= 2) return r();
    const k = setTimeout(r, 4000); v.addEventListener("seeked", () => { clearTimeout(k); r(); }, { once: true }); v.currentTime = t;
  });
}
/* Re-encode the chosen part, cropped, at 1280 × 720 with no sound: MP4 if this browser can record it, WebM if not. Kept under 6 MB. */
async function encodeBanner(v, rect, t0, t1, onProg, cancelled){
  const mime = pickMime(); if (!mime) throw new Error("nomime");
  const type = mime.split(";")[0], ext = type === "video/mp4" ? "mp4" : "webm", dur = t1 - t0;
  const o = canvas(BN_VW, BN_VH), ox = o.getContext("2d"); ox.imageSmoothingQuality = "high";
  const draw = () => ox.drawImage(v, rect[0], rect[1], rect[2], rect[3], 0, 0, BN_VW, BN_VH);
  await seekTo(v, t0); draw();
  const poster = await toBlob(o, "image/jpeg", .85);   // the first frame
  const once = bps => new Promise((res, rej) => {
    const st = o.captureStream(30), parts = []; let r, ended = false;
    try { r = new MediaRecorder(st, { mimeType: mime, videoBitsPerSecond: bps }); } catch (e){ st.getTracks().forEach(t => t.stop()); return rej(e); }
    const finish = () => { if (ended) return; ended = true; v.pause(); draw(); try { r.stop(); } catch (_){} };
    const guard = setTimeout(finish, dur * 1000 + 20000);
    r.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
    r.onstop = () => { clearTimeout(guard); st.getTracks().forEach(t => t.stop()); if (cancelled()) rej(new Error("cancel")); else res(new Blob(parts, { type })); };
    r.onerror = e => { clearTimeout(guard); ended = true; rej(e.error || new Error("rec")); };
    seekTo(v, t0).then(() => {
      draw(); r.start(1000);
      Promise.resolve(v.play()).then(() => {
        const step = () => {
          if (ended) return;
          if (cancelled() || v.ended || v.currentTime >= t1) return finish();
          draw(); onProg(Math.min(.99, Math.max(0, v.currentTime - t0) / dur));
          requestAnimationFrame(step);
        };
        step();
      }, e => { clearTimeout(guard); ended = true; try { r.stop(); } catch (_){} rej(e); });
    });
  });
  let bps = Math.min(5e6, Math.floor(BN_MAX * 8 * .7 / dur)), blob = await once(bps);
  if (blob.size > BN_MAX){ bps = Math.floor(bps * .5); onProg(0); blob = await once(bps); }
  if (blob.size > BN_MAX) throw new Error("big");
  if (!blob.size) throw new Error("empty");
  onProg(1);
  return { blob, poster, type, ext };
}
/* Banner video: trim to 10 seconds or less, crop to 16:9, then re-encode it here on the phone */
function bannerVideo(file){
  return new Promise(resolve => {
    if (!file) return resolve(null);
    const CANT = "This phone can't process that video. Try an MP4 from your camera, or use a photo.";
    const url = URL.createObjectURL(file), v = el("video");
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
    let settled = false;
    const drop = () => { v.pause(); v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); };
    const fail = m => { if (settled) return; settled = true; clearTimeout(k); drop(); toast(m); resolve(null); };
    const k = setTimeout(() => fail(CANT), 20000);
    v.addEventListener("error", () => fail(CANT));
    v.addEventListener("loadeddata", async () => {
      if (settled) return;
      if (v.duration === Infinity){ await seekTo(v, 1e7); await seekTo(v, 0); }   // some recorded videos only learn their length at the end
      if (settled) return;
      const dur = v.duration, vw = v.videoWidth, vh = v.videoHeight;
      if (!vw || !vh || !isFinite(dur) || dur <= 0) return fail(CANT);
      if (dur > 600) return fail("That video is too long. Pick one under 10 minutes; you can trim it to 10 seconds here.");
      settled = true; clearTimeout(k);
      let out = null, gone = false;
      sheet("Banner video", (card, close, onClose) => {
        onClose(() => { gone = true; drop(); resolve(out); });
        card.appendChild(el("p", "", "Choose up to 10 seconds, then drag and zoom to frame it. It plays muted, on a loop."));
        const A = cropArea(card, v, vw, vh);
        v.addEventListener("seeked", () => A.draw());
        const MIN = Math.min(1, dur);
        let t0 = 0, t1 = Math.min(dur, BN_SECS);
        const trim = el("div", "trim"), selB = el("div", "sel"), a = el("input"), b = el("input");
        [a, b].forEach(i => { i.type = "range"; i.min = "0"; i.max = String(dur); i.step = "0.1"; });
        a.id = "trimStart"; b.id = "trimEnd"; a.setAttribute("aria-label", "Start"); b.setAttribute("aria-label", "End");
        trim.append(el("div", "tr"), selB, a, b);
        const rd = el("div", "trim-r"), rdL = el("span"), rdR = el("span"); rd.append(rdL, rdR);
        const fmt = s => s.toFixed(1) + " s";
        const upd = () => { a.value = String(t0); b.value = String(t1); selB.style.left = (t0 / dur * 100) + "%"; selB.style.width = ((t1 - t0) / dur * 100) + "%";
          rdL.textContent = fmt(t0) + " – " + fmt(t1); rdR.textContent = fmt(t1 - t0) + " long"; a.setAttribute("aria-valuetext", fmt(t0)); b.setAttribute("aria-valuetext", fmt(t1)); };
        a.addEventListener("input", () => { t0 = Math.max(0, Math.min(+a.value, dur - MIN)); if (t1 - t0 > BN_SECS) t1 = t0 + BN_SECS; if (t1 - t0 < MIN) t1 = Math.min(dur, t0 + MIN); upd(); seekTo(v, t0); });
        b.addEventListener("input", () => { t1 = Math.min(dur, Math.max(+b.value, MIN)); if (t1 - t0 > BN_SECS) t0 = t1 - BN_SECS; if (t1 - t0 < MIN) t0 = Math.max(0, t1 - MIN); upd(); seekTo(v, t1); });
        b.addEventListener("change", () => seekTo(v, t0));
        card.append(trim, rd); upd();
        const prog = el("div", "prog"), bar = el("i"); prog.appendChild(bar); prog.hidden = true;
        prog.setAttribute("role", "progressbar"); prog.setAttribute("aria-label", "Processing the video"); prog.setAttribute("aria-valuemin", "0"); prog.setAttribute("aria-valuemax", "100");
        const pmsg = el("p", "pmsg"); pmsg.setAttribute("aria-live", "polite");
        const err = el("div", "err"); err.setAttribute("role", "alert");
        card.append(prog, pmsg, err);
        let lastSaid = -1;
        const setP = f => { const n = Math.round(f * 100); bar.style.width = n + "%"; prog.setAttribute("aria-valuenow", String(n));
          const said = Math.floor(n / 25) * 25; if (said !== lastSaid){ lastSaid = said; pmsg.textContent = "Processing… " + said + "%"; } };
        const row = el("div", "twobtn"), use = btn("btn solid", "Use video", async () => {
          use.disabled = a.disabled = b.disabled = true; err.textContent = ""; prog.hidden = false; lastSaid = -1; setP(0);
          try {
            const r = await encodeBanner(v, A.rect(), t0, t1, f => { if (!gone){ setP(f); A.draw(); } }, () => gone);
            out = Object.assign(r, { kind: "video", url: URL.createObjectURL(r.poster), focus: A.focus(), secs: t1 - t0 });
            close();
          } catch (x){
            if (gone) return;
            err.textContent = x && x.message === "big" ? "That part came out bigger than 6 MB. Choose a shorter part and try again." : "This phone couldn't process the video. Try a shorter clip, or use a photo.";
            prog.hidden = true; pmsg.textContent = ""; use.disabled = a.disabled = b.disabled = false;
          }
        });
        row.append(btn("btn", "Cancel", close), use); card.appendChild(row);
        A.draw();
      });
    });
    v.src = url;
  });
}
/* Banner from one of your own posts: it loops as the 21-photo sequence at the post's speed */
function bannerPost(){
  return new Promise(resolve => {
    let out = null, L = null;
    sheet("Use one of my posts", (card, close, onClose) => {
      onClose(() => { if (L) pauseL(L); resolve(out); });
      const body = el("div"); card.appendChild(body);
      const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); body.appendChild(ld);
      const pickStep = list => {
        if (L){ pauseL(L); L = null; }
        body.replaceChildren(el("p", "", "Pick a post. It loops in your banner at the post's own speed."));
        const g = el("div", "bnposts");
        list.forEach(p => { const t = btn("", "", () => posStep(p, list), "Use post: " + lookName(p.look, p.grade) + (p.caption ? ", " + p.caption : ""));
          const im = el("img"); im.alt = ""; im.loading = "lazy"; im.src = MEDIA + (p.poster || p.path); t.appendChild(im); g.appendChild(t); });
        body.append(g, btn("btn block", "Cancel", close));
        const f = g.querySelector("button"); if (f) f.focus({ preventScroll: true });
      };
      const posStep = (p, list) => {
        let fo = .5;
        body.replaceChildren(el("p", "", "Slide to choose which part of the post shows."));
        const box = el("div", "bnprev-post"); L = makeLoop(p, "Preview of your banner", false); L.cv.style.objectPosition = focusPos(fo); box.appendChild(L.cv); body.appendChild(box);
        if (!calmMotion()) playL(L);
        const zr = el("div", "zoomrow"), lb = el("label", "", "Position"), sl = el("input"); sl.type = "range"; sl.min = "0"; sl.max = "100"; sl.value = "50"; sl.id = "bnPos"; lb.htmlFor = "bnPos";
        zr.append(lb, sl); body.appendChild(zr);
        sl.addEventListener("input", () => { fo = +sl.value / 100; L.cv.style.objectPosition = focusPos(fo); });
        const row = el("div", "twobtn");
        row.append(btn("btn", "Back", () => pickStep(list)), btn("btn solid", "Use this post", () => { out = { kind: "post", post: p, url: MEDIA + (p.poster || p.path), focus: fo }; close(); }));
        body.appendChild(row); sl.focus({ preventScroll: true });
      };
      sb.from("cam_posts").select("id, kind, path, poster, fps, bounce, frames, timing, look, grade, caption, user_id").eq("user_id", me.id).eq("kind", "loop").eq("hidden", false)
        .order("created_at", { ascending: false }).limit(60).then(({ data, error }) => {
          if (error){ ld.textContent = "Couldn't load your posts. "; ld.appendChild(btn("link", "Close", close)); return; }
          if (!data.length){ const e = el("div", "empty"); e.append(el("h2", "", "No posts yet"), el("p", "", "Press Start to make your first post, then use it here.")); body.replaceChildren(e); return; }
          pickStep(data);
        });
    });
  });
}

function clearMain(){ dmLeave(); actView = null; live.clear(); const m = $("main"); motionOff(m); if (hasIO) m.querySelectorAll("canvas").forEach(c => { nearIO.unobserve(c); seeIO.unobserve(c); });
  m.querySelectorAll("video.bnv").forEach(v => { if (bnIO) bnIO.unobserve(v); v.pause(); v.removeAttribute("src"); v.load(); }); m.replaceChildren(); return m; }
let feedIO = null;
/* The feed's header: "Following" (or Explore / Search) on the left, small Explore and Search icons on the right.
   Signed-in people always open on Following; visitors, who have no Following feed, open on Explore. */
function feedKind(h){ if (h === "explore") return "explore"; return me ? "following" : "explore"; }
function feedHead(kind){
  const head = el("div", "fhead"), left = el("div", "fh-l"), right = el("div", "fh-r");
  if (kind !== "following" && me){ const b = btn("icon-btn fh-back", "", () => go("following"), "Back to Following"); b.title = "Back to Following"; b.appendChild(icon(IC.back)); left.appendChild(b); }
  left.appendChild(el("h1", "fh-title", kind === "following" ? "Following" : kind === "explore" ? "Explore" : "Search"));
  const ib = (k, label, ic) => { const b = btn("icon-btn fh-ic", "", () => go(k), label); b.title = label; b.dataset.go2 = k; b.appendChild(icon(ic)); if (k === kind) b.setAttribute("aria-current", "page"); right.appendChild(b); };
  if (kind !== "explore") ib("explore", "Explore", IC.compass);
  if (kind !== "search") ib("search", "Search", IC.search);
  head.append(left, right);
  return head;
}
/* Following: the order (and who reposted) comes from the database, then the posts themselves */
async function followingPage(from){
  const r = await sb.rpc("cam_following_ids", { p_limit: PAGE, p_offset: from });
  if (r.error) return r;
  const ids = (r.data || []).map(x => x.post_id); if (!ids.length) return { data: [], error: null };
  const q = await sb.from("cam_posts").select(COLS).in("id", ids);
  if (q.error) return q;
  const by = new Map((q.data || []).map(p => [p.id, p]));
  return { error: null, data: r.data.filter(x => by.has(x.post_id)).map(x => Object.assign({}, by.get(x.post_id),
    { reposted_by: x.reposted_by, reposted_by_avatar: x.reposted_by_avatar, reposted_by_no: x.reposted_by_no, reposted_by_style: x.reposted_by_style, reposted_others: x.reposted_others, sort_at: x.sort_at })) };
}
async function renderFeed(h){
  const main = clearMain(), tab = feedKind(h);
  main.appendChild(feedHead(tab));
  if (tab === "following" && me) main.append(dailyTray(), premStrip());
  if (tab === "explore" && !me){
    const sb_ = el("div", "join-bn"); sb_.append(el("p", "", "Sign up to see posts from people you follow."), btn("btn solid", "Sign up", async () => { if (await authSheet()) go("following"); }));
    main.appendChild(sb_);
  }
  if (tab === "explore") main.append(el("p", "lede", "Press Start. 21 photos become one post."), promptBanner(), shotBanner(), raceBanner());
  const list = el("div"); main.appendChild(list);
  const seen = new Set();   // posts already shown (picks at the top of Explore don't show again further down)
  const sentinel = el("div", "sentinel"); main.appendChild(sentinel);
  const loading = el("p", "loading", "Loading…"); loading.setAttribute("role", "status"); main.appendChild(loading);
  let from = 0, done = false, busyF = false;
  const page = async () => {
    if (busyF || done) return; busyF = true;
    // Explore starts with today's top post, then the weekly prompt's picks
    const [tops, picks] = tab === "explore" && from === 0 ? await Promise.all([loadTop(), loadPicks()]) : [[], []];
    let { data, error } = tab === "following"
      ? await followingPage(from)
      : await sb.from("cam_posts").select(COLS).eq("hidden", false).order("created_at", { ascending: false }).range(from, from + PAGE - 1);
    busyF = false;
    if (!main.contains(list)) return;
    if (error){ loading.textContent = "Couldn't load the feed. "; loading.appendChild(btn("link", "Try again", () => { loading.textContent = "Loading…"; page(); })); return; }
    if (from === 0 && !data.length && tab === "following"){
      done = true; const e = el("div", "empty"); e.append(el("h2", "", "Follow people to see their posts here"));
      // never blank: today's top post sits above the suggestions
      const [sg, tops] = await Promise.all([suggestions().catch(() => []), loadTop().catch(() => [])]);
      if (!main.contains(list)) return;
      if (tops && tops[0]){ await Promise.all([markLiked([tops[0].id]), markFollowing([tops[0].user_id]), markReposted([tops[0].id])]); list.appendChild(postCard(tops[0])); }
      loading.remove();
      if (sg.length){ const box = el("div", "sugg"); box.append(el("p", "sugg-h", "People posting on 21")); const ul = el("ul", "ulist"); sg.forEach(p => ul.appendChild(personRow(p))); box.appendChild(ul); e.appendChild(box); }
      else e.appendChild(el("p", "", "Find people in Explore and follow them."));
      e.appendChild(btn("btn solid", "Go to Explore", () => go("explore"))); list.appendChild(e); return;
    }
    if (from === 0 && !data.length){
      loading.remove(); const e = el("div", "empty"); e.append(el("h2", "", "No posts yet."), el("p", "", "Be the first to post one."));
      e.appendChild(btn("btn solid", "Start", () => go("camera"))); list.appendChild(e); done = true; return;
    }
    const got = data.length, first = tops.concat(picks.filter(k => !tops.some(t => t.id === k.id)));
    data = first.concat(data.filter(p => !seen.has(p.id) && !first.some(k => k.id === p.id)));
    data.forEach(p => seen.add(p.id));
    await Promise.all([markLiked(data.map(d => d.id)), markFollowing(data.map(d => d.user_id)), markReposted(data.map(d => d.id))]);
    data.forEach(p => list.appendChild(postCard(p)));
    from += got;
    if (got < PAGE){ done = true; loading.remove(); }
    else if (sentinel.getBoundingClientRect().top < innerHeight * 2) page();
  };
  if (feedIO) feedIO.disconnect();
  if (hasIO){ feedIO = new IntersectionObserver(es => { if (es[0].isIntersecting) page(); }, { rootMargin: "800px" }); feedIO.observe(sentinel); }
  await page();
  if (!hasIO && !done){ loading.textContent = ""; loading.appendChild(btn("btn", "Load more", page)); }
}
async function renderPost(id, commentId){
  const main = clearMain();
  main.appendChild(el("h1", "vh", "Post"));
  const [{ data }, top] = await Promise.all([sb.from("cam_posts").select(COLS).eq("id", id).maybeSingle(), loadTop(true)]);
  if (data && top && top.id === data.id) data.top_day = top.top_day;   // "Top today · Dec 14" while it's pinned
  if (!data){ const e = el("div", "empty"); e.append(el("h2", "", "This post isn't here anymore.")); e.appendChild(btn("btn", "See the feed", () => go("feed"))); main.appendChild(e); return; }
  await Promise.all([markLiked([data.id]), markFollowing([data.user_id]), markReposted([data.id])]);
  const card = postCard(data, true); main.appendChild(card);
  if (commentId && card._comments) card._comments(commentId);
  const b = el("div", "empty"); b.style.padding = "28px 16px"; b.appendChild(btn("btn", "See the whole feed", () => go("feed"))); main.appendChild(b);
}
async function renderProfile(username){
  const main = clearMain();
  if (!username){
    if (!me){
      const e = el("div", "empty"); e.append(el("h2", "", "Your profile"), el("p", "", "Make a username to post, like and comment."));
      e.appendChild(btn("btn solid", "Sign up or log in", () => authSheet())); main.appendChild(e); return;
    }
    username = me.username;
  }
  const { data: prof } = await sb.from("cam_profiles").select(PROF_COLS).eq("username", username).maybeSingle();
  if (prof && me && prof.id === me.id) Object.assign(me, prof);
  if (!prof){   // an old name? open the name they go by now
    const { data: now } = await sb.rpc("cam_find_username", { u: username });
    if (now && now !== username) return location.replace("#u/" + encodeURIComponent(now));
  }
  if (!prof){ const e = el("div", "empty"); e.append(el("h2", "", "No one goes by @" + username + " here.")); main.appendChild(e); return; }
  const TILE = "id, kind, path, poster, fps, bounce, frames, timing, look, grade, caption, like_count, created_at, user_id, live, sq_of, sq_layout, sq_pip, sq_lost, sq:sq_of(id, path, poster, frames, user_id, cam_profiles!cam_posts_user_id_fkey(username, name_style))";
  const pins = (Array.isArray(prof.pins) ? prof.pins : []).slice(0, PIN_MAX);
  const [{ data: posts }, { data: cols }, colls, { data: pinned }, { data: wasName }] = await Promise.all([
    sb.from("cam_posts").select(TILE).eq("user_id", prof.id).eq("hidden", false).order("created_at", { ascending: false }).limit(90),
    // posts they're a collaborator on (they accepted) show on their profile too
    sb.from("cam_collabs").select("post:cam_posts!cam_collabs_post_id_fkey(" + TILE + ", cam_profiles!cam_posts_user_id_fkey(username, name_style))").eq("user_id", prof.id).eq("status", "accepted").limit(90),
    loadCollections(prof.id),
    pins.length ? sb.from("cam_posts").select(TILE).in("id", pins).eq("user_id", prof.id).eq("hidden", false) : Promise.resolve({ data: [] }),
    sb.rpc("cam_name_was", { p_user: prof.id })
  ]);
  // pinned posts go first, in the order they were pinned, with a pin mark
  const pinList = pins.map(id => (pinned || []).find(p => p.id === id)).filter(Boolean).map(p => Object.assign(p, { pinned: true }));
  const list = pinList.concat((posts || []).filter(p => !pins.includes(p.id)).concat((cols || []).map(c => c.post).filter(p => p && !p.hidden).map(p => Object.assign(p, { by: p.cam_profiles && p.cam_profiles.username })))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 90 - pinList.length));
  const blocked = me && me.id !== prof.id ? await isBlocked(prof.id) : false;
  if (me && me.id !== prof.id) await markFollowing([prof.id]);
  const head = el("section", "prof"), top = el("div", "prof-top"), who = el("div", "prof-who"), stats = el("div", "stats");
  const np = el("span", "stat"); np.append(el("b", "", String(list.length)), document.createTextNode(list.length === 1 ? " post" : " posts"));
  stats.append(np, el("span", "", "·"), countBtn(prof.id, "followers", prof.follower_count, () => followList(prof, "followers")), el("span", "", "·"), countBtn(prof.id, "following", prof.following_count, () => followList(prof, "following")));
  if (!blocked) stats.appendChild(streakChip(prof));
  who.append(nameEl("h1", prof, { size: "lg", motion: true })); if (wasName){ top.classList.add("has-was"); who.appendChild(el("p", "was-name", "was @" + wasName)); } who.appendChild(stats);
  const bn = bannerEl(prof); if (bn){ head.classList.add("has-bn"); head.append(bn, el("div", "bn-sp")); }
  let pav = avatarEl(prof, 88, { anim: true });
  if (isLoopAv(prof)){ const b = btn("prof-av", "", () => avViewer(prof), "Play @" + prof.username + "'s profile picture"); b.appendChild(pav); pav = b; }
  pav = dailyProfAv(prof, pav);
  top.append(pav, who); head.appendChild(top);

  if (prof.bio){ const b = el("p", "bio"); b.appendChild(richText(prof.bio)); head.appendChild(b); }
  if (blocked) head.appendChild(el("p", "bio", "You blocked @" + prof.username + ". They can't message you, and you don't see their posts."));
  const acts = el("div", "acts");
  if (me && me.id === prof.id){
    acts.append(btn("btn", "Edit profile", () => editProfile(false)), btn("btn", "Community rules", rulesSheet), btn("btn", "Log out", async () => { await sb.auth.signOut(); me = null; liked.clear(); following.clear(); reposted.clear(); toast("Logged out"); go("feed"); }));
    const mm = btn("icon-btn prof-more", "", myMenu, "More options"); mm.appendChild(icon(IC.dots)); acts.appendChild(mm);
  } else {
    const more = btn("icon-btn prof-more", "", () => profMenu(prof), "More options for @" + prof.username); more.appendChild(icon(IC.dots));
    if (blocked) acts.append(btn("btn", "Unblock", async () => { if (await setBlock(prof, false)) route(); }, "Unblock @" + prof.username), more);
    else acts.append(followBtn(prof, "prof"), btn("btn", "Message", () => openChat(prof), "Message @" + prof.username), more);
  }
  head.appendChild(acts);
  main.appendChild(head);
  const pkey = "cam-ptab-" + prof.username; let ptab = "posts"; try { const t = sessionStorage.getItem(pkey); if (t === "reposts" || t === "looks") ptab = t; } catch (_){}
  const tabs = el("div", "ftabs ptabs three"); tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", "Show");
  const body = el("div");
  [["posts", "Posts"], ["reposts", "Reposts"], ["looks", "Looks"]].forEach(([k, label]) => { const b = btn("", "", () => show(k)); b.dataset.ptab = k; b.appendChild(el("span", "", label)); tabs.appendChild(b); });
  const mineP = !!(me && me.id === prof.id);
  if (colls && (colls.length || mineP) && !blocked) main.appendChild(collectionRow(prof, colls, mineP));
  if (!blocked) main.append(setsRow(prof), premStrip(prof.id));
  main.append(tabs, body);
  let shown = 0;
  const show = async k => {
    ptab = k; try { sessionStorage.setItem(pkey, k); } catch (_){}
    tabs.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.ptab === k)));
    const my = ++shown; live.clear(); body.replaceChildren();
    if (k === "posts"){
      if (!list.length){ const e = el("div", "empty"); e.appendChild(el("p", "", me && me.id === prof.id ? "You haven't posted yet. Press Start." : "No posts yet.")); body.appendChild(e); return; }
      body.appendChild(postGrid(list)); return;
    }
    if (k === "looks"){ await looksList(prof, body); return; }
    const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); body.appendChild(ld);
    const { data, error } = await sb.from("cam_reposts").select("created_at, post:cam_posts!cam_reposts_post_id_fkey(id, kind, path, poster, fps, bounce, frames, timing, look, grade, caption, like_count, user_id, sq_of, sq_layout, sq_pip, sq_lost, sq:sq_of(id, path, poster, frames, user_id, cam_profiles!cam_posts_user_id_fkey(username, name_style)))")
      .eq("user_id", prof.id).order("created_at", { ascending: false }).limit(90);
    if (my !== shown || !main.contains(body)) return;
    body.replaceChildren();
    if (error){ const e = el("p", "loading", "Couldn't load reposts. "); e.appendChild(btn("link", "Try again", () => show("reposts"))); body.appendChild(e); return; }
    const rp = (data || []).map(r => r.post).filter(Boolean);
    if (!rp.length){ const e = el("div", "empty"); e.appendChild(el("p", "", "No reposts yet.")); body.appendChild(e); return; }
    body.appendChild(postGrid(rp));
  };
  show(ptab);
}
function postGrid(list){
  const grid = el("div", "grid"); grid.setAttribute("role", "list");
  list.forEach(p => {
    if (p.live === false) return;   // a premiere waiting to go out shows in the Premieres strip instead
    const item = el("div"); item.setAttribute("role", "listitem"); item.style.display = "contents";
    const tile = btn("tile"); item.appendChild(tile);
    tile.setAttribute("aria-label", (p.pinned ? "Pinned. " : "") + (p.daily ? "Daily, plays here" : isSq(p) ? "Open 21²" + (p.sq && p.sq.cam_profiles ? " with @" + p.sq.cam_profiles.username : "") : "Open post") + (p.by ? " by @" + p.by + ", a collab" : p.from ? " by @" + p.from : "") + ": " + lookName(p.look, p.grade) + (p.caption ? ", " + p.caption : ""));
    if (p.pinned){ const t = el("span", "tile-pin"); t.appendChild(icon(IC.pin)); t.setAttribute("aria-hidden", "true"); tile.appendChild(t); }
    if (p.by){ const t = el("span", "tile-with"); t.appendChild(icon(IC.people)); t.setAttribute("aria-hidden", "true"); tile.appendChild(t); }
    if (isSq(p)){ const t = el("span", "tile-sq"); t.appendChild(sqMark()); t.setAttribute("aria-hidden", "true"); tile.appendChild(t); }
    const im = el("img"); im.src = MEDIA + (p.poster || p.path); im.alt = ""; im.loading = "lazy"; tile.appendChild(im);
    let L = null;
    const mk = () => { L = makeLoop(p, "", false); L.cv.setAttribute("aria-hidden", "true"); L.cv.removeAttribute("role"); tile.appendChild(L.cv); };
    if (sqPart(p)){ mk(); tile.classList.add("sq-tile"); }   // a 21²: the cover shows both halves
    const start = () => { if (p.kind !== "loop") return; if (!L) mk();
      L.start = performance.now(); L.last = -1; playL(L); tile.classList.add("playing"); };
    const stop = () => { if (!L) return; pauseL(L); dropSheet(L); tile.classList.remove("playing"); };
    tile._stop = stop;
    tile.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") start(); });
    tile.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") stop(); });
    tile.addEventListener("focus", () => { if (tile.matches(":focus-visible")) start(); });
    tile.addEventListener("blur", stop);
    let pt = "mouse"; tile.addEventListener("pointerdown", e => { pt = e.pointerType; });
    tile.addEventListener("click", () => {
      if (p.daily){ tile.classList.contains("playing") ? stop() : start(); return; }   // a Daily in a set plays where it is
      if (pt === "touch" && p.kind === "loop" && !tile.classList.contains("playing")){ grid.querySelectorAll(".tile.playing").forEach(t => t._stop && t._stop()); start(); pt = "mouse"; return; }
      go("p/" + p.id);
    });
    grid.appendChild(item);
  });
  return grid;
}
