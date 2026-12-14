/* 21 Cam: camera.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Filter chips (the camera and the review screen share them)
   =================================================================== */
function chip(text, on, fn, label){ const b = btn("chip", text, fn, label); b.setAttribute("aria-pressed", String(!!on)); return b; }
function fillChips(row, sub){
  row.replaceChildren(...LOOKS.map(l => chip(l.name, S.look === l.id, () => setLook(l.id))));
  const kids = [];
  if (S.look === "cinematic"){
    GRADES.forEach(g => kids.push(chip(g.name, S.grade === g.id, () => { S.grade = g.id; changed(); })));
    kids.push(chip("2.39 : 1", S.bars, () => { S.bars = !S.bars; changed(); }, "Widescreen bars, 2.39 to 1"));
  } else if (S.look === "pixel"){
    kids.push(chip("Small pixels", S.pix === "s", () => { S.pix = "s"; changed(); }), chip("Big pixels", S.pix === "b", () => { S.pix = "b"; changed(); }));
  } else if (S.look === "poster"){
    FRAMES.forEach(f => kids.push(chip(f.name, S.frame === f.id, () => { S.frame = f.id; changed(); }, f.name + " frame")));
  }
  sub.replaceChildren(...kids);
  sub.setAttribute("aria-label", S.look === "cinematic" ? "Grade" : S.look === "pixel" ? "Pixel size" : S.look === "poster" ? "Frame" : "Filter options");
  const sel = row.querySelector('[aria-pressed="true"]');
  if (sel && row.offsetParent){ const r = row.getBoundingClientRect(), s = sel.getBoundingClientRect(); if (s.left < r.left + 16 || s.right > r.right - 16) row.scrollBy({ left: s.left - r.left - (r.width - s.width) / 2, behavior: "smooth" }); }
}
function refreshChips(){ fillChips($("camLooks"), $("camSub")); fillChips($("rvLooks"), $("rvSub")); }
function setLook(id){ S.look = id; changed(); }
function stepLook(dir){ const i = LOOKS.findIndex(l => l.id === S.look); setLook(LOOKS[(i + dir + LOOKS.length) % LOOKS.length].id); announce(lookName(S.look, subOf(S))); }
function changed(){
  const a = document.activeElement, row = a && a.closest && a.closest(".chips"), rowId = row && row.id, label = rowId && a.textContent;
  refreshChips();
  if (rowId){ const b = [...$(rowId).children].find(x => x.textContent === label); if (b) b.focus({ preventScroll: true }); }
  loadLut(lutId(S));
  if (needFaces(S)){ loadFaces(); if (rv.frames) ensureFaces(rv.frames); }
  rv.dirty = true; faceHint(); scheduleBake();
}
function swipe(elm){
  let x0 = 0, y0 = 0, on = false;
  elm.addEventListener("pointerdown", e => { x0 = e.clientX; y0 = e.clientY; on = true; });
  elm.addEventListener("pointerup", e => { if (!on) return; on = false; const dx = e.clientX - x0, dy = e.clientY - y0;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5 && !cam.busy) stepLook(dx < 0 ? 1 : -1); });
  elm.addEventListener("pointercancel", () => { on = false; });
}

/* ===================================================================
   The camera
   =================================================================== */
const cam = { flash: false, stream: null, facing: "user", raf: 0, busy: false, faces: null, hearts: null, lastFace: 0, lastDetect: 0, detMs: 30, bandY: .5, mean: null, n: 0 };
const video = $("camVideo"), camCtx = $("camCanvas").getContext("2d");
const src = canvas(W, H), srcCtx = src.getContext("2d");
let backTo = "feed";

