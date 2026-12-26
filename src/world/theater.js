// The theater: sit, pick a film, watch. When a film starts the house lights fade over about four seconds
// to almost nothing, the step lights stay softly on, and the screen lights the room with the picture's colours.
import * as THREE from "three";
import { SERIF, linkLabel } from "./art.js";

export function createTheater(W){
  const { L, env, cam, REDUCED } = W;
  const $ = id => document.getElementById(id);
  const T = L.theater, S = T.screen;
  const FILMS = env.WORKS.filter(w => w.type === "video");
  const hushed = () => !!(env.music && !env.music.audible);      // the gallery's Sound button covers the theater too
  const thPrompt = $("thPrompt"), thMenu = $("thMenu"), thCtrl = $("thCtrl"), thEnd = $("thEnd");
  let state = "none", dismissed = false, pick = 0, tVid = null, ctrlTimer = 0, seat = null, seatAspect = 0, filmReady = false, tWait = 0;
  // light levels: p is how far the fade has gone (0 dark .. 1 lit); it moves at a steady pace
  let p = 1, pGoal = 1, glow = new THREE.Color(0.05, 0.05, 0.05), glowGoal = new THREE.Color(0.05, 0.05, 0.05), frames = 0;
  const house = () => 0.05 + 0.95 * (p * p * (3 - 2 * p));

  // the screen: a black plane in its masking, with the picture on a plane in front sized to the film
  const menuCanvas = document.createElement("canvas"); menuCanvas.width = 2400; menuCanvas.height = 1000;
  const mx = menuCanvas.getContext("2d");
  const menuTex = new THREE.CanvasTexture(menuCanvas); menuTex.colorSpace = THREE.SRGBColorSpace;
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(S.h * 2.4, S.h), new THREE.MeshBasicMaterial({ map: menuTex, toneMapped: false, color: 0xe8e8e8 }));
  pic.position.set(S.x - 0.012, S.y0 + S.h / 2, 0); pic.rotation.y = -Math.PI / 2; W.scene.add(pic);
  // black masking each side, which closes in to frame a picture narrower than the screen
  const maskMat = new THREE.MeshBasicMaterial({ color: 0x030303 });
  const masks = [-1, 1].map(side => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, S.h + 0.12), maskMat); m.rotation.y = -Math.PI / 2; m.position.set(S.x - 0.02, S.y0 + S.h / 2, 0); m.userData.side = side; m.visible = false; W.scene.add(m); return m; });
  let maskHalf = S.w / 2;
  function stepMasks(dt){
    const goal = pic.material.map === vidTex && vidTex ? pic.scale.x * S.w / 2 : S.w / 2;
    maskHalf = REDUCED ? goal : maskHalf + (goal - maskHalf) * Math.min(1, dt * 1.6);
    const w = S.w / 2 + 0.08 - maskHalf;
    for (const m of masks){ m.visible = w > 0.01; m.scale.x = Math.max(0.001, w); m.position.z = (S.zc || 0) + m.userData.side * (maskHalf + w / 2); }
  }
  let vidTex = null;
  const glowC = document.createElement("canvas"); glowC.width = glowC.height = 8;
  const glowX = glowC.getContext("2d", { willReadFrequently: true });
  function sampleGlow(src, k){
    try {
      glowX.drawImage(src, 0, 0, 8, 8); const d = glowX.getImageData(0, 0, 8, 8).data; let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4){ r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4 * 255, lin = v => Math.pow(v, 2.2);
      glowGoal.setRGB(lin(r / n) * k, lin(g / n) * k, lin(b / n) * k);
    } catch (e){}
  }
  function poster(i){ const k = env.WORKS.indexOf(FILMS[i]); return env.images[k]; }
  function drawMenu(){
    const Wd = 2400, Hh = 1000, film = FILMS[pick], img = poster(pick);
    mx.fillStyle = "#050505"; mx.fillRect(0, 0, Wd, Hh);
    if (img){
      const s = Math.max(Wd / img.naturalWidth, Hh / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s;
      mx.globalAlpha = 0.9; mx.drawImage(img, (Wd - w) / 2, film.full ? 0 : (Hh - h) / 2, w, h); mx.globalAlpha = 1;      // full: no black bars to lose, so keep the top (and any hats)
    }
    const g = mx.createLinearGradient(0, Hh * 0.35, 0, Hh); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.88)");
    mx.fillStyle = g; if (!film.words) mx.fillRect(0, 0, Wd, Hh);
    mx.fillStyle = "rgba(0,0,0,.55)"; mx.fillRect(0, 0, Wd, 100);
    mx.fillStyle = "#F3F3F1"; mx.textBaseline = "alphabetic"; mx.textAlign = "left";
    mx.font = "700 38px " + SERIF; mx.fillText("NOW SHOWING", 90, 66);
    mx.textAlign = "right"; mx.font = "400 38px " + SERIF; mx.fillText((pick + 1) + " / " + FILMS.length, Wd - 90, 66);
    if (!film.words){      // a poster with words of its own keeps them clear: the panel below has the title
      mx.textAlign = "left"; mx.font = "italic 400 120px " + SERIF;
      let title = film.title; while (mx.measureText(title).width > Wd - 200 && title.length > 4) title = title.slice(0, -2);
      if (title !== film.title) title = title.trim() + "…";
      mx.fillText(title, 90, Hh - 160);
      mx.font = "700 44px " + SERIF; mx.fillStyle = "#D6D6D3"; if (film.line) mx.fillText(film.line, 94, Hh - 92);
    }
    mx.font = "400 60px " + SERIF; mx.textAlign = "center"; mx.fillStyle = "#F3F3F1";
    mx.fillText("‹", 50, Hh / 2 + 20); mx.fillText("›", Wd - 50, Hh / 2 + 20);
    menuTex.needsUpdate = true; sampleGlow(menuCanvas, 0.35);
    $("thTitle").textContent = film.title; $("thLine").textContent = film.line || "";
    if (W.onFilmPick) W.onFilmPick(film, img);
  }
  function showPic(video){
    if (video){
      const va = tVid.videoWidth / tVid.videoHeight, sa = 2.4;
      if (!vidTex){ vidTex = new THREE.VideoTexture(tVid); vidTex.colorSpace = THREE.SRGBColorSpace; }
      pic.material.map = vidTex; pic.scale.set(Math.min(1, va / sa), va > sa ? sa / va : 1, 1);
    } else { pic.material.map = menuTex; pic.scale.set(1, 1, 1); }
    pic.material.needsUpdate = true;
  }

  const locked = () => state === "sitting" || state === "menu" || state === "playing" || state === "ended" || state === "standing";
  const show = (el, on) => { el.hidden = !on; };
  function uiFor(s){
    show(thPrompt, s === "prompt"); show(thMenu, s === "menu"); show(thEnd, s === "ended"); show(thCtrl, false);
    env.stick.hidden = locked() || W.xr(); env.chip.hidden = true;
    $("thTurn").hidden = !(s === "menu" && W.aspect() < 0.9);
  }
  function setState(s){ state = s; uiFor(s); env.root.classList.toggle("th-dark", s === "playing"); env.root.classList.toggle("th-seated", locked()); }

  function chooseSeat(){
    // the row where the whole screen fits this window, in the seat next to the middle aisle on your side
    const th = Math.tan(W.fov() / 2), a = W.aspect();
    const need = Math.max(1.12 * (S.w / 2 + 0.4) / (th * a), 1.15 * (S.h / 2 + 0.4) / th);
    const side = cam.z >= 0 ? 1 : -1;
    let best = null;
    for (const s of L.seats){
      if (Math.sign(s.z) !== side || Math.abs(s.z) > T.centerAisle + T.seatW) continue;
      const dist = S.x - (s.x - 0.25);
      if (!best || (dist >= need && (best.d < need || dist < best.d)) || (best.d < need && dist > best.d)) best = { s, d: dist };
    }
    return best.s;
  }
  function seatPose(s){
    const x = s.x - 0.22, y = s.y + T.seatEye, sc = new THREE.Vector3(S.x, S.y0 + S.h / 2, 0);
    const dx = sc.x - x, dz = sc.z - s.z;
    return { x, z: s.z, yaw: Math.atan2(dx, -dz), pitch: 0.75 * Math.atan2(sc.y - y, Math.hypot(dx, dz)), eye: y, seated: true };
  }
  function sitDown(){
    setState("sitting"); seatAspect = W.aspect(); env.hint.classList.add("gone");
    seat = chooseSeat();
    const aisle = { x: seat.x, z: Math.sign(seat.z) * 0.42, yaw: Math.PI / 2, pitch: 0 };
    const pts = W.nav.route(cam.x, cam.z, aisle.x, aisle.z) || [[aisle.x, aisle.z]];
    const poses = pts.map(q => ({ x: q[0], z: q[1] }));
    poses.push(seatPose(seat));
    W.glide(poses, () => { setState("menu"); drawMenu(); if (autoplay){ autoplay = false; playFilm(); } });
  }
  // from the scrapbook's last page, or a film panel in VR: walk in, sit down, and start it
  let autoplay = false;
  function watch(i){
    if (i >= 0 && i < FILMS.length){ pick = i; drawMenu(); }
    if (state === "menu" || state === "ended"){ playFilm(); return; }
    if (state === "playing"){ stopFilm(); playFilm(); return; }
    autoplay = true; dismissed = true;
    W.player.routeTo(T.x0 + 1.0, 0, Math.PI / 2, () => { dismissed = false; sitDown(); });
  }
  function standUp(){
    stopFilm(); pGoal = 1; showPic(false); drawMenu();
    setState("standing"); dismissed = true;
    const s = seat || L.seats[0];
    W.glide([{ x: s.x, z: Math.sign(s.z || 1) * 0.42, yaw: -Math.PI / 2, pitch: 0, standing: true }], () => { setState("none"); seat = null; });
  }
  function choose(d){ pick = (pick + d + FILMS.length) % FILMS.length; drawMenu(); }
  function shuffle(){ if (FILMS.length < 2) return; let n = pick; while (n === pick) n = Math.floor(Math.random() * FILMS.length); pick = n; drawMenu(); }
  function playFilm(){
    const film = FILMS[pick]; if (!film) return;
    if (!tVid){
      tVid = document.createElement("video"); tVid.playsInline = true; tVid.setAttribute("playsinline", ""); tVid.preload = "auto"; tVid.crossOrigin = "anonymous";
      tVid.addEventListener("ended", () => { if (state === "playing") filmEnded(); });
      tVid.addEventListener("error", () => { if (state === "playing") filmEnded(true); });
      tVid.addEventListener("loadedmetadata", () => { if (state === "playing" || state === "ended") showPic(true); });
    }
    env.track("film", film.title || "");
    filmReady = false; tVid.muted = hushed(); tVid.src = film.src;
    try { tVid.currentTime = 0; } catch (e){}
    const pr = tVid.play(); if (pr && pr.catch) pr.catch(() => { tVid.muted = true; tVid.play().catch(() => {}); });
    setState("playing"); pGoal = 0; pokeCtrl();
    $("thPause").textContent = "Pause";
  }
  function stopFilm(){
    if (tVid){ try { tVid.pause(); tVid.removeAttribute("src"); tVid.load(); } catch (e){} }
    filmReady = false; showPic(false);
  }
  function filmEnded(failed){
    setState("ended"); pGoal = 1;
    $("thEndMsg").textContent = failed ? "That film didn't load. Try another one." : "Thanks for watching.";
    const film = FILMS[pick], a = $("thLink");
    if (film && film.link){ a.href = film.link; a.textContent = linkLabel(film.link); a.hidden = false; } else a.hidden = true;
  }
  function backToFilms(){ stopFilm(); pGoal = 1; drawMenu(); setState("menu"); }
  function pokeCtrl(){
    if (state !== "playing") return;
    show(thCtrl, true); env.root.classList.add("th-poke"); clearTimeout(ctrlTimer);
    ctrlTimer = setTimeout(() => { if (state === "playing" && tVid && !tVid.paused){ show(thCtrl, false); env.root.classList.remove("th-poke"); } }, 2600);
  }
  function togglePause(){
    if (!tVid) return;
    if (tVid.paused){ tVid.play().catch(() => {}); $("thPause").textContent = "Pause"; pGoal = 0; }
    else { tVid.pause(); $("thPause").textContent = "Play"; pGoal = 0.5; }
    pokeCtrl();
  }
  function reset(){
    stopFilm(); p = pGoal = 1; dismissed = false; seat = null; autoplay = false; setState("none");
  }
  function escape(){
    if (state === "playing" || state === "ended") backToFilms();
    else if (state === "menu") standUp();
    else if (state === "prompt"){ dismissed = true; setState("none"); }
  }
  function key(e){
    if (state === "menu"){
      if (e.code === "ArrowLeft"){ choose(-1); e.preventDefault(); return true; }
      if (e.code === "ArrowRight"){ choose(1); e.preventDefault(); return true; }
      if (e.code === "Enter"){ playFilm(); e.preventDefault(); return true; }
      if (e.code === "KeyS"){ shuffle(); e.preventDefault(); return true; }
      return /^(Key[WASDQE]|Arrow(Up|Down))$/.test(e.code);
    }
    if (state === "playing"){
      if (e.code === "Space"){ togglePause(); e.preventDefault(); return true; }
      pokeCtrl(); return /^(Key[WASDQE]|Arrow(Up|Down|Left|Right))$/.test(e.code);
    }
    if (state === "prompt" && e.code === "Enter"){ sitDown(); e.preventDefault(); return true; }
    return locked();
  }
  function step(dt, M){
    stepMasks(dt);
    // the lights move toward where they're going over about four seconds (at once if you prefer less motion)
    if (REDUCED) p = pGoal; else { const d = pGoal - p; p += Math.sign(d) * Math.min(Math.abs(d), dt / 4); }
    const h = house();
    for (const m of M.theaterMats) m.lightMapIntensity = m.userData.lmBase * h;
    for (const g of M.theaterGlow) g.m.emissiveIntensity = g.base * h;
    M.U.step.value.setRGB(1.47, 0.91, 0.44).multiplyScalar(M.stepBase * (0.75 + 0.25 * h));
    // the screen's light follows the picture
    if (state === "playing" && tVid && tVid.readyState >= 2 && tVid.videoWidth){
      if (!filmReady){ filmReady = true; showPic(true); }
      if ((frames++ % 5) === 0) sampleGlow(tVid, tVid.paused ? 0.5 : 1.0);
    }
    glow.lerp(glowGoal, Math.min(1, dt * 7));
    M.U.screen.value.copy(glow).multiplyScalar(M.screenBase);
    // the prompt to sit, once you're inside
    const inside = cam.x > T.x0 + 0.8;
    if (state === "none" && inside && !dismissed && !document.querySelector("dialog[open]") && !W.busy()){ setState("prompt"); env.track("theater", "", true); if (!filmReady) drawMenu(); }
    if (state === "prompt" && !inside) setState("none");
    if (cam.x < T.x0 - 0.2) dismissed = false;
    // seated: keep the whole screen in view if the window changes shape
    if ((state === "menu" || state === "playing" || state === "ended") && !W.gliding() && Math.abs(W.aspect() - seatAspect) > 0.05 && seat){
      seatAspect = W.aspect(); const was = seat; seat = chooseSeat(); const ps = seatPose(seat); W.jumpTo(ps); uiFor(state); if (was !== seat) seat = seat;
    }
  }
  if (env.music){ let was = hushed(); env.music.on(() => { const h = hushed(); if (h !== was){ was = h; if (tVid) tVid.muted = h; } }); }
  $("thSit").addEventListener("click", sitDown);
  $("thNot").addEventListener("click", () => { dismissed = true; setState("none"); });
  $("thPrev").addEventListener("click", () => choose(-1));
  $("thNext").addEventListener("click", () => choose(1));
  $("thShuffle").addEventListener("click", shuffle);
  $("thPlay").addEventListener("click", playFilm);
  $("thStand").addEventListener("click", standUp);
  $("thPause").addEventListener("click", togglePause);
  $("thBack").addEventListener("click", backToFilms);
  $("thExit").addEventListener("click", standUp);
  $("thAgain").addEventListener("click", playFilm);
  $("thAnother").addEventListener("click", backToFilms);
  $("thLeave").addEventListener("click", standUp);
  env.root.addEventListener("pointermove", pokeCtrl);
  env.root.addEventListener("pointerdown", pokeCtrl);
  drawMenu();
  return {
    step, key, escape, reset, locked, sitDown, watch, standUp, playFilm, choose, togglePause, backToFilms,
    get state(){ return state; }, get pick(){ return pick; }, get seat(){ return seat; }, get light(){ return house(); }, set pick(v){ pick = v; drawMenu(); }, FILMS,
    info(){ return { state, pick, light: house(), lightGoal: pGoal, filmReady, time: tVid ? tVid.currentTime : 0, paused: tVid ? tVid.paused : true, films: FILMS.length, screen: glow.toArray().map(v => +v.toFixed(3)), seat: seat ? [seat.x, seat.z] : null }; },
    endFilm(){ if (tVid && state === "playing"){ try { tVid.currentTime = Math.max(0, tVid.duration - 0.4); } catch (e){} } },
    playFilmIndex(i){ pick = i; drawMenu(); playFilm(); },
    filmOf: FILMS,
  };
}
