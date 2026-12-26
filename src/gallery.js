/* ===== Walkable gallery + print purchase =====
   The room hangs everything in WORKS, in order. Nothing here needs editing to add a piece. */
(function(){
"use strict";
const $ = id => document.getElementById(id);
const track = (e, d, once) => { if (window.g21track) window.g21track(e, d, once); };

/* ---------- print purchase panel ---------- */
const buy = $("buy"), buyGo = $("buyGo"), buySoon = $("buySoon"), buySizes = $("buySizes");
let buyWork = null, buyFinish = "print", buySize = null;
const linkFor = (w, s, f) => ((w.print && w.print.links) || {})[!f || f === "print" ? s.id : s.id + "-" + f];
const priceFor = (s, f) => f === "framed" ? s.framed : s.price;
const SZ = () => (buyWork && buyWork.print && buyWork.print.sizes) || (buyFinish === "puzzle" ? PUZZLE_SIZES : PRINT_SIZES);   // stills have their own size
function drawFinish(){
  const box = $("buyFinish"); box.replaceChildren();
  const own = !!(buyWork.print && buyWork.print.sizes);                 // stills: one finish only
  const hasFramed = PRINT_SIZES.some(s => s.framed && linkFor(buyWork, s, "framed"));
  const show = own ? [] : ["print"].concat(hasFramed ? ["framed"] : []);          // puzzles have their own section
  box.hidden = show.length < 2; if (!show.includes(buyFinish)) buyFinish = "print";
  Object.entries(PRINT_FINISH).filter(([id]) => show.includes(id)).forEach(([id, f]) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = f.label;
    b.setAttribute("aria-pressed", String(id === buyFinish));
    b.addEventListener("click", () => { if (buyFinish !== id) buySize = null; buyFinish = id; drawFinish(); drawSizes(); });
    box.appendChild(b);
  });
  $("buyNote").textContent = (buyWork.print && buyWork.print.note) || PRINT_FINISH[buyFinish].note;
}
function drawSizes(){
  buySizes.replaceChildren();
  SZ().forEach(s => {
    const b = document.createElement("button"); b.type = "button"; b.dataset.id = s.id;
    const p = document.createElement("b"); p.textContent = "$" + priceFor(s, buyFinish);
    b.append(p, document.createTextNode(s.label));
    b.addEventListener("click", () => pickSize(s));
    buySizes.appendChild(b);
  });
  pickSize(SZ().find(x => buySize && x.id === buySize.id) || SZ()[0]);
}
function pickSize(s){
  buySize = s;
  [...buySizes.children].forEach(b => b.setAttribute("aria-pressed", String(b.dataset.id === s.id)));
  const href = linkFor(buyWork, s, buyFinish);
  buyGo.hidden = !href; buySoon.hidden = !!href; $("buyTest").hidden = !(href && PRINT_TEST);
  if (href) buyGo.href = href; else buyGo.removeAttribute("href");
  buyGo.textContent = "Checkout · " + (buyFinish === "framed" ? "Framed " : buyFinish === "puzzle" ? "Puzzle, " : "") + s.label + " · $" + priceFor(s, buyFinish);
  $("buyWall").hidden = !!(buyWork.print && buyWork.print.puzzle);
}
function openPurchase(w){
  buyWork = w; track("buy", "opened: " + w.title);
  $("buyImg").src = w.src; $("buyImg").alt = w.alt || w.title;
  $("buyTitle").textContent = w.title; $("buyLine").textContent = w.line || "";
  buyFinish = "print"; buySize = null;
  drawFinish(); drawSizes();
  if (!buy.open) buy.showModal();
}
$("buyClose").addEventListener("click", () => buy.close());

/* ---------- see it on your wall: a true-size 3D model of the print, placed with the phone camera ---------- */
const wallDlg = $("wallView");
const loadScript = (src, mod) => new Promise((ok, no) => {
  if (document.querySelector('script[src="' + src + '"]')) return ok();
  const s = document.createElement("script"); s.src = src; if (mod) s.type = "module";
  s.onload = ok; s.onerror = no; document.head.appendChild(s);
});
const MV = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4/dist/model-viewer.min.js";
const QR = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
const isPhone = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;
async function openWall(){
  if (!buyWork || !buyWork.print || !buyWork.print.slug) return;
  const slug = buyWork.print.slug, size = (buySize || SZ()[0]).id, framed = buyFinish === "framed";
  const base = location.pathname.replace(/[^/]*$/, "");
  const src = base + "media/wall/" + slug + "_" + size + (framed ? "_framed" : "") + ".glb";
  const link = location.origin + base + "?wall=" + slug + "&size=" + size + (framed ? "&frame=1" : "");
  $("wallSub").textContent = buyWork.title + " · " + (buySize || SZ()[0]).label + (framed ? " · framed" : "");
  ["wallAR", "wallTip", "wallQR", "wallNoAR", "wallCopy"].forEach(id => $(id).hidden = true); $("wallCopy").textContent = "Copy link";
  const stage = $("wallStage"); stage.querySelectorAll("model-viewer").forEach(m => m.remove()); $("wallLoad").hidden = false;
  track("wall", buyWork.title + " · " + size + (framed ? " framed" : ""));
  if (!wallDlg.open) wallDlg.showModal();
  try { await loadScript(MV, true); await customElements.whenDefined("model-viewer"); }
  catch (_){ $("wallLoad").textContent = "The 3D preview didn't load. Check your connection and try again."; return; }
  const mv = document.createElement("model-viewer");
  Object.entries({ src, alt: buyWork.title + " print, shown at real size", ar: "", "ar-modes": "webxr scene-viewer quick-look",
    "ar-placement": "wall", "ar-scale": "fixed", "quick-look-browsers": "safari chrome", "camera-controls": "", "touch-action": "pan-y", "shadow-intensity": "0.7",
    "camera-orbit": "15deg 80deg auto", "interaction-prompt": "none", exposure: "1.05" }).forEach(([k, v]) => mv.setAttribute(k, v));
  const hide = document.createElement("span"); hide.slot = "ar-button"; hide.hidden = true; mv.appendChild(hide);   // we use our own button
  stage.appendChild(mv);
  mv.addEventListener("load", () => {
    $("wallLoad").hidden = true;
    if (mv.canActivateAR){ $("wallAR").hidden = false; $("wallTip").hidden = false; $("wallAR").onclick = () => { track("wall_ar", slug); mv.activateAR(); }; }
    else if (!isPhone){
      $("wallQR").hidden = false;
      loadScript(QR).then(() => { const q = window.qrcode(0, "M"); q.addData(link); q.make(); $("wallQRImg").innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }).catch(() => { $("wallQRImg").textContent = link; });
    } else {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const inApp = /Instagram|FBAN|FBAV|TikTok|musical_ly|Snapchat|Line\//i.test(navigator.userAgent);
      $("wallNoAR").textContent = inApp ? "To put it on your wall, open this page in " + (ios ? "Safari" : "Chrome") + ": tap ··· and choose Open in browser."
        : ios ? "To put it on your wall, open this page in Safari." : "This phone can't show it on the wall, but you can turn the print around here.";
      $("wallNoAR").hidden = false;
      if (inApp || ios){ const c = $("wallCopy"); c.hidden = false; c.onclick = async () => { try { await navigator.clipboard.writeText(link); c.textContent = "Link copied"; } catch (_){ prompt("Copy this link:", link); } }; }
    }
  }, { once: true });
  mv.addEventListener("error", () => { $("wallLoad").hidden = false; $("wallLoad").textContent = "The 3D preview didn't load."; }, { once: true });
}
$("buyWall").addEventListener("click", openWall);
$("wallClose").addEventListener("click", () => wallDlg.close());
wallDlg.addEventListener("click", e => { if (e.target === wallDlg) wallDlg.close(); });
window.openWall = openWall;
/* a link like ?wall=julys-swell&size=8x10&frame=1 (from the QR code) opens that print straight on the wall view */
(function(){
  const q = new URLSearchParams(location.search), slug = q.get("wall"); if (!slug) return;
  const w = WORKS.concat(window.STILLS || []).find(x => x.print && x.print.slug === slug); if (!w) return;
  setTimeout(() => {
    openPurchase(w);
    if (q.get("frame") && PRINT_SIZES.some(s => linkFor(w, s, "framed"))){ buyFinish = "framed"; drawFinish(); }
    const s = SZ().find(x => x.id === q.get("size")); buySize = s || SZ()[0]; drawSizes();
    openWall();
  }, 300);
})();
buyGo.addEventListener("click", () => { const p = buySizes.querySelector('[aria-pressed="true"]'); track("buy", "checkout: " + buyWork.title + " · " + (p ? p.dataset.id : "") + (buyFinish === "framed" ? " framed" : "")); });
buy.addEventListener("click", e => { if (e.target === buy) buy.close(); });
window.openPurchase = openPurchase;

/* ---------- forms: drop alerts and project inquiries (sent by Formspree to 21galleriescontact@gmail.com) ---------- */
function netlifyForm(form, msg, busy, done){
  if (!form) return;
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit], button"); btn.disabled = true; msg.textContent = busy;
    try {
      const r = await fetch(form.action, { method: "POST", headers: { "Accept": "application/json" }, body: new FormData(form) });
      if (!r.ok) throw new Error(r.status);
      track(form.id === "dropForm" ? "signup" : "inquiry", "");
      form.reset(); msg.textContent = done;
    } catch (err){
      msg.textContent = "That didn't go through. Try again, or message @21galleries__ on Instagram.";
    }
    btn.disabled = false;
  });
}
netlifyForm($("dropForm"), $("dropMsg"), "Adding you…", "You're on the list. See you at the next drop.");
netlifyForm($("askForm"), $("askMsg2"), "Sending…", "Got it. I'll get back to you by email soon.");


