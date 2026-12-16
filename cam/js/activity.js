/* 21 Cam: activity.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Activity: #activity. Likes, comments, replies, follows, reposts, @mentions…
   The database makes every notification (security-definer triggers) and only shows people their own,
   never from blocked or banned accounts. This page reads them, groups them, and marks them read.
   Push notifications can plug in later: they would be sent for the same cam_notifications rows.
   =================================================================== */
const ACT_COLS = "id, type, n, created_at, read_at, post_id, comment_id, daily_id, set_id, set:cam_sets!cam_notifications_set_id_fkey(id, name), daily:cam_dailies!cam_notifications_daily_id_fkey(id, poster, expires_at), "
  + "actor:cam_profiles!cam_notifications_actor_id_fkey(id, username, avatar, member_no, name_style), "
  + "post:cam_posts!cam_notifications_post_id_fkey(id, poster, path, kind, user_id, look, grade, sq_of, sq:sq_of(id, poster, path)), "
  + "comment:cam_comments!cam_notifications_comment_id_fkey(id, body)";
const ACT_GROUP = { like: 1, repost: 1, remix: 1, sq: 1, daily_like: 1, set_added: 1 };    // these stack: "@a, @b and 12 others liked your post" (follows stay one a row, each with Follow back)
const ACT_NEEDS_DAILY = { daily_like: 1 };
const ACT_NEEDS_POST = { tag: 1, top_today: 1, sq: 1, like: 1, comment: 1, reply: 1, repost: 1, remix: 1, collab_invite: 1, collab_accepted: 1, picked: 1, prompt_winner: 1, print: 1, premiere: 1, shot_pick: 1 };
const ACT_NEEDS_SET = { set_invite: 1, set_added: 1 };
let actUnread = 0, actView = null, actTmr = 0;

function actBadge(){
  const b = $("actBtn"); if (!b) return;
  const n = me ? actUnread : 0;
  b.querySelector(".act-dot").hidden = !n;
  b.setAttribute("aria-label", n ? "Activity, " + (n > 99 ? "99+" : n) + " new" : "Activity");
}
function refreshActivity(soon){
  clearTimeout(actTmr);
  const run = async () => {
    if (!me){ actUnread = 0; return actBadge(); }
    const { count, error } = await sb.from("cam_notifications").select("id", { count: "exact", head: true }).is("read_at", null);
    if (error || !me) return;
    const was = actUnread; actUnread = count || 0; actBadge();
    if (!was && actUnread && current !== "activity") announce("New activity");
  };
  if (soon) actTmr = setTimeout(run, 400); else run();
}
/* A new notification arrived over Realtime (only your own can arrive: it checks the same read rule). */
function actEvent(row){
  if (!me || !row || row.user_id !== me.id) return;
  if (actView) actView.soon(); else refreshActivity(true);
}

