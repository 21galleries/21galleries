/* 21 Cam: camera.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Filter chips (the camera and the review screen share them)
   =================================================================== */
function chip(text, on, fn, label){ const b = btn("chip", text, fn, label); b.setAttribute("aria-pressed", String(!!on)); return b; }
function fillChips(row, sub){
  row.replaceChildren(...(SQ ? [sqMatchChip()] : []), ...visibleLooks().map(l => lookChip(l, S.look === l.id, () => setLook(l.id))), ...presetChips());
  const kids = [];
  if (S.look === "cinematic"){
    visibleGrades().forEach(g => kids.push(lookChip(g, S.grade === g.id, () => { S.grade = g.id; changed(); })));
    kids.push(chip("2.39 : 1", S.bars, () => { S.bars = !S.bars; changed(); }, "Widescreen bars, 2.39 to 1"));
  } else if (S.look === "pixel"){
    kids.push(chip("Small pixels", S.pix === "s", () => { S.pix = "s"; changed(); }), chip("Big pixels", S.pix === "b", () => { S.pix = "b"; changed(); }));
  } else if (S.look === "poster"){
    FRAMES.forEach(f => kids.push(chip(f.name, S.frame === f.id, () => { S.frame = f.id; changed(); }, f.name + " frame")));
  }
  kids.push(adjChip(row.id === "camLooks" ? "cam" : "rv"));
  sub.replaceChildren(...kids); syncAdjChips();
  sub.setAttribute("aria-label", S.look === "cinematic" ? "Grade" : S.look === "pixel" ? "Pixel size" : S.look === "poster" ? "Frame" : "Filter options");
  const sel = row.querySelector('[aria-pressed="true"]');
  if (sel && row.offsetParent){ const r = row.getBoundingClientRect(), s = sel.getBoundingClientRect(); if (s.left < r.left + 16 || s.right > r.right - 16) row.scrollBy({ left: s.left - r.left - (r.width - s.width) / 2, behavior: "smooth" }); }
}
function refreshChips(){ fillChips($("camLooks"), $("camSub")); fillChips($("rvLooks"), $("rvSub")); }
function setLook(id){ S.look = id; changed(); }
function stepLook(dir){ const L = visibleLooks(), i = L.findIndex(l => l.id === S.look); setLook(L[(i + dir + L.length) % L.length].id); announce(lookName(S.look, subOf(S))); }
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
  elm.addEventListener("pointerup", e => { if (!on) return; on = false; if (SQ && SQ.dragging) return; const dx = e.clientX - x0, dy = e.clientY - y0;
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
  refreshChips(); hit("cam_open"); loadMyPresets(); lookOpen();
  cam.busy = false; resetCamUI(); syncOptsBtn(); sqCamUI(); avCamUI();
  camCtx.fillStyle = "#0a0a0a"; camCtx.fillRect(0, 0, W, H);
  if (!cam.raf) camLoop();
  setTimeout(() => $("startBtn").focus(), 50);
  await startStream();
}
function closeCam(){
  if (cam.run) cam.run.cancel = true;
  if (AVCAM) avCamCancel();   // left the profile-picture camera without shooting
  SM.frames = []; SM.ghostKey = ""; cam.take1 = null; wakeOff(); $("camOpts").hidden = true; $("camAdj").hidden = true;
  stopStream(); cancelAnimationFrame(cam.raf); cam.raf = 0; $("cam").hidden = true; $("cam").classList.remove("ring"); $("camHint").hidden = true;
  if ($("review").hidden) document.documentElement.classList.remove("locked");
}
function stopStream(){ if (cam.stream){ cam.stream.getTracks().forEach(t => t.stop()); cam.stream = null; } video.srcObject = null; }
async function startStream(){
  stopStream(); $("camMsg").hidden = true; $("startBtn").disabled = false;
  const inApp = INAPP ? "Instagram and other apps' browsers often block the camera. Open 21 Cam in Safari or Chrome." : "";
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return camProblem("This browser can't open the camera.", inApp);
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: cam.facing, width: { ideal: 1920 }, height: { ideal: 1920 } } });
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
  const view = SQ ? src : livePreview(src);   // the layout, live (a 21² has its own)
  const now = performance.now(); let spots = null;
  if (needFaces(S) && FL){
    // detection is the slow part on phones: run it as often as the phone keeps up, and ease the hearts in between
    if (now - cam.lastDetect > Math.max(S.look === "hearteyes" ? 60 : 300, cam.detMs * 2.5)){
      cam.lastDetect = now; const t0 = performance.now();
      cam.faces = findFaces(view) || []; cam.detMs = cam.detMs * .7 + (performance.now() - t0) * .3;
      if (cam.faces.length) cam.lastFace = now; faceHint();
    }
    cam.hearts = followFaces(cam.hearts, cam.faces, .45);
    const b = bandFrom(cam.faces); if (b != null) cam.bandY = cam.bandY * .9 + clampBand(b) * .1;
  }
  if (S.look === "sparkle" || S.look === "diamonds") spots = findSpots(view);
  if ((S.look === "nightshot" || S.look === "greenblack") && (cam.n % 4 === 0 || !cam.mean)){
    const m = meanOf(view); cam.mean = cam.mean ? [cam.mean[0] * .8 + m[0] * .2, cam.mean[1] * .8 + m[1] * .2] : m;
  }
  cam.n++;
  const o = { t: now / 1000, ph: (now / 2100) % 1, seed: (cam.n % 97) / 97, when: new Date(), faces: cam.hearts, spots, bandY: clampBand(cam.bandY), mean: cam.mean };
  if (SQ) return sqCamFrame(camCtx, view, o, now);
  render(camCtx, view, S, o);
  if (SH.mode === "stopmotion") onionSkin(camCtx);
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
function resetCamUI(){ flashOff(); $("camFlash").disabled = false; $("count3").hidden = true; $("counter").hidden = true; $("camLooks").inert = false; $("camSub").inert = false; $("camLib").disabled = false; $("camFlip").disabled = false; $("camOptsBtn").disabled = false; shotUI(false); smUI(); }