/* ---------- the walkable gallery ----------
   The world itself (rooms built in Blender, three.js) lives in media/gallery/ and only downloads when someone walks in.
   Its code is src/world/*.js; this part opens and closes it, and keeps the buttons around it. */
const root = $("g3d"), canvas = $("g3dCanvas"), loadEl = $("g3dLoad"), hintEl = $("g3dHint");
const stick = $("g3dStick"), knob = $("g3dKnob"), toast = $("g3dToast"), toastLink = $("g3dToastLink"), chip = $("g3dChip");
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const COARSE = window.matchMedia("(pointer: coarse)").matches;
const BASE = location.pathname.replace(/[^/]*$/, "");
const ROOM_MODE = !!new URLSearchParams(location.search).get("room");
const WORLD_V = /[?&]dev\b/.test(location.search) ? String(Date.now()) : "__WORLD_V__";   // ?dev always loads the newest code
let world = null, starting = null, isOpen = false, failed = false;
const say = t => { const s = $("g3dSay"); if (s){ s.textContent = ""; setTimeout(() => { s.textContent = t; }, 30); } };
let toastTimer = 0;
function openLink(href, label){
  toastLink.href = href; toastLink.textContent = label + " ↗"; toast.hidden = false; hintEl.classList.add("gone");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 9000);
  try { toastLink.click(); } catch (e){}
}
function toastText(t){ toastLink.removeAttribute("href"); toastLink.textContent = t; toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 6000); }
function progress(f){
  const bar = $("g3dBar"), pct = Math.round(f * 100);
  if (bar){ bar.style.transform = "scaleX(" + f.toFixed(3) + ")"; bar.parentNode.setAttribute("aria-valuenow", String(pct)); }
  const n = $("g3dPct"); if (n) n.textContent = pct + "%";
}
function hasWebGL(){
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (_){ return false; }
}
function pieceLabel(w, actions){       // for screen readers: where you are standing
  const s = $("g3dHere"); if (!s) return;
  s.textContent = w ? "You are at " + (w.title || "a photo") + (w.line ? ", " + w.line : "") + "." + (actions && actions.length ? " Press Enter to " + actions[0].label.toLowerCase() + "." : "") : "";
}
async function init(){
  if (!hasWebGL()){ fallback2D(); return; }
  const G = window.G21 || {};
  const extra = await Promise.race([
    Promise.all([G.room || null, G.wall || [], G.collectors || []]).catch(() => [null, [], []]),
    new Promise(r => setTimeout(() => r([null, [], []]), 6000))
  ]);
  const ROOM = extra[0] || null;
  if (ROOM){ const nm = root.querySelector(".g3d-name"); if (nm) nm.textContent = ROOM.title + "  ·  " + ROOM.owner; }
  else if (ROOM_MODE) toastText("That room isn't open yet. It goes up once it's approved.");
  try {
    const mod = await import(new URL(BASE + "media/gallery/js/world.js?v=" + WORLD_V, location.href).href);
    world = await mod.start({
      base: BASE, v: WORLD_V, REDUCED, root, canvas, hint: hintEl, stick, knob, chip, toast, vrBtn: $("g3dVR"),
      WORKS, STILLS: window.STILLS || [], ROOM, VISIT: (extra[1] || []).slice(0, 60), COLLECTORS: extra[2] || [],
      track, openPurchase, openWork: w => window.openWork(w, { muted: !soundOn() }), openLink, toastText, progress, say, pieceLabel, music: MUSIC,
      leave: to => { leave(to); if (to && window.showSection) window.showSection(to); },
      onFov: name => { const b = $("g3dFov"); if (b) b.textContent = "View: " + name; },
    });
  } catch (err){ console.error(err); failed = true; fallback2D(true); return; }
  loadEl.classList.add("done"); loadEl.setAttribute("aria-hidden", "true");
  hintEl.textContent = COARSE ? "Push the stick to walk. Drag to look around. Tap a piece or the floor to walk there."
    : "Walk with WASD or the arrow keys. Drag to look around. Click a piece or the floor to walk there. M opens the map.";
  setTimeout(() => hintEl.classList.add("gone"), 9000);
  const fb = $("g3dFov"); if (fb) fb.textContent = "View: " + world.W.player.FOV_NAMES[world.W.player.fovMode];
  soundLabel();
  if (MUSIC && MUSIC.ctx) world.W.audio.wake();      // the tap on the welcome already allowed sound
  if (isOpen && !helloOpen) world.run();
}