/* "@a", "@a and @b", "@a, @b and 1 other", "@a, @b and 12 others" */
function actNames(actors, into){
  const n = actors.length, shown = actors.slice(0, n === 3 ? 2 : Math.min(n, 2));
  shown.forEach((u, i) => {
    if (i) into.append(n === 2 ? " and " : ", ");
    const n_ = i === 0 ? nameEl("b", u, { inBtn: true }) : el("b", "", "@" + u.username); n_.dataset.u = u.username; n_.classList.add("act-name"); into.append(n_);
  });
  const rest = n - shown.length;
  if (rest) into.append(" and " + rest + (rest === 1 ? " other" : " others"));
  return actors.slice(0, 2).map(u => "@" + u.username).join(n === 2 ? " and " : ", ") + (rest ? " and " + rest + (rest === 1 ? " other" : " others") : "");
}
const clip = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
function actWhat(g){
  const c = g.comment ? clip(g.comment.body, 90) : "";
  switch (g.type){
    case "like": return "liked your post.";
    case "daily_like": return "liked your Daily.";
    case "repost": return "reposted your post.";
    case "comment": return c ? "commented: " + c : "commented on your post.";
    case "reply": return c ? "replied to your comment: " + c : "replied to your comment.";
    case "mention": return g.comment_id ? (c ? "mentioned you in a comment: " + c : "mentioned you in a comment.") : "mentioned you in their post.";
    case "follow": return "started following you.";
    case "remix": return "remixed your post.";
    case "sq": return "made a 21² with your post.";
    case "tag": return "tagged you in a post.";
    case "collab_invite": return "wants to add you as a collaborator.";
    case "collab_accepted": return "accepted your collab.";
    case "set_invite": return "invited you to " + (g.set ? g.set.name : "a set") + ".";
    case "set_added": return "added to " + (g.set ? g.set.name : "a set") + ".";
    case "premiere": return "premiered a new post. It's out now.";
    default: return "";
  }
}
const ACT_SOLO = { top_today: "Your post was Top today on 21 Cam.", picked: "21 picked your post for this week's prompt.", prompt_winner: "Your post won this week's prompt.", print: "Your print is on its way.", shot_pick: "21 picked your shot list entry.", streak: 1, streak_reminder: 1, first21: 1 };
/* notifications from 21 Cam itself; streaks carry their number in n */
function actSolo(g){
  const n = g.n || 0;
  if (g.type === "streak") return n + " days in a row. Your streak is " + n + " days.";
  if (g.type === "streak_reminder") return "Your " + n + "-day streak ends at midnight. Post a loop or a Daily to keep it going.";
  if (g.type === "first21") return "You're the first to 21. The gold First to 21 badge is yours, forever.";
  return ACT_SOLO[g.type];
}
function actTarget(g){
  if (g.type === "streak") return "me";
  if (g.type === "streak_reminder") return "camera";
  if (g.type === "first21") return "race";
  if (g.type === "follow") return "u/" + g.actors[0].username;
  if (g.set_id && (g.type === "set_invite" || g.type === "set_added")) return "s/" + g.set_id;
  if (g.comment_id && g.post_id) return "p/" + g.post_id + "/c/" + g.comment_id;
  if (g.post_id) return "p/" + g.post_id;
  return g.actors[0] ? "u/" + g.actors[0].username : "activity";
}

