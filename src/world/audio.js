// Sound, made on the fly (nothing to download): the fountain, placed in the room so it grows louder
// as you walk up and moves between your ears as you turn; a quiet room tone for each area;
// a page-turn swish for the scrapbook. Nothing plays until the visitor has touched or pressed something.
// It shares the soundtrack's sound graph (src/music.js), so one volume and one on/off cover everything.
export function createAudio(music){
  let ctx = null, master = null, on = (() => { try { return localStorage.getItem("21g-sound") !== "off"; } catch (_){ return true; } })();
  let fountainPanner = null, rooms = {}, ready = false;

  function noiseBuffer(sec, color){
    const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++){
      const w = Math.random() * 2 - 1;
      if (color === "brown"){ last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    // fade the ends together so the loop doesn't click
    const f = Math.floor(ctx.sampleRate * 0.05);
    for (let i = 0; i < f; i++){ const k = i / f; d[i] = d[i] * k + d[n - f + i] * (1 - k); }
    return b;
  }
  function loop(buf){ const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(ctx.currentTime + Math.random() * 0.1, Math.random() * buf.duration); return s; }

  function build(){
    master = ctx.createGain(); master.gain.value = music ? 1 : (on ? 1 : 0); master.connect(music ? music.ambIn : ctx.destination);
    const white = noiseBuffer(4, "white"), brown = noiseBuffer(6, "brown");
    // the fountain: two bands of rushing water plus a babble that rises and falls
    fountainPanner = ctx.createPanner();
    Object.assign(fountainPanner, { panningModel: "HRTF", distanceModel: "inverse", refDistance: 1.6, maxDistance: 60, rolloffFactor: 1.35 });
    setPos(fountainPanner, 0, 0.6, 0);
    const fg = ctx.createGain(); fg.gain.value = 0.55; fg.connect(fountainPanner); fountainPanner.connect(master);
    for (const [f, q, g] of [[520, 0.8, 0.5], [2400, 1.1, 0.28], [6500, 0.9, 0.08]]){
      const s = loop(white), bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = q;
      const gn = ctx.createGain(); gn.gain.value = g;
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.4 + Math.random() * 1.6; lg.gain.value = g * 0.35;
      lfo.connect(lg); lg.connect(gn.gain); lfo.start();
      s.connect(bp); bp.connect(gn); gn.connect(fg);
    }
    // little splashes, scheduled at random
    const splashBus = ctx.createGain(); splashBus.gain.value = 0.35; splashBus.connect(fg);
    const drip = () => {
      if (!ctx) return;
      const t = ctx.currentTime + 0.02, s = ctx.createBufferSource(); s.buffer = white;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 900 + Math.random() * 3000; bp.Q.value = 4;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.3 + Math.random() * 0.4, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05 + Math.random() * 0.06);
      s.connect(bp); bp.connect(g); g.connect(splashBus); s.start(t, Math.random() * 3, 0.15);
      setTimeout(drip, 20 + Math.random() * 90);
    };
    drip();
    // room tones: the gallery's soft air, the foyer's hum, the theater's hush
    const tone = (lp, gain) => {
      const s = loop(brown), f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp;
      const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(master); return { g, gain };
    };
    rooms = { hall: tone(380, 0.05), foyer: tone(260, 0.06), theater: tone(170, 0.075), visit: tone(380, 0.045), collectors: tone(380, 0.045) };
    ready = true;
  }
  function setPos(p, x, y, z){
    if (p.positionX){ p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
  }
  // called on the first touch, click or key: browsers only allow sound after one
  function wake(){
    if (music){ const c = music.wake(); if (c && !ctx){ ctx = c; try { build(); } catch (e){ console.warn(e); } } return; }
    if (ctx){ if (ctx.state === "suspended") ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { ctx = new AC(); build(); } catch (e){ ctx = null; }
  }
  function update(x, y, z, fx, fz, area, filmPlaying){
    if (!ready) return;
    const L = ctx.listener, t = ctx.currentTime;
    if (L.positionX){
      L.positionX.setTargetAtTime(x, t, 0.05); L.positionY.setTargetAtTime(y, t, 0.05); L.positionZ.setTargetAtTime(z, t, 0.05);
      L.forwardX.setTargetAtTime(fx, t, 0.05); L.forwardY.setTargetAtTime(0, t, 0.05); L.forwardZ.setTargetAtTime(fz, t, 0.05);
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(x, y, z); L.setOrientation(fx, 0, fz, 0, 1, 0); }
    for (const [k, r] of Object.entries(rooms)){
      const want = k === area ? r.gain * (filmPlaying && k === "theater" ? 0.25 : 1) : 0;
      r.g.gain.setTargetAtTime(want, t, 0.6);
    }
  }
  function pageTurn(){
    if (!ready || !(music ? music.audible : on)) return;
    const t = ctx.currentTime, n = Math.floor(ctx.sampleRate * 0.45), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 0.7; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.4);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.06); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    s.connect(f); f.connect(g); g.connect(master); s.start(t);
  }
  function set(v){
    if (music){ music.wake(); music.setOn(v); if (v && !music.started) music.start(); return; }
    on = v; try { localStorage.setItem("21g-sound", v ? "on" : "off"); } catch (_){}
    if (master) master.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.1);
  }
  function suspend(){
    if (music) music.stop();
    setTimeout(() => { if (ctx && ctx.state === "running" && !(music && music.playing)) ctx.suspend().catch(() => {}); }, 900);
  }
  function state(){ return { on: music ? music.audible : on, running: !!ctx && ctx.state === "running", ready, fountainGain: fountainPanner ? 1 : 0 }; }
  // how loud the fountain is where you stand (for tests): the panner's own distance curve
  function fountainLevel(x, z){ const d = Math.max(1.6, Math.hypot(x, z)); return 1.6 / (1.6 + 1.35 * (d - 1.6)); }
  return { wake, update, pageTurn, set, get on(){ return music ? music.audible : on; }, suspend, state, fountainLevel, get ctx(){ return ctx; } };
}
