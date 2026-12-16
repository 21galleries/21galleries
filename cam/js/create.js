/* 21 Cam: create.js (plain script; files share one global scope, loaded in order by index.html)
   Shooting options (shutter timing, stop-motion, layouts), the frame editor, your own look (sliders and saved
   looks), text burned into the frames, and the full-size copies kept for prints. */
"use strict";

/* ===================================================================
   Shooting settings
   =================================================================== */
const SHUTTER = [100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000];   // ms between photos
const LAYOUTS = [{ id: "single", name: "Single" }, { id: "strip", name: "Strip" }, { id: "grid", name: "2 × 2" }, { id: "split", name: "Split" }];
const SH = { interval: SHOT_MS, mode: "auto", layout: "single", onion: 35, pass: false };
try {
  const s = JSON.parse(localStorage.getItem("cam-shoot") || "null");
  if (s){ if (SHUTTER.includes(s.interval)) SH.interval = s.interval; if (s.mode === "stopmotion") SH.mode = s.mode;
    if (LAYOUTS.some(l => l.id === s.layout)) SH.layout = s.layout; if (s.onion >= 0 && s.onion <= 80) SH.onion = s.onion; SH.pass = s.pass === true; }
} catch (_){}
if (SH.mode === "stopmotion" && SH.layout === "split") SH.layout = "single";
function saveShoot(){ try { localStorage.setItem("cam-shoot", JSON.stringify(SH)); } catch (_){} }
function secs(ms){ const s = ms / 1000; return (s < 10 ? String(Math.round(s * 10) / 10) : String(Math.round(s))) + " s"; }
function fmtDur(ms){ const t = ms / 1000; if (t < 59.5) return secs(ms); const r = Math.round(t), m = Math.floor(r / 60), s = r % 60; return m + " min" + (s ? " " + s + " s" : ""); }
function shutterName(ms){ return ms < SHOT_MS ? "Burst" : ms < 1000 ? "Normal" : "Time-lapse"; }
function shutterText(ms){ return shutterName(ms) + " · " + secs(ms) + " apart · " + N + " photos over " + fmtDur(ms * N); }
const layoutName = id => (LAYOUTS.find(l => l.id === id) || LAYOUTS[0]).name;

/* The options button (bottom right of the camera) and its panel */
function optsLabel(){ return (SH.mode === "stopmotion" ? "Stop-motion" : secs(SH.interval)) + (SH.layout !== "single" ? " · " + layoutName(SH.layout) : "") + (SH.pass && SH.mode === "auto" ? " · Pass" : ""); }
function syncOptsBtn(){
  const b = $("camOptsBtn"); b.textContent = optsLabel();
  b.setAttribute("aria-label", "Shooting options: " + (SH.mode === "stopmotion" ? "stop-motion" : shutterText(SH.interval)) + ", layout " + layoutName(SH.layout) + (SH.pass && SH.mode === "auto" ? ", passing the camera" : ""));
  b.setAttribute("aria-expanded", String(!$("camOpts").hidden));
}
function segOf(labelId, items, on, pick){
  const s = el("div", "seg"); s.setAttribute("role", "group"); s.setAttribute("aria-labelledby", labelId);
  items.forEach(([id, name, aria]) => { const b = btn("", name, () => pick(id), aria); b.dataset.v = id; b.setAttribute("aria-pressed", String(id === on)); s.appendChild(b); });
  return s;
}
function buildOpts(){
  const box = $("camOpts"), focusV = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.v || document.activeElement.id : null;
  box.replaceChildren();
  const h = (id, text) => { const x = el("p", "opt-h", text); x.id = id; return x; };
  box.append(h("optModeH", "Mode"), segOf("optModeH", [["auto", N + " photos", "Take " + N + " photos in a row"], ["stopmotion", "Stop-motion", "Stop-motion: one photo each tap"]], SH.mode, v => {
    SH.mode = v; if (v === "stopmotion" && SH.layout === "split") SH.layout = "single"; saveShoot(); buildOpts(); smUI(); announce(v === "stopmotion" ? "Stop-motion. Each tap takes one photo." : N + " photos in a row");
  }));
  if (SH.mode === "auto"){
    const id = "camShutter", lab = el("label", "opt-h", "Shutter"); lab.htmlFor = id;
    const r = el("input"); r.type = "range"; r.id = id; r.min = 0; r.max = SHUTTER.length - 1; r.step = 1; r.value = SHUTTER.indexOf(SH.interval);
    const out = el("p", "opt-v", shutterText(SH.interval)); out.setAttribute("aria-hidden", "true");
    const ends = el("div", "opt-ends"); ends.append(el("span", "", "Burst"), el("span", "", "Normal"), el("span", "", "Time-lapse")); ends.setAttribute("aria-hidden", "true");
    const sync = () => { SH.interval = SHUTTER[+r.value]; out.textContent = shutterText(SH.interval); r.setAttribute("aria-valuetext", shutterText(SH.interval)); syncOptsBtn(); };
    r.addEventListener("input", sync); r.addEventListener("change", saveShoot); sync();
    box.append(lab, r, ends, out);
  } else {
    const id = "camOnion", lab = el("label", "opt-h", "Onion skin"); lab.htmlFor = id;
    const r = el("input"); r.type = "range"; r.id = id; r.min = 0; r.max = 80; r.step = 5; r.value = SH.onion;
    const out = el("p", "opt-v", ""); out.setAttribute("aria-hidden", "true");
    const sync = () => { SH.onion = +r.value; const t = SH.onion ? "A faint ghost of your last photo, " + SH.onion + "%" : "Off"; out.textContent = t; r.setAttribute("aria-valuetext", t); };
    r.addEventListener("input", sync); r.addEventListener("change", saveShoot); sync();
    box.append(lab, r, out);
  }
  box.append(h("optLayH", "Layout"), segOf("optLayH", LAYOUTS.filter(l => SH.mode === "auto" || l.id !== "split").map(l => [l.id, l.name, layoutAria(l.id)]), SH.layout, v => {
    SH.layout = v; saveShoot(); buildOpts(); announce(layoutName(v) + " layout");
  }));
  if (SH.layout === "split" && SH.mode === "auto") box.appendChild(el("p", "opt-v", "Shoot take one, then take two. They play side by side."));
  if (SH.mode === "auto"){
    box.append(h("optPassH", "Who's shooting"), segOf("optPassH", [["me", "Just me", "Just me"], ["pass", "Pass the camera", "Pass the camera: two people on one phone"]], SH.pass ? "pass" : "me", v => {
      SH.pass = v === "pass"; saveShoot(); buildOpts(); announce(SH.pass ? "Pass the camera. Halfway through, it waits for your friend." : "Just me");
    }));
    if (SH.pass) box.appendChild(el("p", "opt-v", SH.layout === "split" ? "You shoot take one, they shoot take two." : "You shoot the first half. It waits while you pass the phone, then your friend shoots the rest."));
  }
  syncOptsBtn();
  if (focusV){ const f = [...box.querySelectorAll("button,input")].find(x => x.dataset.v === focusV || x.id === focusV); if (f) f.focus({ preventScroll: true }); }
}
function layoutAria(id){ return { single: "Single: one photo fills the frame", strip: "Photo-booth strip: four photos stacked", grid: "2 by 2: four views of your post", split: "Split: take one and take two side by side" }[id]; }
function toggleOpts(force){
  const box = $("camOpts"), open = force != null ? force : box.hidden;
  $("camAdj").hidden = true; syncAdjChips();
  box.hidden = !open; if (open) buildOpts(); syncOptsBtn();
}