/* Rows → sections → groups. New = unread when you opened the tab; This week = the last 7 days; Earlier = up to 90 days. */
function actGroups(rows){
  const week = Date.now() - 7 * 86400000, secs = [["New", []], ["This week", []], ["Earlier", []]];
  rows.forEach(r => {
    if (ACT_NEEDS_POST[r.type] && !r.post) return;                 // the post is gone or hidden from you
    if (ACT_NEEDS_DAILY[r.type] && !r.daily) return;               // the Daily was deleted
    if (ACT_NEEDS_SET[r.type] && !r.set) return;                   // the set is gone
    if (!ACT_SOLO[r.type] && !r.actor) return;
    const s = !r.read_at ? secs[0][1] : new Date(r.created_at).getTime() > week ? secs[1][1] : secs[2][1];
    // 21²s group by your post (the one they were made with); the notification itself points at the 21²
    const key = ACT_GROUP[r.type] ? r.type + ":" + (r.type === "sq" && r.post && r.post.sq_of ? "o" + r.post.sq_of : r.type === "set_added" ? "s" + r.set_id : r.daily_id ? "d" + r.daily_id : r.post_id || "") : "id:" + r.id;
    let g = s.find(x => x.key === key);
    if (!g){ g = { key, type: r.type, set_id: r.set_id, set: r.set, post_id: r.post_id, comment_id: r.comment_id, post: r.post, comment: r.comment, daily: r.daily, n: r.n, created_at: r.created_at, actors: [], ids: [] }; s.push(g); }
    g.ids.push(r.id);
    if (r.actor && !g.actors.some(a => a.id === r.actor.id)) g.actors.push(r.actor);
  });
  return secs.filter(s => s[1].length);
}
function followBackBtn(u){
  const b = followBtn(u, "list"), base = b._sync;
  b._sync = () => { base(); if (!following.has(u.id)){ b.textContent = "Follow back"; b.setAttribute("aria-label", "Follow @" + u.username + " back"); } };
  b._sync(); return b;
}
function actRow(g, fresh){
  const li = el("li"); if (fresh) li.className = "new";
  const main = btn("act-main", "", e => { const n = e.target.closest && e.target.closest("[data-u]");
    if (!n && g.daily) return dvOpen([{ id: me.id, username: me.username, avatar: me.avatar, member_no: me.member_no, name_style: me.name_style }], 0, new Date(g.daily.expires_at) > new Date() ? {} : { archive: true });
    go(n ? "u/" + n.dataset.u : actTarget(g)); });
  const avs = el("span", "act-avs" + (g.actors.length > 1 ? " two" : ""));
  if (g.actors.length) g.actors.slice(0, 2).forEach((u, i) => avs.appendChild(avatarEl(u, g.actors.length > 1 ? 30 : 44)));
  else { const l = el("span", "av act-21", "21"); l.setAttribute("aria-hidden", "true"); avs.appendChild(l); }
  const txt = el("span", "act-txt"); let say;
  if (ACT_SOLO[g.type]){ say = actSolo(g); txt.append(say); }
  else {
    say = actNames(g.actors, txt);
    const w = actWhat(g); say += " " + w;
    if (g.type === "sq"){ txt.append(" made a ", sqMark(), " with your post."); } else txt.append(" " + w);
  }
  const when = el("span", "act-when", " " + ago(g.created_at)); txt.appendChild(when);
  let avB = null;
  if (g.actors.length){ avB = btn("act-avb", "", () => go("u/" + g.actors[0].username), "Open @" + g.actors[0].username + "'s profile"); avB.appendChild(avs); main.classList.add("has-avb"); main.appendChild(txt); }
  else main.append(avs, txt);
  if (g.type === "sq" && g.post){   // both halves: theirs and yours
    const two = el("span", "act-two"); [g.post, g.post.sq].filter(Boolean).forEach(x => { const im = el("img", "act-thumb"); im.src = MEDIA + (x.poster || x.path); im.alt = ""; im.loading = "lazy"; two.appendChild(im); });
    main.appendChild(two);
  }
  else if (g.post){ const im = el("img", "act-thumb"); im.src = MEDIA + (g.post.poster || g.post.path); im.alt = ""; im.loading = "lazy"; main.appendChild(im); }
  else if (g.daily){ const im = el("img", "act-thumb act-dthumb"); im.src = MEDIA + g.daily.poster; im.alt = ""; im.loading = "lazy"; main.appendChild(im); }
  main.setAttribute("aria-label", (fresh ? "New. " : "") + say + " " + agoLong(g.created_at) + ".");
  if (avB) li.appendChild(avB);
  li.appendChild(main);
  if (g.type === "follow" && g.actors.length === 1) li.appendChild(followBackBtn(g.actors[0]));
  if (g.type === "collab_invite" && g.actors.length === 1 && g.post_id){
    const who = "@" + g.actors[0].username, r = el("div", "act-yn");
    const done = t => { r.replaceChildren(el("span", "act-said", t)); };
    r.append(btn("btn fbtn", "Decline", () => answerInvite(g.post_id, "declined", () => done("Declined")), "Decline " + who + "'s invite"),
             btn("btn fbtn solid", "Accept", () => answerInvite(g.post_id, "accepted", () => done("Accepted")), "Accept " + who + "'s invite: the post shows on your profile too"));
    li.classList.add("has-yn"); li.appendChild(r);
  }
  if (g.type === "set_invite" && g.set && g.actors.length === 1){
    const who = "@" + g.actors[0].username, r = el("div", "act-yn");
    const answer = async yes => {
      const { error } = await sb.rpc("cam_set_answer", { p_set: g.set_id, p_accept: yes });
      if (error){ toast(setFriendly(error, "Couldn't do that. Try again.")); return; }
      r.replaceChildren(el("span", "act-said", yes ? "Joined" : "Declined")); announce(yes ? "You joined " + g.set.name : "Declined");
    };
    r.append(btn("btn fbtn", "Decline", () => answer(false), "Decline " + who + "'s invite to " + g.set.name),
             btn("btn fbtn solid", "Accept", () => answer(true), "Accept " + who + "'s invite to " + g.set.name));
    li.classList.add("has-yn"); li.appendChild(r);
  }
  if (g.type === "prompt_winner" && g.post_id && me && g.post && g.post.user_id === me.id){ const r = el("div", "act-yn"); li.classList.add("has-yn"); li.appendChild(r); claimButton(g.post_id, r); }
  return li;
}