async function openCam(){
  $("cam").hidden = false; document.documentElement.classList.add("locked");
  refreshChips(); hit("cam_open");
  cam.busy = false; resetCamUI();
  camCtx.fillStyle = "#0a0a0a"; camCtx.fillRect(0, 0, W, H);
  if (!cam.raf) camLoop();
  setTimeout(() => $("startBtn").focus(), 50);
  await startStream();
}
function closeCam(){
  stopStream(); cancelAnimationFrame(cam.raf); cam.raf = 0; $("cam").hidden = true; $("cam").classList.remove("ring"); $("camHint").hidden = true;
  if ($("review").hidden) document.documentElement.classList.remove("locked");
}
function stopStream(){ if (cam.stream){ cam.stream.getTracks().forEach(t => t.stop()); cam.stream = null; } video.srcObject = null; }
async function startStream(){
  stopStream(); $("camMsg").hidden = true; $("startBtn").disabled = false;
  const inApp = INAPP ? "Instagram and other apps' browsers often block the camera. Open 21 Cam in Safari or Chrome." : "";
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return camProblem("This browser can't open the camera.", inApp);
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: cam.facing, width: { ideal: 1280 }, height: { ideal: 1280 } } });
  } catch (e){
    if (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) return camProblem("21 Cam isn't allowed to use your camera.", "To use it, allow camera access for this site in your browser's settings, then try again.");
    return camProblem("No camera was found.", inApp);
  }
  if ($("cam").hidden){ stopStream(); return; }
  video.srcObject = cam.stream;
  try { await video.play(); } catch (_){}
  $("camFlip").setAttribute("aria-label", cam.facing === "user" ? "Switch to the back camera" : "Switch to the front camera"); flashUI();
}
function camProblem(text, more){
  const m = $("camMsg"); m.replaceChildren(el("p", "", text));
  if (more) m.appendChild(el("small", "", more));
  m.appendChild(btn("btn solid", "Use photos from my library", () => $("libFile").click()));
  m.appendChild(btn("btn", "Try again", () => startStream()));
  m.hidden = false; $("startBtn").disabled = true;
}
function camLoop(){
  cam.raf = requestAnimationFrame(camLoop);
  if (video.readyState < 2 || !video.videoWidth || !cam.stream) return;
  drawCover(srcCtx, video, video.videoWidth, video.videoHeight, cam.facing === "user");
  const now = performance.now(); let spots = null;
  if (needFaces(S) && FL){
    // detection is the slow part on phones: run it as often as the phone keeps up, and ease the hearts in between
    if (now - cam.lastDetect > Math.max(S.look === "hearteyes" ? 60 : 300, cam.detMs * 2.5)){
      cam.lastDetect = now; const t0 = performance.now();
      cam.faces = findFaces(src) || []; cam.detMs = cam.detMs * .7 + (performance.now() - t0) * .3;
      if (cam.faces.length) cam.lastFace = now; faceHint();
    }
    cam.hearts = followFaces(cam.hearts, cam.faces, .45);
    const b = bandFrom(cam.faces); if (b != null) cam.bandY = cam.bandY * .9 + clampBand(b) * .1;
  }
  if (S.look === "sparkle" || S.look === "diamonds") spots = findSpots(src);
  if ((S.look === "nightshot" || S.look === "greenblack") && (cam.n % 4 === 0 || !cam.mean)){
    const m = meanOf(src); cam.mean = cam.mean ? [cam.mean[0] * .8 + m[0] * .2, cam.mean[1] * .8 + m[1] * .2] : m;
  }
  cam.n++;
  render(camCtx, src, S, { t: now / 1000, ph: (now / 2100) % 1, seed: (cam.n % 97) / 97, when: new Date(), faces: cam.hearts, spots, bandY: clampBand(cam.bandY), mean: cam.mean });
}
function faceHint(){
  const h = $("camHint");
  if (S.look !== "hearteyes" || $("cam").hidden) h.hidden = true;
  else if (flFailed){ h.textContent = flNote || "Heart Eyes couldn't load"; h.hidden = false; }
  else if (!FL){ h.textContent = "Loading Heart Eyes…"; h.hidden = false; }
  else { const none = performance.now() - cam.lastFace > 700; if (none && h.textContent !== "Can't find a face") h.textContent = "Can't find a face"; h.hidden = !none; }
  rvFaceHint();
}
/* Flash: the back camera uses the phone's light (torch); the front camera uses the screen. */
function camTrack(){ return cam.stream && cam.stream.getVideoTracks()[0]; }
function hasTorch(){ const tr = camTrack(); try { return !!(tr && tr.getCapabilities && tr.getCapabilities().torch); } catch (_){ return false; } }
function torch(on){ const tr = camTrack(); if (tr && hasTorch()) return tr.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {}); return Promise.resolve(); }
function flashUI(){
  const b = $("camFlash"); b.setAttribute("aria-pressed", String(cam.flash));
  b.setAttribute("aria-label", (cam.flash ? "Flash on" : "Flash off") + (cam.facing === "user" ? " (the screen lights your face)" : ""));
}
async function flashOn(){
  if (!cam.flash) return;
  if (cam.facing === "user") $("cam").classList.add("ring");
  else if (hasTorch()) await torch(true);
  else toast("This browser can't turn on the back camera's flash.");
}
function flashOff(){ $("cam").classList.remove("ring"); if (cam.facing !== "user") torch(false); }
function resetCamUI(){ flashOff(); $("camFlash").disabled = false; $("count3").hidden = true; $("counter").hidden = true; $("camLooks").inert = false; $("camSub").inert = false; $("camLib").disabled = false; $("camFlip").disabled = false; }