/* 21 photos, SH.interval apart (0.1 s to 5 s). Long shots keep the screen on and can be cancelled.
   Split shoots twice: take one, then take two. */
async function shoot(){
  if (cam.busy || !cam.stream || video.readyState < 2) return;
  const iv = SH.interval, split = SH.layout === "split" && !AVCAM, take2 = split && !!cam.take1, pass = SH.pass && !split && !AVCAM, half = Math.ceil(N / 2);
  const run = { cancel: false, long: iv >= 1000, why: "" }; cam.run = run;
  cam.busy = true; $("startBtn").disabled = !run.long; $("camLib").disabled = true; $("camFlip").disabled = true; $("camFlash").disabled = true; $("camOptsBtn").disabled = true;
  $("camOpts").hidden = true; $("camAdj").hidden = true; syncAdjChips(); syncOptsBtn();
  flashOn();   // on from the countdown, so the camera's exposure settles before the first photo
  $("camLooks").inert = true; $("camSub").inert = true;
  const quit = msg => { sndCancel(); cam.busy = false; cam.run = null; wakeOff(); resetCamUI(); $("startBtn").disabled = false; if (msg){ announce(msg); toast(msg); } };
  const c3 = $("count3"); c3.hidden = false;
  if (run.long) shotUI(true, 0);   // Cancel works from the countdown on
  for (const n of [3, 2, 1]){
    c3.textContent = n; announce(String(n)); await waitUntil(performance.now() + 650, run);
    if ($("cam").hidden) return quit(""); if (run.cancel) return quit(run.why || "Cancelled.");
  }
  c3.hidden = true; announce(run.long ? "Shooting " + N + " photos over " + fmtDur(iv * N) + ". Keep the phone still." : "Shooting");
  if (run.long) wakeOn();
  const counter = $("counter"); counter.hidden = false; counter.textContent = "00 / " + N; $("startBtn").style.setProperty("--shot", "0");
  const frames = [], mirror = cam.facing === "user"; let t0 = performance.now() + 10;
  for (let i = 0; i < N; i++){
    await waitUntil(t0 + i * iv, run);
    if ($("cam").hidden) return quit("");
    if (run.cancel) return quit(run.why || "Cancelled. Nothing was kept.");
    if (i === 0){ sndStart(); shotFirst(); }
    const vw = video.videoWidth, vh = video.videoHeight, c = canvas(W, H); drawCover(c.getContext("2d"), video, vw, vh, mirror);
    frames.push({ c, when: new Date(), faces: undefined, at: performance.now(), hi: grabHi(video, vw, vh, mirror) });
    counter.textContent = pad(i + 1) + " / " + N; $("startBtn").style.setProperty("--shot", String((i + 1) / N));
    if (run.long) shotUI(true, (i + 1) / N);
    const f = $("flash"); f.classList.remove("go"); void f.offsetWidth; f.classList.add("go");
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (_){}
    if (shotBreak(i)){   // a shot list: wait for the next shot, count down again, then go on
      flashOff(); counter.hidden = true;
      if (!(await shotPause(run, i))) return quit($("cam").hidden ? "" : run.why || "Cancelled. Nothing was kept.");
      counter.hidden = false; flashOn();
      for (const n of [3, 2, 1]){
        c3.hidden = false; c3.textContent = n; announce(String(n)); await waitUntil(performance.now() + 650, run);
        if ($("cam").hidden) return quit(""); if (run.cancel) return quit(run.why || "Cancelled. Nothing was kept.");
      }
      c3.hidden = true;
      t0 = performance.now() + 10 - (i + 1) * iv;
    }
    if (pass && i === half - 1){   // pass the camera: wait for the other person, count down again, then shoot the rest
      flashOff(); counter.hidden = true;
      if (!(await passPause(run))) return quit($("cam").hidden ? "" : run.why || "Cancelled. Nothing was kept.");
      counter.hidden = false; flashOn();
      for (const n of [3, 2, 1]){
        c3.hidden = false; c3.textContent = n; announce(String(n)); await waitUntil(performance.now() + 650, run);
        if ($("cam").hidden) return quit(""); if (run.cancel) return quit(run.why || "Cancelled. Nothing was kept.");
      }
      c3.hidden = true; announce("Shooting");
      t0 = performance.now() + 10 - (i + 1) * iv;
    }
  }
  flashOff(); wakeOff(); cam.run = null; shotUI(false); $("camHint").hidden = true;
  await sndStop();
  if (AVCAM){ announce("Done. Now line up your profile picture."); await sleep(150); return avCamDone(frames); }   // profile-picture mode
  if (split && !take2){
    cam.take1 = frames; cam.busy = false; resetCamUI(); $("startBtn").disabled = false;
    if (SH.pass) announce("Take one done. Pass the camera: your friend presses Start for take two.");
    else announce("Take one done. Now take two: press Start when you're ready.");
    setTimeout(() => $("startBtn").focus(), 50); return;
  }
  announce("Done. " + N + " photos.");
  await sleep(150);
  const t1 = take2 ? cam.take1 : null; cam.take1 = null; cam.busy = false; closeCam();
  if (t1) openReview(t1, { f2: frames, mode: "auto", interval: iv, pass: SH.pass });
  else openReview(frames, { layout: SH.layout, mode: "auto", interval: iv, pass: SH.pass, shot: shotActive() ? SHL.list : null });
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
        frames.push({ c, when: new Date(now + i * SHOT_MS), faces: undefined, hi: grabHi(v, v.videoWidth, v.videoHeight, false) });
      }
      URL.revokeObjectURL(v.src);
    } else {
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("That photo didn't open.")); im.src = URL.createObjectURL(file); });
      for (let i = 0; i < N; i++){
        const c = canvas(W, H), e = i / (N - 1);
        const z = 1 + .07 * (e * e * (3 - 2 * e));
        drawCover(c.getContext("2d"), img, img.naturalWidth, img.naturalHeight, false, z);
        frames.push({ c, when: new Date(now + i * SHOT_MS), faces: undefined, hi: grabHi(img, img.naturalWidth, img.naturalHeight, false, z) });
      }
      URL.revokeObjectURL(img.src);
    }
  } catch (e){ toast(e.message || "That file didn't open."); return; }
  closeCam(); openReview(frames, { layout: SH.layout === "split" ? "single" : SH.layout });
}