/* ===================================================================
   Layouts: drawn from the raw photos, before the filter, so every look works on them.
   All sizes are in 720 × 900 units; s scales them for the full-size copy.
   =================================================================== */
function drawCrop(ctx, img, sx, sy, sw, sh, dx, dy, dw, dh){
  if (!img) return; const k = (img.width || W) / W;
  ctx.drawImage(img, sx * k, sy * k, sw * k, sh * k, dx, dy, dw, dh);
}
const GRID_CELLS = (() => { const g = 4, w = (W - g) / 2, h = (H - g) / 2; return [[0, 0], [w + g, 0], [0, h + g], [w + g, h + g]].map(([x, y]) => [x, y, w, h]); })();
function composeTo(ctx, lay, pick, s){
  ctx.save(); ctx.scale(s || 1, s || 1); ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  if (lay === "grid") GRID_CELLS.forEach(([x, y, w, h], k) => drawCrop(ctx, pick(k), 0, 0, W, H, x, y, w, h));
  else if (lay === "strip"){
    [42, 380].forEach(x0 => {
      ctx.fillStyle = "#f4f2ee"; ctx.fillRect(x0, 11, 298, 878);
      for (let k = 0; k < 4; k++) drawCrop(ctx, pick(k), 0, 180, W, 540, x0 + 14, 25 + k * 216, 270, 202);
    });
  } else if (lay === "split"){ drawCrop(ctx, pick(0), 180, 0, 360, H, 0, 0, 358, H); drawCrop(ctx, pick(1), 180, 0, 360, H, 362, 0, 358, H); }
  else drawCrop(ctx, pick(0), 0, 0, W, H, 0, 0, W, H);
  ctx.restore();
}
/* which photo goes in cell k of output frame i (four views, each offset in time) */
function cellIndex(i, k, n){ const off = Math.max(1, Math.round(n / 4)); return (i + k * off) % n; }

/* The live preview shows the layout too */
const liveC = canvas(W, H), liveX = liveC.getContext("2d");
function livePreview(src){
  const lay = SH.mode === "stopmotion" && SH.layout === "split" ? "single" : SH.layout;
  if (lay === "single") return src;
  if (lay === "split"){
    const t1 = cam.take1, f = t1 ? t1[Math.floor(performance.now() / SH.interval) % t1.length].c : null;
    composeTo(liveX, "split", k => k === 0 ? (t1 ? f : src) : (t1 ? src : null));
    if (!t1){ liveX.save(); liveX.fillStyle = "rgba(255,255,255,.55)"; liveX.font = "600 30px Inter, sans-serif"; liveX.textAlign = "center"; liveX.fillText("TAKE TWO", 541, H / 2); liveX.restore(); }
    return liveC;
  }
  composeTo(liveX, lay, () => src); return liveC;
}

/* ===================================================================
   Long shots: keep the screen on, a progress ring, and Cancel
   =================================================================== */
let wake = null;
async function wakeOn(){ try { if (navigator.wakeLock && navigator.wakeLock.request) wake = await navigator.wakeLock.request("screen"); } catch (_){ wake = null; } }
function wakeOff(){ if (wake){ try { wake.release().catch(() => {}); } catch (_){} wake = null; } }
function shotUI(on, done){
  const b = $("startBtn"); b.classList.toggle("cancel", !!on);
  let ring = b.querySelector(".prog-ring");
  if (on && !ring){
    ring = document.createElementNS("http://www.w3.org/2000/svg", "svg"); ring.setAttribute("viewBox", "0 0 64 64"); ring.setAttribute("class", "prog-ring"); ring.setAttribute("aria-hidden", "true");
    ring.innerHTML = '<circle class="bg" cx="32" cy="32" r="30"/><circle class="fg" cx="32" cy="32" r="30" pathLength="100"/><rect x="24" y="24" width="16" height="16" rx="2"/>';
    b.appendChild(ring);
  }
  if (!on){ if (ring) ring.remove(); b.setAttribute("aria-label", startLabel()); return; }
  ring.querySelector(".fg").style.strokeDashoffset = String(100 - Math.round(done * 100));
  b.setAttribute("aria-label", "Cancel shooting. " + Math.round(done * N) + " of " + N + " photos taken.");
}
function startLabel(){
  if (SQ) return SQ.mode === "tap" ? "Take photo " + Math.min(SM.frames.length + 1, SQ.n) + " of " + SQ.n + ", beside @" + SQ.user + "'s frame " + Math.min(SM.frames.length + 1, SQ.n)
    : "Start: count down, then take " + SQ.n + " photos in time with @" + SQ.user + "'s post";
  if (SH.mode === "stopmotion") return "Take photo " + (SM.frames.length + 1) + " of " + N;
  if (SH.layout === "split" && cam.take1) return "Start take two: count down, then take " + N + " photos";
  return "Start: count down, then take " + N + " photos" + (SH.interval !== SHOT_MS ? ", " + secs(SH.interval) + " apart" : "");
}
/* a wait that Cancel can cut short */
async function waitUntil(t, run){ while (performance.now() < t - 1){ if (run.cancel || $("cam").hidden) return; await sleep(Math.min(100, t - performance.now())); } }
function onStart(){
  if (cam.run && cam.run.long){ cam.run.cancel = true; return; }
  if (SQ) return SQ.mode === "tap" ? sqTapShot() : sqShoot();
  if (SH.mode === "stopmotion") smShot(); else shoot();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && cam.run && !cam.run.cancel){ cam.run.cancel = true; cam.run.why = "Stopped: 21 Cam went into the background."; }
});

/* Full-size copies: the same 4:5 crop at up to 1440 × 1800, kept as JPEGs (small enough to hold 21 in memory) */
let hiC = null;
function hiSize(sw, sh, zoom){
  const cw = Math.min(sw, sh * .8) / (zoom || 1), w = Math.min(1440, Math.floor(cw / 8) * 8);
  return w >= W ? [w, Math.round(w * 1.25)] : null;
}
function grabHi(srcEl, sw, sh, mirror, zoom){
  const z = hiSize(sw, sh, zoom); if (!z) return null;
  try {
    if (!hiC || hiC.width !== z[0]) hiC = canvas(z[0], z[1]);
    drawCover(hiC.getContext("2d"), srcEl, sw, sh, mirror, zoom, z[0], z[1]);
    return toBlob(hiC, "image/jpeg", .92).then(blob => ({ blob, w: z[0], h: z[1] })).catch(() => null);   // the bitmap is copied when toBlob is called
  } catch (_){ return null; }
}