async function shoot(){
  if (cam.busy || !cam.stream || video.readyState < 2) return;
  cam.busy = true; $("startBtn").disabled = true; $("camLib").disabled = true; $("camFlip").disabled = true; $("camFlash").disabled = true;
  flashOn();   // on from the countdown, so the camera's exposure settles before the first photo
  $("camLooks").inert = true; $("camSub").inert = true;
  const c3 = $("count3"); c3.hidden = false;
  for (const n of [3, 2, 1]){ c3.textContent = n; announce(String(n)); await sleep(650); if ($("cam").hidden){ cam.busy = false; flashOff(); return; } }
  c3.hidden = true; announce("Shooting");
  const counter = $("counter"); counter.hidden = false; counter.textContent = "00 / 21";
  const frames = [], mirror = cam.facing === "user", t0 = performance.now() + 10;
  for (let i = 0; i < N; i++){
    await until(t0 + i * SHOT_MS);
    if ($("cam").hidden){ cam.busy = false; flashOff(); return; }
    const c = canvas(W, H); drawCover(c.getContext("2d"), video, video.videoWidth, video.videoHeight, mirror);
    frames.push({ c, when: new Date(), faces: undefined, at: performance.now() });
    counter.textContent = pad(i + 1) + " / 21";
    const f = $("flash"); f.classList.remove("go"); void f.offsetWidth; f.classList.add("go");
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (_){}
  }
  flashOff(); announce("Done. 21 photos.");
  await sleep(150);
  cam.busy = false; closeCam(); openReview(frames);
}

/* Photos from the library (also used when the camera is off) */
async function fromLibrary(file){
  if (!file) return;
  const frames = [], now = Date.now();
  try {
    if (file.type.startsWith("video/")){
      const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.setAttribute("playsinline", "");
      v.src = URL.createObjectURL(file);
      await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error("That video didn't open.")); v.load(); });
      try { await v.play(); v.pause(); } catch (_){}
      const dur = isFinite(v.duration) && v.duration > 0 ? v.duration : 1;
      for (let i = 0; i < N; i++){
        v.currentTime = Math.min(dur - 0.01, dur * (i + .5) / N);
        await new Promise(r => { const done = () => { v.removeEventListener("seeked", done); r(); }; v.addEventListener("seeked", done); setTimeout(done, 1500); });
        const c = canvas(W, H); drawCover(c.getContext("2d"), v, v.videoWidth, v.videoHeight, false);
        frames.push({ c, when: new Date(now + i * SHOT_MS), faces: undefined });
      }
      URL.revokeObjectURL(v.src);
    } else {
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("That photo didn't open.")); im.src = URL.createObjectURL(file); });
      for (let i = 0; i < N; i++){
        const c = canvas(W, H), e = i / (N - 1);
        drawCover(c.getContext("2d"), img, img.naturalWidth, img.naturalHeight, false, 1 + .07 * (e * e * (3 - 2 * e)));
        frames.push({ c, when: new Date(now + i * SHOT_MS), faces: undefined });
      }
      URL.revokeObjectURL(img.src);
    }
  } catch (e){ toast(e.message || "That file didn't open."); return; }
  closeCam(); openReview(frames);
}

/* ===================================================================
   Review: the loop keeps playing while you change things
   =================================================================== */