async function renderActivity(){
  const main = clearMain();
  const head = el("div", "dm-head"); head.appendChild(el("h1", "", "Activity")); main.appendChild(head);
  if (!me){
    const e = el("div", "empty"); e.append(el("h2", "", "Your activity"), el("p", "", "Sign up to see who likes, comments on and follows your posts."));
    e.appendChild(btn("btn solid", "Sign up or log in", async () => { if (await authSheet("Sign up to see your activity.")) route(); }));
    main.appendChild(e); return;
  }
  const box = el("div", "act-box"); main.appendChild(box);
  let my = 0, soonT = 0;
  const load = async quiet => {
    const k = ++my;
    if (!quiet){ const ld = el("p", "loading", "Loading…"); ld.setAttribute("role", "status"); box.replaceChildren(ld); }
    const { data, error } = await sb.from("cam_notifications").select(ACT_COLS).order("created_at", { ascending: false }).limit(300);
    if (k !== my || !main.contains(box)) return;
    if (error){ const e = el("p", "loading", "Couldn't load your activity. "); e.appendChild(btn("link", "Try again", () => load())); box.replaceChildren(e); return; }
    const secs = actGroups(data || []);
    const followIds = []; secs.forEach(s => s[1].forEach(g => { if (g.type === "follow") g.actors.forEach(a => followIds.push(a.id)); }));
    if (followIds.length) await markFollowing(followIds);
    if (k !== my || !main.contains(box)) return;
    box.replaceChildren();
    if (!secs.length){
      const e = el("div", "empty"); e.append(el("h2", "", "Nothing yet"), el("p", "", "When people like, comment on, repost or mention your posts, or follow you, you'll see it here."));
      box.appendChild(e);
    }
    secs.forEach(([title, groups], i) => {
      const h = el("h2", "act-sec", title); h.id = "actS" + i;
      const ul = el("ul", "act-list"); ul.setAttribute("aria-labelledby", h.id);
      groups.forEach(g => ul.appendChild(actRow(g, title === "New")));
      box.append(h, ul);
    });
    if ((data || []).some(r => !r.read_at)){
      const { error: e2 } = await sb.rpc("cam_activity_seen");
      if (!e2){ actUnread = 0; actBadge(); }
    } else { actUnread = 0; actBadge(); }
  };
  actView = { soon(){ clearTimeout(soonT); soonT = setTimeout(() => { if (main.contains(box)) load(true); else actView = null; }, 300); } };
  load();
}