/* ===================================================================
   Stop-motion: every tap takes one photo, with an onion skin of the last one
   =================================================================== */
const SM = { frames: [], ghost: null, ghostKey: "" };
function smShot(){
  if (cam.busy || !cam.stream || video.readyState < 2 || SM.frames.length >= N) return;
  const mirror = cam.facing === "user", vw = video.videoWidth, vh = video.videoHeight;
  const c = canvas(W, H); drawCover(c.getContext("2d"), video, vw, vh, mirror);
  SM.frames.push({ c, when: new Date(), faces: undefined, hi: grabHi(video, vw, vh, mirror) });
  SM.ghostKey = "";
  const f = $("flash"); f.classList.remove("go"); void f.offsetWidth; f.classList.add("go");
  if (navigator.vibrate) try { navigator.vibrate(8); } catch (_){}
  const n = SM.frames.length; smUI();
  announce("Photo " + n + " of " + N + (n === 7 ? ". You can finish now, or keep going." : ""));
  if (n === N) smDone();
}
function smUndo(){
  if (!SM.frames.length) return;
  SM.frames.pop(); SM.ghostKey = ""; smUI();
  announce("Removed the last photo. " + SM.frames.length + " of " + N + ".");
  if (!SM.frames.length) setTimeout(() => $("startBtn").focus(), 30);
}
function smDone(){
  const n = SM.frames.length;
  if (n < 7){ toast("Take at least 7 photos. You have " + n + "."); return; }
  const frames = SM.frames; SM.frames = []; SM.ghostKey = "";
  closeCam(); openReview(frames, { layout: SH.layout === "split" ? "single" : SH.layout, mode: "stopmotion" });
}
function smUI(){
  const sq = !!SQ, on = sq ? SQ.mode === "tap" : SH.mode === "stopmotion", n = SM.frames.length, busyTake = !!cam.take1;
  $("counter").hidden = !(on || cam.busy);
  if (on) $("counter").textContent = pad(n) + " / " + (sq ? pad(SQ.n) : N);
  $("camLib").hidden = (on && n > 0) || busyTake || sq; $("camUndo").hidden = !(on && n > 0);
  $("camOptsBtn").hidden = (on && n > 0) || busyTake || sq; $("camDone").hidden = !(on && n > 0) || sq;
  const d = $("camDone"); d.classList.toggle("dim", n < 7);
  d.setAttribute("aria-label", n < 7 ? "Finish. Take at least 7 photos first; you have " + n + "." : "Finish with " + n + " photos");
  $("startBtn").classList.toggle("sm", on);
  if (!cam.run) $("startBtn").setAttribute("aria-label", startLabel());
  if (busyTake){ const h = $("camHint"); h.textContent = SH.pass ? "Take one done. Pass the camera: take two is theirs." : "Take one done. Now take two."; h.hidden = false; }
}
function onionSkin(ctx){
  const last = SM.frames[SM.frames.length - 1];
  if (!last || !SH.onion) return;
  const lay = SQ || SH.layout === "split" ? "single" : SH.layout, key = keyOf(S) + "|" + SM.frames.length + "|" + lay;
  if (SM.ghostKey !== key){
    if (!SM.ghost) SM.ghost = canvas(W, H);
    let srcC = last.c; if (lay !== "single"){ srcC = canvas(W, H); composeTo(srcC.getContext("2d"), lay, () => last.c); }
    const gx = SM.ghost.getContext("2d");   // the filtered photo only: no date, hearts or "21" mark, so they don't show twice
    if (GL.ok){ GL.draw(srcC, S, { t: 0, ph: 0, seed: .5, when: last.when, bandY: .5 }); gx.drawImage(GL.canvas, 0, 0); } else gx.drawImage(srcC, 0, 0, W, H);
    SM.ghostKey = key;
  }
  ctx.save(); ctx.globalAlpha = SH.onion / 100; ctx.drawImage(SM.ghost, 0, 0); ctx.restore();
}
/* Leaving the camera with photos in it asks first */
function camGuard(then){
  const n = SM.frames.length + (cam.take1 ? cam.take1.length : 0);
  if (!n) return then();
  confirmSheet("Discard " + n + " photos?", SM.frames.length ? "Your stop-motion photos will be thrown away." : "Take one will be thrown away.", "Discard", () => { SM.frames = []; cam.take1 = null; smUI(); $("camHint").hidden = true; then(); });
}

/* ===================================================================
   The frame editor: reorder, delete, duplicate, hold, reverse.
   ED.items are the photos (in play order); title cards are added at the ends.
   =================================================================== */
const ED = { items: [], sel: -1, layout: "single", mode: null, interval: null, title: { at: "", text: "", hold: 2 }, subs: [{ id: 1, text: "" }], date: "", ver: 0 };
let edSeq = 0;
function edReset(raw, o){
  o = o || {};
  ED.items = raw.map((f, i) => ({ id: ++edSeq, f, f2: o.f2 ? o.f2[i] : null, hold: 1, sub: 0 }));
  ED.layout = o.f2 ? "split" : (o.layout && o.layout !== "split" ? o.layout : "single");
  ED.mode = o.mode || null; ED.interval = o.interval || null; ED.sel = -1; ED.collabs = []; ED.pass = !!o.pass;
  ED.sq = !!(o.sq && SQ); ED.allowSq = true; ED.shot = o.shot || null;   // a 21²: your frames pair with theirs one for one
  ED.title = { at: "", text: "", hold: 2 }; ED.subs = [{ id: 1, text: "" }]; ED.date = "";
}
const titleCount = () => ED.title.at === "both" ? 2 : ED.title.at ? 1 : 0;
const frameCount = () => ED.items.length + titleCount();
function defaultTitle(){ return "A film by @" + (me ? me.username : "you"); }
function titleText(){ return ED.title.text.trim() || defaultTitle(); }
/* Build the frames that get played and posted (rv.frames) from the editor */
function edBuild(){
  ED.ver++;
  const its = ED.items, n = its.length, lay = ED.layout, out = [];
  const title = () => ({ title: true, c: null, faces: [], hearts: [], when: its[0] ? its[0].f.when : new Date(), hold: ED.title.hold });
  if (ED.title.at === "first" || ED.title.at === "both") out.push(title());
  its.forEach((it, i) => {
    if (ED.shot) out.push(...shotCards(i));
    let c = it.f.c, base = it.f;
    if (lay !== "single"){ c = canvas(W, H); base = null;
      composeTo(c.getContext("2d"), lay, k => lay === "split" ? (k === 0 ? it.f.c : (it.f2 || it.f).c) : its[cellIndex(i, k, n)].f.c); }
    out.push({ c, base, item: it, at: it.f.at, when: it.f.when, faces: base ? base.faces : undefined, hold: it.hold });
  });
  if (ED.shot) out.push(...shotCards(n));
  if (ED.title.at === "last" || ED.title.at === "both") out.push(title());
  rv.frames = out; rv.mean = null; rv.faceJob = null; rv.dirty = true;
  rv.timing = ED.sq && SQ ? SQ.timing : out.some(f => f.hold > 1) ? out.map(f => f.hold) : null;   // a 21² keeps their timing
  if (needFaces(S)){ loadFaces(); ensureFaces(out); }
  scheduleBake(); fillFrames(); fillLayouts(); fillText(); fillCover();
}
/* A change that doesn't move any photo (text): redraw and re-bake only */
function edTouch(){ ED.ver++; rv.dirty = true; scheduleBake(); }
function burnFor(f){
  if (f.title) return null;
  const s = f.item && f.item.sub ? ED.subs.find(x => x.id === f.item.sub) : null, sub = s && s.text.trim();
  if (!sub && !ED.date) return null;
  return { sub: sub || "", date: ED.date, when: f.when };
}
/* Draw output frame i (a photo through the filter, or a title card) */
function drawOut(ctx, i, f, st, dx, dy){
  if (f.title){ ctx.save(); ctx.translate(dx || 0, dy || 0); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); titleCard(ctx, f.text || titleText()); ctx.restore();
    if (ED.border && ED.border !== "none" && !ED.sq) drawBorder(ctx, ED.border, i + 1, dx, dy); return; }
  render(ctx, f.c, st, frameOpts(i, f, st), dx, dy);
  if (ED.border && ED.border !== "none" && !ED.sq) drawBorder(ctx, ED.border, i + 1, dx, dy);
}
function playSecs(){ const s = seqOf(rv.frames ? rv.frames.length : 0, P.bounce, rv.timing).length; return s / P.fps; }

