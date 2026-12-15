/* 21 Cam: sq.js (plain script; files share one global scope, loaded in order by index.html)
   21²: shoot your own frames beside someone's post while it plays. Your frame N is taken as their frame N comes up,
   so the two halves play side by side in sync.
   Only your own frames are stored (a normal sprite sheet); the original is drawn next to them at playback, so its
   author stays in control. If it's deleted or hidden, its author is banned, or either of you blocks the other, the
   database cuts the 21² loose for good (sq_of goes, sq_lost is set) and only your half shows from then on.
   The database also decides who may make one (cam_sq_why) and keeps the count (sq_count). In code it's "sq". */
"use strict";

/* ===================================================================
   Layouts: where each half goes in the 720 × 900 frame. The first letter is your side:
   lr = you left, rl = you right, tb = you on top, bt = you at the bottom, pip = you in a small window.
   =================================================================== */
const SQ_LAYOUTS = ["lr", "rl", "tb", "bt", "pip"];
const SQ_GAP = 4, PIP_W = 252, PIP_H = 315, PIP_M = 16;
const isSq = p => !!(p && (p.sq_of || p.sq_lost));
const sqKind = l => l === "pip" ? "pip" : l === "tb" || l === "bt" ? "tb" : "lr";
const sqAria = { lr: "You on the left", rl: "You on the right", tb: "You on top", bt: "You at the bottom", pip: "You in a small window" };
function sqPipBox(pip){
  const p = pip || { x: .8, y: .8 };
  const cx = Math.min(W - PIP_M - PIP_W / 2, Math.max(PIP_M + PIP_W / 2, (+p.x || 0) * W)), cy = Math.min(H - PIP_M - PIP_H / 2, Math.max(PIP_M + PIP_H / 2, (+p.y || 0) * H));
  return [Math.round(cx - PIP_W / 2), Math.round(cy - PIP_H / 2), PIP_W, PIP_H];
}
/* dest rects and source crops (in one 720 × 900 frame) for your half (m) and theirs (t) */
function sqRects(layout, pip){
  const hw = (W - SQ_GAP) / 2, hh = (H - SQ_GAP) / 2;
  const side = [(W - hw) / 2, 0, hw, H], band = [0, (H - hh) / 2, W, hh];
  switch (layout){
    case "rl": return { m: [W - hw, 0, hw, H], t: [0, 0, hw, H], cm: side, ct: side };
    case "tb": return { m: [0, 0, W, hh], t: [0, H - hh, W, hh], cm: band, ct: band };
    case "bt": return { m: [0, H - hh, W, hh], t: [0, 0, W, hh], cm: band, ct: band };
    case "pip": return { m: sqPipBox(pip), t: [0, 0, W, H], cm: [0, 0, W, H], ct: [0, 0, W, H] };
    default: return { m: [0, 0, hw, H], t: [W - hw, 0, hw, H], cm: side, ct: side };
  }
}
/* a frame in a sprite sheet (7 across), or a whole 720 × 900 canvas */
const sqFrame = (img, i) => img ? { img, x: (i % SX) * W, y: Math.floor(i / SX) * H } : null;
const sqWhole = img => img ? { img, x: 0, y: 0 } : null;
function sqPut(ctx, s, c, d){ if (s && s.img) ctx.drawImage(s.img, s.x + c[0], s.y + c[1], c[2], c[3], d[0], d[1], d[2], d[3]); }
/* Draw both halves. Their frames already carry their "21" mark (cut off by the crop); yours are made without it,
   so the mark goes on the whole frame here. */