/* ---------- the buttons along the top ---------- */
const MUSIC = window.G21Music || null;
function soundOn(){ return MUSIC ? MUSIC.audible : (!world || world.W.audio.on); }
// one switch for all the gallery's sound; turning it on starts the soundtrack if it hasn't started this visit
function soundSet(v){
  if (MUSIC){ MUSIC.wake(); MUSIC.setOn(v); if (v && !MUSIC.started) MUSIC.start(); if (world) world.W.audio.wake(); }
  else if (world){ world.W.audio.wake(); world.W.audio.set(v); }
  soundLabel();
}
function soundLabel(){
  const b = $("g3dSound"); if (!b) return; const on = soundOn(); b.textContent = on ? "Sound on" : "Sound off"; b.setAttribute("aria-pressed", String(on));
  const v = $("g3dVol"); if (v && MUSIC && document.activeElement !== v) v.value = String(Math.round(MUSIC.state().vol * 100));
}
$("g3dSound").addEventListener("click", e => { e.stopPropagation(); soundSet(!soundOn()); });
const volEl = $("g3dVol");
if (volEl){
  if (!MUSIC) volEl.hidden = true;
  else {
    volEl.value = String(Math.round(MUSIC.state().vol * 100));
    volEl.addEventListener("input", () => { MUSIC.setVolume(volEl.value / 100); if (!soundOn()) soundSet(true); });
    volEl.addEventListener("click", e => e.stopPropagation());
  }
}
if (MUSIC){
  MUSIC.hooks({ track });
  let lastOn = null; MUSIC.on(() => { const o = soundOn(); if (o !== lastOn){ lastOn = o; soundLabel(); } });
}
$("g3dMap").addEventListener("click", e => { e.stopPropagation(); if (world) world.W.map.toggle(); });
const viewMenu = $("g3dView");
$("g3dFov").addEventListener("click", e => {
  e.preventDefault(); e.stopPropagation();
  if (!viewMenu.hidden){ viewMenu.hidden = true; return; }
  drawView(); viewMenu.hidden = false; const f = viewMenu.querySelector("[aria-pressed=true]"); if (f) f.focus();
});
function drawView(){
  viewMenu.replaceChildren();
  const group = (title, items) => {
    const h = document.createElement("p"); h.textContent = title; const row = document.createElement("div"); row.className = "v-row"; row.setAttribute("role", "group"); row.setAttribute("aria-label", title);
    for (const it of items){ const b = document.createElement("button"); b.type = "button"; b.textContent = it.label; b.setAttribute("aria-pressed", String(!!it.on)); b.addEventListener("click", it.run); row.appendChild(b); }
    viewMenu.append(h, row);
  };
  const p = world && world.W.player, fm = p ? p.fovMode : 0;
  group("How wide you see", ["Normal", "Wide", "Ultra wide"].map((n, i) => ({ label: n, on: i === fm, run: () => { if (p) p.setFov(i); drawView(); } })));
  const t = world ? world.tier() : { tier: "", auto: true };
  group("Quality", ["Auto", "High", "Medium", "Low"].map(n => ({ label: n, on: n === "Auto" ? t.auto : (!t.auto && t.tier === n.toLowerCase()), run: () => {
    if (!world) return;
    const r = world.setTier(n.toLowerCase());
    drawView();
    if (r.reload){ const b = document.createElement("button"); b.type = "button"; b.className = "v-apply"; b.textContent = "Reload to use " + r.tier + " textures"; b.addEventListener("click", () => { location.hash = "gallery"; location.reload(); }); viewMenu.appendChild(b); }
  } })));
  // sound is here too, since a phone has no room for its own button
  group("Sound", ["On", "Off"].map((n, i) => ({ label: n, on: soundOn() === (i === 0), run: () => { soundSet(i === 0); drawView(); } })));
  if (MUSIC){
    const lab = document.createElement("label"); lab.className = "v-vol"; lab.append("Volume");
    const r = document.createElement("input"); r.type = "range"; r.min = "0"; r.max = "100"; r.step = "1"; r.value = String(Math.round(MUSIC.state().vol * 100)); r.setAttribute("aria-label", "Volume");
    r.addEventListener("input", () => { MUSIC.setVolume(r.value / 100); if (!soundOn()) soundSet(true); soundLabel(); });
    lab.appendChild(r); viewMenu.appendChild(lab);
  }
  const note = document.createElement("p"); note.className = "v-note"; note.textContent = world ? "Now: " + world.tier().tier + (world.tier().auto ? " (picked for this device)" : "") : ""; viewMenu.appendChild(note);
}
document.addEventListener("click", e => { if (!viewMenu.hidden && !viewMenu.contains(e.target) && e.target !== $("g3dFov")) viewMenu.hidden = true; });