/* The strip of thumbnails */
function thumbOf(it){
  const c = canvas(64, 80), x = c.getContext("2d");
  if (it.title){ x.fillStyle = "#000"; x.fillRect(0, 0, 64, 80); x.fillStyle = "#fff"; x.font = "800 13px Inter, sans-serif"; x.textAlign = "center"; x.fillText("TITLE", 32, 44); return c; }
  if (ED.layout === "split" && it.f2){ x.drawImage(it.f.c, 180, 0, 360, H, 0, 0, 31, 80); x.drawImage(it.f2.c, 180, 0, 360, H, 33, 0, 31, 80); }
  else x.drawImage(it.f.c, 0, 0, W, H, 0, 0, 64, 80);
  return c;
}
function edTiles(){
  const t = [];
  if (ED.title.at === "first" || ED.title.at === "both") t.push({ title: true, id: "tA", at: "first" });
  ED.items.forEach((it, i) => t.push({ it, idx: i, id: it.id }));
  if (ED.title.at === "last" || ED.title.at === "both") t.push({ title: true, id: "tZ", at: "last" });
  return t;
}
let drag = null;
function fillFrames(){
  const strip = $("rvFrames"); if (!strip) return;
  const tiles = edTiles(), total = tiles.length, focusId = document.activeElement && strip.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  strip.replaceChildren();
  tiles.forEach((t, k) => {
    const item = el("li"), b = btn("fr-th"); item.appendChild(b);
    b.dataset.id = String(t.id); b.setAttribute("aria-pressed", String(ED.sel === t.id));
    const hold = t.title ? ED.title.hold : t.it.hold;
    b.appendChild(thumbOf(t.title ? { title: true } : t.it));
    b.appendChild(el("span", "fr-n", t.title ? "T" : pad(t.idx + 1)));
    if (hold > 1) b.appendChild(el("span", "fr-hold", hold + "×"));
    if (!t.title && t.it.sub && (ED.subs.find(s => s.id === t.it.sub) || {}).text) b.appendChild(el("span", "fr-sub", "CC"));
    b.setAttribute("aria-label", (t.title ? "Title card" : "Photo " + (t.idx + 1) + " of " + ED.items.length) + ", frame " + (k + 1) + " of " + total + (hold > 1 ? ", held " + hold + " times as long" : ""));
    b.addEventListener("click", () => { if (drag && drag.moved) return; ED.sel = ED.sel === t.id ? -1 : t.id; fillFrames(); });
    if (!t.title) dragTile(b, t);
    strip.appendChild(item);
  });
  if (focusId){ const f = strip.querySelector('[data-id="' + focusId + '"]'); if (f) f.focus({ preventScroll: true }); }
  const meta = $("rvFrMeta");
  if (meta) meta.textContent = frameCount() + " frames · plays in " + secs(playSecs() * 1000);
  fillFrameActs();
}
function selTile(){ return edTiles().find(t => t.id === ED.sel) || null; }
function fillFrameActs(){
  const box = $("rvFrActs"); if (!box) return;
  const t = selTile(); box.replaceChildren(); box.hidden = !t;
  if (!t) return;
  const name = t.title ? "Title card" : "Photo " + (t.idx + 1);
  const h = el("p", "fr-sel", name); h.id = "frSelH"; box.appendChild(h);
  const hold = t.title ? ED.title.hold : t.it.hold;
  if (ED.sq && !t.title){   // a 21²: move your photos around; their timing stays
    const row = el("div", "fr-btns"), i = t.idx, mv = (d, label) => btn("side", label, () => edMove(i, i + d), label + ": " + name);
    const left = mv(-1, "Move earlier"), right = mv(1, "Move later"); left.disabled = i === 0; right.disabled = i === ED.items.length - 1;
    row.append(left, right); box.appendChild(row); return;
  }
  box.appendChild(segOf("frSelH", [[1, "1×", "Normal length"], [2, "2×", "Hold twice as long"], [3, "3×", "Hold three times as long"]].map(([v, n, a]) => [String(v), n, a]), String(hold), v => {
    if (t.title) ED.title.hold = +v; else t.it.hold = +v; edBuild(); announce(name + (v === "1" ? " plays at normal length" : " held " + v + " times as long"));
  }));
  if (t.title) return;
  const row = el("div", "fr-btns"), i = t.idx;
  const mv = (d, label) => btn("side", label, () => edMove(i, i + d), label + ": " + name);
  const left = mv(-1, "Move earlier"), right = mv(1, "Move later"); left.disabled = i === 0; right.disabled = i === ED.items.length - 1;
  row.append(left, right, btn("side", "Duplicate", () => edDup(i), "Duplicate " + name), btn("side", "Delete", () => edDel(i), "Delete " + name));
  box.appendChild(row);
}
function edMove(from, to){
  if (to < 0 || to >= ED.items.length || from === to) return;
  const [it] = ED.items.splice(from, 1); ED.items.splice(to, 0, it); ED.sel = it.id;
  edBuild(); announce("Moved to position " + (to + 1) + " of " + ED.items.length);
  const b = document.querySelector('#rvFrames [data-id="' + it.id + '"]'); if (b) b.scrollIntoView({ block: "nearest", inline: "nearest" });
}
function edDup(i){
  if (ED.sq){ toast("A 21² has the same number of frames as the original."); return; }
  if (frameCount() >= N){ toast("A post has up to " + N + " frames."); return; }
  const it = ED.items[i], copy = Object.assign({}, it, { id: ++edSeq });
  ED.items.splice(i + 1, 0, copy); ED.sel = copy.id; edBuild(); announce("Duplicated. " + frameCount() + " frames.");
}
function edDel(i){
  if (ED.sq){ toast("A 21² has the same number of frames as the original. Re-shoot instead."); return; }
  if (frameCount() <= 7){ toast("A post needs at least 7 frames."); return; }
  ED.items.splice(i, 1); const nx = ED.items[Math.min(i, ED.items.length - 1)]; ED.sel = nx ? nx.id : -1;
  edBuild(); announce("Deleted. " + frameCount() + " frames.");
}
function edReverse(){ ED.items.reverse(); edBuild(); announce("Reversed. It plays backward now."); }
/* Drag a frame sideways to move it: with a mouse any frame, on a touch screen the selected one (so the strip still scrolls) */
function dragTile(b, t){
  b.addEventListener("pointerdown", e => {
    if (e.button > 0) return;
    if (e.pointerType !== "mouse" && ED.sel !== t.id) return;
    drag = { b, from: t.idx, x0: e.clientX, moved: false, id: e.pointerId, to: t.idx };
    try { b.setPointerCapture(e.pointerId); } catch (_){}
  });
  b.addEventListener("pointermove", e => {
    if (!drag || drag.b !== b) return;
    const dx = e.clientX - drag.x0; if (!drag.moved && Math.abs(dx) < 8) return;
    drag.moved = true; b.classList.add("dragging"); b.style.transform = "translateX(" + dx + "px)";
    const others = [...$("rvFrames").querySelectorAll(".fr-th")].filter(x => x !== b && !isNaN(+x.dataset.id));
    let to = 0; others.forEach(x => { const r = x.getBoundingClientRect(); if (e.clientX > r.left + r.width / 2) to++; });
    drag.to = to; others.forEach((x, k) => x.classList.toggle("drop-before", k === to), b);
    $("rvFrames").classList.toggle("drop-end", to === others.length);
  });
  const end = () => {
    if (!drag || drag.b !== b) return;
    const d = drag; b.classList.remove("dragging"); b.style.transform = "";
    $("rvFrames").querySelectorAll(".drop-before").forEach(x => x.classList.remove("drop-before")); $("rvFrames").classList.remove("drop-end");
    if (d.moved){ setTimeout(() => { drag = null; }, 0); ED.sel = t.id; edMove(d.from, d.to); } else drag = null;
  };
  b.addEventListener("pointerup", end); b.addEventListener("pointercancel", end);
}

