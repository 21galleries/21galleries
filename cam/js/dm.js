/* 21 Cam: dm.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Direct messages: #messages (the inbox) and #messages/<id> (one conversation).
   Messages are private: the database only ever hands them to the two people in the conversation,
   and every rule (requests, blocks, bans, rate limits) is checked there, not just here.
   =================================================================== */
const MSG_COLS = "id, conversation_id, sender_id, body, post_id, daily_id, created_at, deleted_at, daily:cam_dailies!cam_messages_daily_id_fkey(id, user_id, poster, expires_at), post:cam_posts!cam_messages_post_id_fkey(id, kind, path, poster, fps, bounce, frames, timing, look, grade, caption, user_id, like_count, hide_likes, playback, alt_text, sq_of, sq_layout, sq_pip, sq_lost, sq:sq_of(id, path, poster, frames, user_id, cam_profiles!cam_posts_user_id_fkey(username, name_style)), cam_profiles!cam_posts_user_id_fkey(username, name_style))";
const DM_PAGE = 30, DM_GROUP_MS = 3 * 60000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let dmUnread = { primary: 0, requests: 0 }, dmCh = null, dmChFor = null, dmLiveOk = false, chat = null, dmInboxView = null, unreadTmr = 0;
const dmBlocked = new Set();   // people I blocked, as far as this page knows

/* The database's own messages are already written for people; anything else gets a plain fallback. */
const DM_SAY = /isn't taking messages|Unblock @|can't message|new conversations a day|isn't available|can't send messages|one message until|Accept the request|too fast|messages this hour|Write a message|post isn't available|only report messages|report your own|block up to/;
function dmErr(e, fallback){
  const m = (e && e.message) || "";
  if (DM_SAY.test(m)) return m;
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "You're offline. Check your connection and try again.";
  return fallback;
}
function dmBadge(){
  const b = $("dmBtn"); if (!b) return;
  const n = me ? dmUnread.primary : 0, s = b.querySelector(".dm-badge");
  s.hidden = !n; s.textContent = n > 99 ? "99+" : String(n);
  b.setAttribute("aria-label", n ? "Messages, " + n + " unread" : "Messages");
}
function refreshUnread(soon){
  clearTimeout(unreadTmr);
  const run = async () => {
    if (!me){ dmUnread = { primary: 0, requests: 0 }; return dmBadge(); }
    const { data, error } = await sb.rpc("cam_unread_count");
    if (error || !data || !me) return;
    dmUnread = { primary: +data.primary || 0, requests: +data.requests || 0 }; dmBadge();
    if (dmInboxView) dmInboxView.counts();
  };
  if (soon) unreadTmr = setTimeout(run, 400); else run();
}
/* One live channel per signed-in person. Realtime checks the same read rules, so only your own conversations arrive. */
function dmStart(){
  if (!me) return dmStop();
  refreshUnread(); refreshActivity();
  if (dmCh && dmChFor === me.id) return;
  dmStop(true); dmChFor = me.id;
  dmCh = sb.channel("cam-inbox:" + me.id)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "cam_messages" }, ev => dmEvent("insert", ev.new))
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "cam_messages" }, ev => dmEvent("update", ev.new))
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "cam_conversation_members" }, ev => dmEvent("member", ev.new))
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "cam_notifications", filter: "user_id=eq." + me.id }, ev => actEvent(ev.new))
    .subscribe(s => { dmLiveOk = s === "SUBSCRIBED"; });
}
function dmStop(keepBadge){
  if (dmCh){ sb.removeChannel(dmCh); dmCh = null; } dmChFor = null; dmLiveOk = false;
  if (!keepBadge){ dmUnread = { primary: 0, requests: 0 }; dmBadge(); actUnread = 0; actBadge(); }
}
function dmEvent(kind, row){
  if (!row || !me) return;
  if (chat && row.conversation_id === chat.cid) chat.event(kind, row);
  if (kind !== "member" || row.user_id === me.id) refreshUnread(true);
  if (dmInboxView) dmInboxView.soon();
}
function dmLeave(){
  if (chat){ chat.destroy(); chat = null; }
  dmInboxView = null; document.body.classList.remove("in-chat");
}

/* Open the conversation with someone, starting it if needed (the database applies their "who can message me" setting and blocks). */
async function openChat(u){
  if (!(await needMe("Sign up to send messages."))) return;
  if (!u || u.id === me.id) return;
  const { data, error } = await sb.rpc("cam_start_conversation", { other: u.id });
  if (error || !data) return toast(dmErr(error, "Couldn't open the conversation. Try again."));
  go("messages/" + data);
}