/* ---------- no 3D here: the work, the purchase panel and the scrapbook as plain pages ---------- */
function fallback2D(err){
  loadEl.classList.add("done"); stick.hidden = true; hintEl.hidden = true;
  ["g3dMap", "g3dSound", "g3dFov"].forEach(id => { const b = $(id); if (b) b.hidden = true; });
  const box = $("g3dFlat"); box.hidden = false; box.replaceChildren();
  const h = document.createElement("h2"); h.textContent = "21 Galleries";
  const p = document.createElement("p"); p.className = "flat-note"; p.textContent = err ? "The 3D gallery didn't load here, so here is the work on its own." : "This browser can't show the 3D gallery, so here is the work on its own.";
  box.append(h, p);
  const grid = document.createElement("div"); grid.className = "flat-grid";
  WORKS.forEach(w => {
    const f = document.createElement("figure");
    const img = document.createElement("img"); img.src = w.type === "video" ? w.poster : w.src; img.alt = w.alt || w.title; img.loading = "lazy";
    const c = document.createElement("figcaption"); const t = document.createElement("b"); t.textContent = w.title; c.append(t, document.createTextNode(w.line ? " · " + w.line : ""));
    const row = document.createElement("div"); row.className = "th-row";
    if (w.print){ const b = document.createElement("button"); b.type = "button"; b.className = "th-btn th-main"; b.textContent = "Purchase print"; b.addEventListener("click", () => openPurchase(w)); row.appendChild(b); }
    if (w.type === "video"){ const b = document.createElement("button"); b.type = "button"; b.className = "th-btn"; b.textContent = "Play film"; b.addEventListener("click", () => window.openWork(w)); row.appendChild(b); }
    f.append(img, c, row); grid.appendChild(f);
  });
  box.appendChild(grid);
  fetch(BASE + "media/gallery/scrapbook.json").then(r => r.json()).then(d => {
    const h2 = document.createElement("h3"); h2.textContent = (d.title || "While We're Here") + ", a scrapbook";
    const strip = document.createElement("div"); strip.className = "flat-book"; strip.setAttribute("role", "list"); strip.setAttribute("aria-label", "Scrapbook photos. Swipe or scroll sideways.");
    const title = document.createElement("div"); title.className = "flat-page flat-title"; title.setAttribute("role", "listitem");
    title.innerHTML = "<b></b><span></span><i></i>"; title.querySelector("b").textContent = d.title; title.querySelector("span").textContent = d.byline; title.querySelector("i").textContent = d.place;
    strip.appendChild(title);
    d.photos.forEach(ph => {
      const f = document.createElement("figure"); f.className = "flat-page"; f.setAttribute("role", "listitem");
      const im = document.createElement("img"); im.src = BASE + ph.src; im.alt = ph.caption; im.loading = "lazy";
      const c = document.createElement("figcaption"); c.textContent = ph.tc + " · " + ph.caption; f.append(im, c);
      const st = ph.still && (window.STILLS || []).find(s => s.print && s.print.slug === ph.still);
      if (st){ const b = document.createElement("button"); b.type = "button"; b.className = "th-btn th-main"; b.textContent = "Get this still printed"; b.addEventListener("click", () => openPurchase(st)); f.appendChild(b); }
      strip.appendChild(f);
    });
    box.append(h2, strip);
  }).catch(() => {});
}

