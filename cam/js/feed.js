/* 21 Cam: feed.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Accounts
   =================================================================== */
let me = null;
const ME_COLS = "id, username, bio, avatar, follower_count, following_count, created_at, member_no, remix_off, pins, sq_policy";
const PROF_COLS = ME_COLS + ", banner, banner_kind, banner_poster, banner_post_id, banner_focus, banner_post:cam_posts!cam_profiles_banner_post_id_fkey(id, kind, path, poster, fps, bounce, frames, timing, user_id)";
async function loadMe(){
  const { data } = await sb.auth.getSession();
  const u = data.session && data.session.user;
  if (!u){ me = null; dmStop(); return null; }
  const { data: p } = await sb.from("cam_profiles").select(ME_COLS + ", dm_from").eq("id", u.id).maybeSingle();
  me = p || { id: u.id, username: (u.user_metadata && u.user_metadata.username) || "you", bio: "", avatar: null, follower_count: 0, following_count: 0, created_at: new Date().toISOString() };
  dmStart();
  return me;
}
async function needMe(reason){ if (me) return me; return await authSheet(reason); }

function sheet(title, build){
  const root = $("sheetRoot"), wrap = el("div", "sheet"), card = el("div", "card");
  card.setAttribute("role", "dialog"); card.setAttribute("aria-modal", "true");
  const last = document.activeElement;
  let closed = false, onClose = null;
  const close = () => { if (closed) return; closed = true; wrap.remove(); document.removeEventListener("keydown", onKey, true); if (onClose) onClose(); if (last && last.focus && document.contains(last)) last.focus({ preventScroll: true }); };
  const onKey = e => {
    if (root.lastElementChild !== wrap) return;
    if (e.key === "Escape"){ if (e.target && e.target.getAttribute && e.target.getAttribute("aria-expanded") === "true") return; e.stopPropagation(); close(); }
    if (e.key === "Tab"){ const f = [...card.querySelectorAll("button,input,textarea,a[href]")].filter(x => !x.disabled && x.offsetParent);
      if (!f.length) return; const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a){ e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z){ e.preventDefault(); a.focus(); } }
  };
  const head = el("div", "card-top"), h = el("h2", "", title); h.id = "sh" + Math.random().toString(36).slice(2, 8);
  card.setAttribute("aria-labelledby", h.id);
  const x = btn("icon-btn", "", close, "Close"); x.appendChild(icon(IC.close)); head.append(h, x);
  card.appendChild(head);
  wrap.addEventListener("click", e => { if (e.target === wrap) close(); });
  document.addEventListener("keydown", onKey, true);
  build(card, close, fn => { onClose = fn; });
  wrap.appendChild(card); root.appendChild(wrap);
  setTimeout(() => { const f = card.querySelector("input:not([type=checkbox]):not([type=file]),textarea") || card.querySelector(".menu button, .btn") || x; if (f) f.focus(); }, 40);
  return close;
}
function rulesSheet(){
  sheet("Community rules", (card, close) => {
    const ol = el("ol", "rules");
    ["Post things you shot yourself.", "No nudity or sexual content.", "No hate, harassment, threats or bullying.", "No violence, gore or anything dangerous.", "No spam, scams or ads.", "Be kind in the comments.", "In messages too: no harassment, spam or unwanted sexual messages.", "Remix to make something of your own. Don't remix someone's post to mock or bully them.",
      ["Make your half of a ", sqMark(), " your own. Don't use it to mock or harass the person whose post it's next to."],
      "Only tag people as collaborators if they made the post with you.", "Weekly prompts: enter with something you shot yourself for the prompt."].forEach(t => { const li = el("li"); li.append(...[].concat(t)); ol.appendChild(li); });
    card.appendChild(ol);
    card.appendChild(el("p", "", "A post reported by 3 people is hidden until Ben reviews it. You can block or report anyone, from their profile or from a conversation. Breaking the rules gets an account banned."));
    card.appendChild(el("p", "", "Don't want remixes? Turn them off for all your posts in Edit profile, or for one post from its ⋯ menu. Tagged in a post you didn't make? Decline it, and the tag goes away."));
    const sqp = el("p"); sqp.append("Don't want people making a ", sqMark(), " with your posts? In Edit profile, choose everyone, only people you follow, or no one. You can also turn it off for one post from its ⋯ menu."); card.appendChild(sqp);
    card.appendChild(btn("btn block", "Got it", close));
  });
}
function authSheet(reason){
  return new Promise(resolve => {
    let done = false;
    sheet("Join 21 Cam", (card, close, onClose) => {
      onClose(() => { if (!done) resolve(null); });
      card.appendChild(el("p", "", reason || "Pick a username to post, like and comment."));
      const sw = el("div", "seg"); sw.setAttribute("role", "group"); sw.setAttribute("aria-label", "Sign up or log in");
      const bUp = btn("", "Sign up"), bIn = btn("", "Log in"); sw.append(bUp, bIn); card.appendChild(sw);
      const bNote = el("p", "badge-note", "Sign up before launch to get a numbered early-member badge."); bNote.hidden = true; card.appendChild(bNote);
      let bOpen = false;
      const form = el("form"); card.appendChild(form);
      const mk = (id, label, type, attrs) => { const f = el("div", "field"), l = el("label", "", label), i = el("input"); l.htmlFor = id; i.id = id; i.type = type; Object.assign(i, attrs || {}); f.append(l, i); return [f, i]; };
      const [fU, iU] = mk("auU", "Username", "text", { autocomplete: "username", autocapitalize: "none", spellcheck: false, maxLength: 20 });
      const hU = el("span", "hint"); hU.id = "auUh"; hU.setAttribute("aria-live", "polite"); iU.setAttribute("aria-describedby", "auUh"); fU.appendChild(hU);
      const [fE, iE] = mk("auE", "Email", "email", { autocomplete: "email", required: true });
      const [fP, iP] = mk("auP", "Password", "password", { autocomplete: "new-password", required: true, minLength: 8 });
      const hP = el("span", "hint", "At least 8 characters."); hP.id = "auPh"; iP.setAttribute("aria-describedby", "auPh"); fP.appendChild(hP);
      const chk = el("div", "check"); const cb = el("input"); cb.type = "checkbox"; cb.id = "auAge";
      const ct = el("span"); const cl = el("label", "", "I'm 13 or older and agree to the "); cl.htmlFor = "auAge";
      const rl = btn("link", "community rules", e => { e.preventDefault(); rulesSheet(); }); ct.append(cl, rl); chk.append(cb, ct);
      cb.setAttribute("aria-label", "I'm 13 or older and agree to the community rules");
      const err = el("div", "err"); err.setAttribute("role", "alert");
      const go_ = el("button", "btn solid block"); go_.type = "submit";
      form.append(fU, fE, fP, chk, err, go_);
      let mode = "up";
      const set = m => { mode = m; bUp.setAttribute("aria-pressed", String(m === "up")); bIn.setAttribute("aria-pressed", String(m === "in"));
        fU.hidden = chk.hidden = m === "in"; iU.required = m === "up"; iP.autocomplete = m === "up" ? "new-password" : "current-password";
        hP.hidden = m === "in"; go_.textContent = m === "up" ? "Create account" : "Log in"; err.textContent = ""; bNote.hidden = !(bOpen && m === "up"); };
      bUp.addEventListener("click", () => set("up")); bIn.addEventListener("click", () => set("in")); set("up");
      badgesOpen().then(o => { bOpen = o; bNote.hidden = !(bOpen && mode === "up"); });
      let tmr = 0, n = 0;
      iU.addEventListener("input", () => {
        iU.value = iU.value.toLowerCase().replace(/[^a-z0-9_.]/g, ""); clearTimeout(tmr); hU.textContent = ""; const my = ++n;
        if (iU.value.length < 3){ if (iU.value) hU.textContent = "At least 3 characters: letters, numbers, _ and ."; return; }
        hU.textContent = "Checking…";
        tmr = setTimeout(async () => { const { data, error } = await sb.rpc("cam_username_available", { u: iU.value }); if (my !== n) return;
          // a failed check is not "taken": say so, and let sign-up try (the database still blocks duplicates)
          hU.textContent = error ? "Couldn't check this name right now. You can still try." : data ? "@" + iU.value + " is free" : "@" + iU.value + " is taken"; }, 300);
      });
      let fresh = false;
      form.addEventListener("submit", async e => {
        e.preventDefault(); err.textContent = "";
        if (mode === "up" && !cb.checked){ err.textContent = "Tick the box to agree to the rules."; cb.focus(); return; }
        go_.disabled = true;
        try {
          if (mode === "up"){
            if (iU.value.length < 3) throw new Error("Pick a username of at least 3 characters.");
            const { data: free, error: chkErr } = await sb.rpc("cam_username_available", { u: iU.value });
            if (!chkErr && !free) throw new Error("That username is taken. Try another.");
            const { data, error } = await sb.auth.signUp({ email: iE.value.trim(), password: iP.value, options: { data: { username: iU.value } } });
            if (error) throw error;
            if (!data.session) throw new Error("Check your email to confirm your account, then log in.");
            hit("cam_signup"); fresh = true;
          } else {
            const { error } = await sb.auth.signInWithPassword({ email: iE.value.trim(), password: iP.value });
            if (error) throw error;
          }
          await loadMe(); done = true; close(); toast("You're in, @" + me.username);
          await refreshFollows();
          // a new account gets the "Set up your profile" step, then goes back to whatever it was doing
          if (fresh || needsSetup()) await editProfile(true);
          resolve(me);
          if (current === "me") route();
        } catch (x){
          let m = (x && x.message) || "Something went wrong.";
          if (/Invalid login/i.test(m)) m = "Wrong email or password.";
          if (/already registered/i.test(m)) m = "That email already has an account. Log in instead.";
          if (/Database error saving new user/i.test(m)) m = "That username is taken. Try another.";
          if (/Password should be/i.test(m)) m = "Use at least 8 characters for your password.";
          if (/Failed to fetch|NetworkError|Load failed/i.test(m)) m = "Couldn't reach 21 Cam's server. Check your connection, or turn off any ad or tracker blocker for this page, then try again.";
          err.textContent = m; go_.disabled = false;
        }
      });
    });
  });
}