/* Blocking */
async function isBlocked(uid){
  if (!me) return false;
  const { data } = await sb.from("cam_blocks").select("blocked_id").eq("blocked_id", uid).maybeSingle();
  if (data) dmBlocked.add(uid); else dmBlocked.delete(uid);
  return !!data;
}
async function setBlock(u, on){
  if (!(await needMe("Sign up to block accounts."))) return false;
  const r = on ? await sb.from("cam_blocks").insert({ blocked_id: u.id }) : await sb.from("cam_blocks").delete().eq("blocked_id", u.id);
  if (r.error && !(on && /duplicate/i.test(r.error.message))){ toast(dmErr(r.error, on ? "Couldn't block @" + u.username + ". Try again." : "Couldn't unblock @" + u.username + ". Try again.")); return false; }
  if (on){
    dmBlocked.add(u.id);
    if (following.delete(u.id)){ me.following_count = Math.max(0, (me.following_count || 0) - 1); bumpCount(me.id, "following", -1); bumpCount(u.id, "followers", -1); }
    syncFollow(u.id);
  } else dmBlocked.delete(u.id);
  toast(on ? "Blocked @" + u.username : "Unblocked @" + u.username);
  refreshUnread(true);
  return true;
}
function confirmBlock(u, after){
  confirmSheet("Block @" + u.username + "?", "They can't message you, neither of you will follow the other, and you won't see their posts, comments or reposts. They aren't told.", "Block",
    async () => { if (await setBlock(u, true) && after) after(); });
}
function blockedSheet(){
  sheet("Blocked accounts", card => {
    const ul = el("ul", "ulist"), st = el("p", "loading", "Loading…"); st.setAttribute("role", "status"); card.append(ul, st);
    const none = () => { st.hidden = false; st.textContent = "You haven't blocked anyone."; };
    (async () => {
      const { data, error } = await sb.from("cam_blocks").select("created_at, p:cam_profiles!cam_blocks_blocked_id_fkey(id, username, avatar, member_no, name_style)").order("created_at", { ascending: false }).limit(200);
      if (error){ st.textContent = "Couldn't load the list. Try again later."; return; }
      const list = (data || []).map(r => r.p).filter(Boolean);
      if (!list.length) return none();
      st.hidden = true;
      list.forEach(u => {
        const li = el("li"), w = el("span", "who"); w.append(avatarEl(u, 44), nameEl("span", u));
        const ub = btn("btn fbtn", "Unblock", async () => { ub.disabled = true; if (await setBlock(u, false)){ li.remove(); if (!ul.children.length) none(); } else ub.disabled = false; }, "Unblock @" + u.username);
        li.append(w, ub); ul.appendChild(li);
      });
    })();
  });
}

/* Pick a person: recent conversations first, then search. Used by New message and Send to… */
function pickPerson(title, onPick){
  sheet(title, (card, close) => {
    const form = el("form", "search-bar"); form.setAttribute("role", "search");
    const inp = el("input"); inp.type = "search"; inp.id = "ppIn"; inp.placeholder = "Search people"; inp.autocomplete = "off"; inp.setAttribute("autocapitalize", "none");
    inp.spellcheck = false; inp.maxLength = 40; inp.enterKeyHint = "search"; inp.setAttribute("aria-label", "Search people by username");
    form.appendChild(inp); card.appendChild(form);
    const box = el("div", "pp-body"), st = el("p", "vh"); st.setAttribute("role", "status"); card.append(box, st);
    const row = u => { const li = el("li"), w = btn("who", "", () => { close(); onPick(u); }, "Choose @" + u.username), t = el("span");
      t.appendChild(nameEl("span", u, { inBtn: true })); if (u.sub) t.appendChild(el("small", "", u.sub)); w.append(avatarEl(u, 44), t); li.appendChild(w); return li; };
    let n = 0, tmr = 0;
    const run = async () => {
      const q = inp.value.trim().replace(/^@+/, "").toLowerCase().slice(0, 30), k = ++n;
      let list = [], head = "Recent", failed = false;
      if (!q){ const { data, error } = await sb.rpc("cam_inbox", { p_folder: "primary" }); failed = !!error; list = (data || []).slice(0, 8).map(c => ({ id: c.other_id, username: c.username, avatar: c.avatar, member_no: c.member_no, name_style: c.name_style })); }
      else { const { data, error } = await sb.rpc("cam_search_people", { q, p_limit: 20 }); failed = !!error; head = "People";
        list = (data || []).filter(u => u.id !== me.id).map(u => ({ id: u.id, username: u.username, avatar: u.avatar, member_no: u.member_no, name_style: u.name_style, sub: u.follower_count === 1 ? "1 follower" : (u.follower_count || 0) + " followers" })); }
      if (k !== n) return;
      box.replaceChildren();
      if (failed){ box.appendChild(el("p", "loading", "Couldn't search right now.")); return; }
      if (!list.length){ box.appendChild(el("p", "loading", q ? "No one goes by that name." : "Type a username to find someone.")); st.textContent = q ? "No results." : ""; return; }
      const h = el("div", "s-head"), ul = el("ul", "ulist"); h.appendChild(el("h2", "", head)); list.forEach(u => ul.appendChild(row(u))); box.append(h, ul);
      st.textContent = q ? (list.length === 1 ? "1 result." : list.length + " results.") : "";
    };
    inp.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(run, 250); });
    form.addEventListener("submit", e => { e.preventDefault(); clearTimeout(tmr); run(); });
    run();
  });
}
/* Send a post to someone, with an optional note */
async function sendPost(p){
  if (!(await needMe("Sign up to send posts to people."))) return;
  pickPerson("Send to", u => {
    sheet("Send to @" + u.username, (card, close) => {
      const pv = el("div", "dm-sendpv"), im = el("img"); im.src = MEDIA + (p.poster || p.path); im.alt = "";
      pv.append(im, el("span", "", "Post by @" + ((p.cam_profiles || {}).username || "someone"))); card.appendChild(pv);
      const f = el("form"), fl = el("div", "field"), lb = el("label", "", "Add a note (optional)"), ta = el("textarea");
      ta.id = "dmNote"; lb.htmlFor = "dmNote"; ta.maxLength = 1000; ta.rows = 2; fl.append(lb, ta);
      const err = el("div", "err"); err.setAttribute("role", "alert");
      const go_ = el("button", "btn solid block", "Send"); go_.type = "submit"; f.append(fl, err, go_); card.appendChild(f);
      f.addEventListener("submit", async e => {
        e.preventDefault(); go_.disabled = true; err.textContent = "";
        const c = await sb.rpc("cam_start_conversation", { other: u.id });
        const r = c.error ? c : await sb.from("cam_messages").insert({ conversation_id: c.data, post_id: p.id, body: ta.value.trim().slice(0, 1000) });
        if (r.error){ err.textContent = dmErr(r.error, "Couldn't send it. Try again."); go_.disabled = false; return; }
        close(); toast("Sent to @" + u.username);
      });
    });
  });
}