function sqCompose(ctx, theirs, mine, layout, pip){
  const R = sqRects(layout, pip);
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  sqPut(ctx, theirs, R.ct, R.t);
  if (layout === "pip"){ ctx.fillStyle = "#000"; ctx.fillRect(R.m[0] - 3, R.m[1] - 3, R.m[2] + 6, R.m[3] + 6); }   // the thin black line around your window
  sqPut(ctx, mine, R.cm, R.m);
  if (layout !== "pip" || (R.m[0] + R.m[2] > W - 110 && R.m[1] + R.m[3] > H - 80)) sqLogo(ctx, layout === "pip" ? R.m : null);
}
/* only your half, full width (the original isn't available) */
function sqSolo(ctx, mine){ ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); sqPut(ctx, mine, [0, 0, W, H], [0, 0, W, H]); sqLogo(ctx); }
function sqLogo(ctx, box){
  ctx.save(); ctx.textAlign = "right"; ctx.textBaseline = "alphabetic";
  const s = box ? .6 : 1, x = box ? box[0] + box[2] - 16 : W - 30, y = box ? box[1] + box[3] - 18 : H - 34;
  ctx.font = "600 " + Math.round(26 * s) + "px Inter, sans-serif"; ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 6; ctx.fillStyle = "rgba(255,255,255,.9)";
  ctx.fillText("21", x, y); ctx.restore();
}
/* "21² with @them", top left of a saved video */
function sqCredit(ctx, user){
  ctx.save(); ctx.textBaseline = "alphabetic"; ctx.textAlign = "left"; ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 6; ctx.fillStyle = "rgba(255,255,255,.92)";
  let x = 26; const y = 50;
  ctx.font = "600 24px Inter, sans-serif"; ctx.fillText("21", x, y); x += ctx.measureText("21").width + 1;
  ctx.font = "600 14px Inter, sans-serif"; ctx.fillText("2", x, y - 9); x += ctx.measureText("2").width + 1;
  ctx.font = "600 24px Inter, sans-serif"; ctx.fillText(" with @" + user, x, y);
  ctx.restore();
}

/* ===================================================================
   Who can: the button shows unless the author turned 21² off, it's your own post, or it's a 21² itself.
   The database checks everything again (blocks, "people I follow", the hourly limit).
   =================================================================== */
function canSq(p){
  if (!p || p.kind !== "loop" || isSq(p) || p.allow_sq === false) return false;
  if (me && me.id === p.user_id) return false;
  if ((p.cam_profiles || {}).sq_policy === "none") return false;
  if (me && typeof dmBlocked !== "undefined" && dmBlocked.has(p.user_id)) return false;
  return true;
}
function sqImg(path){
  return new Promise((res, rej) => {
    const im = new Image(); im.crossOrigin = "anonymous"; im.decoding = "async";
    im.onload = () => (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => res(im));
    im.onerror = () => rej(new Error("Couldn't load that post. Check your connection and try again."));
    im.src = MEDIA + path;
  });
}
/* the position in their play order where each of their frames first comes up */
function sqFirsts(seq, n){ const f = new Array(n).fill(-1); seq.forEach((i, k) => { if (f[i] < 0) f[i] = k; }); return f; }

async function sqStart(p, b){
  if (!(await needMe("Sign up to make a 21² with this post."))) return;
  if (!canSq(p)) return toast(me && me.id === p.user_id ? "You can't make a 21² with your own post." : "You can't make a 21² with this post.");
  if (b){ if (b.disabled) return; b.disabled = true; b.setAttribute("aria-busy", "true"); }
  try {
    const { data: why, error } = await sb.rpc("cam_sq_check", { p_post: p.id });
    if (error) throw new Error("Couldn't check that post. Try again.");
    if (why) throw new Error(why);
    const sheet = await sqImg(p.path);
    const user = (p.cam_profiles && p.cam_profiles.username) || "someone", n = Math.min(N, Math.max(7, +p.frames || N));
    const seq = seqOf(n, !!p.bounce, p.timing), fps = postFps(p);
    if (REMIX){ REMIX = null; remixUI(); }
    const prevP = SQ ? SQ.prevP : { fps: P.fps, bounce: P.bounce };
    SQ = { p, user, sheet, n, fps, bounce: !!p.bounce, timing: Array.isArray(p.timing) ? p.timing.slice(0, n) : null, seq, firsts: sqFirsts(seq, n), beat: 1000 / fps,
      layout: "lr", pip: { x: .8, y: .8 }, mode: p.mode === "stopmotion" ? "tap" : "sync", t0: performance.now(), run: null, log: [], prevP, clip: null, clipKey: "" };
    hit("cam_sq_open", p.look);
    if (location.hash === "#camera" && !$("cam").hidden) sqCamUI(); else go("camera");
    announce("Making a 21² with @" + user + ". Their post plays beside your camera.");
  } catch (e){ toast(e.message || "Couldn't open that post."); }
  if (b){ b.disabled = false; b.removeAttribute("aria-busy"); }
}
function sqStop(quiet){
  if (!SQ) return;
  const u = SQ.user; Object.assign(P, SQ.prevP); SQ = null;
  SM.frames = []; SM.ghostKey = "";
  sqCamUI(); if (!quiet) announce("Not a 21² with @" + u + " anymore.");
}
window.addEventListener("hashchange", () => { if (location.hash !== "#camera" && SQ) sqStop(true); });