/* ===================================================================
   Review: the loop keeps playing while you change things
   =================================================================== */
const rv = { frames: null, timing: null, raf: 0, start: 0, last: -1, dirty: true, bandY: .5, mean: null, faceJob: null, ctx: $("rvCanvas").getContext("2d") };
/* frames: the photos as shot. o: { layout, f2 (take two of a split), mode, interval } */
function openReview(frames, o){
  rv.start = performance.now(); rv.last = -1; rv.dirty = true; rv.bandY = .5; rv.mean = null; rv.faceJob = null;
  if (!o || o.mode !== "auto") sndDiscard();   // sound comes only from shooting with the microphone on
  A.sheet = null; A.sheetKey = ""; A.clip = null; A.clipKey = ""; A.gen++;
  $("review").querySelector(".rv-panel").inert = false;
  if (o && o.sq && SQ){ P.fps = SQ.fps; P.bounce = SQ.bounce; }
  edReset(frames, o); moreReset(); edBuild(); loadMyPresets(); fillWith(); remixUI(); promptReviewUI(); sqReviewUI(); shotReviewUI(); sndReviewUI(); premUI();
  $("review").hidden = false; document.documentElement.classList.add("locked"); $("review").scrollTop = 0;
  $("rvErr").textContent = ""; status("");
  refreshChips(); fillPlayback(); faceHint();
  cancelAnimationFrame(rv.raf); reviewLoop();
  scheduleBake();
  setTimeout(() => $("rvTitle").focus(), 50);
}
function closeReview(){
  cancelAnimationFrame(rv.raf); rv.raf = 0; rv.frames = null; rv.timing = null; ED.items = []; ED.sel = -1; $("rvAdj").hidden = true; A.gen++; A.sheet = null; A.clip = null; A.sheetKey = ""; A.clipKey = "";
  $("review").hidden = true; $("rvCapIn").value = ""; $("rvCount").textContent = "0 / 220";
  if ($("cam").hidden) document.documentElement.classList.remove("locked");
}
function frameOpts(i, f, st){
  if ((st.look === "sparkle" || st.look === "diamonds") && !f.spots && f.c) f.spots = findSpots(f.c);
  if ((st.look === "nightshot" || st.look === "greenblack") && !rv.mean && rv.frames){   // one exposure for the whole loop, so it doesn't flicker
    const ms = rv.frames.filter(x => x.c).map(x => meanOf(x.c)); rv.mean = [0, 1].map(j => ms.reduce((s, m) => s + m[j], 0) / ms.length);
  }
  return { t: i * .1, ph: i / Math.max(1, rv.frames ? rv.frames.length : N), seed: (i * .618 + .13) % 1, when: f.when, faces: f.hearts || f.faces, spots: f.spots, bandY: rv.bandY, mean: rv.mean, burn: burnFor(f), noMark: !!ED.sq };
}
function reviewLoop(){
  rv.raf = requestAnimationFrame(reviewLoop);
  if (!rv.frames) return;
  if (ED.sq && SQ){   // a 21²: their play order drives both halves
    const k = Math.floor((performance.now() - rv.start) * SQ.fps / 1000) % SQ.seq.length, i = SQ.seq[k];
    if (i === rv.last && !rv.dirty) return; rv.last = i; rv.dirty = false; return sqReviewDraw(i);
  }
  // play once: the preview holds the last photo for a second, then shows it again
  const s = seqOf(rv.frames.length, P.bounce, rv.timing), len = s.length + (P.once ? Math.max(1, Math.round(P.fps)) : 0);
  const k = Math.floor((performance.now() - rv.start) * P.fps / 1000) % len, i = s[Math.min(k, s.length - 1)];
  if (i === rv.last && !rv.dirty) return;
  rv.last = i; rv.dirty = false;
  drawOut(rv.ctx, i, rv.frames[i], S);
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
      if (frames[i].faces === undefined){ frames[i].faces = (frames[i].c && findFaces(frames[i].c)) || []; if (frames[i].base) frames[i].base.faces = frames[i].faces; }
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
  $("rvSpeed").replaceChildren(...SPEEDS.map(([name, fps]) => { const b = btn("", name, () => { P.fps = fps; rv.start = performance.now(); fillPlayback(); fillFrames(); scheduleBake(); }, name + ", " + fps + " photos a second"); b.setAttribute("aria-pressed", String(P.fps === fps)); return b; }));
  $("rvMode").replaceChildren(...PLAYS.map(([k, name, say]) => { const b = btn("", name, () => { setPlay(k); rv.start = performance.now(); fillPlayback(); fillFrames(); scheduleBake(); }, say); b.setAttribute("aria-pressed", String(playOf() === k)); return b; }));
}