/* ---------- the inbox ---------- */
async function renderInbox(){
  const main = clearMain();
  const head = el("div", "dm-head"); head.appendChild(el("h1", "", "Messages")); main.appendChild(head);
  if (!me){
    const e = el("div", "empty"); e.append(el("h2", "", "Your messages"), el("p", "", "Sign up to send and receive messages."));
    e.appendChild(btn("btn solid", "Sign up or log in", async () => { if (await authSheet("Sign up to send and receive messages.")) route(); }));
    main.appendChild(e); return;
  }
  const newMsg = () => pickPerson("New message", u => openChat(u));
  head.appendChild(btn("btn fbtn", "New message", newMsg));
  let folder = "primary"; try { if (sessionStorage.getItem("cam-dmtab") === "requests") folder = "requests"; } catch (_){}
  const tabs = el("div", "ftabs"); tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", "Folders");
  const tP = btn("", "", () => show("primary")), tR = btn("", "", () => show("requests")), rl = el("span", "", "Requests");
  tP.dataset.f = "primary"; tR.dataset.f = "requests"; tP.appendChild(el("span", "", "Primary")); tR.appendChild(rl); tabs.append(tP, tR);
  const box = el("div"); main.append(tabs, box);
  const counts = () => { const n = dmUnread.requests; rl.textContent = n ? "Requests (" + n + ")" : "Requests"; };
  let my = 0;
  const load = async quiet => {
    const f = folder, k = ++my;
    if (!quiet){ box.replaceChildren(); const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); box.appendChild(ld); }
    const { data, error } = await sb.rpc("cam_inbox", { p_folder: f });
    if (k !== my || !main.contains(box)) return;
    box.replaceChildren();
    if (error){ const e = el("p", "loading", "Couldn't load your messages. "); e.appendChild(btn("link", "Try again", () => load())); box.appendChild(e); return; }
    if (!data.length){
      const e = el("div", "empty");
      if (f === "primary"){ e.append(el("h2", "", "No messages yet"), el("p", "", "Message someone from their profile, or start here.")); e.appendChild(btn("btn solid", "New message", newMsg)); }
      else e.append(el("h2", "", "No message requests"), el("p", "", "When someone who doesn't follow you sends a message, it waits here until you accept it."));
      box.appendChild(e); return;
    }
    if (f === "requests") box.appendChild(el("p", "lede", "These people don't follow you. Each can send one message until you accept, and they won't know you've read it."));
    const ul = el("ul", "dm-list"); ul.setAttribute("aria-label", f === "primary" ? "Conversations" : "Message requests");
    data.forEach(c => ul.appendChild(inboxRow(c))); box.appendChild(ul);
  };
  const show = f => {
    folder = f; try { sessionStorage.setItem("cam-dmtab", f); } catch (_){}
    tabs.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.f === f))); load();
  };
  let soonT = 0;
  dmInboxView = { soon(){ clearTimeout(soonT); soonT = setTimeout(() => { if (main.contains(box)) load(true); }, 300); }, counts };
  counts(); show(folder); refreshUnread();
}
/* the avatar for an account that no longer exists */
function goneAv(size){ const d = el("span", "av av-gone"); d.style.width = d.style.height = size + "px"; d.setAttribute("aria-hidden", "true"); return d; }
function inboxRow(c){
  const li = el("li"), b = btn("dm-row" + (c.unread ? " unread" : ""), "", () => go("messages/" + c.conversation_id));
  const txt = el("span", "dm-txt"), line = el("small");
  const prev = (c.from_me ? "You: " : "") + (c.has_post ? "Sent a post" : c.body.replace(/\s+/g, " "));
  line.append(el("span", "dm-pv", prev), el("span", "dm-when", " · " + ago(c.last_at)));
  const gone = !c.other_id;
  txt.append(gone ? el("span", "un-gone", "Deleted account") : nameEl("span", { username: c.username, member_no: c.member_no, name_style: c.name_style }, { inBtn: true }), line);
  b.append(gone ? goneAv(52) : avatarEl({ id: c.other_id, username: c.username, avatar: c.avatar }, 52), txt);
  if (c.muted){ const mi = icon(IC.muted); mi.classList.add("dm-muted"); b.appendChild(mi); }
  if (c.unread) b.appendChild(el("span", "dm-dot"));
  b.setAttribute("aria-label", (gone ? "Deleted account" : "@" + c.username) + (c.unread ? ", unread" : "") + (c.muted ? ", muted" : "") + ". " + prev + (/[.!?…]$/.test(prev) ? " " : ". ") + agoLong(c.last_at));
  li.appendChild(b); return li;
}