/* ===================================================================
   The camera in 21² mode
   =================================================================== */
const sqLive = { c: null, x: null };
/* camLoop calls this instead of drawing the preview itself */
function sqCamFrame(ctx, view, o, now){
  const s = SQ;
  if (!sqLive.c){ sqLive.c = canvas(W, H); sqLive.x = sqLive.c.getContext("2d"); }
  render(sqLive.x, view, S, Object.assign(o, { noMark: true }));
  if (s.mode === "tap") onionSkin(sqLive.x);
  let i; const r = s.run;
  if (s.mode === "tap") i = Math.min(SM.frames.length, s.n - 1);
  else if (r && r.phase === "count") i = 0;
  else if (r && r.phase === "shoot"){
    const k = Math.floor((now - r.t0) / s.beat), kk = Math.min(k, s.seq.length - 1);
    i = s.seq[kk];
    while (r.next < s.n && k >= s.firsts[r.next]) sqTake(r, now, i);
    if (r.next >= s.n && r.done){ const d = r.done; r.done = null; d(); }
  } else i = s.seq[Math.floor((now - s.t0) / s.beat) % s.seq.length];   // waiting: their loop plays
  s.shown = i;
  sqCompose(ctx, sqFrame(s.sheet, i), sqWhole(sqLive.c), s.layout, s.pip);
}
function sqGrab(){
  const vw = video.videoWidth, vh = video.videoHeight, mirror = cam.facing === "user", c = canvas(W, H);
  drawCover(c.getContext("2d"), video, vw, vh, mirror);
  return { c, when: new Date(), faces: undefined, at: performance.now(), hi: grabHi(video, vw, vh, mirror) };
}
function sqTake(r, now, shown){
  const f = sqGrab(); f.at = now; r.frames.push(f);
  SQ.log.push({ i: r.next, due: r.t0 + SQ.firsts[r.next] * SQ.beat, at: now, shown });
  r.next++;
  $("counter").textContent = pad(r.next) + " / " + pad(SQ.n);
  const fl = $("flash"); fl.classList.remove("go"); void fl.offsetWidth; fl.classList.add("go");
  if (navigator.vibrate) try { navigator.vibrate(8); } catch (_){}
}
/* In time: 3-2-1 on their beat, then their loop plays from frame 1 and your camera takes one photo as each of their frames comes up */
async function sqShoot(){
  const s = SQ;
  if (!s || cam.busy || !cam.stream || video.readyState < 2) return;
  const run = { cancel: false, long: false, why: "" }; cam.run = run; cam.busy = true;
  ["startBtn", "camFlip", "camFlash"].forEach(id => { $(id).disabled = true; });
  $("camAdj").hidden = true; syncAdjChips();
  $("camLooks").inert = true; $("camSub").inert = true; $("sqBar").inert = true;
  flashOn();
  const quit = msg => { s.run = null; cam.busy = false; cam.run = null; wakeOff(); $("sqBar").inert = false; resetCamUI(); $("startBtn").disabled = false; sqCamUI(); if (msg){ announce(msg); toast(msg); } };
  s.run = { phase: "count", frames: [], next: 0, done: null };
  const cb = s.beat * Math.max(1, Math.round(650 / s.beat)), c3 = $("count3"); c3.hidden = false;
  for (const n of [3, 2, 1]){
    c3.textContent = n; announce(String(n)); await waitUntil(performance.now() + cb, run);
    if ($("cam").hidden || SQ !== s) return quit(""); if (run.cancel) return quit(run.why || "Cancelled.");
  }
  c3.hidden = true; announce("Shooting in time with @" + s.user);
  const counter = $("counter"); counter.hidden = false; counter.textContent = "00 / " + pad(s.n);
  s.log = [];
  const done = new Promise(res => { s.run.done = res; });
  s.run.t0 = performance.now(); s.run.phase = "shoot";
  const watch = setInterval(() => { if ((run.cancel || $("cam").hidden || SQ !== s) && s.run && s.run.done){ const d = s.run.done; s.run.done = null; d(); } }, 100);
  await done; clearInterval(watch);
  if ($("cam").hidden || SQ !== s) return quit(""); if (run.cancel) return quit(run.why || "Cancelled. Nothing was kept.");
  const frames = s.run.frames; s.run = null;
  flashOff(); cam.run = null; $("sqBar").inert = false;
  announce("Done. " + frames.length + " photos.");
  await sleep(150);
  cam.busy = false; closeCam(); openReview(frames, { mode: "auto", sq: true });
}
/* Tap each frame (stop-motion posts): their frames step one at a time; each tap shoots yours for the one showing */
function sqTapShot(){
  const s = SQ;
  if (!s || cam.busy || !cam.stream || video.readyState < 2 || SM.frames.length >= s.n) return;
  SM.frames.push(sqGrab()); SM.ghostKey = "";
  const fl = $("flash"); fl.classList.remove("go"); void fl.offsetWidth; fl.classList.add("go");
  if (navigator.vibrate) try { navigator.vibrate(8); } catch (_){}
  const n = SM.frames.length; smUI();
  announce("Photo " + n + " of " + s.n + (n < s.n ? ". Their next frame is showing." : ""));
  if (n === s.n){ const frames = SM.frames; SM.frames = []; SM.ghostKey = ""; closeCam(); openReview(frames, { mode: "stopmotion", sq: true }); }
}
/* the flash and the counter sit on your half only */
function sqPlace(){
  const f = $("flash"), c = $("counter"), pip = !!SQ && SQ.layout === "pip";
  $("stageIn").classList.toggle("sq-drag", pip); $("rvMedia").classList.toggle("sq-drag", pip);
  if (!SQ){ f.style.cssText = ""; c.style.cssText = ""; return; }
  const m = sqRects(SQ.layout, SQ.pip).m, pc = (v, t) => (v / t * 100).toFixed(3) + "%";
  f.style.left = pc(m[0], W); f.style.top = pc(m[1], H); f.style.width = pc(m[2], W); f.style.height = pc(m[3], H); f.style.right = "auto"; f.style.bottom = "auto";
  c.style.left = pc(m[0] + m[2] / 2, W); c.style.top = "calc(" + pc(m[1], H) + " + 10px)";
}
/* The 21² controls in the camera: a tag over the preview ("21² with @them", ×) and one row of chips:
   the layout, swap sides or your window's corner, and (stop-motion posts) in time / tap each frame */