/* ---------- opening and closing ---------- */
function enter(){
  if (isOpen) return; isOpen = true;
  root.hidden = false; document.documentElement.style.overflow = "hidden";
  track(ROOM_MODE ? "room_open" : "gallery", ROOM_MODE ? new URLSearchParams(location.search).get("room") : "", true);
  showHello();
  if (!starting) starting = init();
}
/* ---------- the welcome, every time someone walks in: what's inside, how to move, and sound or quiet ----------
   It is also the tap browsers want before any sound can play. After two full ones it is shorter. */
const hello = $("g3dHello");
let helloOpen = false, helloBack = null;
function moveHelp(){
  const vr = /OculusBrowser|Quest|Pico|Wolvic|VisionOS/i.test(navigator.userAgent);
  const m = $("helloMove"); if (!m) return;
  if (vr) m.innerHTML = "<b>In VR:</b> press Enter VR. Walk with the left stick, turn with the right, push it forward to jump somewhere. Point and pull the trigger to choose.";
  else if (COARSE) m.innerHTML = "<b>To move:</b> push the stick at the bottom to walk. Drag to look around. Tap anything to walk up to it.";
  else m.innerHTML = "<b>To move:</b> <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or the arrow keys walk. Drag to look around. Click a piece or the floor to walk there. <kbd>M</kbd> opens the map.";
}
function showHello(){
  if (!hello){ return; }
  let seen = 0; try { seen = parseInt(localStorage.getItem("21g-hello") || "0", 10) || 0; localStorage.setItem("21g-hello", String(seen + 1)); } catch (_){}
  hello.classList.toggle("short", seen >= 2);
  $("helloTitle").textContent = seen >= 2 ? "Welcome back to 21 Galleries" : "Welcome to 21 Galleries";
  moveHelp();
  helloBack = document.activeElement; helloOpen = true; hello.hidden = false; root.classList.add("hello-on");
  hintEl.classList.add("held");
  setTimeout(() => { const b = $("helloSound"); if (b && helloOpen) b.focus(); }, 30);
}
function closeHello(withSound){
  if (!helloOpen) return; helloOpen = false;
  if (MUSIC){
    if (withSound){ MUSIC.setOn(true); MUSIC.start(); }   // inside the tap: allowed to start the sound
    else { MUSIC.setQuiet(true); if (MUSIC.playing) MUSIC.stop(); }
  }
  track(withSound ? "gallery_enter_sound" : "gallery_enter_quiet", "", false);
  hello.hidden = true; root.classList.remove("hello-on"); hintEl.classList.remove("held");
  if (world){ if (withSound) world.W.audio.wake(); world.run(); }
  soundLabel();
  try { canvas.focus({ preventScroll: true }); } catch (_){}
}
if (hello){
  $("helloSound").addEventListener("click", e => { e.stopPropagation(); closeHello(true); });
  $("helloQuiet").addEventListener("click", e => { e.stopPropagation(); closeHello(false); });
  hello.addEventListener("keydown", e => {
    if (e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); closeHello(false); return; }
    if (e.key !== "Tab") return;
    const f = [...hello.querySelectorAll("a, button")].filter(x => x.offsetParent !== null);
    if (e.shiftKey && document.activeElement === f[0]){ e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]){ e.preventDefault(); f[0].focus(); }
  });
}
function leave(to){
  if (ROOM_MODE){ location.href = location.pathname + (to ? "#" + to : ""); return; }   // a fresh page, back to the gallery's own
  if (!isOpen) return; isOpen = false;
  if (world){ world.reset(); world.pause(); }
  if (MUSIC) MUSIC.stop();
  if (helloOpen){ helloOpen = false; hello.hidden = true; root.classList.remove("hello-on"); }
  root.hidden = true; document.documentElement.style.overflow = ""; toast.hidden = true; viewMenu.hidden = true;
  if (location.hash === "#gallery"){ try { history.replaceState(null, "", location.pathname + location.search); } catch (_){ try { location.hash = ""; } catch (_){} } }
}
window.addEventListener("keydown", e => {
  if (!isOpen || document.querySelector("dialog[open]")) return;
  if (helloOpen){ if (e.code === "Escape"){ e.preventDefault(); closeHello(false); } return; }
  if (!viewMenu.hidden && e.code === "Escape"){ viewMenu.hidden = true; $("g3dFov").focus(); return; }
  const t = e.target;
  if (t && t.closest && t.closest("button, a, input") && (e.code === "Enter" || e.code === "Space")) return;   // the focused button does its own thing
  if (world && world.W.player.keydown(e)) return;
  if (e.code === "Escape") leave();
});
document.querySelectorAll('a[href="#gallery"]').forEach(a => a.addEventListener("click", e => {
  e.preventDefault(); try { location.hash = "gallery"; } catch (_){} enter();
}));
root.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest("a.g3d-exit, a.g3d-out"); if (!a) return;
  e.preventDefault();
  const id = a.getAttribute("href").slice(1);
  leave(id === "top" ? "" : id);
  if (window.showSection) window.showSection(id);
  else { const to = document.getElementById(id); if (to) to.scrollIntoView(); else window.scrollTo(0, 0); }
});
root.addEventListener("contextmenu", e => e.preventDefault());
window.addEventListener("hashchange", () => { if (location.hash === "#gallery") enter(); else leave(); });
if (location.hash === "#gallery" || ROOM_MODE) enter();     // a link straight to the room opens it; otherwise the page comes first