/* ---------- one conversation ---------- */
const URL_RE = /(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+)/gi;
/* Message text: plain text with web links made tappable. Never inserted as HTML. */
function linkText(str){
  const f = document.createDocumentFragment(); let i = 0, m; URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(str))){
    let url = m[1]; const t = url.match(/[.,!?;:)\]}'"]+$/); if (t) url = url.slice(0, -t[0].length);
    const href = /^www\./i.test(url) ? "https://" + url : url; let ok = false;
    try { const u = new URL(href); ok = (u.protocol === "https:" || u.protocol === "http:") && !!u.hostname; } catch (_){}
    f.append(str.slice(i, m.index));
    if (ok){ const a = el("a", "", url); a.href = href; a.target = "_blank"; a.rel = "noopener nofollow ugc"; f.append(a); } else f.append(url);
    i = m.index + url.length; URL_RE.lastIndex = Math.max(i, m.index + 1);
  }
  f.append(str.slice(i)); return f;
}
const timeOf = ts => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function dayOf(ts){
  const d = new Date(ts), t = new Date(); t.setHours(0, 0, 0, 0); const d0 = new Date(d); d0.setHours(0, 0, 0, 0);
  const days = Math.round((t - d0) / 864e5);
  if (days === 0) return "Today"; if (days === 1) return "Yesterday";
  return d.toLocaleDateString([], Object.assign({ weekday: "short", month: "short", day: "numeric" }, d.getFullYear() !== t.getFullYear() ? { year: "numeric" } : {}));
}
async function renderChat(cid){
  const main = clearMain(), here = "messages/" + cid;
  if (!me) return renderInbox();
  const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); main.appendChild(ld);
  const r = UUID_RE.test(cid) ? await sb.rpc("cam_conversation_info", { cid }) : { data: [] };
  if (current !== here || !main.contains(ld)) return;
  ld.remove();
  const info = r.data && r.data[0];
  if (r.error || !info){
    const e = el("div", "empty"); e.append(el("h2", "", r.error ? "Couldn't open this conversation." : "This conversation isn't available."));
    e.appendChild(btn("btn", "Back to messages", () => go("messages"))); main.appendChild(e); return;
  }
  document.body.classList.add("in-chat");
  // the other person deleted their account: their messages stay, shown as "Deleted account"
  const gone = !info.other_id, oname = gone ? "Deleted account" : "@" + info.username;
  const other = { id: info.other_id, username: info.username, avatar: info.avatar, member_no: info.member_no, name_style: info.name_style,
    avatar_frames: info.avatar_frames, avatar_fps: info.avatar_fps, avatar_bounce: info.avatar_bounce, avatar_sprite: info.avatar_sprite, avatar_sprite_sm: info.avatar_sprite_sm };
  if (info.i_blocked) dmBlocked.add(other.id); else dmBlocked.delete(other.id);
  const msgs = new Map(), nodes = new Map(), queue = [];
  let oldest = null, done = false, busy = false, loaded = false, pending = 0, tmpN = 0, typingT = 0, readT = 0, pollT = 0, lastPing = 0, atBottom = true;

  /* header */
  const head = el("div", "chat-head");
  const back = btn("icon-btn", "", () => go("messages"), "Back to messages"); back.appendChild(icon(IC.back));
  const who = gone ? el("span", "chat-who gone") : btn("chat-who", "", () => go("u/" + other.username), oname + ", open profile");
  if (gone) who.append(goneAv(32), el("span", "un-gone", "Deleted account")); else who.append(avatarEl(other, 32, { anim: true }), nameEl("span", other, { inBtn: true }));
  const more = btn("icon-btn", "", () => chatMenu(), "Conversation options"); more.appendChild(icon(IC.dots));
  head.append(back, who, more);
  const older = el("p", "loading chat-older", "Loading earlier messages…"); older.setAttribute("role", "status"); older.hidden = true;
  const ol = el("ol", "msgs"); ol.setAttribute("aria-label", "Messages with " + oname);
  const typing = el("p", "typing"); typing.hidden = true; typing.setAttribute("aria-hidden", "true");
  main.append(el("h1", "vh", "Conversation with " + oname), head, older, ol, typing);

  /* footer: the composer, or the request buttons */
  const foot = el("div", "chat-foot"), fin = el("div", "chat-foot-in"), note = el("p", "chat-note"); note.setAttribute("aria-live", "polite");
  const form = el("form", "composer"), ta = el("textarea"), sendB = el("button", "icon-btn send");
  ta.rows = 1; ta.maxLength = 1000; ta.placeholder = "Message…"; ta.id = "dmText"; ta.enterKeyHint = coarse ? "enter" : "send"; ta.setAttribute("aria-label", "Message " + oname);
  sendB.type = "submit"; sendB.setAttribute("aria-label", "Send"); sendB.appendChild(icon(IC.plane)); sendB.disabled = true;
  form.append(ta, sendB);
  const req = el("div", "req");
  fin.append(note, form, req); foot.appendChild(fin); main.appendChild(foot);
  const setFoot = () => {
    const blocked = dmBlocked.has(other.id);
    req.replaceChildren(); req.hidden = true; form.hidden = false; note.replaceChildren(); note.hidden = true; let off = false;
    if (gone){ form.hidden = true; form._off = true; note.hidden = false; note.textContent = "This account was deleted. You can still read your messages, but you can’t reply."; return; }
    if (info.my_status === "request"){
      form.hidden = true; req.hidden = false;
      req.appendChild(el("p", "", oname + " doesn't follow you and wants to send you messages. They won't know you've read this unless you accept."));
      const row = el("div", "row3");
      row.append(btn("btn solid", "Accept", accept), btn("btn", "Delete", delReq), btn("btn", "Block", () => confirmBlock(other, () => go("messages"))));
      req.appendChild(row);
    } else if (blocked){
      off = true; note.hidden = false; note.append("You blocked @" + other.username + ". ", btn("link", "Unblock", async () => { if (await setBlock(other, false)) setFoot(); }));
    } else if (info.their_status === "request"){
      note.hidden = false;
      if (info.i_sent){ off = true; note.textContent = "Message sent as a request. You can send more once @" + other.username + " accepts."; }
      else note.textContent = oname + " doesn't follow you, so this goes to their message requests. You can send one message until they accept.";
    }
    form._off = off; ta.disabled = off; sendB.disabled = off || !ta.value.trim();
    requestAnimationFrame(fit);
  };
  const accept = async () => {
    const { error } = await sb.from("cam_conversation_members").update({ status: "accepted" }).eq("conversation_id", cid).eq("user_id", me.id);
    if (error) return toast("Couldn't accept it. Try again.");
    info.my_status = "accepted"; setFoot(); markRead(); refreshUnread(true); toast("Accepted. You can reply now."); ta.focus();
  };
  const delReq = () => confirmSheet("Delete this request?", "It's removed from your requests. @" + other.username + " isn't told.", "Delete", async () => {
    const { error } = await sb.from("cam_conversation_members").update({ hidden: true }).eq("conversation_id", cid).eq("user_id", me.id);
    if (error) return toast("Couldn't delete it. Try again.");
    toast("Request deleted"); go("messages");
  });

  /* drawing the list: cached rows, regrouped on every change so long-press, loops and scroll stay put */
  const byTime = (a, b) => a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : String(a.id).localeCompare(String(b.id));
  const nodeFor = m => {
    let n = nodes.get(m.id); if (n) return n;
    const mine = m.sender_id === me.id;
    n = el("li", "msg " + (mine ? "me" : "them")); n.dataset.id = m.id;
    const col = el("div", "m-col");
    n.appendChild(el("span", "vh", (mine ? "You" : oname) + ", " + timeOf(m.created_at) + ": "));
    if (m.daily_id || m.daily) col.appendChild(dailyBubble(m, mine, other));
    else if (m.post_id || m.post || !m.body) col.appendChild(postBubble(m));
    if (m.body){ const bub = el("div", "bubble"); bub.appendChild(linkText(m.body)); col.appendChild(bub); }
    const t = el("time", "m-time", timeOf(m.created_at)); t.dateTime = m.created_at; t.hidden = true; col.appendChild(t);
    if (m.failed){ n.classList.add("failed"); col.appendChild(btn("m-retry", "Not sent, tap to retry", () => retry(m))); }
    else if (m.pending) n.classList.add("pending");
    const mb = btn("icon-btn m-more", "", () => msgMenu(m), "Options for this message"); mb.appendChild(icon(IC.dots));
    n.append(col, mb);
    // tap a message for its time; press and hold (or right-click) for Copy, Unsend, Report
    let lp = 0, sx = 0, sy = 0, held = false, moved = false;
    col.addEventListener("pointerdown", e => { if (e.target.closest("a,button")) return; held = moved = false; sx = e.clientX; sy = e.clientY; clearTimeout(lp); lp = setTimeout(() => { held = true; msgMenu(m); }, 480); });
    col.addEventListener("pointermove", e => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8){ moved = true; clearTimeout(lp); } });
    ["pointerup", "pointercancel", "pointerleave"].forEach(k => col.addEventListener(k, () => clearTimeout(lp)));
    col.addEventListener("click", e => { if (held || moved || e.target.closest("a,button")) return; t.hidden = !t.hidden; });
    col.addEventListener("contextmenu", e => { if (e.target.closest("a")) return; e.preventDefault(); clearTimeout(lp); if (!held){ held = true; msgMenu(m); } });
    nodes.set(m.id, n); return n;
  };
  const relayout = () => {
    const arr = [...msgs.values()].sort(byTime), out = [];
    if (done && !arr.length){
      const s = el("li", "chat-start"); s.append(avatarEl(other, 72), nameEl("span", other));
      s.appendChild(el("span", "", info.their_status === "request" ? "Your first message goes to their requests." : "Say hi to @" + other.username + "."));
      out.push(s);
    }
    arr.forEach((m, i) => {
      const prev = arr[i - 1], next = arr[i + 1], day = dayOf(m.created_at);
      if (!prev || dayOf(prev.created_at) !== day){ const d = el("li", "day", day); out.push(d); }
      const near = (a, b) => a && b && a.sender_id === b.sender_id && dayOf(a.created_at) === dayOf(b.created_at) && Math.abs(new Date(b.created_at) - new Date(a.created_at)) < DM_GROUP_MS;
      const n = nodeFor(m); n.classList.toggle("cont", !!near(prev, m)); n.classList.toggle("more", !!near(m, next)); out.push(n);
    });
    const last = arr[arr.length - 1];
    if (last && last.sender_id === me.id && !last.pending && !last.failed && info.their_last_read_at && info.their_last_read_at >= last.created_at) out.push(el("li", "seen", "Seen"));
    ol.replaceChildren(...out);
  };
  const postBubble = m => {
    const p = m.post;
    if (!p) return el("div", "bubble m-gone", "This post isn't available.");
    const by = (p.cam_profiles && p.cam_profiles.username) || "someone";
    const sqo = isSq(p) ? (p.sq && p.sq.cam_profiles ? " with @" + p.sq.cam_profiles.username : "") : null;
    const c = btn("m-post", "", () => go("p/" + p.id), (sqo === null ? "Shared post by @" + by : "Shared 21² by @" + by + sqo) + ". Open it."), media = el("span", "m-pm");
    if (p.kind === "loop"){ const L = makeLoop(p, "", true); L.cv.removeAttribute("role"); L.cv.removeAttribute("aria-label"); L.cv.setAttribute("aria-hidden", "true"); media.appendChild(L.cv); }
    else { const im = el("img"); im.src = MEDIA + (p.poster || p.path); im.alt = ""; im.loading = "lazy"; media.appendChild(im); }
    c.append(media, el("span", "m-pby", "@" + by));
    if (!canSeeLikes(p)) return c;
    // its like count opens who liked it (a button of its own, beside the post)
    const w = document.createDocumentFragment(), n = p.like_count || 0, lk = btn("m-likes", n === 1 ? "1 like" : n + " likes", () => likesSheet(p), (n === 1 ? "1 like" : n + " likes") + ". See who liked @" + by + "'s post");
    w.append(c, lk); return w;
  };

  /* scrolling */
  const docH = () => document.documentElement.scrollHeight;
  const toBottom = () => { window.scrollTo(0, docH()); atBottom = true; };
  const onScroll = () => {
    atBottom = innerHeight + scrollY >= docH() - 80;
    if (scrollY < 400 && loaded && !done && !busy) loadPage();
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  const loadPage = async () => {
    if (busy || done) return; busy = true; older.hidden = !loaded; older.textContent = "Loading earlier messages…";
    let q = sb.from("cam_messages").select(MSG_COLS).eq("conversation_id", cid).is("deleted_at", null);
    if (info.cleared_at) q = q.gt("created_at", info.cleared_at);
    if (oldest) q = q.lt("created_at", oldest);
    const { data, error } = await q.order("created_at", { ascending: false }).limit(DM_PAGE);
    busy = false;
    if (chat !== self) return;
    if (error){ older.hidden = false; older.textContent = "Couldn't load messages. "; older.appendChild(btn("link", "Try again", loadPage)); return; }
    older.hidden = true;
    if (data.length < DM_PAGE) done = true;
    if (data.length) oldest = data[data.length - 1].created_at;
    const first = !loaded; loaded = true;
    const h0 = docH(), y0 = scrollY;
    data.forEach(m => msgs.set(m.id, m));
    relayout();
    if (first){ toBottom(); markRead(); } else window.scrollTo(0, y0 + docH() - h0);   // older messages go on top without moving what you're reading
  };

  /* sending: shown at once, then confirmed; a failure stays with "Not sent, tap to retry" */
  const lastAt = () => { let t = 0; msgs.forEach(m => { t = Math.max(t, new Date(m.created_at).getTime()); }); return t; };
  const sendText = async body => {
    const tmp = { id: "t" + (++tmpN), conversation_id: cid, sender_id: me.id, body, post_id: null, post: null, created_at: new Date(Math.max(Date.now(), lastAt() + 1)).toISOString(), pending: true };
    msgs.set(tmp.id, tmp); relayout(); toBottom(); stopTyping();
    pending++;
    const { data, error } = await sb.from("cam_messages").insert({ conversation_id: cid, body }).select(MSG_COLS).single();
    pending--;
    if (chat !== self) return;
    msgs.delete(tmp.id); nodes.delete(tmp.id);
    if (error || !data){
      const f = Object.assign({}, tmp, { id: "f" + tmpN, pending: false, failed: true }); msgs.set(f.id, f);
      const why = dmErr(error, ""); if (why) toast(why);
      announce("Not sent" + (why ? ". " + why : ""));
    } else {
      msgs.set(data.id, data);
      if (!info.i_sent){ info.i_sent = true; if (info.their_status === "request") setFoot(); }
    }
    relayout(); if (atBottom) toBottom();
    queue.splice(0).forEach(row => incoming(row));
  };
  const retry = m => { msgs.delete(m.id); nodes.delete(m.id); sendText(m.body); };
  const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight + 2, 132) + "px"; sendB.disabled = form._off || !ta.value.trim(); fit(); };
  ta.addEventListener("input", () => { grow(); if (ta.value.trim()) ping(); else stopTyping(); });
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !coarse){ e.preventDefault(); submit(); } });   // Enter sends on a computer; Shift+Enter is a new line
  const submit = () => { const t = ta.value.trim(); if (!t || form._off) return; ta.value = ""; grow(); sendText(t.slice(0, 1000)); };
  form.addEventListener("submit", e => { e.preventDefault(); submit(); ta.focus(); });

  /* live: new messages, unsends, read receipts */
  const incoming = async row => {
    if (msgs.has(row.id) || row.deleted_at || (info.cleared_at && row.created_at <= info.cleared_at)) return;
    let m = row;
    if (row.post_id || row.daily_id){ const { data } = await sb.from("cam_messages").select(MSG_COLS).eq("id", row.id).maybeSingle(); if (data) m = data; }
    if (chat !== self || msgs.has(m.id)) return;
    const stay = atBottom || m.sender_id === me.id;
    msgs.set(m.id, m); relayout(); if (stay) toBottom();
    if (m.sender_id !== me.id){ hideTyping(); announce(oname + ": " + (m.body || "sent a post")); markRead(); }
  };
  const event = (kind, row) => {
    if (kind === "insert"){ if (row.sender_id === me.id && pending) queue.push(row); else incoming(row); }
    else if (kind === "update"){ if (row.deleted_at && msgs.has(row.id)){ msgs.delete(row.id); nodes.delete(row.id); relayout(); } }
    else if (kind === "member" && row.user_id === other.id){
      const was = info.their_status; info.their_status = row.status;
      info.their_last_read_at = row.status === "accepted" ? row.last_read_at : null;
      if (was !== row.status) setFoot();
      relayout();
    }
  };
  const markRead = () => {
    if (document.hidden || info.my_status !== "accepted") return;
    clearTimeout(readT);
    readT = setTimeout(async () => { await sb.from("cam_conversation_members").update({ last_read_at: new Date().toISOString() }).eq("conversation_id", cid).eq("user_id", me.id); refreshUnread(); }, 250);
  };
  // if the live connection is down, check every 15 seconds instead
  const poll = async () => {
    if (dmLiveOk || document.hidden || !loaded) return;
    const nw = [...msgs.values()].filter(m => typeof m.id === "number").sort(byTime).pop();
    let q = sb.from("cam_messages").select(MSG_COLS).eq("conversation_id", cid).is("deleted_at", null).order("created_at", { ascending: true }).limit(50);
    if (nw) q = q.gt("created_at", nw.created_at);
    const [{ data }, ir] = await Promise.all([q, sb.rpc("cam_conversation_info", { cid })]);
    if (chat !== self) return;
    const i2 = ir.data && ir.data[0];
    if (i2){ const was = info.their_status; Object.assign(info, { their_status: i2.their_status, their_last_read_at: i2.their_last_read_at }); if (was !== i2.their_status) setFoot(); }
    (data || []).forEach(m => incoming(m)); relayout();
  };
  pollT = setInterval(poll, 15000);
  const onVis = () => { if (!document.hidden){ markRead(); poll(); } };
  document.addEventListener("visibilitychange", onVis);

  /* typing: a members-only broadcast channel, nothing is saved */
  const tch = sb.channel("cam-dm:" + cid, { config: { private: true, broadcast: { self: false } } });
  tch.on("broadcast", { event: "typing" }, ({ payload }) => { if (!payload || payload.u !== other.id) return; if (payload.on) showTyping(); else hideTyping(); }).subscribe();
  const ping = () => { const now = Date.now(); if (now - lastPing < 2500) return; lastPing = now; tch.send({ type: "broadcast", event: "typing", payload: { u: me.id, on: true } }).catch(() => {}); };
  const stopTyping = () => { if (!lastPing) return; lastPing = 0; tch.send({ type: "broadcast", event: "typing", payload: { u: me.id, on: false } }).catch(() => {}); };
  const showTyping = () => { typing.textContent = oname + " is typing…"; typing.hidden = false; clearTimeout(typingT); typingT = setTimeout(hideTyping, 4500); if (atBottom) toBottom(); };
  const hideTyping = () => { clearTimeout(typingT); typing.hidden = true; };

  /* phones: keep the composer above the keyboard and the last message above the composer */
  const vv = window.visualViewport;
  function fit(){
    const off = vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
    foot.style.transform = off ? "translateY(" + -off + "px)" : "";
    const was = atBottom;
    main.style.paddingBottom = (foot.offsetHeight + off + 12) + "px";
    if (was) toBottom();
  }
  if (vv){ vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); }
  window.addEventListener("resize", fit);

  /* menus */
  const chatMenu = () => sheet(oname, (card, close) => {
    const m = el("div", "menu"); card.appendChild(m);
    const add = (label, fn) => m.appendChild(btn("", label, () => { close(); fn(); }));
    if (info.my_status === "accepted") add(info.muted ? "Unmute" : "Mute", async () => {
      const v = !info.muted, { error } = await sb.from("cam_conversation_members").update({ muted: v }).eq("conversation_id", cid).eq("user_id", me.id);
      if (error) return toast("Couldn't change that. Try again.");
      info.muted = v; toast(v ? "Muted. It won't count in your unread badge." : "Unmuted"); refreshUnread(true);
    });
    if (gone){ /* nothing to block */ }
    else if (dmBlocked.has(other.id)) add("Unblock @" + other.username, async () => { if (await setBlock(other, false)) setFoot(); });
    else add("Block @" + other.username, () => confirmBlock(other, () => go("messages")));
    if (!gone) add("Report", reportPick);
    add("Delete conversation", () => confirmSheet("Delete this conversation?", "It's removed from your inbox and cleared for you." + (gone ? "" : " @" + other.username + " keeps their copy."), "Delete", async () => {
      const { error } = await sb.from("cam_conversation_members").update({ hidden: true }).eq("conversation_id", cid).eq("user_id", me.id);
      if (error) return toast("Couldn't delete it. Try again.");
      toast("Conversation deleted"); go("messages");
    }));
    add("Cancel", () => {});
  });
  const reportPick = () => {
    const theirs = [...msgs.values()].filter(m => m.sender_id === other.id && typeof m.id === "number").sort(byTime).reverse().slice(0, 10);
    if (!theirs.length) return report({ profile_id: other.id }, "profile");
    sheet("Report", (card, close) => {
      card.appendChild(el("p", "", "Which message? Ben sees the one you pick and a few around it. Nobody else reads your messages."));
      const m = el("div", "menu"); card.appendChild(m);
      theirs.forEach(x => { const t = x.body ? x.body.replace(/\s+/g, " ") : "A shared post"; m.appendChild(btn("", (t.length > 60 ? t.slice(0, 57) + "…" : t) + " · " + ago(x.created_at), () => { close(); report({ message_id: x.id }, "message"); })); });
      m.appendChild(btn("", oname + "'s profile instead", () => { close(); report({ profile_id: other.id }, "profile"); }));
    });
  };
  const msgMenu = m => {
    const mine = m.sender_id === me.id, saved = typeof m.id === "number";
    sheet(mine ? "Your message" : "Message from " + oname, (card, close) => {
      card.appendChild(el("p", "", new Date(m.created_at).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })));
      const mm = el("div", "menu"); card.appendChild(mm);
      const add = (label, fn) => mm.appendChild(btn("", label, () => { close(); fn(); }));
      if (m.body) add("Copy", async () => { try { await navigator.clipboard.writeText(m.body); toast("Copied"); } catch (_){ toast("Couldn't copy it."); } });
      if (mine && saved) add("Unsend", () => confirmSheet("Unsend this message?", "It's removed for both of you.", "Unsend", async () => {
        const { error } = await sb.from("cam_messages").update({ deleted_at: new Date().toISOString() }).eq("id", m.id);
        if (error) return toast("Couldn't unsend it. Try again.");
        msgs.delete(m.id); nodes.delete(m.id); relayout(); toast("Unsent");
      }));
      if (!mine && saved) add("Report", () => report({ message_id: m.id }, "message"));
      add("Cancel", () => {});
    });
  };

  const self = { cid, event, destroy(){
    window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", fit); document.removeEventListener("visibilitychange", onVis);
    if (vv){ vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); }
    clearInterval(pollT); clearTimeout(typingT); clearTimeout(readT); stopTyping(); sb.removeChannel(tch); main.style.paddingBottom = "";
  } };
  chat = self;
  setFoot(); await loadPage();
  if (chat === self && !coarse && !form._off && !form.hidden) ta.focus({ preventScroll: true });
}