function sqCamUI(){
  const bar = $("sqBar"), tag = $("sqTag"); if (!bar) return;
  const on = !!SQ; bar.hidden = !on; tag.hidden = !on; $("cam").classList.toggle("sq-on", on);
  sqPlace(); smUI(); syncOptsBtn();
  if (!on){ refreshChips(); return; }
  $("camOpts").hidden = true;
  const t = tag.firstChild; t.replaceChildren(sqMark(), " with @" + SQ.user);
  tag.lastChild.setAttribute("aria-label", "Stop making a 21² with @" + SQ.user);
  bar.replaceChildren(...sqLayoutChips());
  if (SQ.p.mode === "stopmotion"){
    bar.appendChild(el("span", "sq-sep"));
    [["sync", "In time", "In time: their loop plays and your camera shoots with it"], ["tap", "Tap each frame", "Tap each frame: their frames step one at a time and you tap to shoot each"]].forEach(([v, name, aria]) =>
      bar.appendChild(chip(name, SQ.mode === v, () => {
        if (SQ.mode === v) return; if (SM.frames.length) return toast("Finish or undo your photos first.");
        SQ.mode = v; sqChanged(); announce(v === "tap" ? "Tap each frame. Their frame 1 is showing." : "In time with their loop");
      }, aria)));
  }
  refreshChips();
}
/* layout chips + swap sides / corners; the same in the camera and on the review screen */
function sqLayoutChips(){
  const kind = sqKind(SQ.layout), out = [];
  [["lr", "Side by side"], ["tb", "Top and bottom"], ["pip", "Picture-in-picture", "Picture-in-picture: you in a small window you can drag"]].forEach(([v, name, aria]) =>
    out.push(chip(name, kind === v, () => {
      if (v === kind) return;
      SQ.layout = v === "lr" ? "lr" : v === "tb" ? "tb" : "pip"; sqChanged(); announce(sqAria[SQ.layout]);
    }, aria || name)));
  out.push(el("span", "sq-sep"));
  if (kind !== "pip") out.push(chip("Swap sides", false, () => {
    SQ.layout = { lr: "rl", rl: "lr", tb: "bt", bt: "tb" }[SQ.layout]; sqChanged(); announce(sqAria[SQ.layout]);
  }, "Swap sides. Now: " + sqAria[SQ.layout].toLowerCase()));
  else [["Top left", .2, .2], ["Top right", .8, .2], ["Bottom left", .2, .8], ["Bottom right", .8, .8]].forEach(([name, x, y]) => {
    const b = sqPipBox({ x, y }), cur = sqPipBox(SQ.pip);
    out.push(chip(name, b[0] === cur[0] && b[1] === cur[1], () => { SQ.pip = { x, y }; sqChanged(); announce("Your window: " + name.toLowerCase()); }, "Put your window " + name.toLowerCase() + " (you can also drag it)"));
  });
  return out;
}
function sqChanged(){
  SQ.clip = null; SQ.clipKey = "";
  const f = document.activeElement, fl = f && f.closest && f.closest(".sq-lay") ? f.textContent : null;
  if (!$("review").hidden){ rv.dirty = true; fillLayouts(); } else sqCamUI();
  sqPlace();
  if (fl){ const b = [...document.querySelectorAll(".sq-lay button")].find(x => x.offsetParent && x.textContent === fl); if (b) b.focus({ preventScroll: true }); }
  else if (f && f.isConnected === false) { const b = document.querySelector(".sq-lay button[aria-pressed=true]"); if (b && b.offsetParent) b.focus({ preventScroll: true }); }
}
/* Drag your window (picture-in-picture), in the camera and on the review screen */
function sqDrag(elm){
  let d = null;
  elm.addEventListener("pointerdown", e => {
    if (!SQ || SQ.layout !== "pip" || cam.busy || (e.button || 0) > 0) return;
    const r = elm.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H, m = sqRects("pip", SQ.pip).m;
    if (x < m[0] || x > m[0] + m[2] || y < m[1] || y > m[1] + m[3]) return;
    d = { id: e.pointerId, ox: x - (m[0] + m[2] / 2), oy: y - (m[1] + m[3] / 2), r, moved: false }; SQ.dragging = true;
    try { elm.setPointerCapture(e.pointerId); } catch (_){}
    e.preventDefault();
  });
  elm.addEventListener("pointermove", e => {
    if (!d || e.pointerId !== d.id || !SQ) return;
    const x = (e.clientX - d.r.left) / d.r.width * W - d.ox, y = (e.clientY - d.r.top) / d.r.height * H - d.oy;
    const b = sqPipBox({ x: x / W, y: y / H });
    SQ.pip = { x: +((b[0] + PIP_W / 2) / W).toFixed(3), y: +((b[1] + PIP_H / 2) / H).toFixed(3) }; d.moved = true;
    rv.dirty = true; sqPlace();
  });
  const end = e => { if (!d || (e && e.pointerId !== d.id)) return; const moved = d.moved; d = null;
    setTimeout(() => { if (SQ) SQ.dragging = false; }, 0);
    if (moved && SQ){ SQ.clip = null; SQ.clipKey = ""; announce("Your window moved"); if (!$("review").hidden) fillLayouts(); else sqCamUI(); } };
  elm.addEventListener("pointerup", end); elm.addEventListener("pointercancel", end);
}
/* "Match their look": their filter, its option and their sliders exactly (credited if it's a public preset) */
function sqMatchChip(){
  const p = SQ.p, on = sigOfS(S) === lookSig(p.look, p.grade, p.adjust);
  const c = chip("Match their look", on, () => {
    const pr = p.preset && lookSig(p.preset.look, p.preset.grade, p.preset.settings) === lookSig(p.look, p.grade, p.adjust)
      ? Object.assign({}, p.preset, { username: p.preset.owner && p.preset.owner.username }) : null;
    if (!applyLook(p.look, p.grade, p.adjust, pr)) return toast("That look isn't available.");
    announce("Matched @" + SQ.user + "'s look: " + postLookName(p));
  }, "Match their look: " + postLookName(p) + (lookCredit(p) ? ", by @" + lookCredit(p) : ""));
  c.classList.add("sq-match"); return c;
}

