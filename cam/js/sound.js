/* 21 Cam: sound.js (plain script; files share one global scope, loaded in order by index.html)
   Sound: the microphone records while you shoot (up to 6 seconds). On the review screen you can listen, remove it,
   trim where it starts and how long it plays, and set the volume. It loops in time with the photos: every time the
   loop starts again, the sound starts again. Feeds start muted; the speaker button turns sound on for every post.
   Saved videos carry the sound too. Files go to the cam-sound bucket (public, 300 KB, audio only) at <your id>/… */
"use strict";

const SND_MAX = 6000, SND_MEDIA = MEDIA.replace(/\/cam\/$/, "/cam-sound/");
const SND = { mic: false, stream: null, rec: null, chunks: [], t0: 0, timer: 0, take: null, start: 0, len: 0, vol: 1, which: "mine", ver: 0, listen: false, up: null };
let sndAC = null;
function sndCtx(){
  if (!sndAC){ const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; sndAC = new C(); }
  if (sndAC.state === "suspended") sndAC.resume().catch(() => {});
  return sndAC;
}
function sndMime(){
  if (!window.MediaRecorder) return "";
  return ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (_){ return false; } }) || "";
}
const sndExt = type => /mp4|aac|m4a/.test(type) ? "m4a" : /ogg/.test(type) ? "ogg" : "webm";

/* ---------- the microphone switch in the camera ---------- */
async function sndMicOn(on){
  SND.want = on;
  if (!on){ SND.mic = false; if (SND.stream){ SND.stream.getTracks().forEach(t => t.stop()); SND.stream = null; } sndMicUI(); return; }
  if (!sndMime() || !navigator.mediaDevices){ toast("This browser can't record sound."); return; }
  try { SND.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }); }
  catch (_){ toast("Couldn't use the microphone. Check that 21 Cam is allowed to use it."); return; }
  sndCtx(); SND.mic = true; sndMicUI(); announce("Sound on. Up to 6 seconds is recorded while you shoot.");
}
// only for a plain 21-photo run: not with stop-motion, passing the camera, or a shot list (those pause partway)
function sndMicOK(){ return !AVCAM && SH.mode === "auto" && !SH.pass && !(typeof shotActive === "function" && shotActive()); }
function sndMicUI(){
  const b = $("camMic"); if (!b) return;
  b.hidden = !sndMicOK(); if (b.hidden && SND.mic) sndMicOn(false);
  b.setAttribute("aria-pressed", String(SND.mic)); 
  b.setAttribute("aria-label", SND.mic ? "Sound on: the microphone records while you shoot" : "Sound off: turn on the microphone");
  b.title = SND.mic ? "Sound on" : "Sound off";
}
/* while shooting: start with the first photo, stop with the last (or at 6 seconds) */
function sndStart(){
  sndCancel(); SND.take = null; SND.which = "mine"; SND.ver++;
  if (!SND.mic || !SND.stream || !sndMicOK()) return;
  const mime = sndMime(); if (!mime) return;
  let rec; try { rec = new MediaRecorder(SND.stream, { mimeType: mime, audioBitsPerSecond: 64000 }); } catch (_){ return; }
  SND.chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) SND.chunks.push(e.data); };
  SND.rec = rec; SND.t0 = performance.now(); rec.start();
  SND.timer = setTimeout(() => { if (SND.rec === rec && rec.state === "recording") rec.stop(); }, SND_MAX);
}
function sndCancel(){ clearTimeout(SND.timer); if (SND.rec && SND.rec.state === "recording"){ SND.rec.ondataavailable = null; try { SND.rec.stop(); } catch (_){} } SND.rec = null; SND.chunks = []; }
async function sndStop(){
  const rec = SND.rec; clearTimeout(SND.timer); SND.rec = null;
  if (!rec) return;
  if (rec.state === "recording") await new Promise(r => { rec.onstop = r; rec.stop(); });
  else if (!SND.chunks.length) await new Promise(r => setTimeout(r, 120));
  const type = (rec.mimeType || sndMime()).split(";")[0], blob = new Blob(SND.chunks, { type }); SND.chunks = [];
  if (blob.size < 200) return;
  if (blob.size > 300 * 1024){ toast("The sound was too big to keep."); return; }
  try {
    const ac = sndCtx(); const buf = await ac.decodeAudioData(await blob.arrayBuffer());
    const ms = Math.min(SND_MAX, Math.round(buf.duration * 1000));
    if (ms < 200) return;
    SND.take = { blob, type, ext: sndExt(type), ms, buf }; SND.start = 0; SND.len = ms; SND.vol = 1; SND.ver++;
  } catch (_){ toast("Couldn't keep the sound."); }
}
/* a 21²: the original's sound, so you can choose it */
function sndSqLoad(){
  if (!(ED.sq && SQ && SQ.p) || SQ.sound !== undefined) return;
  const s = sndOfPost(SQ.p); SQ.sound = null; if (!s) return;
  sndBuf(s.path).then(buf => { if (!buf || !SQ) return; SQ.sound = { buf, start: s.start, len: s.len, vol: s.vol }; sndReviewUI(); });
}
function sndDiscard(){ sndCancel(); SND.take = null; SND.which = "mine"; SND.listen = false; SND.ver++; spStop(); }

