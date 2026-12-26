/* ---------- the gallery soundtrack ----------
   Four songs by Valery Karbia, streamed one at a time from media/gallery/audio (nothing loads until a visitor
   chooses "Enter with sound"). Two players take turns so one song fades into the next. Everything the gallery
   makes (the fountain and the room tones too) goes through one volume here, so the Sound button and slider
   cover it all. The 3D world tells this how loud the music should be where you stand; the jukebox drives it. */
window.G21Music = (function(){
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const TRACKS = [
    { id: "gallery", title: "Gallery", dur: 258.6 },
    { id: "magic", title: "Magic", dur: 255.3 },
    { id: "path", title: "Path", dur: 184.3 },
    { id: "home", title: "Home", dur: 142.0 },
  ];
  const ARTIST = "Valery Karbia", HANDLE = "@valerykarbia", LINK = "https://www.instagram.com/valerykarbia/", ALBUM = "21 Galleries Soundtrack";
  const XF = 4;                      // seconds one song takes to fade into the next
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_){} return null; };
  const ss = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (_){} return null; };
  const M4A = (() => { try { return document.createElement("audio").canPlayType('audio/mp4; codecs="mp4a.40.2"') !== ""; } catch (_){ return false; } })();
  const url = i => BASE + "media/gallery/audio/" + TRACKS[i].id + (M4A ? ".m4a" : ".mp3");

  let on = ls("21g-sound") !== "off";                    // the visitor's choice on this device
  let vol = (() => { const v = parseFloat(ls("21g-vol")); return isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.8; })();
  let quiet = false;                                     // "Enter quietly": no sound this visit, until they turn it on
  const saved = (() => { try { return JSON.parse(ss("21g-jb") || "{}"); } catch (_){ return {}; } })();
  let shuffle = !!saved.s, repeat = saved.r === "one" ? "one" : "all", cur = Number.isInteger(saved.t) ? saved.t : -1;
  let bag = [], hist = [], playing = false, started = false, advancing = false, film = false;
  let ctx = null, master = null, ambIn = null, bus = null, duckG = null, lp = null, pan = null, an = null, decks = null, deck = 0;
  let lvl = 0, abuf = null, hooks = {};
  let wEl = null, wG = null, wSrc = "", wUse = false, wOpen = false, wHeld = false;      // a film on the wall with its own sound (see "wall film")
  const subs = new Set();
  const emit = () => { subs.forEach(f => { try { f(); } catch (_){} }); };
  const keep = () => ss("21g-jb", JSON.stringify({ s: shuffle, r: repeat, t: cur }));
  const audible = () => on && !quiet;

  /* ---------- the sound graph, made on a tap (browsers allow sound only after one) ---------- */
  function wake(){
    if (ctx){ if (ctx.state === "suspended") ctx.resume().catch(() => {}); return ctx; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try { ctx = new AC(); } catch (_){ ctx = null; return null; }
    master = ctx.createGain(); master.gain.value = audible() ? vol : 0; master.connect(ctx.destination);
    ambIn = ctx.createGain(); ambIn.connect(master);                  // the fountain and room tones come in here
    // music: both players -> sum (the jukebox's lights listen here) -> how near the jukebox -> film ducking -> tone -> side -> a soft limiter
    const sum = ctx.createGain();
    an = ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0.5; abuf = new Uint8Array(an.fftSize); sum.connect(an);
    bus = ctx.createGain(); bus.gain.value = 0.35;
    duckG = ctx.createGain();
    lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 6000; lp.Q.value = 0.5;
    pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -3; lim.knee.value = 2; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.25;
    sum.connect(bus); bus.connect(duckG); duckG.connect(lp); lp.connect(pan); pan.connect(lim); lim.connect(master);
    decks = [0, 1].map(() => {
      const el = new Audio(); el.preload = "none"; el.crossOrigin = "anonymous"; el.setAttribute("playsinline", "");
      const g = ctx.createGain(); g.gain.value = 0;
      ctx.createMediaElementSource(el).connect(g); g.connect(sum);
      el.addEventListener("ended", () => { if (decks[deck].el === el && playing) advance(0.3); });
      el.addEventListener("error", () => { if (decks[deck].el === el && playing && el.src) { console.warn("soundtrack: couldn't play", TRACKS[cur] && TRACKS[cur].title); } });
      el.addEventListener("timeupdate", () => { if (decks[deck].el === el) emit(); });
      return { el, g, i: -1 };
    });
    makeWallFilm();
    return ctx;
  }
  // a tap also has to let each player start later on its own (Safari asks for that per player)
  function unlock(){
    if (!decks) return;
    const n = (Math.max(0, cur) + 1) % TRACKS.length;
    for (const d of decks){ if (d.el.src) continue; d.el.src = url(n); d.i = n; const p = d.el.play(); if (p && p.then) p.then(() => { if (!playing || decks[deck] !== d) d.el.pause(); }).catch(() => {}); else d.el.pause(); }
    unlockWallFilm();
  }

  /* ---------- wall film: a film in the 3D gallery that plays its own sound as you walk up to it ----------
     Its player is made here, with the soundtrack's, because the tap that enters the gallery has to let it through: iPhones pause a
     video that turns on its own sound later. They also ignore a video's own volume, so its sound runs through a level here, into the
     same master as everything else: the Sound button and the slider cover it. src/world/player.js says which film, and how loud. */
  const HUSH = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";      // a blink of silence
  function makeWallFilm(){
    try {
      const el = document.createElement("video"); el.playsInline = true; el.setAttribute("playsinline", ""); el.preload = "none"; el.crossOrigin = "anonymous";
      wG = ctx.createGain(); wG.gain.value = 0; ctx.createMediaElementSource(el).connect(wG); wG.connect(master); wEl = el;
      // if a browser still held the sound back, the next tap or key lets it through
      ["touchend", "click", "keydown"].forEach(e => document.addEventListener(e, () => { if (wHeld && wUse && audible()) letThrough(); }, { passive: true, capture: true }));
    } catch (e){ wEl = null; }      // no sound graph for it: the wall plays it silently, like the others
  }
  function unlockWallFilm(){
    if (!wEl || wOpen) return; wOpen = true;
    if (wUse){ hushWallFilm(); return; }
    wEl.muted = false; if (!wSrc) wEl.src = HUSH;
    const p = wEl.play(); if (p && p.then) p.then(() => { if (!wUse){ wEl.pause(); try { wEl.currentTime = 0; } catch (_){} } }).catch(e => { if (e && e.name === "NotAllowedError") wOpen = false; });      // refused: the next tap tries again
  }
  function letThrough(){ wHeld = false; wEl.muted = false; wEl.play().catch(() => {}); }
  function hushWallFilm(){                                                   // called inside the tap that turns the sound on or off
    if (!wEl || !wUse) return;
    if (wHeld){ if (audible()) letThrough(); } else wEl.muted = !audible();
  }
  const wall = {
    get el(){ return wEl; },
    get src(){ return wSrc; },
    get held(){ return wHeld; },                                             // playing, but the browser wouldn't let its sound on
    cue(src){ if (!wEl || wSrc === src) return; wSrc = src; wEl.preload = "auto"; wEl.src = src; try { wEl.load(); } catch (_){} },
    play(){
      if (!wEl) return; wUse = true; wHeld = false; wEl.muted = !audible();
      const p = wEl.play(); if (p && p.catch) p.catch(e => { if (!wUse || !e || e.name !== "NotAllowedError" || wEl.muted) return; wHeld = true; wEl.muted = true; wEl.play().catch(() => {}); });
    },
    level(v, tc){ if (!wG) return; const t = ctx.currentTime; wG.gain.cancelScheduledValues(t); wG.gain.setTargetAtTime(v, t, tc || 0.25); },
    rest(){ if (!wEl) return; wUse = false; wEl.pause(); try { wEl.currentTime = 0; } catch (_){} },
    drop(){ wUse = false; wSrc = ""; },                                      // it didn't load: forget it, so another film can take the player
  };

  // equal-power fades, from wherever the level is now
  function fade(g, to, sec){
    const t = ctx.currentTime, from = g.gain.value;
    g.gain.cancelScheduledValues(t);
    if (sec <= 0.02){ g.gain.setValueAtTime(to, t); return; }
    const n = 64, c = new Float32Array(n);
    for (let k = 0; k < n; k++){ const u = k / (n - 1); c[k] = to > from ? from + (to - from) * Math.sin(u * Math.PI / 2) : to + (from - to) * Math.cos(u * Math.PI / 2); }
    try { g.gain.setValueCurveAtTime(c, t + 0.005, sec); } catch (_){ g.gain.setValueAtTime(from, t); g.gain.linearRampToValueAtTime(to, t + sec); }
  }
  function setMaster(sec){
    if (!master) return;
    const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(audible() ? vol : 0, t, sec || 0.08);
    if (ambIn){ ambIn.gain.cancelScheduledValues(t); ambIn.gain.setTargetAtTime(playing ? 0.72 : 1, t, 0.8); }   // the room goes a little quieter under the music
  }

  /* ---------- the order ---------- */
  const mix = a => { for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // shuffle: every song plays once before any plays again, and never the same one twice in a row
  function refill(){
    bag = mix(TRACKS.map((_, i) => i));
    if (bag.length > 1 && bag[0] === cur){ const j = 1 + Math.floor(Math.random() * (bag.length - 1)); [bag[0], bag[j]] = [bag[j], bag[0]]; }
  }
  function nextIndex(auto){
    if (auto && repeat === "one" && cur >= 0) return cur;
    if (!shuffle) return (cur + 1 + TRACKS.length) % TRACKS.length;
    if (!bag.length) refill();
    return bag.shift();
  }

  /* ---------- playing ---------- */
  function play(i, xf){
    if (!wake() || !decks) return false;
    i = ((i % TRACKS.length) + TRACKS.length) % TRACKS.length;
    if (shuffle) bag = bag.filter(k => k !== i);                     // picked by hand: it counts as played this round
    if (cur >= 0 && cur !== i) hist.push(cur);
    if (hist.length > 20) hist.shift();
    const old = decks[deck], nd = decks[1 - deck];
    const x = xf === undefined ? 1.2 : xf;
    if (playing){ fade(old.g, 0, x); const el = old.el; setTimeout(() => { if (decks[deck].el !== el) el.pause(); }, x * 1000 + 80); }
    else { old.g.gain.cancelScheduledValues(ctx.currentTime); old.g.gain.setValueAtTime(0, ctx.currentTime); old.el.pause(); }
    if (nd.i !== i || !nd.el.src){ nd.el.src = url(i); nd.i = i; } else { try { nd.el.currentTime = 0; } catch (_){} }
    nd.el.preload = "auto";
    nd.g.gain.cancelScheduledValues(ctx.currentTime); nd.g.gain.setValueAtTime(0, ctx.currentTime);
    const p = nd.el.play(); if (p && p.catch) p.catch(e => { if (e && e.name !== "AbortError") console.warn("soundtrack:", e.message); });
    fade(nd.g, 1, x);
    deck = 1 - deck; cur = i; playing = true; started = true; advancing = false;
    keep(); meta(); setMaster(); emit();
    if (hooks.track) hooks.track("track_play", TRACKS[i].title);
    if (hooks.played) hooks.played(i);
    return true;
  }
  function advance(xf){ if (advancing) return; advancing = true; play(nextIndex(true), xf); }
  function pause(){
    if (!playing || !decks) return; playing = false;
    const d = decks[deck]; fade(d.g, 0, 0.35); setTimeout(() => { if (!playing) d.el.pause(); }, 400);
    setMaster(); meta(); emit();
  }
  function resume(xf){
    if (playing) return;
    if (!wake() || !decks) return;
    const d = decks[deck];
    if (cur < 0 || d.i !== cur || !d.el.src) return play(cur < 0 ? 0 : cur, xf === undefined ? 1.2 : xf);
    const p = d.el.play(); if (p && p.catch) p.catch(() => {});
    fade(d.g, 1, xf === undefined ? 0.5 : xf); playing = true; started = true; setMaster(); meta(); emit();
  }
  // a gentle start when someone walks in with sound: the song they had on, or Gallery
  function start(){ if (!wake()) return; if (cur < 0) play(0, 3); else if (!playing) resume(3); unlock(); }
  function stop(){                                         // "Step outside": the music goes with you no further
    if (!decks) return; playing = false; advancing = false;
    for (const d of decks){ fade(d.g, 0, 0.6); const el = d.el; setTimeout(() => { if (!playing) el.pause(); }, 700); }
    setMaster(); meta(); emit();
  }
  function next(){ play(nextIndex(false), 0.8); }
  function prev(){
    const d = decks && decks[deck];
    if (d && d.el.currentTime > 4){ seek(0); if (!playing) resume(); return; }
    let i = hist.length ? hist.pop() : (cur - 1 + TRACKS.length) % TRACKS.length;
    if (shuffle && bag.indexOf(cur) === -1 && cur >= 0) bag.unshift(cur);   // the one we leave comes back next
    const c = cur; play(i, 0.8); if (hist[hist.length - 1] === c) hist.pop();
  }
  function seek(t){ const d = decks && decks[deck]; if (!d || !d.el.src) return; try { d.el.currentTime = Math.max(0, Math.min((d.el.duration || TRACKS[cur].dur) - 0.5, t)); } catch (_){} advancing = false; emit(); }
  function setShuffle(v){ shuffle = !!v; bag = []; if (shuffle){ refill(); bag = bag.filter(k => k !== cur); } keep(); emit(); }
  function shufflePlay(){ shuffle = true; refill(); keep(); play(bag.shift(), 0.8); }
  function setRepeat(r){ repeat = r === "one" ? "one" : "all"; keep(); emit(); }
  function toggle(){ playing ? pause() : resume(); }

  /* ---------- volume, sound on and off ---------- */
  function setOn(v){
    on = !!v; ls("21g-sound", on ? "on" : "off");
    if (on){ quiet = false; unlockWallFilm(); }
    hushWallFilm(); setMaster(0.1); emit();
  }
  function setVolume(v){ vol = Math.min(1, Math.max(0, +v || 0)); ls("21g-vol", vol.toFixed(2)); setMaster(0.05); emit(); }
  function setQuiet(v){ quiet = !!v; hushWallFilm(); setMaster(0.1); emit(); }

  /* ---------- where you stand (from the 3D world) ---------- */
  let spaceNow = { level: 0.35, tone: 6000, side: 0 };
  function space(level, tone, side){
    spaceNow = { level, tone, side };
    if (!bus) return;
    const t = ctx.currentTime;
    bus.gain.setTargetAtTime(level, t, 0.3); lp.frequency.setTargetAtTime(tone, t, 0.3);
    if (pan.pan) pan.pan.setTargetAtTime(Math.max(-0.6, Math.min(0.6, side)), t, 0.2);
  }
  function duck(f){
    if (f === film || !duckG) { film = f; return; } film = f;
    const t = ctx.currentTime; duckG.gain.cancelScheduledValues(t); duckG.gain.setTargetAtTime(f ? 0 : 1, t, f ? 0.35 : 0.9);
  }
  // how loud the music is right now, smoothed, 0..1 (the jukebox's tubes follow it)
  function level(dt){
    if (!an || !playing){ lvl += (0 - lvl) * Math.min(1, (dt || 0.016) * 3); return lvl; }
    an.getByteTimeDomainData(abuf); let s = 0;
    for (let i = 0; i < abuf.length; i++){ const v = (abuf[i] - 128) / 128; s += v * v; }
    const rms = Math.min(1, Math.sqrt(s / abuf.length) * 3.2);
    lvl += (rms - lvl) * Math.min(1, (dt || 0.016) * (rms > lvl ? 9 : 3));
    return lvl;
  }

  /* ---------- the phone's lock screen and headphone buttons ---------- */
  function meta(){
    const ms = navigator.mediaSession; if (!ms || cur < 0) return;
    try {
      if (window.MediaMetadata) ms.metadata = new MediaMetadata({ title: TRACKS[cur].title, artist: ARTIST, album: ALBUM,
        artwork: [256, 512, 1024].map(n => ({ src: new URL(BASE + "media/gallery/cover_" + n + ".jpg", location.href).href, sizes: n + "x" + n, type: "image/jpeg" })) });
      ms.playbackState = playing ? "playing" : "paused";
    } catch (_){}
  }
  (function handlers(){
    const ms = navigator.mediaSession; if (!ms) return;
    const h = { play: () => resume(), pause: () => pause(), nexttrack: () => next(), previoustrack: () => prev() };
    for (const [k, f] of Object.entries(h)){ try { ms.setActionHandler(k, () => { if (started) f(); }); } catch (_){} }
  })();

  // the next song starts fading in a few seconds before this one ends (a timer, so it keeps going in a background tab)
  setInterval(() => {
    if (!playing || !decks || advancing) return;
    const el = decks[deck].el, d = el.duration;
    if (d && isFinite(d) && d - el.currentTime <= XF && el.currentTime > 1) advance(XF);
    // the next song in order starts downloading half a minute ahead
    if (d && isFinite(d) && d - el.currentTime < 30 && !shuffle && repeat === "all"){
      const o = decks[1 - deck], n = (cur + 1) % TRACKS.length;
      if (o.i !== n){ o.el.preload = "auto"; o.el.src = url(n); o.i = n; try { o.el.load(); } catch (_){} }
    }
  }, 200);

  // for tests: the loudest sample leaving the gallery just now (1.0 = full scale)
  let pa = null, pbuf = null;
  function peak(){
    if (!master) return 0;
    if (!pa){ pa = ctx.createAnalyser(); pa.fftSize = 2048; master.connect(pa); pbuf = new Float32Array(pa.fftSize); }
    pa.getFloatTimeDomainData(pbuf); let m = 0; for (let i = 0; i < pbuf.length; i++){ const v = Math.abs(pbuf[i]); if (v > m) m = v; } return m;
  }
  function state(){
    const d = decks && decks[deck];
    return { started, playing, track: cur, title: cur >= 0 ? TRACKS[cur].title : "", t: d ? d.el.currentTime : 0, dur: d && isFinite(d.el.duration) ? d.el.duration : (cur >= 0 ? TRACKS[cur].dur : 0),
      shuffle, repeat, vol, on, quiet, audible: audible(), film, bag: bag.slice(), format: M4A ? "m4a" : "mp3",
      gains: decks ? decks.map(k => +k.g.gain.value.toFixed(3)) : [0, 0], srcs: decks ? decks.map(k => k.el.src.split("/").pop()) : [],
      master: master ? +master.gain.value.toFixed(3) : 0, amb: ambIn ? +ambIn.gain.value.toFixed(3) : 1,
      bus: bus ? +bus.gain.value.toFixed(3) : 0, duck: duckG ? +duckG.gain.value.toFixed(3) : 1, space: spaceNow, ctx: ctx ? ctx.state : "none",
      wall: { src: wSrc.split("/").pop(), on: wUse, level: wG ? +wG.gain.value.toFixed(3) : 0, muted: wEl ? wEl.muted : true, held: wHeld, paused: wEl ? wEl.paused : true, t: wEl ? wEl.currentTime : 0 } };
  }
  return {
    TRACKS, ARTIST, HANDLE, LINK, ALBUM, XF,
    wake, start, stop, play, pause, resume, toggle, next, prev, seek, setShuffle, shufflePlay, setRepeat,
    setOn, setVolume, setQuiet, space, duck, level, state, peak, wall,
    on(f){ subs.add(f); return () => subs.delete(f); },
    hooks(h){ Object.assign(hooks, h); },
    get ctx(){ return ctx; }, get ambIn(){ return ambIn; }, get audible(){ return audible(); }, get playing(){ return playing; },
    get track(){ return cur; }, get started(){ return started; },
  };
})();