/* ===================================================================
   Loops in the feed: drawn from the sprite sheet onto a canvas, so they loop seamlessly
   =================================================================== */
const live = new Set();
let loopRaf = 0;
function tick(now){
  loopRaf = live.size ? requestAnimationFrame(tick) : 0;
  live.forEach(L => {
    if (!L.sheet || (L.sq && L.sq.o && !L.osheet)) return;
    const k = Math.floor((now - L.start) * L.fps / 1000) % L.seq.length, i = L.seq[k];
    if (i === L.last) return; L.last = i;
    if (L.sq) sqDraw(L, i);   // a 21²: both halves, frame i of each
    else L.ctx.drawImage(L.sheet, (i % SX) * W, Math.floor(i / SX) * H, W, H, 0, 0, W, H);
  });
}
function playL(L){ live.add(L); L.want = true; loadSheet(L); if (!loopRaf) loopRaf = requestAnimationFrame(tick); }
function pauseL(L){ live.delete(L); }
/* Sprite sheets are decoded once, before they're drawn (a 21² has two: yours and the original's) */
function loadSheet(L){
  if (L.loading || !L.p.path) return;
  const need = []; if (!L.sheet) need.push(["sheet", L.p.path]); if (L.sq && L.sq.o && !L.osheet) need.push(["osheet", L.sq.o.path]);
  if (!need.length) return;
  L.loading = true; L.want = true; let left = need.length;
  need.forEach(([k, path]) => {
    const im = new Image(); im.crossOrigin = "anonymous"; im.decoding = "async";
    const fin = ok => { if (ok && L.want) L[k] = im; if (--left === 0){ L.loading = false; L.last = -1; } };
    im.onload = () => (im.decode ? im.decode() : Promise.resolve()).then(() => fin(true), () => fin(true));
    im.onerror = () => fin(false);
    im.src = MEDIA + path;
  });
}
function dropSheet(L){ L.want = false; L.sheet = null; L.osheet = null; L.last = -1; if (L.sq) sqPosterDraw(L); else if (L.poster) L.ctx.drawImage(L.poster, 0, 0, W, H); }
const hasIO = "IntersectionObserver" in window;
const nearIO = hasIO ? new IntersectionObserver(es => es.forEach(e => { const L = e.target._loop; if (!L) return;
  if (e.isIntersecting) loadSheet(L); else { pauseL(L); dropSheet(L); } }), { rootMargin: "120% 0px" }) : null;