const rv = { frames: null, raf: 0, start: 0, last: -1, dirty: true, bandY: .5, mean: null, faceJob: null, ctx: $("rvCanvas").getContext("2d") };
function openReview(frames){
  rv.frames = frames; rv.start = performance.now(); rv.last = -1; rv.dirty = true; rv.bandY = .5; rv.mean = null; rv.faceJob = null;
  if (needFaces(S)){ loadFaces(); ensureFaces(frames); }
  A.sheet = null; A.sheetKey = ""; A.clip = null; A.clipKey = ""; A.gen++;
  $("review").hidden = false; document.documentElement.classList.add("locked"); $("review").scrollTop = 0;
  $("rvErr").textContent = ""; status("");
  refreshChips(); fillPlayback(); faceHint();
  cancelAnimationFrame(rv.raf); reviewLoop();
  scheduleBake();
  setTimeout(() => $("rvTitle").focus(), 50);
}
function closeReview(){
  cancelAnimationFrame(rv.raf); rv.raf = 0; rv.frames = null; A.gen++; A.sheet = null; A.clip = null; A.sheetKey = ""; A.clipKey = "";
  $("review").hidden = true; $("rvCapIn").value = ""; $("rvCount").textContent = "0 / 220";
  if ($("cam").hidden) document.documentElement.classList.remove("locked");
}
function frameOpts(i, f, st){
  if ((st.look === "sparkle" || st.look === "diamonds") && !f.spots) f.spots = findSpots(f.c);
  if ((st.look === "nightshot" || st.look === "greenblack") && !rv.mean && rv.frames){   // one exposure for the whole loop, so it doesn't flicker
    const ms = rv.frames.map(x => meanOf(x.c)); rv.mean = [0, 1].map(j => ms.reduce((s, m) => s + m[j], 0) / ms.length);
  }
  return { t: i * .1, ph: i / N, seed: (i * .618 + .13) % 1, when: f.when, faces: f.hearts || f.faces, spots: f.spots, bandY: rv.bandY, mean: rv.mean };
}
function reviewLoop(){
  rv.raf = requestAnimationFrame(reviewLoop);
  if (!rv.frames) return;
  const s = seqOf(N, P.bounce), k = Math.floor((performance.now() - rv.start) * P.fps / 1000) % s.length, i = s[k];
  if (i === rv.last && !rv.dirty) return;
  rv.last = i; rv.dirty = false;
  const f = rv.frames[i];
  render(rv.ctx, f.c, S, frameOpts(i, f, S));
}
function rvFaceHint(){
  const h = $("rvHint");
  $("rvCanvas").setAttribute("aria-label", "Your post with " + lookName(S.look, subOf(S)) + ", playing");
  if (!rv.frames || S.look !== "hearteyes"){ h.textContent = ""; return; }
  if (flFailed){ h.textContent = flNote || "Heart Eyes couldn't load."; return; }
  if (!FL){ h.textContent = "Loading Heart Eyes…"; return; }
  const done = rv.frames.every(f => f.faces !== undefined), any = rv.frames.some(f => f.faces && f.faces.length);
  h.textContent = done && !any ? "Can't find a face" : "";
}
/* Find the faces in all 21 frames once (a few at a time, so the page stays smooth), then track and smooth them. */
function ensureFaces(frames){
  if (rv.faceJob && rv.faceJob.frames === frames) return rv.faceJob.p;
  const job = { frames };
  job.p = (async () => {
    await loadFaces(); if (!FL){ if (rv.faceJob === job) rv.faceJob = null; return; }
    for (let i = 0; i < frames.length; i++){
      if (frames[i].faces === undefined) frames[i].faces = findFaces(frames[i].c) || [];
      if (i % 2 === 1) await nextFrame();
    }
    smoothFaces(frames);
    const ys = frames.map(f => bandFrom(f.hearts)).filter(y => y != null).sort((a, b) => a - b);
    if (rv.frames === frames){ rv.bandY = ys.length ? clampBand(ys[ys.length >> 1]) : .5; rv.dirty = true; rvFaceHint();
      if (A.sheetKey && !A.sheetFaces && needFaces(S)){ A.sheetKey = ""; scheduleBake(); } }   // the saved loop must match what you see
  })();
  rv.faceJob = job;
  return job.p;
}
function fillPlayback(){
  $("rvSpeed").replaceChildren(...SPEEDS.map(([name, fps]) => { const b = btn("", name, () => { P.fps = fps; rv.start = performance.now(); fillPlayback(); scheduleBake(); }, name + ", " + fps + " photos a second"); b.setAttribute("aria-pressed", String(P.fps === fps)); return b; }));
  $("rvMode").replaceChildren(...[["Loop", false], ["Bounce", true]].map(([name, on]) => { const b = btn("", name, () => { P.bounce = on; fillPlayback(); scheduleBake(); }, on ? "Bounce: plays forward, then backward" : "Loop: plays forward, then starts over"); b.setAttribute("aria-pressed", String(P.bounce === on)); return b; }));
}