/* ---------- one sound plays at a time, restarted at the top of each loop ---------- */
const SP = { cur: null, raf: 0 };
function spPlay(o){ spStop(); SP.cur = Object.assign({ cycle: -1, src: null, gain: null }, o); spTick(); }
function spStop(){ cancelAnimationFrame(SP.raf); SP.raf = 0; const c = SP.cur; SP.cur = null; if (c && c.src) try { c.src.stop(); } catch (_){} }
function spRestart(){ if (SP.cur) SP.cur.cycle = -1; }
function spTick(){
  const c = SP.cur; if (!c) return;
  SP.raf = requestAnimationFrame(spTick);
  if (c.alive && !c.alive()){ spStop(); return; }
  if (c.paused && c.paused()){ if (c.src) try { c.src.stop(); } catch (_){} c.src = null; c.cycle = -1; return; }
  const ac = sndCtx(); if (!ac) return;
  const now = performance.now(), loop = Math.max(100, c.loopMs()), t = now - c.t0(), cyc = Math.floor(t / loop);
  if (cyc === c.cycle){ if (c.gain) c.gain.gain.value = c.vol(); return; }
  c.cycle = cyc;
  if (c.src) try { c.src.stop(); } catch (_){}
  c.src = null;
  if (c.ended && c.ended()) return;
  const into = (t - cyc * loop) / 1000, dur = Math.min(c.len(), loop) / 1000 - into;
  if (dur < .05) return;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = c.buf; g.gain.value = c.vol(); s.connect(g); g.connect(ac.destination);
  s.start(0, c.start() / 1000 + into, dur); c.src = s; c.gain = g;
}