const seeIO = hasIO ? new IntersectionObserver(es => es.forEach(e => { const L = e.target._loop; if (!L) return;
  if (e.isIntersecting) playL(L); else pauseL(L); })) : null;
function makeLoop(p, label, auto){
  const cv = canvas(W, H); cv.setAttribute("role", "img"); cv.setAttribute("aria-label", label);
  const L = { cv, ctx: cv.getContext("2d"), p, sheet: null, poster: null, loading: false, want: false, last: -1, start: performance.now(),
    fps: postFps(p), seq: seqOf(p.frames || N, !!p.bounce, p.timing) };
  cv._loop = L; L.sq = sqPart(p);
  if (L.sq){   // a 21²: the two covers side by side until the sheets are in
    const pk = (k, path) => { if (!path) return; const im = new Image(); im.crossOrigin = "anonymous"; im.decoding = "async"; im.onload = () => { L[k] = im; if (!L.sheet) sqPosterDraw(L); }; im.src = MEDIA + path; };
    pk("poster", p.poster); if (L.sq.o) pk("oposter", L.sq.o.poster);
  }
  else if (p.poster){ const im = new Image(); im.crossOrigin = "anonymous"; im.decoding = "async"; im.onload = () => { L.poster = im; if (!L.sheet) L.ctx.drawImage(im, 0, 0, W, H); }; im.src = MEDIA + p.poster; }
  if (auto){ if (hasIO){ nearIO.observe(cv); seeIO.observe(cv); } else playL(L); }
  return L;
}