/* for tests and filming: the same calls as before, plus the new parts */
const W = () => world && world.W;
window.gallery21 = {
  enter, leave,
  walkTo(i){ if (W()) W().player.walkTo(i); },
  readText(i){ if (W()) W().player.readText(i); },
  place(x, z, yaw, pitch){ const w = W(); if (!w) return; w.cam.x = x; w.cam.z = z; w.cam.yaw = yaw; w.cam.pitch = pitch || 0; w.player.reset(); w.player.eye = w.nav.floorY(x, z) + w.L.eye; },
  probe(x, y){ const w = W(); if (!w) return null; const h = w.player.hitAt(x, y); return h ? h.type : null; },
  hold(){ if (!world) return; world.hold(); W().player.filmed(true); hintEl.classList.add("gone"); },
  drive(x, y){ if (W()) W().player.drive(x, y); },
  filmTo(t){ return W() ? W().player.filmTo(t) : Promise.resolve(false); },
  tick(dt, paint){ if (world) world.tick(dt, paint); },
  theater(){ const w = W(); return w ? Object.assign(w.theater.info(), { eye: w.player.eye }) : null; },
  endFilm(){ if (W()) W().theater.endFilm(); },
  fov(m){ const w = W(); if (!w) return null; if (m !== undefined) w.player.setFov(m); return { mode: w.player.FOV_NAMES[w.player.fovMode], degrees: Math.round(w.fovRad * 180 / Math.PI) }; },
  state(){
    const w = W(); if (!w) return { ready: false, failed };
    const p = w.player;
    return { ready: true, act: p.act, quality: world.tier().tier, film: p.film, filmPlaying: p.filmPlaying, filmTime: p.filmTime, filmGaveUp: p.filmGaveUp,
      typed: Math.floor(p.typed), total: p.lay ? p.lay.total : 0, btnAlpha: p.btnAlpha, x: w.cam.x, z: w.cam.z, yaw: w.cam.yaw, pitch: w.cam.pitch, eye: p.eye,
      pieces: w.pieces.length, area: w.nav.area(w.cam.x, w.cam.z), routing: p.routing, theater: !!w.theaterReady };
  },
  stats(){ return world ? world.stats() : null; },
  quality(t){ return world ? (t ? world.setTier(t) : world.tier()) : null; },
  scrapbook(){ return W() ? W().scrapbook.state() : null; },
  book: () => W() && W().scrapbook,
  map: () => W() && W().map,
  audio(){ const w = W(); return w ? Object.assign(w.audio.state(), { level: w.audio.fountainLevel(w.cam.x, w.cam.z) }) : null; },
  music: () => MUSIC,
  hello(){ return { open: helloOpen, short: !!hello && hello.classList.contains("short"), move: ($("helloMove") || {}).textContent || "" }; },
  jukebox: () => W() && W().jukebox,
  xr: () => W() && W().xrc,
  world: () => W(),
};
})();