/* What gets posted: a 7 × 3 sprite sheet of finished frames, a cover (frame 1) and an MP4/WebM clip.
   They're made in the background after you stop changing things, so Save and Post are quick. */
const A = { sheet: null, sheetKey: "", clip: null, clipKey: "", gen: 0, ver: 0 };
let chain = Promise.resolve(), bakeTimer = 0;
const keyOf = st => [st.look, st.grade, st.bars, st.pix, st.frame, JSON.stringify(adjClean(st.adj)), ED.ver, ED.border].join("|");   // ED.ver: the frames, their order, timing and text
function scheduleBake(){ A.ver++; clearTimeout(bakeTimer); if (!rv.frames) return; bakeTimer = setTimeout(() => { ensureAssets().catch(() => {}); }, 900); }
function ensureAssets(){ const p = chain.then(makeAssets); chain = p.catch(() => {}); return p; }
/* Save and Post: if a setting changes while the files are being made, start again with the new settings. */
async function freshAssets(){
  for (let k = 0; k < 5; k++){ try { return await ensureAssets(); } catch (e){ if (e.message !== "stale" || !rv.frames) throw e; } }
  throw new Error("Couldn't make the video. Try again.");
}
async function makeAssets(){
  const frames = rv.frames, timing = rv.timing, gen = A.gen, ver = A.ver; if (!frames) throw new Error("stale");
  const n = frames.length;
  const alive = () => gen === A.gen && ver === A.ver;
  const st = Object.assign({}, S), fps = P.fps, bounce = P.bounce, once = !!P.once, key = keyOf(st), ck = key + "|" + fps + "|" + bounce + "|" + once + "|" + sndKey();
  await fontsReady; await loadLut(lutId(st));
  if (A.sheetKey !== key){
    // Heart Eyes waits for the faces; the other looks wait a few seconds at most (they use faces only for framing)
    if (needFaces(st)) await (st.look === "hearteyes" ? ensureFaces(frames) : Promise.race([ensureFaces(frames), sleep(8000)]));
    const withFaces = frames.every(f => f.hearts);
    const sheet = canvas(W * SX, H * Math.ceil(n / SX)), sx = sheet.getContext("2d");   // 7 across, as many rows as needed
    for (let i = 0; i < n; i++){
      drawOut(sx, i, frames[i], st, (i % SX) * W, Math.floor(i / SX) * H);
      if (i % 3 === 2) await nextFrame();
      if (!alive()) throw new Error("stale");
    }
    A.sheet = sheet; A.sheetKey = key; A.sheetFaces = withFaces; A.clip = null; A.clipKey = "";
  }
  if (A.clipKey !== ck){
    status("Making your video…");
    try {
      const clip = await recordClip(A.sheet, fps, bounce, alive, n, timing, null, once);
      if (!alive()) throw new Error("stale");
      A.clip = clip; A.clipKey = ck;
    } finally { if (gen === A.gen) status(""); }
  }
  return { sheet: A.sheet, clip: A.clip, st, fps, bounce, n, timing, frames };
}
function status(t){ $("rvStatus").textContent = t; }
function pickMime(){
  if (!window.MediaRecorder) return "";
  return ["video/mp4;codecs=avc1.42E01E", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (_){ return false; } }) || "";
}
let recCanvas = null;
async function recordClip(sheet, fps, bounce, alive, n, timing, drawFn, once){
  const mime = pickMime();
  if (!recCanvas){ recCanvas = canvas(W, H); recCanvas.setAttribute("aria-hidden", "true"); recCanvas.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1"; document.body.appendChild(recCanvas); }
  if (!mime || !recCanvas.captureStream) throw new Error("This browser can't make videos.");
  const rx = recCanvas.getContext("2d");
  const draw = drawFn ? i => drawFn(rx, i) : i => rx.drawImage(sheet, (i % SX) * W, Math.floor(i / SX) * H, W, H, 0, 0, W, H);   // drawFn: a 21², both halves
  const s = seqOf(n || N, bounce, timing), reps = once ? 1 : Math.max(1, Math.ceil(5.9 / (s.length / fps))), order = [];
  for (let r = 0; r < reps; r++) order.push(...s);
  if (once) for (let r = 0; r < Math.max(1, Math.round(fps * 1.5)); r++) order.push(s[s.length - 1]);   // play once: hold the last photo
  // Each photo is shown for exactly 1/fps seconds. The canvas is captured only when we ask (requestFrame),
  // a few times per photo, so the video runs at about 30 frames a second with hard cuts on the photo boundaries.
  const hold = 1000 / fps, per = Math.max(1, Math.round(hold / (1000 / 30)));
  draw(order[0]);
  let stream = recCanvas.captureStream(0), track = stream.getVideoTracks()[0];
  const manual = !!(track && track.requestFrame);
  if (!manual){ stream.getTracks().forEach(x => x.stop()); stream = recCanvas.captureStream(30); track = stream.getVideoTracks()[0]; }
  const au = !$("review").hidden ? sndForClip(order.length * hold, s.length * hold) : null;   // the sound, looping with the photos
  if (au) stream.addTrack(au.track);
  let rec;
  try { rec = new MediaRecorder(stream, au ? { mimeType: mime.split(";")[0], videoBitsPerSecond: 6000000, audioBitsPerSecond: 96000 } : { mimeType: mime, videoBitsPerSecond: 6000000 }); }
  catch (_){ if (!au) throw new Error("This browser can't make videos."); au.done(); stream.removeTrack(au.track); rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 }); }
  const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });
  rec.start();
  const t0 = performance.now() + 60;
  if (au) au.go(t0);
  let cut = false;
  for (let k = 0; k < order.length && !cut; k++){
    for (let j = 0; j < per; j++){
      await until(t0 + k * hold + j * hold / per);
      if (alive && !alive()){ cut = true; break; }
      draw(order[k]); if (manual) track.requestFrame();
    }
  }
  if (!cut){ await until(t0 + order.length * hold); draw(order[order.length - 1]); if (manual) track.requestFrame(); await sleep(60); }
  rec.stop(); await stopped; stream.getTracks().forEach(x => x.stop()); if (au) au.done();
  if (cut) throw new Error("stale");
  const type = mime.split(";")[0];
  return { blob: new Blob(chunks, { type }), type, ext: type === "video/mp4" ? "mp4" : "webm" };
}
function busy(b, text){ if (text){ b.dataset.label = b.textContent; b.textContent = text; b.disabled = true; } else { b.textContent = b.dataset.label || b.textContent; b.disabled = false; } }