/* Layout choice on the review screen */
function fillLayouts(){
  const box = $("rvLayout"); if (!box) return;
  if (ED.sq && SQ){ const r = el("div", "chips sq-lay rv-sqlay"); r.setAttribute("role", "group"); r.setAttribute("aria-label", "21² layout"); r.append(...sqLayoutChips()); box.replaceChildren(r); return; }
  const hasSplit = ED.items.some(it => it.f2);
  const items = LAYOUTS.filter(l => l.id !== "split" || hasSplit).map(l => [l.id, l.name, layoutAria(l.id)]);
  const f = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.v : null;
  box.replaceChildren(segOf("rvLayoutH", items, ED.layout, v => { if (v === ED.layout) return; ED.layout = v; edBuild(); announce(layoutName(v) + " layout"); }));
  if (f){ const b = box.querySelector('[data-v="' + f + '"]'); if (b) b.focus({ preventScroll: true }); }
}

/* ===================================================================
   Text in the frames: subtitles, a date stamp, title cards
   =================================================================== */
function fillText(){
  const box = $("rvText"); if (!box || box.contains(document.activeElement) && document.activeElement.tagName === "INPUT" && document.activeElement.type === "text") { syncSubPickers(); return; }
  const fv = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.f : null;
  box.replaceChildren();
  // subtitles
  ED.subs.forEach((s, k) => {
    const wrap = el("div", "tx-sub"), id = "rvSub" + s.id;
    const f = el("div", "field"), lab = el("label", "", ED.subs.length > 1 ? "Subtitle " + (k + 1) : "Subtitle"); lab.htmlFor = id;
    const inp = el("input"); inp.type = "text"; inp.id = id; inp.maxLength = 80; inp.value = s.text; inp.placeholder = "Words at the bottom of the frames you pick"; inp.autocomplete = "off";
    inp.addEventListener("input", () => { s.text = inp.value; edTouch(); fillFramesSoon(); });
    f.append(lab, inp); wrap.appendChild(f);
    const ph = el("p", "tx-on"); ph.id = "rvSubOn" + s.id; ph.textContent = "Show it on"; wrap.appendChild(ph);
    const pick = el("div", "tx-pick"); pick.setAttribute("role", "group"); pick.setAttribute("aria-labelledby", ph.id); pick.dataset.sub = String(s.id);
    wrap.appendChild(pick);
    const row = el("div", "tx-row");
    const all = btn("side", "All frames", () => { ED.items.forEach(it => { it.sub = s.id; }); edTouch(); syncSubPickers(); fillFrames(); }, "Show subtitle " + (k + 1) + " on all frames");
    const none = btn("side", "None", () => { ED.items.forEach(it => { if (it.sub === s.id) it.sub = 0; }); edTouch(); syncSubPickers(); fillFrames(); }, "Show subtitle " + (k + 1) + " on no frames");
    all.dataset.f = "all" + s.id; none.dataset.f = "none" + s.id; row.append(all, none);
    if (ED.subs.length > 1){ const rm = btn("side", "Remove", () => { ED.items.forEach(it => { if (it.sub === s.id) it.sub = 0; }); ED.subs.splice(k, 1); edTouch(); fillText(); fillFrames(); }, "Remove subtitle " + (k + 1)); rm.dataset.f = "rm" + s.id; row.appendChild(rm); }
    wrap.appendChild(row); box.appendChild(wrap);
  });
  if (ED.subs.length < 4){
    const add = btn("side tx-add", "Add another subtitle", () => { const id = Math.max(...ED.subs.map(s => s.id)) + 1; ED.subs.push({ id, text: "" }); fillText(); const i = $("rvSub" + id); if (i) i.focus(); });
    add.dataset.f = "add"; box.appendChild(add);
  }
  // date stamp
  const dh = el("p", "tx-h", "Date stamp"); dh.id = "rvDateH"; box.appendChild(dh);
  const dates = el("div", "chips tx-chips"); dates.setAttribute("role", "group"); dates.setAttribute("aria-labelledby", dh.id);
  [["", "Off"]].concat(DATE_FMTS.map(d => [d.id, d.name])).forEach(([id, name]) => {
    const c = chip(name, ED.date === id, () => { ED.date = id; edTouch(); fillText(); }, id ? "Date stamp like " + name : "No date stamp"); c.dataset.f = "date" + id; dates.appendChild(c);
  });
  box.appendChild(dates);
  if (ED.date && (S.look === "vhs" || S.look === "nightshot")) box.appendChild(el("p", "opt-v", "VHS looks already show the date and time."));
  // title card
  const th = el("p", "tx-h", "Title card"); th.id = "rvTitleH"; box.appendChild(th);
  const ts = segOf("rvTitleH", [["", "Off", "No title card"], ["first", "First", "Title card first"], ["last", "Last", "Title card last"], ["both", "Both", "Title cards first and last"]], ED.title.at, v => {
    const before = titleCount(), after = v === "both" ? 2 : v ? 1 : 0;
    if (ED.items.length + after > N){ $("rvTextErr").textContent = "A post has up to " + N + " frames. Delete " + (ED.items.length + after - N) + " photo" + (ED.items.length + after - N === 1 ? "" : "s") + " to make room."; return; }
    if (ED.items.length + after < 7){ $("rvTextErr").textContent = "A post needs at least 7 frames."; return; }
    $("rvTextErr").textContent = ""; ED.title.at = v; void before; if (!v && String(ED.sel).startsWith("t")) ED.sel = -1;
    edBuild(); announce(v ? "Title card added. " + frameCount() + " frames." : "No title card");
  });
  ts.querySelectorAll("button").forEach(b => { b.dataset.f = "title" + b.dataset.v; });
  box.appendChild(ts);
  if (ED.title.at){
    const f = el("div", "field"), lab = el("label", "", "Title"); lab.htmlFor = "rvTitleIn";
    const inp = el("input"); inp.type = "text"; inp.id = "rvTitleIn"; inp.maxLength = 60; inp.value = ED.title.text; inp.placeholder = defaultTitle(); inp.autocomplete = "off";
    inp.addEventListener("input", () => { ED.title.text = inp.value; edTouch(); });
    f.append(lab, inp); box.appendChild(f);
  }
  const err = el("p", "err"); err.id = "rvTextErr"; err.setAttribute("role", "alert"); box.appendChild(err);
  syncSubPickers();
  if (fv){ const b = box.querySelector('[data-f="' + fv + '"]'); if (b) b.focus({ preventScroll: true }); }
}
let ffT = 0; function fillFramesSoon(){ clearTimeout(ffT); ffT = setTimeout(fillFrames, 400); }
function syncSubPickers(){
  document.querySelectorAll("#rvText .tx-pick").forEach(pick => {
    const sid = +pick.dataset.sub, k = ED.subs.findIndex(s => s.id === sid);
    const fv = document.activeElement && pick.contains(document.activeElement) ? document.activeElement.dataset.f : null;
    pick.replaceChildren(...ED.items.map((it, i) => {
      const b = btn("tx-fr", pad(i + 1), () => { it.sub = it.sub === sid ? 0 : sid; edTouch(); syncSubPickers(); fillFramesSoon(); },
        "Subtitle " + (k + 1) + " on photo " + (i + 1)); b.dataset.f = "p" + sid + "-" + it.id; b.setAttribute("aria-pressed", String(it.sub === sid)); return b;
    }));
    if (fv){ const b = pick.querySelector('[data-f="' + fv + '"]'); if (b) b.focus({ preventScroll: true }); }
  });
}