/* ===================================================================
   Feed, posts, comments, profiles
   =================================================================== */
const PAGE = 8;
const COLS = "id, kind, path, poster, clip, width, height, caption, look, grade, frames, fps, bounce, timing, adjust, layout, mode, interval_ms, like_count, comment_count, repost_count, remix_of, remix_off, remix_count, prompt_id, created_at, user_id, sq_of, sq_layout, sq_pip, sq_count, sq_lost, allow_sq, cam_profiles!cam_posts_user_id_fkey(username, avatar, member_no, remix_off, sq_policy), sq:sq_of(id, path, poster, frames, user_id, cam_profiles!cam_posts_user_id_fkey(username)), pick:cam_picks!cam_picks_post_id_fkey(created_at), prompt:cam_prompts!cam_posts_prompt_id_fkey(id, title, winner_post_id), src:remix_of(id, cam_profiles!cam_posts_user_id_fkey(username)), collabs:cam_collabs!cam_collabs_post_id_fkey(user_id, status, who:cam_profiles!cam_collabs_user_id_fkey(username, avatar, member_no)), preset:cam_presets!cam_posts_preset_id_fkey(id, name, user_id, look, grade, settings, owner:cam_profiles!cam_presets_user_id_fkey(username))";
const liked = new Set();

const reposted = new Set();
async function markReposted(ids){
  if (!me || !ids.length) return;
  const { data } = await sb.from("cam_reposts").select("post_id").eq("user_id", me.id).in("post_id", ids);
  (data || []).forEach(r => reposted.add(r.post_id));
}
async function toggleRepost(p, b, cnt){
  if (!(await needMe("Sign up to repost."))) return;
  if (p.user_id === me.id){ b.hidden = true; return; }
  const on = reposted.has(p.id);
  const apply = v => { if (v) reposted.add(p.id); else reposted.delete(p.id); cnt.textContent = String(Math.max(0, +cnt.textContent + (v ? 1 : -1))); b._set(); };
  apply(!on); announce(on ? "Repost removed" : "Reposted");
  const r = on ? await sb.from("cam_reposts").delete().eq("post_id", p.id).eq("user_id", me.id)
               : await sb.from("cam_reposts").insert({ post_id: p.id, user_id: me.id });
  if (r.error && !(!on && /duplicate/i.test(r.error.message))){
    apply(on);
    toast(/100 times/.test(r.error.message) ? "You can repost up to 100 times an hour. Try again later." : on ? "Couldn't undo that repost." : "Couldn't repost that.");
  }
}
function postCard(p, single){
  const user = (p.cam_profiles && p.cam_profiles.username) || "someone";
  const art = el("article", "post"); art.dataset.id = p.id;
  const withNames = withOf(p).map(u => "@" + u.username);
  const sqo = isSq(p) && p.sq && p.sq.cam_profiles ? p.sq.cam_profiles.username : null;
  art.setAttribute("aria-label", (p.reposted_by ? "Reposted by @" + p.reposted_by + ". " : "") + (isSq(p) ? "21² by @" + user + (sqo ? " with @" + sqo : "") : "Post by @" + user) + (withNames.length ? " with " + withNames.join(" and ") : "") + ", " + agoLong(p.created_at));
  if (p.reposted_by){
    const line = el("div", "p-rp"), others = p.reposted_others || 0;
    const rpw = el("span", "uname"), rpl = btn("link un-t", "@" + p.reposted_by, () => go("u/" + p.reposted_by)); rpw.appendChild(rpl);
    const rpb = badgeEl({ username: p.reposted_by, member_no: p.reposted_by_no }); if (rpb) rpw.appendChild(rpb);
    line.append(icon(IC.repost), rpw,
      document.createTextNode((others ? " and " + others + (others === 1 ? " other" : " others") : "") + " reposted"));
    art.appendChild(line);
  }
  const head = el("div", "p-head");
  const who = { id: p.user_id, username: user, avatar: (p.cam_profiles || {}).avatar, member_no: (p.cam_profiles || {}).member_no };
  const ub = btn("p-user", "", () => go("u/" + user)); ub.append(avatarEl(who, 32), nameEl("span", who, { inBtn: true }));
  const when = el("time", "p-when", ago(p.created_at)); when.dateTime = p.created_at; when.title = new Date(p.created_at).toLocaleString();
  const more = btn("icon-btn", "", () => postMenu(p, art), "More options"); more.appendChild(icon(IC.dots));
  head.append(ub, followBtn(who, "feed"), when, more);
  const media = el("div", "p-media");
  const label = (isSq(p) ? "21² by @" + user + (sqo ? " with @" + sqo + ", both halves playing in sync" : ", only their half: the original isn't available") : "Post by @" + user) + ", " + postLookName(p) + (p.layout && p.layout !== "single" ? ", " + layoutName(p.layout) + " layout" : "") + (p.mode === "stopmotion" ? ", stop-motion" : "") + (p.caption ? ": " + p.caption : "");
  if (p.kind === "loop"){ const L = makeLoop(p, label, true); media.appendChild(L.cv); sqTags(media, p); }
  else { const im = el("img"); im.src = MEDIA + (p.poster || p.path); im.alt = label; im.loading = "lazy"; media.appendChild(im); }
  const burst = icon(IC.heart, true); burst.classList.add("burst"); media.appendChild(burst);
  const acts = el("div", "p-acts");
  const likeB = btn("act"); likeB.appendChild(icon(IC.heart)); const lc = el("span", "", String(p.like_count || 0)); lc.setAttribute("aria-hidden", "true"); likeB.appendChild(lc);
  const setLiked = () => { const on = liked.has(p.id); likeB.classList.toggle("on", on); likeB.setAttribute("aria-pressed", String(on)); likeB.setAttribute("aria-label", "Like, " + lc.textContent + (lc.textContent === "1" ? " like" : " likes")); };
  likeB._set = setLiked; setLiked();
  likeB.addEventListener("click", () => toggleLike(p, likeB, lc));
  let lastTap = 0;
  media.addEventListener("click", () => { const now = Date.now();
    if (now - lastTap < 320){ burst.classList.remove("go"); void burst.getBoundingClientRect(); burst.classList.add("go"); if (!liked.has(p.id)) toggleLike(p, likeB, lc); lastTap = 0; }
    else lastTap = now; });
  const comB = btn("act"); comB.appendChild(icon(IC.chat)); const cc = el("span", "", String(p.comment_count || 0)); cc.setAttribute("aria-hidden", "true"); comB.appendChild(cc);
  const setCom = () => comB.setAttribute("aria-label", "Comments, " + cc.textContent); setCom(); cc._set = setCom;
  comB.addEventListener("click", () => comments(p, cc));
  const rpB = btn("act rp"); rpB.appendChild(icon(IC.repost)); const rc = el("span", "", String(p.repost_count || 0)); rc.setAttribute("aria-hidden", "true"); rpB.appendChild(rc);
  let whoB = null;
  rpB._set = () => { const on = reposted.has(p.id); rpB.classList.toggle("on", on); rpB.setAttribute("aria-pressed", String(on));
    rpB.setAttribute("aria-label", "Repost, " + rc.textContent + (rc.textContent === "1" ? " repost" : " reposts"));
    if (whoB){ const n = +rc.textContent; whoB.hidden = !n; whoB.textContent = n === 1 ? "1 repost" : n + " reposts"; } };
  rpB.hidden = !!(me && me.id === p.user_id);
  rpB.addEventListener("click", () => toggleRepost(p, rpB, rc));
  const shB = btn("act", "", () => share(p, user), "Share"); shB.appendChild(icon(IC.share));
  const lkName = postLookName(p), credit = lookCredit(p);
  const lkB = btn("p-look", lkName + (credit ? " · look by @" + credit : ""), () => lookSheet(p), "Look: " + lkName + (credit ? ", by @" + credit : "") + ". Use this look");
  acts.append(likeB, comB, rpB, shB, ...sqActs(p), lkB);
  const sub = postSub(p); art.append(head); if (sub) art.appendChild(sub);
  const pl = promptLine(p); if (pl) art.appendChild(pl);
  const inv = inviteBar(p); if (inv) art.appendChild(inv);
  art.append(media, acts);
  if (single){ whoB = btn("p-com", "", () => whoReposted(p)); art.appendChild(whoB); }
  rpB._set();
  if (p.caption){ const c = el("p", "p-cap"); c.append(el("b", "", "@" + user), richText(p.caption, true)); art.appendChild(c); }
  art._comments = hl => comments(p, cc, hl);
  if (p.comment_count){ art.appendChild(btn("p-com", p.comment_count === 1 ? "View 1 comment" : "View all " + p.comment_count + " comments", () => comments(p, cc))); }
  if (p.remix_count){ art.appendChild(btn("p-com", p.remix_count === 1 ? "1 remix" : p.remix_count + " remixes", () => remixList(p), "See the " + (p.remix_count === 1 ? "remix" : p.remix_count + " remixes") + " of this post")); }
  return art;
}
async function toggleLike(p, b, cnt){
  if (!(await needMe("Sign up to like posts."))) return;
  const on = liked.has(p.id);
  if (on){ liked.delete(p.id); cnt.textContent = String(Math.max(0, +cnt.textContent - 1)); }
  else { liked.add(p.id); cnt.textContent = String(+cnt.textContent + 1); }
  b._set();
  const r = on ? await sb.from("cam_likes").delete().eq("post_id", p.id).eq("user_id", me.id)
               : await sb.from("cam_likes").insert({ post_id: p.id, user_id: me.id });
  if (r.error && !/duplicate/i.test(r.error.message)){
    if (!on){ liked.delete(p.id); cnt.textContent = String(Math.max(0, +cnt.textContent - 1)); b._set(); }
    toast(/300 posts an hour/.test(r.error.message) ? "You can like up to 300 posts an hour. Try again later." : "Couldn't save that like.");
  }
}
async function markLiked(ids){
  if (!me || !ids.length) return;
  const { data } = await sb.from("cam_likes").select("post_id").eq("user_id", me.id).in("post_id", ids);
  (data || []).forEach(r => liked.add(r.post_id));
}
function share(p, user){
  sheet("Share", (card, close) => {
    const m = el("div", "menu"); card.appendChild(m);
    const add = (label, fn) => m.appendChild(btn("", label, () => { close(); fn(); }));
    add("Send to…", () => sendPost(p));
    add(navigator.share && coarse ? "Share link…" : "Copy link", () => shareLink(p, user));
    add("Cancel", () => {});
  });
}
async function shareLink(p, user){
  const url = location.origin + location.pathname + "#p/" + p.id;
  const sqo = isSq(p) && p.sq && p.sq.cam_profiles ? p.sq.cam_profiles.username : null;
  if (navigator.share && coarse){ try { await navigator.share({ title: (sqo ? "@" + user + "'s 21² with @" + sqo : "@" + user) + " on 21 Cam", url }); return; } catch (e){ if (e.name === "AbortError") return; } }
  try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch (_){ prompt("Copy this link:", url); }
}
function postMenu(p, art){
  sheet("Post", (card, close) => {
    const m = el("div", "menu"); card.appendChild(m);
    const add = (label, fn) => m.appendChild(btn("", label, () => { close(); fn(); }));
    add("Share", () => share(p, (p.cam_profiles || {}).username || ""));
    const mine = me && me.id === p.user_id, col = me && (p.collabs || []).find(c => c.user_id === me.id && c.status === "accepted");
    if (canRemix(p)) add("Remix", () => remixPost(p));
    if (mine) add(isPinned(p) ? "Unpin from profile" : "Pin to profile", () => setPin(p, !isPinned(p)));
    if (canCollect(p)) add("Add to collection", () => addToCollection(p));
    if (canSq(p)) add("Make a 21²", () => sqStart(p));
    if (p.sq_of && p.sq && p.sq.id) add("Open the original", () => go("p/" + p.sq.id));
    if (mine){
      add("Collaborators", () => collabSheet(p));
      add(p.remix_off ? "Allow remixes" : "Turn off remixes", () => setPostRemix(p, !p.remix_off));
      if (p.kind === "loop" && !isSq(p)) add(p.allow_sq === false ? "Allow 21²" : "Turn off 21²", () => setPostSq(p, p.allow_sq !== false));
    }
    m.querySelectorAll("button").forEach(b => { const t = b.textContent; if (/21²/.test(t)){ const [a, z] = t.split("21²"); b.replaceChildren(a, sqMark(), z); b.setAttribute("aria-label", t); } });
    if (col) add("Remove me from this post", () => confirmSheet("Remove yourself?", "This post won't show on your profile or say you were in it.", "Remove", () => answerInvite(p.id, "declined", () => { col.status = "declined"; const s = art.querySelector(".p-sub"); if (s){ const n = postSub(p); if (n) s.replaceWith(n); else s.remove(); } })));
    if (mine) add("Delete post", () => confirmSheet("Delete this post?", "It's gone for good, with its likes and comments.", "Delete", async () => {
      const { data: o } = await sb.from("cam_posts").select("orig").eq("id", p.id).maybeSingle();
      const { error } = await sb.from("cam_posts").delete().eq("id", p.id);
      if (error) return toast("Couldn't delete it.");
      sb.storage.from("cam").remove([p.path, p.poster, p.clip].filter(Boolean));
      if (o && o.orig && o.orig.pages) sb.storage.from("cam-originals").remove([...Array(+o.orig.pages).keys()].map(k => o.orig.base + "-orig-" + k + ".jpg"));
      art.remove(); toast("Deleted");
    }));
    else add("Report post", () => report({ post_id: p.id }, "post"));
    add("Cancel", () => {});
  });
}
function confirmSheet(title, text, yes, fn){
  sheet(title, (card, close) => {
    card.appendChild(el("p", "", text));
    const row = el("div", "twobtn");
    row.append(btn("btn", "Cancel", close), btn("btn solid", yes, () => { close(); fn(); }));
    card.appendChild(row);
  });
}
async function report(target, what){
  if (!(await needMe("Sign up to report."))) return;
  sheet("Report this " + what, (card, close) => {
    card.appendChild(el("p", "", what === "post" ? "Why should Ben look at it? A post is hidden once 3 people report it." : what === "profile" ? "Why should Ben look at this profile? He checks the banner, photo and bio." : what === "message" ? "Why should Ben look at it? He sees this message and a few around it, nothing else." : "Why should Ben look at it? A comment is hidden once 2 people report it."));
    const m = el("div", "menu"); card.appendChild(m);
    (what === "message" ? ["Harassment or bullying", "Unwanted sexual messages", "Hate or threats", "Spam or a scam", "Something else"]
      : ["Nudity or sexual content", "Hate or harassment", "Violence or something dangerous", "Spam or a scam", "Not their own work", "Something else"]).forEach(r => {
      m.appendChild(btn("", r, async () => {
        const { error } = await sb.from("cam_reports").insert(Object.assign({ reporter: me.id, reason: r }, target));
        close(); toast(error && /duplicate/i.test(error.message) ? "You already reported this." : error ? "Couldn't send the report." : "Thanks. Ben will take a look.");
      }));
    });
  });
}
function comments(p, countEl, highlight){
  sheet("Comments", (card) => {
    const ul = el("ul", "coms"); card.appendChild(ul);
    const replyBar = el("div", "reply-bar"); replyBar.hidden = true; card.appendChild(replyBar);
    const form = el("form", "com-form"); const inp = el("input"); inp.maxLength = 300; inp.placeholder = "Add a comment"; inp.setAttribute("aria-label", "Add a comment"); inp.autocomplete = "off";
    const send = el("button", "btn solid", "Post"); send.type = "submit"; form.append(inp, send, mentionAuto(inp, "up")); card.appendChild(form);
    let replyTo = null;
    const setReply = c => {
      replyTo = c; replyBar.hidden = !c; replyBar.replaceChildren();
      if (c){
        replyBar.append(el("span", "", "Replying to @" + c.username), btn("", "Cancel", () => { setReply(null); inp.focus(); }, "Cancel reply"));
        const at = "@" + c.username + " "; if (!inp.value.startsWith(at)) inp.value = (at + inp.value).slice(0, 300);
        inp.setAttribute("aria-label", "Reply to @" + c.username); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
      } else inp.setAttribute("aria-label", "Add a comment");
    };
    let firstLoad = true;
    const load = async () => {
      const { data } = await sb.from("cam_comments").select("id, body, created_at, user_id, cam_profiles!cam_comments_user_id_fkey(username, avatar, member_no)").eq("post_id", p.id).order("created_at", { ascending: true }).limit(200);
      ul.replaceChildren();
      if (!data || !data.length){ const li = el("li"); const s = el("span", "body", "No comments yet."); s.style.color = "var(--g1)"; li.appendChild(s); ul.appendChild(li); }
      (data || []).forEach(c => {
        const u = (c.cam_profiles && c.cam_profiles.username) || "someone";
        const li = el("li"), body = el("div", "body"); li.dataset.cid = c.id;
        body.append(nameEl("span", { username: u, member_no: (c.cam_profiles || {}).member_no }), richText(c.body, true), el("span", "when", ago(c.created_at)));
        li.append(avatarEl({ id: c.user_id, username: u, avatar: (c.cam_profiles || {}).avatar }, 32), body);
        const mine = me && me.id === c.user_id, acts = el("div", "acts");
        acts.appendChild(btn("x", "Reply", async () => { if (!(await needMe("Sign up to reply."))) return; setReply({ id: c.id, username: u }); }, "Reply to @" + u));
        li.appendChild(acts);
        acts.appendChild(btn("x", mine ? "Delete" : "Report", async () => {
          if (mine){ await sb.from("cam_comments").delete().eq("id", c.id); countEl.textContent = String(Math.max(0, +countEl.textContent - 1)); if (countEl._set) countEl._set(); load(); }
          else report({ comment_id: c.id }, "comment");
        }, (mine ? "Delete" : "Report") + " this comment by @" + u));
        ul.appendChild(li);
      });
      if (firstLoad && highlight){
        const hl = ul.querySelector('li[data-cid="' + (+highlight) + '"]');
        if (hl){ hl.classList.add("hl"); hl.scrollIntoView({ block: "center" }); }
      }
      firstLoad = false;
    };
    form.addEventListener("submit", async e => {
      e.preventDefault(); const body = inp.value.trim(); if (!body) return;
      if (!(await needMe("Sign up to comment."))) return;
      send.disabled = true;
      const row = { post_id: p.id, user_id: me.id, body };
      if (replyTo && body.includes("@" + replyTo.username)) row.reply_to = replyTo.id;
      const { error } = await sb.from("cam_comments").insert(row);
      send.disabled = false;
      if (error) return toast(/Slow down/.test(error.message) ? "Slow down a little. Try again later." : "Couldn't post that.");
      inp.value = ""; setReply(null); countEl.textContent = String(+countEl.textContent + 1); if (countEl._set) countEl._set(); load();
    });
    load();
  });
}