/* ---------- review: listen, remove, trim, volume (and for a 21², whose sound) ---------- */
function sndLoopMs(){ if (!rv.frames) return 1000; const s = seqOf(rv.frames.length, P.bounce, rv.timing); return (s.length + (P.once ? Math.max(1, Math.round(P.fps)) : 0)) * 1000 / P.fps; }
function sndCur(){   // what plays: your recording, or for a 21² the original's sound if you chose it
  if (ED.sq && SQ && SND.which === "theirs" && SQ.sound) return SQ.sound;
  return SND.take ? { buf: SND.take.buf, start: SND.start, len: SND.len, vol: SND.vol } : null;
}
function sndListen(on){
  SND.listen = on;
  const cur = sndCur();
  if (on && cur) spPlay({ buf: cur.buf, start: () => (sndCur() || cur).start, len: () => (sndCur() || cur).len, vol: () => (sndCur() || cur).vol,
    t0: () => rv.start, loopMs: sndLoopMs, alive: () => !$("review").hidden && SND.listen && !!sndCur() });
  else spStop();
  sndReviewUI();
}
function sndChanged(){ SND.ver++; spRestart(); if (typeof scheduleBake === "function") scheduleBake(); }
function sndKey(){ const c = sndCur(); return c ? [SND.ver, SND.which, c.start, c.len, c.vol].join(",") : ""; }
function sndReviewUI(){
  const box = $("rvSound"); if (!box) return;
  const sqT = ED.sq && SQ && SQ.sound, has = !!SND.take || !!sqT;
  box.hidden = !has || $("review").hidden; if (box.hidden){ box.replaceChildren(); return; }
  const focus = document.activeElement && box.contains(document.activeElement) ? document.activeElement.id : "";
  box.replaceChildren();
  const h = el("h3", "", "Sound"); h.id = "rvSoundH"; box.appendChild(h);
  if (sqT){
    const seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-labelledby", "rvSoundH");
    [["mine", SND.take ? "Yours" : "None"], ["theirs", "@" + (SQ.p && SQ.p.cam_profiles ? SQ.p.cam_profiles.username : "theirs") + "'s"]].forEach(([v, t]) => {
      const b = btn("", t, () => { SND.which = v; sndChanged(); sndReviewUI(); announce(v === "mine" ? "Your sound" : "The original's sound"); }, v === "mine" ? (SND.take ? "Use your sound" : "No sound") : "Use the original's sound");
      b.id = "rvSnd-" + v; b.setAttribute("aria-pressed", String(SND.which === v)); seg.appendChild(b);
    });
    box.appendChild(seg);
  }
  const row = el("div", "snd-row");
  const lb = btn("btn fbtn" + (SND.listen ? " solid" : ""), SND.listen ? "Stop" : "Listen", () => sndListen(!SND.listen), SND.listen ? "Stop the sound" : "Listen: play the sound with your loop");
  lb.id = "rvSndListen"; lb.setAttribute("aria-pressed", String(SND.listen)); row.appendChild(lb);
  if (SND.take) row.appendChild(btn("btn fbtn", "Remove", () => confirmSheet("Remove the sound?", "Your post will be silent. You can't get this recording back.", "Remove", () => {
    SND.take = null; SND.listen = false; spStop(); sndChanged(); sndReviewUI(); announce("Sound removed"); toast("Sound removed"); }), "Remove the sound"));
  box.appendChild(row);
  if (SND.take && (!sqT || SND.which === "mine")){
    const ms = SND.take.ms;
    const slider = (id, label, min, max, val, say, set) => {
      const f = el("div", "snd-f"), l = el("label", "opt-h", label), r = el("input"), out = el("span", "opt-v");
      l.htmlFor = id; r.type = "range"; r.id = id; r.min = min; r.max = max; r.step = id === "rvSndVol" ? 5 : 100; r.value = val;
      const sync = () => { const t = say(+r.value); out.textContent = t; r.setAttribute("aria-valuetext", t); };
      r.addEventListener("input", () => { set(+r.value); sync(); spRestart(); });
      r.addEventListener("change", () => { sndChanged(); sndReviewUI(); const n = $(id); if (n) n.focus(); });
      sync(); f.append(l, r, out); return f;
    };
    const s = v => (v / 1000).toFixed(1) + " s";
    box.append(slider("rvSndStart", "Starts at", 0, Math.max(0, ms - 200), SND.start, s, v => { SND.start = v; SND.len = Math.min(SND.len, ms - v); }),
      slider("rvSndLen", "Plays for", 200, Math.max(200, ms - SND.start), SND.len, s, v => { SND.len = v; }),
      slider("rvSndVol", "Volume", 0, 100, Math.round(SND.vol * 100), v => v + "%", v => { SND.vol = v / 100; }));
  }
  if (focus){ const f = $(focus); if (f) f.focus({ preventScroll: true }); }
}