/* ===================================================================
   Your own look: sliders on top of any filter, and saved looks (presets)
   =================================================================== */
const ADJ_UI = [["strength", "Strength", 0, 100], ["exposure", "Exposure", -100, 100], ["contrast", "Contrast", -100, 100], ["warmth", "Warmth", -100, 100],
  ["tint", "Tint", -100, 100], ["fade", "Fade", 0, 100], ["grain", "Grain", 0, 100], ["vignette", "Vignette", 0, 100]];
const adjVal = (a, k) => a && a[k] != null ? +a[k] : ADJ_DEF[k];
function adjText(k, v){ return k === "strength" || k === "fade" || k === "grain" || k === "vignette" ? v + "%" : (v > 0 ? "+" : "") + v; }
function adjSummary(a){ return ADJ_UI.filter(([k]) => adjVal(a, k) !== ADJ_DEF[k]).map(([k, name]) => name + " " + adjText(k, adjVal(a, k))).join(" · "); }
function buildAdj(box, where){
  box.replaceChildren();
  const grid = el("div", "adj-grid");
  ADJ_UI.forEach(([k, name, min, max]) => {
    const id = where + "Adj-" + k, row = el("div", "adj-row"), lab = el("label", "", name); lab.htmlFor = id;
    const inp = el("input"); inp.type = "range"; inp.id = id; inp.min = min; inp.max = max; inp.step = 1; inp.dataset.k = k;
    const out = el("span", "adj-v"); out.setAttribute("aria-hidden", "true");
    inp.addEventListener("input", () => setAdj(k, +inp.value));
    inp.addEventListener("dblclick", () => setAdj(k, ADJ_DEF[k]));
    row.append(lab, out, inp); grid.appendChild(row);
  });
  box.appendChild(grid);
  const acts = el("div", "adj-acts");
  acts.append(btn("btn", "Reset", () => { S.adj = null; adjChanged(); announce("Adjustments reset"); }), btn("btn solid", "Save look", () => savePresetSheet()));
  box.appendChild(acts);
  syncAdj();
}
function setAdj(k, v){ S.adj = Object.assign({}, S.adj || {}, { [k]: v }); adjChanged(); }
function adjChanged(){ syncAdj(); syncAdjChips(); rv.dirty = true; scheduleBake(); }
function syncAdj(){
  document.querySelectorAll(".adj-grid input").forEach(inp => {
    const k = inp.dataset.k, v = adjVal(S.adj, k), name = (ADJ_UI.find(x => x[0] === k) || [])[1];
    if (+inp.value !== v) inp.value = v;
    inp.setAttribute("aria-valuetext", name + " " + adjText(k, v));
    inp.parentNode.querySelector(".adj-v").textContent = adjText(k, v);
  });
}
function syncAdjChips(){
  document.querySelectorAll(".adj-chip").forEach(c => {
    const box = $(c.getAttribute("aria-controls")), open = box && !box.hidden;
    c.setAttribute("aria-expanded", String(!!open)); c.classList.toggle("on", !!open);
    c.textContent = adjOn(S.adj) ? "Adjust •" : "Adjust";
    c.setAttribute("aria-label", "Adjust: your own look" + (adjOn(S.adj) ? ", changed" : ""));
  });
}
function adjChip(where){
  const b = btn("chip adj-chip", "Adjust", () => toggleAdj(where));
  b.setAttribute("aria-controls", where === "cam" ? "camAdj" : "rvAdj"); return b;
}
function toggleAdj(where){
  const box = $(where === "cam" ? "camAdj" : "rvAdj"), open = box.hidden;
  if (where === "cam") $("camOpts").hidden = true;
  box.hidden = !open; if (open) buildAdj(box, where);
  syncAdjChips(); if (where === "cam") syncOptsBtn();
  if (open){ const f = box.querySelector("input"); if (f) setTimeout(() => f.focus({ preventScroll: where === "cam" }), 30); }
}