/* ===================================================================
   The review screen in 21² mode: both halves play together. You can change your look, the layout and your frames'
   order; their frames and timing stay as they are.
   =================================================================== */
const sqRv = { c: null, x: null };
function sqReviewDraw(i){
  if (!sqRv.c){ sqRv.c = canvas(W, H); sqRv.x = sqRv.c.getContext("2d"); }
  drawOut(sqRv.x, i, rv.frames[i], S);
  sqCompose(rv.ctx, sqFrame(SQ.sheet, i), sqWhole(sqRv.c), SQ.layout, SQ.pip);
}
function sqReviewUI(){
  const on = !!(SQ && ED.sq), panel = $("review").querySelector(".rv-panel");
  panel.querySelector(".rv-row").hidden = on;
  ["rvTextH", "rvText"].forEach(id => { const e = $(id); if (e) e.hidden = on; });
  const line = $("rvSq"), note = $("rvSqNote"), al = $("rvAllowSq");
  if (line){ line.hidden = !on; if (on){ const s = line.firstChild; s.replaceChildren(sqMark(), " with @" + SQ.user); } }
  if (note){ note.hidden = !on; if (on) note.textContent = "Plays at @" + SQ.user + "'s speed, frame by frame with their post."; }
  if (al){ al.hidden = on; const cb = al.querySelector("input"); if (cb) cb.checked = ED.allowSq !== false; }
  $("rvCanvas").setAttribute("aria-label", on ? "Your 21² with @" + SQ.user + ", both halves playing in sync" : $("rvCanvas").getAttribute("aria-label"));
}
/* Save: both halves together, with "21² with @them" and the 21 mark */
async function sqClip(a){
  const key = A.sheetKey + "|" + SQ.layout + "|" + JSON.stringify(SQ.pip) + "|" + a.fps;
  if (SQ.clip && SQ.clipKey === key) return SQ.clip;
  const s = SQ; status("Making your video…");
  try {
    const clip = await recordClip(a.sheet, a.fps, a.bounce, null, a.n, a.timing, (rx, i) => { sqCompose(rx, sqFrame(s.sheet, i), sqFrame(a.sheet, i), s.layout, s.pip); sqCredit(rx, s.user); });
    s.clip = clip; s.clipKey = key; return clip;
  } finally { status(""); }
}