/* What gets posted: a 7 × 3 sprite sheet of finished frames, a cover (frame 1) and an MP4/WebM clip.
   They're made in the background after you stop changing things, so Save and Post are quick. */
const A = { sheet: null, sheetKey: "", clip: null, clipKey: "", gen: 0, ver: 0 };
let chain = Promise.resolve(), bakeTimer = 0;
const keyOf = st => [st.look, st.grade, st.bars, st.pix, st.frame].join("|");
function scheduleBake(){ A.ver++; clearTimeout(bakeTimer); if (!rv.frames) return; bakeTimer = setTimeout(() => { ensureAssets().catch(() => {}); }, 900); }
function ensureAssets(){ const p = chain.then(makeAssets); chain = p.catch(() => {}); return p; }
/* Save and Post: if a setting changes while the files are being made, start again with the new settings. */
async function freshAssets(){
  for (let k = 0; k < 5; k++){ try { return await ensureAssets(); } catch (e){ if (e.message !== "stale" || !rv.frames) throw e; } }
  throw new Error("Couldn't make the video. Try again.");
}
async function makeAssets(){
  const frames = rv.frames, gen = A.gen, ver = A.ver; if (!frames) throw new Error("stale");
  const alive = () => gen === A.gen && ver === A.ver;
  const st = Object.assign({}, S), fps = P.fps, bounce = P.bounce, key = keyOf(st), ck = key + "|" + fps + "|" + bounce;
  await fontsReady; await loadLut(lutId(st));
  if (A.sheetKey !== key){
    // Heart Eyes waits for the faces; the other looks wait a few seconds at most (they use faces only for framing)
    if (needFaces(st)) await (st.look === "hearteyes" ? ensureFaces(frames) : Promise.race([ensureFaces(frames), sleep(8000)]));
    const withFaces = frames.every(f => f.hearts);
    const sheet = canvas(W * SX, H * SY), sx = sheet.getContext("2d");
    for (let i = 0; i < N; i++){
      render(sx, frames[i].c, st, frameOpts(i, frames[i], st), (i % SX) * W, Math.floor(i / SX) * H);
      if (i % 3 === 2) await nextFrame();
      if (!alive()) throw new Error("stale");
    }
    A.sheet = sheet; A.sheetKey = key; A.sheetFaces = withFaces; A.clip = null; A.clipKey = "";
  }
  if (A.clipKey !== ck){
    status("Making your video…");
    try {
      const clip = await recordClip(A.sheet, fps, bounce, alive);
      if (!alive()) throw new Error("stale");
      A.clip = clip; A.clipKey = ck;
    } finally { if (gen === A.gen) status(""); }
  }
  return { sheet: A.sheet, clip: A.clip, st, fps, bounce };
}
function status(t){ $("rvStatus").textContent = t; }
function pickMime(){
  if (!window.MediaRecorder) return "";
  return ["video/mp4;codecs=avc1.42E01E", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (_){ return false; } }) || "";
}
let recCanvas = null;
async function recordClip(sheet, fps, bounce, alive){
  const mime = pickMime();
  if (!recCanvas){ recCanvas = canvas(W, H); recCanvas.setAttribute("aria-hidden", "true"); recCanvas.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1"; document.body.appendChild(recCanvas); }
  if (!mime || !recCanvas.captureStream) throw new Error("This browser can't make videos.");
  const rx = recCanvas.getContext("2d");
  const draw = i => rx.drawImage(sheet, (i % SX) * W, Math.floor(i / SX) * H, W, H, 0, 0, W, H);
  const s = seqOf(N, bounce), reps = Math.max(1, Math.ceil(5.9 / (s.length / fps))), order = [];
  for (let r = 0; r < reps; r++) order.push(...s);
  // Each photo is shown for exactly 1/fps seconds. The canvas is captured only when we ask (requestFrame),
  // a few times per photo, so the video runs at about 30 frames a second with hard cuts on the photo boundaries.
  const hold = 1000 / fps, per = Math.max(1, Math.round(hold / (1000 / 30)));
  draw(order[0]);
  let stream = recCanvas.captureStream(0), track = stream.getVideoTracks()[0];
  const manual = !!(track && track.requestFrame);
  if (!manual){ stream.getTracks().forEach(x => x.stop()); stream = recCanvas.captureStream(30); track = stream.getVideoTracks()[0]; }
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
  const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });
  rec.start();
  const t0 = performance.now() + 60;
  let cut = false;
  for (let k = 0; k < order.length && !cut; k++){
    for (let j = 0; j < per; j++){
      await until(t0 + k * hold + j * hold / per);
      if (alive && !alive()){ cut = true; break; }
      draw(order[k]); if (manual) track.requestFrame();
    }
  }
  if (!cut){ await until(t0 + order.length * hold); draw(order[order.length - 1]); if (manual) track.requestFrame(); await sleep(60); }
  rec.stop(); await stopped; stream.getTracks().forEach(x => x.stop());
  if (cut) throw new Error("stale");
  const type = mime.split(";")[0];
  return { blob: new Blob(chunks, { type }), type, ext: type === "video/mp4" ? "mp4" : "webm" };
}
function busy(b, text){ if (text){ b.dataset.label = b.textContent; b.textContent = text; b.disabled = true; } else { b.textContent = b.dataset.label || b.textContent; b.disabled = false; } }