/* Saved looks */
const PRESET_COLS = "id, user_id, name, look, grade, settings, public, created_at";
let myPresets = null, myPresetsFor = null;
async function loadMyPresets(force){
  if (!me){ myPresets = []; myPresetsFor = null; return; }
  if (myPresets && myPresetsFor === me.id && !force) return;
  const { data } = await sb.from("cam_presets").select(PRESET_COLS).eq("user_id", me.id).order("created_at", { ascending: false }).limit(100);
  myPresets = data || []; myPresetsFor = me.id; refreshChips();
}
function lookSig(look, grade, adj){ return [look, grade || "", JSON.stringify(adjClean(adj))].join("|"); }
const sigOfS = st => lookSig(st.look, subOf(st), st.adj);
function curPresetOf(st){ return st.preset && st.preset.sig === sigOfS(st) ? st.preset : null; }
/* Load a look: the filter, its option and the exact slider settings. preset: credit it (and link the post to it). */
function applyLook(look, grade, adj, preset){
  if (!LOOKS.some(l => l.id === look)) return false;
  S.look = look;
  if (look === "cinematic" && GRADES.some(g => g.id === grade)) S.grade = grade;
  if (look === "pixel") S.pix = grade === "big" ? "b" : "s";
  if (look === "poster" && FRAMES.some(f => f.id === grade)) S.frame = grade;
  S.adj = adjClean(adj);
  S.preset = preset && preset.id ? { id: preset.id, name: preset.name, user_id: preset.user_id, username: preset.username || null, sig: sigOfS(S) } : null;
  changed(); syncAdj(); syncAdjChips();
  return true;
}
function presetChips(){
  const list = (myPresets || []).slice(0, 30), cur = curPresetOf(S), out = [];
  if (cur && !list.some(p => p.id === cur.id)) out.push(chip(cur.name, true, () => {}, "Look: " + cur.name + (cur.username ? ", by @" + cur.username : "")));
  list.forEach(p => { const c = chip(p.name, !!cur && cur.id === p.id, () => { applyLook(p.look, p.grade, p.settings, Object.assign({}, p, { username: me && me.username })); announce("Look: " + p.name); }, "Your look: " + p.name); c.classList.add("preset"); out.push(c); });
  out.forEach(c => c.classList.add("preset"));
  return out;
}
async function savePresetSheet(){
  if (!(await needMe("Sign up to save your looks."))) return;
  await loadMyPresets();
  sheet("Save this look", (card, close) => {
    card.appendChild(el("p", "", lookName(S.look, subOf(S)) + (adjOn(S.adj) ? " · " + adjSummary(S.adj) : "")));
    const f = el("div", "field"), lab = el("label", "", "Name"); lab.htmlFor = "psName";
    const inp = el("input"); inp.id = "psName"; inp.maxLength = 40; inp.autocomplete = "off"; inp.placeholder = "Golden hour";
    f.append(lab, inp);
    const ck = el("label", "check"), cb = el("input"); cb.type = "checkbox"; cb.id = "psPub"; cb.checked = true;
    ck.append(cb, el("span", "", "Show it on my profile, so others can use it"));
    const err = el("p", "err"); err.setAttribute("role", "alert");
    const save = btn("btn solid block", "Save", async () => {
      const name = inp.value.trim().replace(/\s+/g, " ");
      if (!name){ err.textContent = "Give your look a name."; inp.focus(); return; }
      busy(save, "Saving…");
      const { data, error } = await sb.from("cam_presets").insert({ user_id: me.id, name, look: S.look, grade: subOf(S), settings: adjClean(S.adj) || {}, public: cb.checked }).select(PRESET_COLS).single();
      busy(save);
      if (error){ err.textContent = /looks an hour|up to 100 looks/.test(error.message) ? error.message : "Couldn't save it. Try again."; return; }
      (myPresets = myPresets || []).unshift(data); myPresetsFor = me.id;
      S.preset = { id: data.id, name: data.name, user_id: me.id, username: me.username, sig: sigOfS(S) };
      refreshChips(); close(); toast("Saved “" + name + "”"); hit("cam_preset_save", S.look);
    });
    card.append(f, ck, err, save);
  });
}
/* The look shown on a post, and "Use this look" */
function postLookName(p){ return p.preset && p.preset.name ? p.preset.name : lookName(p.look, p.grade) + (adjOn(p.adjust) ? " · adjusted" : ""); }
function lookCredit(p){ const pr = p.preset; return pr && pr.user_id !== p.user_id && pr.owner && pr.owner.username ? pr.owner.username : null; }
function lookSheet(p){
  const name = postLookName(p), credit = lookCredit(p);
  sheet(name, (card, close) => {
    const base = el("p", "lk-line"); base.append(el("span", "lk-k", "Filter"), document.createTextNode(lookName(p.look, p.grade))); card.appendChild(base);
    if (adjOn(p.adjust)){ const a = el("p", "lk-line"); a.append(el("span", "lk-k", "Adjusted"), document.createTextNode(adjSummary(p.adjust))); card.appendChild(a); }
    if (p.preset && p.preset.owner){ const c = el("p", "lk-line"), u = p.preset.owner.username;
      c.append(el("span", "lk-k", "Look by")); c.appendChild(btn("link", "@" + u, () => { close(); go("u/" + u); })); card.appendChild(c); }
    card.appendChild(btn("btn solid block", "Use this look", () => { close(); useLook(p.look, p.grade, p.adjust, p.preset && lookSig(p.preset.look, p.preset.grade, p.preset.settings) === lookSig(p.look, p.grade, p.adjust) ? Object.assign({}, p.preset, { username: p.preset.owner && p.preset.owner.username }) : null, name); }));
    void credit;
  });
}
function useLook(look, grade, adj, preset, name){
  if (!applyLook(look, grade, adj, preset)) return toast("That look isn't available.");
  hit("cam_use_look", look); toast("Look loaded: " + (name || lookName(look, grade)));
  if (location.hash === "#camera" && !$("cam").hidden) return; go("camera");
}
/* A person's looks, on their profile */
async function looksList(prof, body){
  const mine = me && me.id === prof.id;
  const { data, error } = await sb.from("cam_presets").select(PRESET_COLS).eq("user_id", prof.id).order("created_at", { ascending: false }).limit(100);
  if (error){ const e = el("p", "loading", "Couldn't load looks."); body.appendChild(e); return; }
  const list = data || [];
  if (!list.length){ const e = el("div", "empty"); e.appendChild(el("p", "", mine ? "No looks yet. In the camera, tap Adjust, make it yours, then Save look." : "No looks yet.")); body.appendChild(e); return; }
  const ul = el("ul", "looks");
  list.forEach(p => {
    const li = el("li", "look-row"), txt = el("div", "look-t");
    txt.append(el("b", "", p.name), el("span", "", lookName(p.look, p.grade) + (adjOn(p.settings) ? " · " + adjSummary(p.settings) : "")));
    if (mine && !p.public) txt.appendChild(el("span", "look-priv", "Only you"));
    const acts = el("div", "look-acts");
    acts.appendChild(btn("btn fbtn", "Use", () => useLook(p.look, p.grade, p.settings, Object.assign({}, p, { username: prof.username }), p.name), "Use the look " + p.name));
    if (mine){
      const more = btn("icon-btn", "", () => sheet(p.name, (card, close) => {
        const m = el("div", "menu"); card.appendChild(m);
        const add = (label, fn) => m.appendChild(btn("", label, () => { close(); fn(); }));
        add(p.public ? "Only show it to me" : "Show it on my profile", async () => {
          const { error } = await sb.from("cam_presets").update({ public: !p.public }).eq("id", p.id);
          if (error) return toast("Couldn't change it."); p.public = !p.public; myPresets = null; toast(p.public ? "It's on your profile" : "Only you can see it"); body.replaceChildren(); looksList(prof, body);
        });
        add("Delete look", () => confirmSheet("Delete “" + p.name + "”?", "Posts made with it keep their look.", "Delete", async () => {
          const { error } = await sb.from("cam_presets").delete().eq("id", p.id);
          if (error) return toast("Couldn't delete it."); myPresets = null; li.remove(); toast("Deleted");
        }));
        add("Cancel", () => {});
      }), "More options for the look " + p.name);
      more.appendChild(icon(IC.dots)); acts.appendChild(more);
    }
    li.append(txt, acts); ul.appendChild(li);
  });
  body.appendChild(ul);
}