/* ---------- posting: upload the sound and return the columns ---------- */
async function sndUpload(base, bucket){
  SND.up = null;
  const cur = sndCur(); if (!me) return {};
  if (ED.sq && SQ && SND.which === "theirs" && SQ.sound) return { sq_sound: "theirs" };
  if (!SND.take || !cur) return {};
  const path = base + "-sound." + SND.take.ext, b = bucket || "cam-sound";
  const { error } = await sb.storage.from(b).upload(path, SND.take.blob, { contentType: SND.take.type, cacheControl: "31536000", upsert: false });
  if (error) throw new Error(/size|large/i.test(error.message) ? "The sound is too big to upload." : "Sound upload failed: " + error.message);
  SND.up = [b, path];
  hit("cam_sound_on", "post");
  return { sound: path, sound_ms: Math.max(200, Math.min(SND_MAX, Math.round(cur.len))), sound_start_ms: Math.min(5800, Math.round(cur.start)), sound_vol: Math.round(cur.vol * 100) / 100 };
}
function sndDrop(){ if (SND.up){ sb.storage.from(SND.up[0]).remove([SND.up[1]]); SND.up = null; } }

/* ---------- saved videos: the sound goes into the MP4/WebM ---------- */
/* total: how long the video is (ms); loop: one pass of the loop (ms). Returns a track plus go(t0) / done(). */
function sndForClip(total, loop){
  const cur = sndCur(); if (!cur) return null;
  const ac = sndCtx(); if (!ac || !ac.createMediaStreamDestination) return null;
  const dest = ac.createMediaStreamDestination(), track = dest.stream.getAudioTracks()[0]; if (!track) return null;
  const srcs = [];
  return { track,
    go(t0){
      const base = ac.currentTime + Math.max(0, (t0 - performance.now()) / 1000);
      for (let k = 0; k * loop < total; k++){
        const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = cur.buf; g.gain.value = cur.vol; s.connect(g); g.connect(dest);
        s.start(base + k * loop / 1000, cur.start / 1000, Math.min(cur.len, loop, total - k * loop) / 1000); srcs.push(s);
      }
    },
    done(){ srcs.forEach(s => { try { s.stop(); } catch (_){} }); track.stop(); } };
}