/* ===================================================================
   Playing a 21² (feed, profile, the post page, messages): two sprite sheets, one canvas
   =================================================================== */
/* what makeLoop needs: the original (if you can still see it), the layout and the window position */
function sqPart(p){ if (!isSq(p)) return null; return { o: p.sq_of && p.sq && p.sq.path ? p.sq : null, layout: SQ_LAYOUTS.includes(p.sq_layout) ? p.sq_layout : "lr", pip: p.sq_pip || null }; }
function sqDraw(L, i){
  if (L.sq.o) sqCompose(L.ctx, sqFrame(L.osheet, i), sqFrame(L.sheet, i), L.sq.layout, L.sq.pip);
  else sqSolo(L.ctx, sqFrame(L.sheet, i));
}
function sqPosterDraw(L){
  if (L.sq.o){ if (!L.poster || !L.oposter) return; sqCompose(L.ctx, sqWhole(L.oposter), sqWhole(L.poster), L.sq.layout, L.sq.pip); }
  else if (L.poster) sqSolo(L.ctx, sqWhole(L.poster));
}
/* the two usernames on the halves: tap either to open that profile (the rest of the picture still double-taps to like) */
function sqTags(media, p){
  const s = sqPart(p); if (!s) return;
  const you = (p.cam_profiles && p.cam_profiles.username) || "someone";
  const add = (u, rect, cls) => {
    const b = btn("sq-name " + cls, "@" + u, e => { e.stopPropagation(); go("u/" + u); }, "@" + u + "'s profile");
    b.addEventListener("dblclick", e => e.stopPropagation());
    b.style.left = (rect[0] / W * 100).toFixed(2) + "%"; b.style.top = ((rect[1] + rect[3]) / H * 100).toFixed(2) + "%";
    media.appendChild(b);
  };
  if (!s.o){ media.appendChild(el("p", "sq-gone", "Original isn't available")); return; }
  const R = sqRects(s.layout, s.pip), them = (s.o.cam_profiles && s.o.cam_profiles.username) || "someone";
  add(you, R.m, "m"); add(them, R.t, "t");
}
/* "21² with @them" under the name */
function sqSub(p){
  if (!isSq(p)) return null;
  const s = el("span", "p-sq"), part = sqPart(p);
  s.append(sqMark());
  if (part.o){ const u = (part.o.cam_profiles && part.o.cam_profiles.username) || "someone";
    s.append(" with "); s.appendChild(btn("link" + nsCls(part.o.cam_profiles && part.o.cam_profiles.name_style), "@" + u, () => go("u/" + u), "21² with @" + u + ". Open their profile")); }
  else s.append(" · Original isn't available");
  return s;
}
/* the action row: the 21² button (make one) and the count (see them all) */
function sqActs(p){
  const out = [], can = canSq(p) || (!me && p.kind === "loop" && !isSq(p) && p.allow_sq !== false && (p.cam_profiles || {}).sq_policy !== "none");
  if (can){ const b = btn("act sq-b", "", () => sqStart(p, b), "Make a 21² with this post"); b.appendChild(sqMark()); out.push(b); }
  const n = p.sq_count || 0;
  if (n){
    const c = btn("act sq-n", "", () => sqList(p), "See the " + (n === 1 ? "21²" : n + " 21²s") + " made with this post");
    if (!can) c.appendChild(sqMark()); c.appendChild(el("span", "", String(n))); out.push(c);
  }
  return out;
}
/* The original's 21² grid, newest first, each playing in sync */
const SQ_GRID_COLS = "id, kind, path, poster, frames, fps, bounce, timing, look, grade, caption, created_at, user_id, sq_of, sq_layout, sq_pip, sq_lost, cam_profiles!cam_posts_user_id_fkey(username, avatar, member_no, name_style)";
function sqList(p){
  const loops = [];
  sheet("21²", (card, close, onClose) => {
    const h = card.querySelector("h2"); h.replaceChildren(sqMark(), el("span", "sq-of", " made with this post"));
    onClose(() => loops.forEach(L => { pauseL(L); if (hasIO){ nearIO.unobserve(L.cv); seeIO.unobserve(L.cv); } }));
    const grid = el("ul", "sq-grid"); card.appendChild(grid);
    const st = el("p", "loading", "Loading…"); st.setAttribute("role", "status"); card.appendChild(st);
    (async () => {
      const { data, error } = await sb.from("cam_posts").select(SQ_GRID_COLS).eq("sq_of", p.id).eq("hidden", false).order("created_at", { ascending: false }).limit(60);
      if (error){ st.textContent = "Couldn't load them. "; st.appendChild(btn("link", "Try again", () => { close(); sqList(p); })); return; }
      const list = data || [];
      if (!list.length){ st.textContent = "None yet."; return; }
      st.hidden = true;
      list.forEach(x => {
        x.sq = p;   // the original is this post
        const u = (x.cam_profiles && x.cam_profiles.username) || "someone";
        const li = el("li"), b = btn("sq-cell", "", () => { close(); go("p/" + x.id); }, "Open @" + u + "'s 21², " + agoLong(x.created_at));
        const L = makeLoop(x, "", true); L.cv.removeAttribute("role"); L.cv.setAttribute("aria-hidden", "true"); loops.push(L);
        b.append(L.cv, el("span", "sq-by" + nsCls(x.cam_profiles && x.cam_profiles.name_style), "@" + u)); li.appendChild(b); grid.appendChild(li);
      });
    })();
  });
}
async function setPostSq(p, off){
  const { error } = await sb.from("cam_posts").update({ allow_sq: !off }).eq("id", p.id);
  if (error) return toast("Couldn't change that.");
  p.allow_sq = !off; toast(off ? "21² is off for this post" : "People can make a 21² with this post");
}