/* ===================================================================
   The full-size copy for prints: the finished frames at up to 1440 × 1800, in sprite "pages"
   of 3 × 2 frames (each page stays under the 16.7 megapixel limit phones have for one image).
   Kept in the private cam-originals bucket: only you (and the print service) can open it.
   =================================================================== */
async function makeOriginals(frames, st, base, note){
  const raws = []; ED.items.forEach(it => { raws.push(it.f); if (it.f2) raws.push(it.f2); });
  const his = await Promise.all(raws.map(f => f.hi || null));
  if (!his.length || his.some(h => !h)) return null;
  const w = Math.min(...his.map(h => h.w)), h = Math.round(w * 1.25), s = w / W;
  const hiOf = new Map(raws.map((f, k) => [f, his[k]]));
  const bmp = async f => { const x = hiOf.get(f); return x ? await createImageBitmap(x.blob) : f.c; };
  const n = frames.length, per = 6, pages = Math.ceil(n / per), paths = [];
  const comp = ED.layout !== "single" ? canvas(w, h) : null;
  try {
    for (let pg = 0; pg < pages; pg++){
      const cnt = Math.min(per, n - pg * per), page = canvas(w * 3, h * Math.ceil(cnt / 3)), px = page.getContext("2d");
      px.fillStyle = "#000"; px.fillRect(0, 0, page.width, page.height);
      for (let j = 0; j < cnt; j++){
        const i = pg * per + j, f = frames[i], dx = (j % 3) * w, dy = Math.floor(j / 3) * h;
        note && note(i + 1, n);
        if (f.title){ px.save(); px.translate(dx, dy); px.scale(s, s); titleCard(px, f.text || titleText()); px.restore(); continue; }
        const it = f.item, idx = ED.items.indexOf(it); let srcImg, open = [];
        if (ED.layout === "single"){ srcImg = await bmp(it.f); open.push(srcImg); }
        else {
          const want = [0, 1, 2, 3].map(k => ED.layout === "split" ? (k === 0 ? it.f : (it.f2 || it.f)) : ED.items[cellIndex(idx, k, ED.items.length)].f);
          const got = new Map(); for (const r of new Set(want)) got.set(r, await bmp(r));
          composeTo(comp.getContext("2d"), ED.layout, k => got.get(want[k]), s); srcImg = comp; open = [...got.values()];
        }
        renderHi(px, srcImg, st, frameOpts(i, f, st), s, dx, dy);
        open.forEach(b => { if (b && b.close) b.close(); });
        if (j % 2 === 1) await nextFrame();
      }
      const blob = await toBlob(page, "image/jpeg", .9), path = base + "-orig-" + pg + ".jpg";
      const { error } = await sb.storage.from("cam-originals").upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (error) throw new Error(error.message);
      paths.push(path);
    }
  } catch (e){
    console.warn("Full-size copy skipped:", e && e.message);
    if (paths.length) sb.storage.from("cam-originals").remove(paths);
    return null;
  } finally { glHiFree(); }
  return { base, w, h, n, cols: 3, rows: 2, pages };
}
function glHiFree(){ if (GLHI && GLHI.gl){ const x = GLHI.gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); } GLHI = null; }

/* ===================================================================
   Set-up: the extra controls in the camera and on the review screen
   =================================================================== */
(() => {
  const camEl = $("cam"), chips = camEl.querySelector(".s-chips");
  const opts = el("div", "cam-panel cam-opts"); opts.id = "camOpts"; opts.hidden = true; opts.setAttribute("role", "group"); opts.setAttribute("aria-label", "Shooting options");
  const adj = el("div", "cam-panel"); adj.id = "camAdj"; adj.hidden = true; adj.setAttribute("role", "group"); adj.setAttribute("aria-label", "Adjust your look");
  chips.parentNode.insertBefore(opts, chips); chips.parentNode.insertBefore(adj, chips);
  const bottom = camEl.querySelector(".s-bottom"), left = bottom.querySelector(".left"), right = bottom.lastElementChild;
  const lw = el("div", "s-left"); bottom.insertBefore(lw, left); lw.appendChild(left);
  const undo = btn("side", "Undo", smUndo, "Undo the last photo"); undo.id = "camUndo"; undo.hidden = true; lw.appendChild(undo);
  const rw = el("div", "s-right"); bottom.replaceChild(rw, right);
  const ob = btn("side", "", () => toggleOpts()); ob.id = "camOptsBtn"; ob.setAttribute("aria-controls", "camOpts"); rw.appendChild(ob);
  const done = btn("side solid", "Done", smDone); done.id = "camDone"; done.hidden = true; rw.appendChild(done);
  syncOptsBtn();

  const panel = $("review").querySelector(".rv-panel"), hint = $("rvHint");
  const ra = el("div", "rv-adj"); ra.id = "rvAdj"; ra.hidden = true; ra.setAttribute("role", "group"); ra.setAttribute("aria-label", "Adjust your look");
  hint.parentNode.insertBefore(ra, hint.nextSibling);
  const sec = (id, title, ...kids) => { const h = el("h3", "", title); h.id = id; return [h, ...kids]; };
  const meta = el("div", "fr-meta"); const mt = el("span", "", ""); mt.id = "rvFrMeta"; mt.setAttribute("aria-live", "polite");
  meta.append(mt, btn("side", "Reverse", edReverse, "Reverse: play the whole post backward"));
  const strip = el("ul", "fr-strip"); strip.id = "rvFrames"; strip.setAttribute("aria-labelledby", "rvFramesH");
  const acts = el("div", "fr-acts"); acts.id = "rvFrActs"; acts.hidden = true;
  const lay = el("div", "rv-lay"); lay.id = "rvLayout";
  const text = el("div", "rv-text"); text.id = "rvText";
  const row = panel.querySelector(".rv-row");
  [...sec("rvFramesH", "Frames", meta, strip, acts), ...sec("rvLayoutH", "Layout", lay), ...sec("rvTextH", "Text", text)].forEach(x => panel.insertBefore(x, row));
})();