async function save(){
  const b = $("rvSave"); if (b.disabled) return;
  $("rvErr").textContent = "";
  busy(b, A.clip && A.clipKey === keyOf(S) + "|" + P.fps + "|" + P.bounce ? "Saving…" : "Making…");
  try {
    const a = await freshAssets();
    const name = "21-cam-" + new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "") + "." + a.clip.ext;
    const file = new File([a.clip.blob], name, { type: a.clip.type });
    if (coarse && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })){
      try { await navigator.share({ files: [file] }); }
      catch (e){ if (e.name === "NotAllowedError") toast("Your video is ready. Tap Save again."); else if (e.name !== "AbortError") download(file); }
    } else download(file);
  } catch (e){ if (e.message !== "stale") $("rvErr").textContent = e.message || "Couldn't make the video."; }
  busy(b);
}
function download(file){
  const a = el("a"); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast("Saved " + file.name);
}
async function postLoop(){
  const b = $("rvPost"); if (b.disabled) return;
  $("rvErr").textContent = "";
  if (!(await needMe("Sign up to post."))) return;
  busy(b, "Posting…");
  const uploaded = [];
  try {
    const a = await freshAssets();
    const cover = canvas(W, H); cover.getContext("2d").drawImage(a.sheet, 0, 0, W, H, 0, 0, W, H);
    const [sheetBlob, coverBlob] = await Promise.all([toBlob(a.sheet, "image/jpeg", .85), toBlob(cover, "image/jpeg", .88)]);
    const base = me.id + "/" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const files = [[base + "-sheet.jpg", sheetBlob, "image/jpeg"], [base + "-cover.jpg", coverBlob, "image/jpeg"], [base + "-clip." + a.clip.ext, a.clip.blob, a.clip.type]];
    for (const [path, blob, type] of files){
      const { error } = await sb.storage.from("cam").upload(path, blob, { contentType: type, cacheControl: "31536000", upsert: false });
      if (error) throw new Error(/size|large/i.test(error.message) ? "That post is too big to upload." : "Upload failed: " + error.message);
      uploaded.push(path);
    }
    const { error } = await sb.from("cam_posts").insert({
      user_id: me.id, kind: "loop", path: files[0][0], poster: files[1][0], clip: files[2][0], width: W, height: H,
      caption: $("rvCapIn").value.trim().slice(0, 220), look: a.st.look, grade: subOf(a.st),
      frames: N, fps: a.fps, bounce: a.bounce
    });
    if (error) throw new Error(/10 times/.test(error.message) ? "You can post up to 10 times an hour. Try again later." : error.message);
    hit("cam_post", a.st.look);
    busy(b); closeReview(); toast("Posted");
    go("feed");
  } catch (e){
    if (uploaded.length) sb.storage.from("cam").remove(uploaded);
    if (e.message !== "stale") $("rvErr").textContent = e.message || "Couldn't post it.";
    busy(b);
  }
}