/* ===================================================================
   Set-up
   =================================================================== */
(() => {
  const camEl = $("cam"), chips = camEl.querySelector(".s-chips");
  const bar = el("div", "chips sq-lay"); bar.id = "sqBar"; bar.hidden = true; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "21² layout");
  chips.insertBefore(bar, chips.firstChild);
  const tag = el("div", "remix-tag sq-tag"); tag.id = "sqTag"; tag.hidden = true; tag.appendChild(el("span"));
  const x = btn("icon-btn", "", () => { sqStop(); go(typeof backTo === "string" && backTo && backTo !== "camera" ? backTo : "feed"); }, "Stop making a 21²"); x.appendChild(icon(IC.close)); tag.appendChild(x);
  $("stageIn").appendChild(tag);
  sqDrag($("stageIn")); sqDrag($("rvMedia"));

  const panel = $("review").querySelector(".rv-panel"), first = panel.firstElementChild;
  const line = el("div", "rv-remix rv-sq"); line.id = "rvSq"; line.hidden = true; line.append(el("span", "", ""));
  const note = el("p", "rv-status sq-note"); note.id = "rvSqNote"; note.hidden = true;
  panel.insertBefore(line, first); const lay = $("rvLayout"); lay.parentNode.insertBefore(note, lay.nextSibling);
  const al = el("label", "check rv-allow"); al.id = "rvAllowSq";
  const cb = el("input"); cb.type = "checkbox"; cb.checked = true; cb.id = "rvAllowSqIn";
  const t = el("span"); t.append("Let people make a ", sqMark(), " with this post");
  al.append(cb, t); cb.addEventListener("change", () => { ED.allowSq = cb.checked; });
  panel.insertBefore(al, $("rvStatus"));
})();
