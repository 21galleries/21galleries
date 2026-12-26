// You: walking, looking, clicking, the wall text that types itself beside each piece,
// and the films that play on their wall while you stand at them: silently, or with their own sound (wallSound).
import * as THREE from "three";
import { layoutText, drawText, PLW, PLH } from "./art.js";
import { createLegs } from "./legs.js";

const FOV_NAMES = ["Normal", "Wide", "Ultra wide"];
const FOV_ACROSS = [0.85, 1.05, 1.25];          // radians across a portrait screen
const FOV_TALL = [1.08, 1.24, 1.42];            // radians top to bottom on a landscape screen
const CLIP = 12;                                // seconds of a film that loop on its wall
const HEAR = 6.6, NEAR = 3.4, KEEP = 0.8;       // a film with its own sound (metres): it starts here, is at full volume here, and lets go this much further out
const CUE = 14;                                 // and it starts downloading here, so it can begin the moment you arrive

export function createPlayer(W){
  const { L, env, nav, camera, rig, REDUCED, pieces } = W;
  const cam = W.cam, canvas = env.canvas;
  const COARSE = matchMedia("(pointer: coarse)").matches;
  const EYE = L.eye;
  let eye = EYE, bob = 0, simT = 0, vel = { f: 0, s: 0 }, route = null, G = null, moved = false, filmed = false;
  const keys = Object.create(null), joy = { x: 0, y: 0, id: null };
  let fovMode = (() => { try { const s = localStorage.getItem("21g-fov"); if (s !== null && +s >= 0 && +s <= 2) return +s; } catch (_){} return COARSE ? 1 : 0; })();
  function fovFor(a){
    if (a >= 1) return FOV_TALL[fovMode];
    return Math.min(2.15, Math.max(FOV_TALL[fovMode], 2 * Math.atan(Math.tan(FOV_ACROSS[fovMode] / 2) / a)));
  }
  function setFov(m){ fovMode = (m + 3) % 3; try { localStorage.setItem("21g-fov", String(fovMode)); } catch (_){} env.onFov && env.onFov(FOV_NAMES[fovMode]); }
  const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  const seated = () => W.theater.locked() || (W.scrapbook && W.scrapbook.seated);
  const floorEye = (x, z) => nav.floorY(x, z) + EYE;

  /* ---------- moving ---------- */
  function moveBy(dx, dz){
    if (!nav.blocked(cam.x + dx, cam.z)) cam.x += dx;
    if (!nav.blocked(cam.x, cam.z + dz)) cam.z += dz;
  }
  // walk along a route (worked out around the fountain, benches and seats) and turn to face `yaw` at the end
  function routeTo(x, z, yaw, done){
    G = null;
    if (REDUCED){ cam.x = x; cam.z = z; if (yaw !== undefined) cam.yaw = yaw; cam.pitch = 0; eye = floorEye(x, z); route = null; done && done(); return; }
    const pts = nav.route(cam.x, cam.z, x, z);
    if (!pts){ route = null; return; }
    route = { pts, yaw, stuck: 0, done };
  }
  // a scripted move: sitting down, standing up. poses: [{x, z, yaw?, pitch?, eye?}]
  function glide(poses, done, opt){
    route = null;
    if (opt && opt.shift && !REDUCED){   // a small move while seated: straight there, head and eyes together
      const l = poses[poses.length - 1];
      G = { shift: true, t: 0, dur: opt.dur || 0.6, x0: cam.x, z0: cam.z, yaw0: cam.yaw, pitch0: cam.pitch, eye0: eye, last: l, done };
      return;
    }
    const last = poses[poses.length - 1];
    if (REDUCED){
      cam.x = last.x; cam.z = last.z; if (last.yaw !== undefined) cam.yaw = last.yaw; cam.pitch = last.pitch || 0;
      eye = last.eye !== undefined ? last.eye : floorEye(last.x, last.z); G = null; done && done(); return;
    }
    const pts = [{ x: cam.x, z: cam.z }].concat(poses), seg = []; let total = 0;
    for (let i = 1; i < pts.length; i++){ const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); seg.push(d); total += d; }
    G = { pts, seg, total, t: 0, dur: Math.max(1.4, Math.min(4.5, 1.0 + total / 1.7)), yaw0: cam.yaw, pitch0: cam.pitch, eye0: eye, last, done };
  }
  function jumpTo(p){ cam.x = p.x; cam.z = p.z; if (p.yaw !== undefined) cam.yaw = p.yaw; cam.pitch = p.pitch || 0; if (p.eye !== undefined) eye = p.eye; }
  function stepGlide(dt){
    if (G.shift){
      G.t += dt; const u0 = Math.min(1, G.t / G.dur), u = u0 * u0 * (3 - 2 * u0), l = G.last;
      cam.x = G.x0 + (l.x - G.x0) * u; cam.z = G.z0 + (l.z - G.z0) * u;
      cam.yaw = G.yaw0 + angDiff(l.yaw, G.yaw0) * u; cam.pitch = G.pitch0 + (l.pitch - G.pitch0) * u; eye = G.eye0 + (l.eye - G.eye0) * u;
      if (u0 >= 1){ const d = G.done; G = null; d && d(); }
      return;
    }
    G.t += dt; const u0 = Math.min(1, G.t / G.dur), u = u0 * u0 * (3 - 2 * u0);
    let s = u * G.total, i = 0; while (i < G.seg.length - 1 && s > G.seg[i]){ s -= G.seg[i]; i++; }
    const a = G.pts[i], b = G.pts[i + 1], k = G.seg[i] ? Math.min(1, s / G.seg[i]) : 1;
    cam.x = a.x + (b.x - a.x) * k; cam.z = a.z + (b.z - a.z) * k;
    const lastYaw = G.last.yaw !== undefined ? G.last.yaw : cam.yaw;
    const head = G.seg[i] > 0.05 ? Math.atan2(b.x - a.x, -(b.z - a.z)) : lastYaw;
    const w = Math.max(0, Math.min(1, (u0 - 0.55) / 0.45));
    const want = w > 0 ? lastYaw : head, dy = angDiff(want, cam.yaw);
    cam.yaw += u0 >= 1 ? dy : Math.sign(dy) * Math.min(Math.abs(dy), (w > 0 ? 2.2 : 2.6) * dt + Math.abs(dy) * w * 0.12);
    cam.pitch += ((G.last.pitch || 0) * w - cam.pitch) * Math.min(1, dt * 4);
    const fe = floorEye(cam.x, cam.z), ge = G.last.eye !== undefined ? fe + (G.last.eye - fe) * Math.max(0, Math.min(1, (u0 - 0.6) / 0.4)) : fe;
    eye += (ge - eye) * Math.min(1, dt * 8);
    bob += ((u0 < 0.9 ? Math.sin(simT * 8.5) * 0.008 : 0) - bob) * Math.min(1, dt * 8);
    if (u0 >= 1){ cam.yaw = lastYaw; cam.pitch = G.last.pitch || 0; if (G.last.eye !== undefined) eye = G.last.eye; const d = G.done; G = null; d && d(); }
  }
  function step(dt){
    simT += dt;
    const dialogOpen = W.busy();
    let f = 0, s = 0, turn = 0;
    if (!dialogOpen && !seated() && !W.xr()){
      if (keys.KeyW || keys.ArrowUp) f += 1;
      if (keys.KeyS || keys.ArrowDown) f -= 1;
      if (keys.KeyD) s += 1;
      if (keys.KeyA) s -= 1;
      if (keys.ArrowRight || keys.KeyE) turn += 1;
      if (keys.ArrowLeft || keys.KeyQ) turn -= 1;
      if (Math.abs(joy.y) > 0.12) f += joy.y;
      if (Math.abs(joy.x) > 0.18) turn += joy.x * 0.9;
    }
    if (f || s || turn){ route = null; if (!moved){ moved = true; env.hint.classList.add("gone"); } }
    if (G) stepGlide(dt);
    else if (route){
      const g = route.pts[0], dx = g[0] - cam.x, dz = g[1] - cam.z, d = Math.hypot(dx, dz), lastLeg = route.pts.length === 1;
      const sp = lastLeg ? Math.min(3.0, 0.7 + d * 2.2) : 3.0, len = Math.min(d, sp * dt), bx = cam.x, bz = cam.z;
      if (d > 0.001) moveBy(dx / d * len, dz / d * len);
      if (d > 0.04 && Math.hypot(cam.x - bx, cam.z - bz) < len * 0.2) route.stuck += dt; else route.stuck = 0;
      const want = (lastLeg && d < 2.5 && route.yaw !== undefined) ? route.yaw : (d > 0.05 ? Math.atan2(dx, -dz) : cam.yaw);
      const dy = angDiff(want, cam.yaw); cam.yaw += Math.sign(dy) * Math.min(Math.abs(dy), 2.6 * dt);
      cam.pitch += (0 - cam.pitch) * Math.min(1, dt * 3);
      bob += ((REDUCED ? 0 : Math.sin(simT * 8.5) * 0.012) - bob) * Math.min(1, dt * 8);
      if (route.stuck > 1.2) route = null;
      else if (!lastLeg){ if (d < 0.3) route.pts.shift(); }
      else if (d < 0.04 && (route.yaw === undefined || Math.abs(angDiff(route.yaw, cam.yaw)) < 0.02)){ const done = route.done; route = null; done && done(); }
    } else if (!seated()){
      cam.yaw += turn * 1.9 * dt;
      const k = Math.min(1, dt * 9), fast = (keys.ShiftLeft || keys.ShiftRight) ? 1.8 : 1;
      vel.f += ((f > 0 ? f * 2.7 * fast : f * 1.7 * fast) - vel.f) * k; vel.s += (s * 2.0 * fast - vel.s) * k;
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      moveBy((sy * vel.f + cy * vel.s) * dt, (-cy * vel.f + sy * vel.s) * dt);
      const sp = Math.hypot(vel.f, vel.s);
      bob += ((sp > 0.3 && !REDUCED ? Math.sin(simT * 8.5) * 0.012 : 0) - bob) * Math.min(1, dt * 8);
    }
    if (!G && !seated()) eye += (floorEye(cam.x, cam.z) - eye) * Math.min(1, dt * 9);
    updateText(dt, dialogOpen);
    wallFilm(dt, dialogOpen);
    updateChip();
    stepLegs(dt);
  }
  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  function apply(){
    if (W.xr()){
      rig.position.set(cam.x, nav.floorY(cam.x, cam.z), cam.z); rig.rotation.set(0, -cam.yaw, 0);
      return;
    }
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    const sway = filmed || REDUCED ? 0 : Math.sin(simT * 1.4) * 0.0025;
    camera.position.set(cam.x, eye + bob + sway, cam.z);
    euler.set(cam.pitch, -cam.yaw, 0); camera.quaternion.setFromEuler(euler);
  }

  /* ---------- your legs, when you look down ---------- */
  // a rigged lower body (legs.js), lit by the room's own light; not in VR, where your real legs are
  const legs = W.legsAsset ? createLegs(W, W.legsAsset.glb, W.legsAsset.tex) : null;
  if (legs){ W.scene.add(legs.root); W.M.envMats.push(legs.mat); W.legs = legs; }
  function stepLegs(dt){
    if (!legs) return;
    // where you sit: a theater recliner (its seat faces the screen, +x) or the middle of a bench
    let seat = null;
    const ts = W.theater.locked() && W.theater.seat;
    if (ts) seat = { x: ts.x - 0.2, y: ts.y + 0.46, z: ts.z, yaw: Math.PI / 2, kind: "theater" };
    else if (W.scrapbook && W.scrapbook.seated && W.scrapbook.lap){ const b = W.scrapbook.lap(); if (b) seat = { x: b.x - Math.sin(b.yaw) * 0.03, y: b.y, z: b.z + Math.cos(b.yaw) * 0.03, yaw: b.yaw, kind: "bench" }; }
    // seated once the walk to the seat is nearly over; standing from the first step of getting up
    const sitGoal = seat && !(G && G.last.standing) && (!G || G.shift || Math.hypot(cam.x - G.last.x, cam.z - G.last.z) < 0.7) ? 1 : 0;
    legs.update(dt, { x: cam.x, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, show: !W.xr(), seat, sitGoal });
    if (legs.root.visible) legs.light(nav.area(cam.x, cam.z), W.theater.light, W.M.U.screen.value, !!legs.mat.envMap);
  }

  /* ---------- the wall text ---------- */
  let act = -1, typed = 0, textAlpha = 0, btnAlpha = 0, lay = null, dirty = false, wait = 0;
  const textTex = new THREE.CanvasTexture(drawText({ runs: [], btns: [], total: 0 }, 0, 0));
  textTex.colorSpace = THREE.SRGBColorSpace; textTex.anisotropy = 8;
  function updateText(dt, dialogOpen){
    let best = -1, bd = 1e9, dAct = 1e9;
    const fx = Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
    if (!W.xr() || true) for (let i = 0; i < pieces.length; i++){
      const p = pieces[i], dx = cam.x - p.f.C.x, dz = cam.z - p.f.C.z;
      const front = dx * p.f.n.x + dz * p.f.n.z, d = Math.hypot(dx, dz);
      if (front < 0.35 || d > (i === act ? 4.0 : 3.4)) continue;
      const score = d - 1.6 * Math.max(0, -(fx * p.f.n.x + fz * p.f.n.z));
      if (i === act) dAct = score;
      if (score < bd){ bd = score; best = i; }
    }
    if (act !== -1 && dAct < bd + 0.5) best = act;
    if (best !== act){
      if (act === -1){
        act = best; env.track("piece", pieces[best].work.title || "", true);
        lay = layoutText(pieces[act]); typed = REDUCED ? lay.total : 0; btnAlpha = REDUCED ? 1 : 0; textAlpha = REDUCED ? 1 : 0.01; dirty = true;
        const p = pieces[act]; p.textMat.map = textTex; p.textMat.needsUpdate = true; p.text.visible = true;
        env.pieceLabel(p.work, p.actions);
      } else {
        textAlpha -= dt / 0.3;
        if (textAlpha <= 0){ textAlpha = 0; const p = pieces[act]; p.text.visible = false; act = -1; lay = null; env.pieceLabel(null); }
      }
    } else if (act !== -1){
      textAlpha = Math.min(1, textAlpha + dt / 0.2);
      if (typed < lay.total){ const b = Math.floor(typed); typed = Math.min(lay.total, typed + dt * 62); if (Math.floor(typed) !== b) dirty = true; }
      else if (btnAlpha < 1 && lay.btns.length){ btnAlpha = Math.min(1, btnAlpha + dt * 4); dirty = true; }
    }
    if (act !== -1) pieces[act].textMat.opacity = textAlpha;
    wait -= dt;
    if (dirty && act !== -1){
      const done = typed >= lay.total && (btnAlpha >= 1 || !lay.btns.length);
      if (wait <= 0 || done){ drawText(lay, typed, btnAlpha); textTex.needsUpdate = true; dirty = false; wait = 0.05; }
    }
  }
  function runAction(a, p){
    if (a.buy) env.openPurchase(p.work);
    else if (a.play) env.openWork(p.work);
    else if (a.href) env.openLink(a.href, a.label);
  }

  /* ---------- a film plays in its frame while you stand at it ---------- */
  let vid = null, vidFor = -1, vidTex = null; const dead = new Set();      // dead: films that wouldn't load this visit
  const wallSnd = env.music && env.music.wall;
  const hasSound = i => !!(pieces[i].work.wallSound && wallSnd && wallSnd.el && !filmed);      // its player is made on the first tap or key
  const show = (p, tex) => { if (p.artMat.map !== tex){ p.artMat.map = tex; p.artMat.needsUpdate = true; } };
  function fill(tex, el, p){                                               // fill the frame without stretching
    const qa = p.wd / p.h, va = el.videoWidth / el.videoHeight;
    tex.repeat.set(va > qa ? qa / va : 1, va > qa ? 1 : va / qa); tex.offset.set((1 - tex.repeat.x) / 2, (1 - tex.repeat.y) / 2);
  }
  function wallFilm(dt, dialogOpen){
    // the nearest film you're facing, within a few steps (the one you can hear holds on a little, so it never flickers at the edge)
    let best = -1, bd = 7.5, soon = -1, sd = CUE;
    if (!REDUCED && W.theater.state === "none" && !W.xr()) for (let i = 0; i < pieces.length; i++){
      const p = pieces[i]; if (!p.film || dead.has(p)) continue;
      const dx = cam.x - p.f.C.x, dz = cam.z - p.f.C.z, front = dx * p.f.n.x + dz * p.f.n.z, d = Math.hypot(dx, dz) - (i === snd ? KEEP : 0);
      if (front <= 0.3) continue;
      if (d < bd){ bd = d; best = i; }
      if (p.work.wallSound && d < sd){ sd = d; soon = i; }
    }
    if (best !== -1 && hasSound(best)){ soundFilm(dt, bd < HEAR ? best : -1, bd, soon, dialogOpen); best = -1; }
    else soundFilm(dt, -1, 0, soon, dialogOpen);
    silentFilm(best, dialogOpen);
  }
  // most films: silent, the first seconds on a loop
  function silentFilm(best, dialogOpen){
    if (best !== vidFor){
      if (vidFor !== -1){ show(pieces[vidFor], pieces[vidFor].poster); try { vid.pause(); vid.removeAttribute("src"); vid.load(); } catch (_){} }
      vidFor = best;
      if (best !== -1){
        if (!vid){
          vid = document.createElement("video"); vid.muted = true; vid.defaultMuted = true; vid.playsInline = true; vid.setAttribute("playsinline", ""); vid.setAttribute("muted", ""); vid.preload = "auto"; vid.crossOrigin = "anonymous";
          vid.addEventListener("ended", () => { try { vid.currentTime = 0; vid.play().catch(() => {}); } catch (_){} });
          vid.addEventListener("error", () => { if (vidFor !== -1 && vid.getAttribute("src")) dead.add(pieces[vidFor]); });
          vidTex = new THREE.VideoTexture(vid); vidTex.colorSpace = THREE.SRGBColorSpace;
        }
        vid.src = pieces[best].work.src; if (!filmed){ const pr = vid.play(); if (pr && pr.catch) pr.catch(() => {}); }
      }
    }
    if (vidFor === -1 || !vid) return;
    if (!filmed){
      if (dialogOpen){ if (!vid.paused) vid.pause(); return; }
      if (vid.paused && vid.readyState >= 2){ const pr = vid.play(); if (pr && pr.catch) pr.catch(() => {}); }
      if (vid.currentTime >= CLIP){ try { vid.currentTime = 0; } catch (_){} }
    }
    const p = pieces[vidFor];
    if (vid.readyState >= 2 && vid.videoWidth && p.artMat.map !== vidTex){ fill(vidTex, vid, p); show(p, vidTex); }
  }
  // a film with its own sound: the whole film, from the start, louder as you come closer. Its player and volume are in
  // src/music.js, so one tap lets it through and the Sound button covers it. The jukebox reads `heard` and steps aside.
  let snd = -1, cued = -1, sndTex = null, sndOut = 0, sndLive = -9, sndAsk = -9, sndLvl = 0, sndT = 0, sndNext = -9, heard = false;
  const lean = navigator.connection && navigator.connection.saveData;      // data saver: nothing downloads until you're there
  const away = i => Math.hypot(cam.x - pieces[i].f.C.x, cam.z - pieces[i].f.C.z);
  function soundFilm(dt, want, d, soon, dialogOpen){
    heard = false;
    const el = wallSnd && wallSnd.el; if (!el) return;
    if (!sndTex){
      sndTex = new THREE.VideoTexture(el); sndTex.colorSpace = THREE.SRGBColorSpace;
      el.addEventListener("ended", () => { if (snd !== -1){ try { el.currentTime = 0; } catch (_){} wallSnd.play(); } });
      el.addEventListener("error", () => { const i = snd !== -1 ? snd : cued; if (i === -1 || wallSnd.src !== pieces[i].work.src) return; dead.add(pieces[i]); cued = -1; wallSnd.drop(); });
    }
    if (snd === -1){
      if (want === -1){                               // on your way: the nearest one gets ready (and keeps its place until another is clearly nearer)
        if (soon !== -1 && soon !== cued && !lean && (cued === -1 || away(soon) < away(cued) - 2)){ cued = soon; wallSnd.cue(pieces[soon].work.src); }
        return;
      }
      cued = want;
      snd = want; sndOut = 0; sndLvl = 0; sndT = 0; sndAsk = -9; sndLive = simT - sndNext < 0.5 ? simT : -9; wallSnd.cue(pieces[snd].work.src); try { if (el.currentTime > 0) el.currentTime = 0; } catch (_){}
    }
    const p = pieces[snd], leaving = want !== snd;
    if (leaving || dialogOpen){                       // you walked off, or opened something: the sound fades, then the film stops
      if (sndLvl > 0){ sndLvl = 0; wallSnd.level(0, 0.16); }
      sndOut += dt; heard = leaving && want !== -1;      // straight on to another one: the soundtrack stays down in between
      if (sndOut > 0.7 || el.paused){
        if (leaving){ wallSnd.rest(); show(p, p.poster); snd = -1; if (want !== -1) sndNext = simT; } else if (!el.paused) el.pause();
      }
      return;
    }
    sndOut = 0;
    if (el.paused && simT - sndAsk > 1){ sndAsk = simT; wallSnd.play(); }
    if (el.readyState >= 2 && el.videoWidth && !el.paused && p.artMat.map !== sndTex){ fill(sndTex, el, p); show(p, sndTex); }
    if (!el.paused && el.readyState >= 3 && !wallSnd.held) sndLive = simT;
    heard = simT - sndLive < 2.5;                     // a short wait for the network doesn't bring the soundtrack back
    sndT -= dt;
    if (sndT <= 0){
      sndT = 0.1; const k = Math.max(0, Math.min(1, (HEAR - d) / (HEAR - NEAR))), v = 0.12 + 0.88 * k * k * (3 - 2 * k);
      if (Math.abs(v - sndLvl) > 0.004){ sndLvl = v; wallSnd.level(v, 0.3); }
    }
  }
  function dropSound(){                               // at once, when the room closes
    if (snd === -1) return; const p = pieces[snd]; snd = -1; heard = false; show(p, p.poster); wallSnd.level(0, 0.1);
    setTimeout(() => { if (snd === -1) wallSnd.rest(); }, 400);
  }
  // another tab or a locked phone: the film stops and the soundtrack comes back; it picks up again when you return
  document.addEventListener("visibilitychange", () => { if (document.hidden && snd !== -1){ sndLvl = 0; wallSnd.level(0, 0.1); wallSnd.el.pause(); heard = false; env.music.duck(false); } });

  /* ---------- the Read / The piece chip, when the other half is off screen ---------- */
  let chipKey = "";
  const v3 = new THREE.Vector3();
  const ndcX = pt => { v3.copy(pt).applyMatrix4(camera.matrixWorldInverse); if (v3.z > -0.05) return v3.x >= 0 ? 9 : -9; v3.applyMatrix4(camera.projectionMatrix); return v3.x; };
  function updateChip(){
    let key = "";
    if (act !== -1 && !route && !G && lay && textAlpha > 0.5 && !W.busy() && !seated() && !W.xr()){
      const p = pieces[act];
      const a = ndcX(p.f.at(p.uc, p.y, 0)), t = ndcX(p.f.at(p.uc + p.pl0 + PLW / 2, p.y + p.plTop - 0.5, 0));
      if (Math.abs(t) > 0.8 && Math.abs(a) < 0.8) key = (t > 0 ? "right" : "left") + ":text";
      else if (Math.abs(a) > 1.05 && Math.abs(t) < 0.8) key = (a > 0 ? "right" : "left") + ":piece";
    }
    if (key === chipKey) return;
    chipKey = key; env.chip.hidden = !key; if (!key) return;
    const [side, to] = key.split(":"), label = to === "text" ? "Read" : "The piece";
    env.chip.className = "g3d-chip " + side; env.chip.dataset.to = to;
    env.chip.textContent = side === "right" ? label + " ›" : "‹ " + label;
  }
  env.chip.addEventListener("click", () => { if (act === -1) return; if (env.chip.dataset.to === "text") readText(act); else walkTo(act); });

  /* ---------- walking up to a piece ---------- */
  function standAt(p, u, dist){
    const t = p.f.at(u, 0, dist);
    // keep inside the room the piece hangs in
    let x = t.x, z = t.z; const n = p.f.n;
    for (let k = 0; k < 20 && nav.blocked(x, z); k++){ x -= n.x * 0.15; z -= n.z * 0.15; if (nav.blocked(x, z)){ x += n.x * 0.3; z += n.z * 0.3; } }
    routeTo(x, z, p.f.look);
  }
  function walkTo(i){
    const p = pieces[i]; if (!p) return;
    const th = Math.tan(W.fovRad / 2), a = W.asp;
    if (a < 1) standAt(p, p.uc, Math.min(3.3, Math.max(2.6, (p.ow / 2 + 0.15) / (th * a))));
    else {
      const fit = (p.ow + 0.28 + PLW) / 2 + 0.25, read = canvas.clientHeight / (2 * th * 173);
      standAt(p, p.uc + (p.ow + 0.28 + PLW) / 2 - p.ow / 2, Math.min(3.2, Math.max(fit / (th * a), Math.min(2.9, Math.max(1.9, read)))));
    }
  }
  function readText(i){
    const p = pieces[i]; if (!p) return;
    standAt(p, p.uc + p.pl0 + PLW / 2, Math.min(3.2, Math.max(1.6, (PLW / 2 + 0.12) / (Math.tan(W.fovRad / 2) * W.asp))));
  }

  /* ---------- pointing at things ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let targets = null;
  function rayTargets(){
    if (targets) return targets;
    targets = [];
    W.scene.traverse(o => { if (o.isMesh && o.visible && !o.userData.noPick && !(o.material && (o.material.transparent && !o.userData.piece && !o.userData.text && !o.userData.album)) ) targets.push(o); });
    return targets;
  }
  W.resetTargets = () => { targets = null; };
  function hitAt(cx, cy){
    const rc = canvas.getBoundingClientRect();
    ndc.set((cx - rc.left) / rc.width * 2 - 1, 1 - (cy - rc.top) / rc.height * 2);
    ray.setFromCamera(ndc, camera); ray.far = 40;
    return hitRay(ray);
  }
  function hitRay(r){
    const list = rayTargets().filter(o => o.visible || o.userData.text);
    const hits = r.intersectObjects(list, false);
    for (const h of hits){
      const o = h.object;
      if (o.userData.text){
        const p = o.userData.text; if (pieces[act] !== p || !lay || textAlpha < 0.5) continue;
        const px = h.uv.x * 1024, py = (1 - h.uv.y) * 1024;
        for (const b of (btnAlpha > 0.5 ? lay.btns : [])) if (px >= b.x - 10 && px <= b.x + b.w + 10 && py >= b.y - 8 && py <= b.y + b.h + 8) return { type: "btn", a: b.a, p, d: h.distance };
        const bottom = lay.btns.length ? lay.btns[lay.btns.length - 1].y + 100 : (lay.runs.length ? lay.runs[lay.runs.length - 1].y + 30 : 0);
        if (py <= bottom) return { type: "text", i: pieces.indexOf(p), d: h.distance };
        continue;
      }
      if (o.userData.piece) return { type: "piece", i: pieces.indexOf(o.userData.piece), d: h.distance };
      if (o.userData.album !== undefined) return { type: "album", bench: o.userData.album, d: h.distance };
      if (o.userData.jukebox) return { type: "jukebox", d: h.distance };
      if (o.userData.href) return { type: "link", href: o.userData.href, label: o.userData.hrefLabel || "Open the link", d: h.distance };
      if (W.floors.includes(o) && h.point.y < 0.2 + nav.floorY(h.point.x, h.point.z)) return { type: "floor", point: h.point, d: h.distance };
      return null;    // a wall or something else in the way
    }
    return null;
  }
  function walkToPoint(p){
    let x = p.x, z = p.z;
    if (nav.blocked(x, z)){ const dx = x - cam.x, dz = z - cam.z, d = Math.hypot(dx, dz); for (let k = 0; k < 30 && nav.blocked(x, z); k++){ x -= dx / d * 0.15; z -= dz / d * 0.15; } }
    if (nav.blocked(x, z)) return false;
    routeTo(x, z); return true;
  }
  function tap(h){
    if (!h) return;
    if (h.type === "btn") runAction(h.a, h.p);
    else if (h.type === "text") readText(h.i);
    else if (h.type === "piece") walkTo(h.i);
    else if (h.type === "album") W.scrapbook.sit(h.bench);
    else if (h.type === "jukebox"){
      // from across the room: walk up first, then the panel opens
      if (h.d > 3.2){ const J = W.L.jukebox; routeTo(J.x - 1.35, J.z - 0.2, Math.atan2(J.x - (J.x - 1.35), -(J.z - (J.z - 0.2))), () => W.jukebox.openPanel()); }
      else W.jukebox.openPanel();
    }
    else if (h.type === "link") env.openLink(h.href, h.label);
    else if (h.type === "floor") walkToPoint(h.point);
    env.hint.classList.add("gone");
  }

  /* ---------- input ---------- */
  let drag = null, hoverT = 0;
  canvas.addEventListener("pointerdown", e => {
    W.audio.wake();
    if (W.scrapbook.seated) return;      // the album takes its own touches
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dist: 0 };
    try { canvas.setPointerCapture(e.pointerId); } catch (_){}
    canvas.classList.add("drag");
  });
  canvas.addEventListener("pointermove", e => {
    if (drag && e.pointerId === drag.id){
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.dist += Math.abs(dx) + Math.abs(dy);
      if (drag.dist > 6){
        const k = W.fovRad / Math.max(1, canvas.clientHeight) * 1.15;
        cam.yaw -= dx * k; cam.pitch = Math.max(-1.4, Math.min(0.7, cam.pitch + dy * k)); route = null;
        if (W.theater.locked()){ cam.yaw = Math.max(Math.PI / 2 - 1.1, Math.min(Math.PI / 2 + 1.1, cam.yaw)); cam.pitch = Math.max(-0.35, Math.min(0.65, cam.pitch)); }
        if (!moved){ moved = true; env.hint.classList.add("gone"); }
      }
    } else if (e.pointerType === "mouse" && !W.busy() && !seated() && performance.now() - hoverT > 90){
      hoverT = performance.now();
      const h = hitAt(e.clientX, e.clientY);
      canvas.classList.toggle("point", !!h && h.type !== "floor");
      canvas.classList.toggle("walk", !!h && h.type === "floor");
    }
  });
  const endDrag = e => { if (drag && e.pointerId === drag.id){ canvas.classList.remove("drag"); setTimeout(() => { drag = null; }, 0); } };
  canvas.addEventListener("pointerup", endDrag); canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("click", e => {
    if (drag && drag.dist > 8) return;
    if (W.busy() || seated() || W.theater.state !== "none") return;
    tap(hitAt(e.clientX, e.clientY));
  });
  const stick = env.stick, knob = env.knob;
  function setJoy(e){
    const rc = stick.getBoundingClientRect(), R = rc.width / 2, m = R - 22;
    let dx = e.clientX - (rc.left + R), dy = e.clientY - (rc.top + R); const l = Math.hypot(dx, dy);
    if (l > m){ dx *= m / l; dy *= m / l; }
    knob.style.transform = `translate(${dx}px,${dy}px)`; joy.x = dx / m; joy.y = -dy / m;
  }
  function dropJoy(e){ if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = ""; }
  stick.addEventListener("pointerdown", e => { W.audio.wake(); joy.id = e.pointerId; try { stick.setPointerCapture(e.pointerId); } catch (_){} setJoy(e); e.preventDefault(); });
  stick.addEventListener("pointermove", e => { if (e.pointerId === joy.id) setJoy(e); });
  stick.addEventListener("pointerup", dropJoy); stick.addEventListener("pointercancel", dropJoy);
  function keydown(e){
    W.audio.wake();
    if (e.code === "Escape"){
      if (W.jukebox && W.jukebox.open){ W.jukebox.close(); return true; }
      if (W.map.open){ W.map.close(); return true; }
      if (W.scrapbook.seated){ W.scrapbook.close(); return true; }
      if (W.theater.state !== "none"){ W.theater.escape(); return true; }
      return false;      // the page steps outside
    }
    if (W.scrapbook.seated) return W.scrapbook.key(e);
    if (W.map.open || (W.jukebox && W.jukebox.open)) return false;
    if ((e.code === "Enter" || e.code === "Space") && act !== -1 && lay && btnAlpha > 0.5 && lay.btns.length && W.theater.state === "none"){ e.preventDefault(); runAction(lay.btns[0].a, pieces[act]); return true; }
    if (W.theater.key(e)) return true;
    if (e.code === "KeyM" && !e.ctrlKey && !e.metaKey){ W.map.show(); return true; }
    if (e.code === "Enter" && W.scrapbook.near() !== -1){ W.scrapbook.sit(W.scrapbook.near()); return true; }
    if (e.code === "Enter" && W.jukebox && W.jukebox.near() && W.theater.state === "none"){ W.jukebox.openPanel(); return true; }
    if (/^(Key[WASDQE]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(e.code)){ keys[e.code] = true; e.preventDefault(); return true; }
    return false;
  }
  window.addEventListener("keyup", e => { keys[e.code] = false; });
  window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

  function reset(){
    route = null; G = null; for (const k in keys) keys[k] = false; joy.x = joy.y = 0;
    if (act !== -1){ pieces[act].text.visible = false; act = -1; lay = null; textAlpha = 0; env.pieceLabel(null); }
    if (vidFor !== -1){ show(pieces[vidFor], pieces[vidFor].poster); try { vid.pause(); vid.removeAttribute("src"); vid.load(); } catch (_){} vidFor = -1; }
    dropSound();
  }
  return {
    step, apply, glide, jumpTo, routeTo, walkTo, readText, walkToPoint, fovFor, setFov, keydown, reset, hitAt, hitRay, tap, runAction,
    get gliding(){ return !!G; }, get eye(){ return eye; }, set eye(v){ eye = v; }, get routing(){ return !!route || !!G; },
    get fovMode(){ return fovMode; }, FOV_NAMES,
    get act(){ return act; }, get lay(){ return lay; }, get typed(){ return typed; }, get btnAlpha(){ return btnAlpha; },
    get film(){ return snd !== -1 ? snd : vidFor; }, get filmPlaying(){ return snd !== -1 ? pieces[snd].artMat.map === sndTex : vidFor !== -1 && !!vid && pieces[vidFor].artMat.map === vidTex; },
    get filmTime(){ return snd !== -1 ? wallSnd.el.currentTime : vid ? vid.currentTime : 0; }, get filmGaveUp(){ return dead.size > 0; }, get filmHeard(){ return heard; }, get filmLevel(){ return snd !== -1 ? sndLvl : 0; },
    drive(x, y){ joy.x = x; joy.y = y; knob.style.transform = `translate(${x * 40}px,${-y * 40}px)`; },
    filmed(v){ filmed = v; },
    filmTo(t){ return new Promise(res => {
      if (!vid || vidFor === -1 || vid.readyState < 1) return res(false);
      const done = () => { vid.removeEventListener("seeked", done); res(true); };
      vid.addEventListener("seeked", done);
      try { vid.currentTime = t; } catch (e){ res(false); }
      setTimeout(() => res(false), 3000);
    }); },
    keysDown: keys,
  };
}