/* ---------- feeds: muted until you turn sound on; the post most in view plays ---------- */
const FSND = { on: false, cards: new Set(), bufs: new Map(), best: null };
try { FSND.on = sessionStorage.getItem("cam-sound") === "1"; } catch (_){}
function sndBuf(path){
  if (!FSND.bufs.has(path)) FSND.bufs.set(path, fetch(SND_MEDIA + path).then(r => { if (!r.ok) throw new Error("gone"); return r.arrayBuffer(); })
    .then(a => sndCtx().decodeAudioData(a)).catch(() => { FSND.bufs.delete(path); return null; }));
  return FSND.bufs.get(path);
}
/* the sound of a post: its own, or for a 21² that chose it, the original's */
function sndOfPost(p){
  const o = p.sq_sound === "theirs" && p.sq && !Array.isArray(p.sq) ? p.sq : Array.isArray(p.sq) && p.sq_sound === "theirs" ? p.sq[0] : null;
  const s = o && o.sound ? o : p;
  return s.sound ? { path: s.sound, start: s.sound_start_ms || 0, len: s.sound_ms || SND_MAX, vol: s.sound_vol == null ? 1 : +s.sound_vol } : null;
}
const sndIO = "IntersectionObserver" in window ? new IntersectionObserver(es => {
  es.forEach(e => { const c = e.target._snd; if (c) c.ratio = e.isIntersecting ? e.intersectionRatio : 0; });
  sndPick();
}, { threshold: [0, .25, .5, .6, .75, 1] }) : null;
function sndCard(p, L, media){
  const s = sndOfPost(p); if (!s || !L) return;
  const c = { p, L, s, media, ratio: 0 }; media._snd = c; FSND.cards.add(c);
  const b = btn("snd-btn", "", () => sndFeedToggle(c)); b.type = "button"; media.appendChild(b); c.b = b;
  sndBtnSync(c);
  if (sndIO) sndIO.observe(media);
}
function sndBtnSync(c){
  c.b.replaceChildren(icon(FSND.on ? '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>' : '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 10 4 4M20 10l-4 4"/>'));
  c.b.setAttribute("aria-pressed", String(FSND.on));
  c.b.setAttribute("aria-label", FSND.on ? "Sound on. Turn sound off" : "This post has sound. Turn sound on");
}
function sndFeedToggle(c){
  FSND.on = !FSND.on; try { sessionStorage.setItem("cam-sound", FSND.on ? "1" : "0"); } catch (_){}
  if (FSND.on){ sndCtx(); hit("cam_sound_on", "feed"); if (c) c.ratio = Math.max(c.ratio, .99); }
  FSND.cards.forEach(x => { if (document.contains(x.media)) sndBtnSync(x); else FSND.cards.delete(x); });
  announce(FSND.on ? "Sound on" : "Sound off");
  FSND.best = null; sndPick();
}
function sndPick(){
  let best = null;
  FSND.cards.forEach(c => { if (!document.contains(c.media)){ FSND.cards.delete(c); if (sndIO) sndIO.unobserve(c.media); return; } if (c.ratio >= .6 && (!best || c.ratio > best.ratio)) best = c; });
  if (!FSND.on || !best){ if (FSND.best){ FSND.best = null; spStop(); } return; }
  if (best === FSND.best && SP.cur) return;
  FSND.best = best; const c = best;
  sndBuf(c.s.path).then(buf => {
    if (!buf || FSND.best !== c || !FSND.on) return;
    spPlay({ buf, start: () => c.s.start, len: () => c.s.len, vol: () => c.s.vol, t0: () => c.L.start,
      loopMs: () => c.L.seq.length * 1000 / c.L.fps, ended: () => !!c.L.ended, paused: () => !live.has(c.L), alive: () => FSND.on && FSND.best === c && document.contains(c.media) });
  });
}
document.addEventListener("visibilitychange", () => { if (document.hidden){ spStop(); FSND.best = null; } else sndPick(); });
window.addEventListener("hashchange", () => { FSND.best = null; spStop(); if (!SND.listen) return; });

/* ---------- set-up: the camera's Sound switch and the review's Sound section ---------- */
(function sndSetup(){
  const top = document.querySelector("#cam .s-top .right");
  if (top){
    const b = btn("icon-btn cam-mic", "", () => sndMicOn(!SND.mic)); b.id = "camMic";
    b.appendChild(icon('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5v3"/>'));
    top.insertBefore(b, top.firstChild);
    new MutationObserver(() => { if (!$("cam").hidden){ if (SND.want && !SND.mic && sndMicOK()) sndMicOn(true); else sndMicUI(); } else if (SND.mic){ sndMicOn(false); SND.want = true; } }).observe($("cam"), { attributes: true, attributeFilter: ["hidden"] });
    document.addEventListener("click", e => { if (e.target && e.target.closest && e.target.closest("#camOpts")) setTimeout(sndMicUI, 0); });
    sndMicUI();
  }
  const panel = document.querySelector("#review .rv-panel"), cap = $("rvCapH");
  if (panel && cap){
    const box = el("div", "rv-sound"); box.id = "rvSound"; box.hidden = true;
    const row = panel.querySelector(".rv-row"); panel.insertBefore(box, row ? row.nextSibling : cap);
    new MutationObserver(() => {
      if ($("review").hidden){ SND.listen = false; spStop(); if ($("cam").hidden) sndDiscard(); }
      else { SND.listen = false; sndReviewUI(); sndSqLoad(); }
    }).observe($("review"), { attributes: true, attributeFilter: ["hidden"] });
  }
})();