/* ---------- @mentions: autocomplete while typing @ ---------- */
function mentionAuto(inp, where){
  const list = el("ul", "mention-list " + (where || "down")); list.id = "ml" + Math.random().toString(36).slice(2, 8);
  list.setAttribute("role", "listbox"); list.setAttribute("aria-label", "People"); list.hidden = true;
  inp.setAttribute("role", "combobox"); inp.setAttribute("aria-autocomplete", "list"); inp.setAttribute("aria-expanded", "false"); inp.setAttribute("aria-controls", list.id);
  let items = [], sel = -1, seq = 0, tmr = 0;
  const token = () => {
    const c = inp.selectionStart == null ? inp.value.length : inp.selectionStart;
    const m = inp.value.slice(0, c).match(/(^|[^a-z0-9_.@\/])@([a-z0-9_.]{1,20})$/i);
    return m ? { start: c - m[2].length - 1, end: c, q: m[2] } : null;
  };
  const close = () => { seq++; clearTimeout(tmr); items = []; sel = -1; list.hidden = true; list.replaceChildren(); inp.setAttribute("aria-expanded", "false"); inp.removeAttribute("aria-activedescendant"); };
  const pick = u => {
    const t = token(); if (!t) return close();
    const ins = "@" + u.username + " ", v = inp.value, rest = v.slice(t.end).replace(/^[a-z0-9_.]*/i, "").replace(/^ /, "");
    inp.value = (v.slice(0, t.start) + ins + rest).slice(0, inp.maxLength > 0 ? inp.maxLength : 10000);
    const pos = Math.min(t.start + ins.length, inp.value.length); inp.setSelectionRange(pos, pos);
    close(); inp.dispatchEvent(new Event("input", { bubbles: true })); inp.focus(); announce("@" + u.username + " added");
  };
  const show = () => {
    list.replaceChildren();
    items.forEach((u, i) => {
      const li = el("li", "ml-item"); li.id = list.id + "-" + i; li.setAttribute("role", "option"); li.setAttribute("aria-selected", String(i === sel));
      li.append(avatarEl(u, 28), nameEl("span", u, { inBtn: true }));
      li.addEventListener("mousedown", e => e.preventDefault());       // keep the focus (and keyboard) in the text box
      li.addEventListener("click", () => pick(u));
      list.appendChild(li);
    });
    list.hidden = !items.length; inp.setAttribute("aria-expanded", String(!!items.length));
    if (sel >= 0){ inp.setAttribute("aria-activedescendant", list.id + "-" + sel); const s = list.children[sel]; if (s && s.scrollIntoView) s.scrollIntoView({ block: "nearest" }); }
    else inp.removeAttribute("aria-activedescendant");
  };
  const search = () => {
    const t = token(); if (!t) return close();
    const k = ++seq; clearTimeout(tmr);
    tmr = setTimeout(async () => {
      const { data } = await sb.rpc("cam_search_people", { q: t.q, p_limit: 6 });
      if (k !== seq || document.activeElement !== inp) return;
      const was = items.length; items = (data || []).filter(u => !me || u.id !== me.id); sel = items.length ? 0 : -1; show();
      if (items.length && !was) announce(items.length === 1 ? "1 person found. Up and down arrows to choose." : items.length + " people found. Up and down arrows to choose.");
    }, 160);
  };
  inp.addEventListener("input", search);
  inp.addEventListener("click", search);
  inp.addEventListener("keydown", e => {
    if (list.hidden || !items.length) return;
    if (e.key === "ArrowDown"){ e.preventDefault(); sel = (sel + 1) % items.length; show(); }
    else if (e.key === "ArrowUp"){ e.preventDefault(); sel = (sel - 1 + items.length) % items.length; show(); }
    else if ((e.key === "Enter" || e.key === "Tab") && sel >= 0){ e.preventDefault(); pick(items[sel]); }
    else if (e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); close(); }
  });
  inp.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== inp) close(); }, 120));
  return list;
}

/* The header button, and @-suggestions in the caption box. */
$("actBtn").addEventListener("click", async () => { if (!me && !(await authSheet("Sign up to see your activity."))) return; go("activity"); });
(() => { const cap = $("rvCapIn"), f = cap && cap.closest(".field"); if (f) f.appendChild(mentionAuto(cap, "down")); })();