async function save(){
  const b = $("rvSave"); if (b.disabled) return;
  $("rvErr").textContent = "";
  busy(b, A.clip && A.clipKey === keyOf(S) + "|" + P.fps + "|" + P.bounce + "|" + !!P.once ? "Saving…" : "Making…");
  try {
    const a = await freshAssets(), clip = ED.sq && SQ ? await sqClip(a) : a.clip;
    const name = "21-cam-" + (ED.sq && SQ ? "21sq-" : "") + new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "") + "." + clip.ext;
    const file = new File([clip.blob], name, { type: clip.type });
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
  if (rvDest() === "daily") return postDaily();
  const b = $("rvPost"); if (b.disabled) return;
  $("rvErr").textContent = "";
  if (!(await needMe("Sign up to post."))) return;
  const pe = premCheck(); if (pe){ $("rvErr").textContent = pe; return; }
  busy(b, premAt() ? "Scheduling…" : "Posting…");
  const uploaded = [], panel = $("review").querySelector(".rv-panel"), bucket = premBucket(), prem = !!premAt(); let orig = null;
  panel.inert = true;   // nothing changes while it's being posted
  try {
    const a = await freshAssets();
    const more = moreRow(a.n), ci = more.cover_frame || 0;   // the cover is the frame you picked (frame 1 unless you chose)
    const cover = canvas(W, H); cover.getContext("2d").drawImage(a.sheet, (ci % SX) * W, Math.floor(ci / SX) * H, W, H, 0, 0, W, H);
    const [sheetBlob, coverBlob] = await Promise.all([toBlob(a.sheet, "image/jpeg", .85), toBlob(cover, "image/jpeg", .88)]);
    const base = me.id + "/" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const files = [[base + "-sheet.jpg", sheetBlob, "image/jpeg"], [base + "-cover.jpg", coverBlob, "image/jpeg"], [base + "-clip." + a.clip.ext, a.clip.blob, a.clip.type]];
    for (const [path, blob, type] of files){
      const { error } = await sb.storage.from(bucket).upload(path, blob, { contentType: type, cacheControl: "31536000", upsert: false });
      if (error) throw new Error(/size|large/i.test(error.message) ? "That post is too big to upload." : "Upload failed: " + error.message);
      uploaded.push(path);
    }
    const sndCols = await sndUpload(base, prem ? "cam-premiere" : null), premCols = await premRow(base, cover);
    status("Saving the full-size copy…");
    orig = await makeOriginals(a.frames, a.st, base, (i, n) => status("Saving the full-size copy… " + i + " / " + n)).catch(() => null);
    status("");
    const cp = curPresetOf(a.st);
    const { data: made, error } = await sb.from("cam_posts").insert({
      user_id: me.id, kind: "loop", path: files[0][0], poster: files[1][0], clip: files[2][0], width: W, height: H,
      caption: $("rvCapIn").value.trim().slice(0, 220), look: a.st.look, grade: subOf(a.st),
      frames: a.n, fps: a.fps, bounce: a.bounce, timing: a.timing, adjust: adjClean(a.st.adj), preset_id: cp ? cp.id : null,
      layout: ED.layout, mode: ED.mode, interval_ms: ED.mode === "auto" && ED.interval ? ED.interval : null, orig, remix_of: REMIX && !ED.sq ? REMIX.id : null, prompt_id: promptEntryId(), shot_list_id: shotEntryId(), ...sndCols, ...premCols,
      ...(ED.sq && SQ ? { sq_of: SQ.p.id, sq_layout: SQ.layout, sq_pip: SQ.layout === "pip" ? SQ.pip : null } : { allow_sq: ED.allowSq !== false }),
      ...more
    }).select("id").single();
    if (error) throw new Error(error.message);   // the database's own words: "You can post up to 10 times an hour…", "This post can't be remixed."
    if (REMIX) hit("cam_remix", "posted");
    if (ED.sq && SQ){ hit("cam_sq_post", SQ.layout); sqStop(true); }
    if (promptEntryId()){ hit("cam_prompt_join", "entry"); PR.cur = undefined; }
    if (shotEntryId()){ hit("cam_shotlist_post", String(ED.shot.id)); SHL.list = null; ED.shot = null; }
    if (made){ await tagAfterPost(made.id); await tagsAfterPost(made.id); }
    REMIX = null;
    hit("cam_post", a.st.look);
    if (ED.mode === "stopmotion") hit("cam_stopmotion", String(a.n));
    if (ED.mode === "auto" && ED.interval >= 1000) hit("cam_timelapse", String(ED.interval));
    if (ED.layout !== "single") hit("cam_layout", ED.layout);
    const dest = rvDest(); let both = dest === "both";
    if (both) await dailyFromAssets(a).catch(e => { both = false; toast("Posted, but couldn't add it to your Dailies. " + (e.message || "")); });
    busy(b); closeReview(); DAILY.cam = false; if (prem) premPosted(); else if (both) toast("Posted and added to your Dailies"); else if (dest !== "both") toast("Posted");
    if (a.n >= 7 && typeof streakAfterPost === "function") streakAfterPost();
    go("feed");
  } catch (e){
    status(""); panel.inert = false;
    if (uploaded.length) sb.storage.from(bucket).remove(uploaded);
    sndDrop(); premDrop();
    if (orig) sb.storage.from("cam-originals").remove([...Array(orig.pages).keys()].map(k => orig.base + "-orig-" + k + ".jpg"));
    if (e.message !== "stale") $("rvErr").textContent = e.message || "Couldn't post it.";
    busy(b);
  }
}
