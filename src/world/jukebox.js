// The jukebox in its nook off the main hall: the scanned machine with its own paint, chrome and glowing red tubes,
// a little screen that shows the song playing, a warm red light on the floor and walls, the framed cover and its label.
// Walk up to it to use it: the panel picks songs, shuffles, repeats. The music itself is src/music.js (env.music).
import * as THREE from "three";
import { canvasTex, SERIF, softShadow } from "./art.js";
import { spotLit, patch } from "./mats.js";

// measured on the cleaned model (src/models/clean_jukebox.py prints them)
const SCREEN = { c: [-0.0063, 0.9247, 0.1658], n: [0.023, 0.422, 0.906], w: 0.27, h: 0.098 };
const TUBES = [[-0.337, 0.646, 0.153], [0.333, 0.646, 0.129]];      // the two side pillars, 0.39 to 0.92 m up
const KEYS = ["A1", "A2", "A3", "A4"];
const mmss = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

export function createJukebox(W, A){
  const { L, scene, env, M } = W;
  const music = env.music, REDUCED = W.REDUCED;
  const J = L.jukebox, CP = L.coverPrint;
  const api = { open: false, step(){}, near(){ return false; }, openPanel(){}, close(){}, state(){ return null; }, choose(){} };
  if (!music || !A || !A.glb) return api;

  /* ---------- the machine ---------- */
  const root = new THREE.Group(); root.position.set(J.x, 0, J.z); root.rotation.y = J.yaw; scene.add(root);
  const U = { uMask: { value: A.mask }, uTube: { value: 0.25 }, uFlash: { value: -9 } };
  const mat = new THREE.MeshPhysicalMaterial({ map: A.col, normalMap: A.nor, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1 });
  mat.name = "Jukebox"; mat.userData.key = "j";
  const metalMax = A.env ? 1 : 0.35;          // without the room's reflections (Low), chrome would go black
  patch(mat, sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = "varying float vJy;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vJy = position.y;");
    sh.fragmentShader = "varying float vJy; uniform sampler2D uMask; uniform float uTube, uFlash;\n" + sh.fragmentShader
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
  vec4 jm = texture2D(uMask, vMapUv);
  metalnessFactor = mix(metalnessFactor, ${metalMax.toFixed(2)}, jm.g);
  roughnessFactor = mix(roughnessFactor, 0.2, jm.g);
  roughnessFactor = mix(roughnessFactor, 0.05, jm.b);
  float jt = jm.r;                                  // the lit tubes (the mask is drawn from the cleaned colour)
  float jcore = smoothstep(0.85, 1.0, diffuseColor.r) * smoothstep(0.05, 0.25, diffuseColor.g);   // the hot centre lines the scan caught
  vec3 jglow = mix(vec3(0.9, 0.035, 0.02), vec3(1.0, 0.28, 0.14), jcore);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.004, 0.003), jt);   // red glass reflects little; the light comes from inside`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
  float jband = exp(-pow((vJy - uFlash) * 7.0, 2.0));
  float jface = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);   // a lit tube is brightest down its middle
  totalEmissiveRadiance += jglow * jt * (0.05 + 0.3 * jface * jface * jface) * (0.6 + uTube * 0.6 + jband * 1.6);`);
  });
  const nookSpot = A.spotAt([16.62, L.nook.h - 0.02, J.z], [J.x, 0.6, J.z], 58, 70 * 2.2, 0.55);
  spotLit(mat, nookSpot);
  // the tubes are glass lit from inside: little of the room's gloss on them, or they wash out to coral
  patch(mat, sh => { sh.fragmentShader = sh.fragmentShader.replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n  material.clearcoat *= 1.0 - 0.5 * jt;\n  material.specularF90 *= 1.0 - 0.7 * jt;").replace("#include <lights_fragment_end>", "irradiance *= mix(1.0, 0.3, jt);   // the nook spot too\n#include <lights_fragment_end>"); });
  // the white room's soft light would wash the red glass out to pink: the tubes take little of it; the cream cabinet takes it all
  patch(mat, sh => { sh.fragmentShader = sh.fragmentShader.replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n  iblIrradiance *= mix(1.0, 0.3, jt); radiance *= mix(1.0, 9.0, jm.g);\n  #ifdef USE_CLEARCOAT\n  clearcoatRadiance *= 0.45;\n  #endif"); });
  M.envMats.push(mat);
  A.glb.scene.traverse(o => { if (o.isMesh){ o.material = mat; o.userData.jukebox = true; } });
  root.add(A.glb.scene);

  // glowing tube haze (a soft additive card in front of each tube) and the red light it throws on the floor and walls
  const radial = (r, g, b) => canvasTex(128, 128, (x, w, h) => {
    const gr = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, `rgba(${r},${g},${b},1)`); gr.addColorStop(0.45, `rgba(${r},${g},${b},0.35)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr; x.fillRect(0, 0, w, h);
  });
  const redTex = radial(255, 70, 46);
  const glowMat = op => new THREE.MeshBasicMaterial({ map: redTex, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glows = [];
  const card = (w, h, pos, rot, base, parent) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glowMat(0)); m.position.set(...pos); if (rot) m.rotation.set(...rot);
    m.userData.noPick = true; m.renderOrder = 6; (parent || root).add(m); glows.push({ m, base }); return m;
  };
  for (const t of TUBES) card(0.22, 0.75, [t[0], t[1], t[2] + 0.07], null, 0.06);
  card(1.9, 1.3, [0, 0.004, 0.62], [-Math.PI / 2, 0, 0], 0.42);              // the floor in front
  card(2.0, 2.2, [0, 1.0, -0.285], null, 0.32);                               // the wall behind (a halo round the machine)
  { const side = card(1.5, 1.7, [0, 0, 0], null, 0.2, scene); side.position.set(J.x - 0.25, 0.95, L.nook.z1 - 0.006); side.rotation.y = Math.PI; }   // the near side wall

  /* ---------- the little screen: now playing ---------- */
  const cover = A.cover;
  const scr = canvasTex(512, 184, () => {});
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), new THREE.MeshBasicMaterial({ map: scr, toneMapped: true, color: new THREE.Color(1.25, 1.2, 1.15) }));
  screen.userData.jukebox = true; root.add(screen);
  { const c = new THREE.Vector3(...SCREEN.c), n = new THREE.Vector3(...SCREEN.n).normalize(); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); screen.quaternion.copy(q); screen.position.copy(c).addScaledVector(n, 0.004); }
  let lastDraw = "";
  function drawScreen(force){
    const s = music.state(), key = s.track + "|" + s.playing + "|" + Math.floor(s.t) + "|" + s.started;
    if (!force && key === lastDraw) return; lastDraw = key;
    const c = scr.userData.canvas, x = c.getContext("2d"), w = c.width, h = c.height;
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#22140d"); g.addColorStop(1, "#0d0806"); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.textBaseline = "alphabetic"; x.textAlign = "left";
    const pad = 16, cs = h - pad * 2;
    if (cover) x.drawImage(cover, pad, pad, cs, cs); else { x.fillStyle = "#3a2a20"; x.fillRect(pad, pad, cs, cs); }
    const tx = pad * 2 + cs;
    x.fillStyle = "#ff9a7a"; x.font = "700 19px " + SERIF; x.letterSpacing = "4px";
    x.fillText(!s.started ? "21 GALLERIES" : s.playing ? "NOW PLAYING" : "PAUSED", tx, 44); x.letterSpacing = "0px";
    x.fillStyle = "#fff1dc"; x.font = "italic 400 52px " + SERIF; x.fillText(s.started ? s.title : "Select a song", tx, 102);
    x.fillStyle = "#d9c3a8"; x.font = "400 22px " + SERIF; x.fillText("Valery Karbia", tx, 136);
    if (s.started){
      const bw = w - tx - pad, f = s.dur ? Math.min(1, s.t / s.dur) : 0;
      x.fillStyle = "rgba(255,220,190,0.25)"; x.fillRect(tx, 152, bw, 4); x.fillStyle = "#ff6a4a"; x.fillRect(tx, 152, bw * f, 4);
    }
    scr.needsUpdate = true;
  }
  drawScreen(true);

  /* ---------- the framed cover and its wall label ---------- */
  const printSpot = A.spotAt([16.55, L.nook.h - 0.02, CP.z], [CP.x, CP.y, CP.z], 34, 34 * 4.0, 0.7);
  const print = new THREE.Group(); print.position.set(CP.x - 0.002, CP.y, CP.z); print.rotation.y = -Math.PI / 2; scene.add(print);   // the frame's back sits on the wall (17.501)
  const S = CP.size;
  const frameM = spotLit(new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.45, metalness: 0.2 }), printSpot);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(S + 0.07, S + 0.07, 0.03), frameM); frame.position.z = 0.015; print.add(frame);
  const matM = spotLit(new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.92 }), printSpot);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(S, S), matM); board.position.z = 0.0305; print.add(board);
  const art = new THREE.Mesh(new THREE.PlaneGeometry(S * 0.78, S * 0.78), spotLit(new THREE.MeshStandardMaterial({ map: A.coverTex, roughness: 0.6 }), printSpot));
  art.position.z = 0.031; print.add(art);
  [frame, board, art].forEach(o => { o.userData.jukebox = true; });
  // the same soft shadow on the wall as the hall's frames, so the print reads as hung on the wall, not floating before it
  const sh = new THREE.Mesh(new THREE.PlaneGeometry((S + 0.13) * 1.6, (S + 0.13) * 1.6), new THREE.MeshBasicMaterial({ map: softShadow(), transparent: true, depthWrite: false, opacity: 0.42 }));
  sh.position.set(0.012, -0.035, 0.001); sh.renderOrder = 1; sh.userData.noPick = true; print.add(sh);
  const labelTex = canvasTex(640, 300, (x, w, h) => {
    x.fillStyle = "#f7f6f2"; x.fillRect(0, 0, w, h); x.fillStyle = "#111"; x.textBaseline = "alphabetic";
    x.font = "700 40px " + SERIF; x.fillText("Original soundtrack", 34, 70);
    x.font = "italic 400 40px " + SERIF; x.fillText("Valery Karbia", 34, 132);
    const tw = x.measureText("Valery Karbia").width; x.fillRect(34, 142, tw, 2);
    x.font = "400 30px " + SERIF; x.fillStyle = "#333"; x.fillText("Gallery, Magic, Path, Home", 34, 196);
    x.fillStyle = "#777"; x.font = "400 24px " + SERIF; x.fillText("@valerykarbia  ·  tap to visit", 34, 252);
  });
  const lz = CP.z + S / 2 + 0.2, ly = CP.y - 0.2;
  const labelSpot = A.spotAt([16.55, L.nook.h - 0.02, lz], [CP.x, ly, lz], 30, 60, 1.1);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.256, 0.12), spotLit(new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.9 }), labelSpot));
  label.position.set(CP.x - 0.002, ly, lz); label.rotation.y = -Math.PI / 2;
  label.userData.href = music.LINK; label.userData.hrefLabel = "Valery Karbia on Instagram"; scene.add(label);
  scene.updateMatrixWorld(true);
  if (W.resetTargets) W.resetTargets();

  /* ---------- a choice: a flash up the tubes and a soft click ---------- */
  let flashT = -1;
  function choose(){
    if (REDUCED) return;
    flashT = 0;
    const ctx = music.ctx; if (!ctx || !music.audible || !music.ambIn) return;
    const t = ctx.currentTime, n = Math.floor(ctx.sampleRate * 0.03), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6);
    const s = ctx.createBufferSource(); s.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1900; f.Q.value = 2.5;
    const g = ctx.createGain(); g.gain.value = 0.05;
    s.connect(f); f.connect(g); g.connect(music.ambIn); s.start(t);
  }

  /* ---------- the panel ---------- */
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const panel = el("div", "jb-panel"); panel.hidden = true;
  panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true"); panel.setAttribute("aria-labelledby", "jbTitle");
  const head = el("div", "jb-head");
  const img = el("img", "jb-cover"); img.src = env.base + "media/gallery/cover_256.webp"; img.srcset = env.base + "media/gallery/cover_256.webp 1x, " + env.base + "media/gallery/cover_512.webp 2x";
  img.alt = "Cover art of the 21 Galleries soundtrack"; img.width = 96; img.height = 96;
  const who = el("div", "jb-who");
  const kick = el("p", "jb-kick", "Jukebox");
  const h2 = el("h2", ""); h2.id = "jbTitle"; h2.append("Soundtrack by ");
  const a = el("a", "", "Valery Karbia"); a.href = music.LINK; a.target = "_blank"; a.rel = "noopener"; h2.append(a);
  const handle = el("a", "jb-handle", music.HANDLE); handle.href = music.LINK; handle.target = "_blank"; handle.rel = "noopener"; handle.setAttribute("aria-label", "Valery Karbia on Instagram, " + music.HANDLE);
  who.append(kick, h2, handle);
  const closeB = el("button", "th-btn jb-close", "Close"); closeB.type = "button"; closeB.setAttribute("aria-label", "Close the jukebox");
  head.append(img, who, closeB);
  const list = el("ol", "jb-list"); list.setAttribute("aria-label", "Songs");
  const trackBtns = music.TRACKS.map((t, i) => {
    const li = el("li"), b = el("button", "jb-track"); b.type = "button";
    b.append(el("span", "jb-key", KEYS[i]), el("span", "jb-name", t.title), el("span", "jb-len", mmss(t.dur)));
    b.addEventListener("click", () => { music.play(i); choose(); });
    li.appendChild(b); list.appendChild(li); return b;
  });
  const now = el("div", "jb-now");
  const tNow = el("span", "jb-t", "0:00"), tDur = el("span", "jb-d", "0:00");
  const seek = el("input", "jb-seek"); seek.type = "range"; seek.min = "0"; seek.max = "1000"; seek.step = "1"; seek.value = "0"; seek.setAttribute("aria-label", "Position in the song");
  now.append(tNow, seek, tDur);
  const trans = el("div", "jb-trans"); trans.setAttribute("role", "group"); trans.setAttribute("aria-label", "Playback");
  const prevB = el("button", "th-btn jb-tb", "‹‹"), playB = el("button", "th-btn th-main jb-tb jb-play", "Play"), nextB = el("button", "th-btn jb-tb", "››");
  prevB.setAttribute("aria-label", "Previous song"); nextB.setAttribute("aria-label", "Next song");
  [prevB, playB, nextB].forEach(b => { b.type = "button"; trans.appendChild(b); });
  const opts = el("div", "jb-opts");
  const shufB = el("button", "th-btn jb-opt", "Shuffle"); shufB.type = "button";
  const repB = el("button", "th-btn jb-opt", "Repeat: all"); repB.type = "button";
  const volL = el("label", "jb-vol"); volL.append(el("span", "", "Volume"));
  const vol = el("input", ""); vol.type = "range"; vol.min = "0"; vol.max = "100"; vol.step = "1"; vol.setAttribute("aria-label", "Volume"); volL.appendChild(vol);
  opts.append(shufB, repB, volL);
  const bigB = el("button", "th-btn th-main jb-big", "Shuffle play"); bigB.type = "button";
  panel.append(head, list, now, trans, opts, bigB);
  env.root.appendChild(panel);

  let dragging = false;
  seek.addEventListener("input", () => { dragging = true; const s = music.state(); tNow.textContent = mmss(seek.value / 1000 * s.dur); });
  seek.addEventListener("change", () => { const s = music.state(); music.seek(seek.value / 1000 * s.dur); dragging = false; if (!s.playing && s.started) music.resume(); });
  seek.addEventListener("pointerup", () => { dragging = false; });
  playB.addEventListener("click", () => { const s = music.state(); if (!s.started) music.play(s.track >= 0 ? s.track : 0); else music.toggle(); choose(); });
  prevB.addEventListener("click", () => { music.prev(); choose(); });
  nextB.addEventListener("click", () => { music.next(); choose(); });
  shufB.addEventListener("click", () => { const v = !music.state().shuffle; music.setShuffle(v); if (v) env.track("jukebox_shuffle", "toggle", false); choose(); });
  repB.addEventListener("click", () => { music.setRepeat(music.state().repeat === "all" ? "one" : "all"); choose(); });
  bigB.addEventListener("click", () => { music.shufflePlay(); env.track("jukebox_shuffle", "shuffle play", false); choose(); });
  vol.addEventListener("input", () => { music.setVolume(vol.value / 100); if (!music.state().on) music.setOn(true); });
  closeB.addEventListener("click", () => close());
  // Tab stays inside the panel while it is open
  panel.addEventListener("keydown", e => {
    if (e.key !== "Tab") return;
    const f = [...panel.querySelectorAll("a, button, input")].filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]){ e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]){ e.preventDefault(); f[0].focus(); }
  });

  function render(){
    const s = music.state();
    trackBtns.forEach((b, i) => {
      const cur = i === s.track && s.started;
      b.classList.toggle("on", cur); if (cur) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
      b.setAttribute("aria-label", KEYS[i] + ", " + music.TRACKS[i].title + ", " + mmss(music.TRACKS[i].dur) + (cur ? (s.playing ? ", playing" : ", paused") : ""));
    });
    playB.textContent = s.playing ? "Pause" : "Play"; playB.setAttribute("aria-label", s.playing ? "Pause" : "Play");
    if (!dragging){ seek.value = String(s.dur ? Math.round(s.t / s.dur * 1000) : 0); tNow.textContent = mmss(s.t); }
    tDur.textContent = mmss(s.dur || (music.TRACKS[Math.max(0, s.track)] || {}).dur);
    seek.setAttribute("aria-valuetext", mmss(s.t) + " of " + mmss(s.dur));
    shufB.setAttribute("aria-pressed", String(s.shuffle));
    repB.textContent = s.repeat === "one" ? "Repeat: one" : "Repeat: all"; repB.setAttribute("aria-label", s.repeat === "one" ? "Repeat this song. Press for all songs" : "Repeat all songs. Press for this song only");
    if (document.activeElement !== vol) vol.value = String(Math.round(s.vol * 100));
  }
  let unsub = null, back = null;
  function openPanel(){
    if (api.open || W.theater.locked() || W.scrapbook.seated) return;
    if (W.map.open) W.map.close();
    back = document.activeElement;
    panel.hidden = false; api.open = true; prompt.hidden = true; env.hint.classList.add("gone");
    render(); unsub = music.on(render);
    env.track("jukebox_open", "", true);
    setTimeout(() => { const b = trackBtns[Math.max(0, music.state().track)] || playB; b.focus(); }, 30);
  }
  function close(){
    if (!api.open) return; panel.hidden = true; api.open = false; if (unsub){ unsub(); unsub = null; }
    try { (back && back !== document.body ? back : env.canvas).focus({ preventScroll: true }); } catch (_){}
  }

  /* ---------- "Use the jukebox" when you walk up ---------- */
  const prompt = el("div", "sb-prompt jb-prompt"); prompt.hidden = true;
  const promptB = el("button", "th-btn th-main", "Use the jukebox"); promptB.type = "button";
  prompt.append(el("p", "", "The soundtrack, by Valery Karbia."), promptB); env.root.appendChild(prompt);
  promptB.addEventListener("click", () => openPanel());
  function near(){
    const c = W.cam, dx = J.x - c.x, dz = J.z - c.z, d = Math.hypot(dx, dz);
    if (d > 2.6) return false;
    const fx = Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    return (dx * fx + dz * fz) / Math.max(0.01, d) > 0.35;      // looking roughly its way
  }

  /* ---------- every frame: the tubes, the glow, the music's level where you stand ---------- */
  let tube = 0.25, spaceT = 0, scrT = 0;
  const fx = new THREE.Vector2();
  api.step = dt => {
    const s = music.playing;
    const lv = music.level(dt);
    const goal = !s ? 0.22 : REDUCED ? 0.8 : 0.55 + Math.min(1, lv) * 1.0;
    tube += (goal - tube) * Math.min(1, dt * (REDUCED ? 2 : 7));
    U.uTube.value = tube;
    if (flashT >= 0){ flashT += dt; U.uFlash.value = 0.25 + flashT * 3.6; if (flashT > 0.42){ flashT = -1; U.uFlash.value = -9; } }
    for (const g of glows) g.m.material.opacity = g.base * Math.min(1.3, tube);
    const c = W.cam;
    // louder and fuller near the jukebox; a gentle background everywhere else; quieter in the theater lobby and the theater
    spaceT -= dt;
    if (spaceT <= 0){
      spaceT = 0.1;
      const dx = J.x - 0.35 - c.x, dz = J.z - c.z, d = Math.hypot(dx, dz);
      const k = 1 / (1 + Math.pow(Math.max(0, d - 0.8) / 2.6, 2));
      const area = W.nav.area(c.x, c.z), roomK = area === "theater" ? 0.45 : area === "foyer" ? 0.55 : 1;
      fx.set(Math.cos(c.yaw), Math.sin(c.yaw));
      const side = d > 0.01 ? (dx * fx.x + dz * fx.y) / d * k * 0.6 : 0;
      music.space((0.3 + 0.7 * k) * roomK, 4500 + 15500 * Math.pow(k, 0.7), side);
      // the music steps aside for a film: in the theater, on the wall with its own sound, or open in the player
      music.duck(W.theater.state === "playing" || W.player.filmHeard || !!document.querySelector("dialog[open] video"));
    }
    scrT -= dt; if (scrT <= 0){ scrT = 0.5; drawScreen(); }
    const show = !api.open && near() && W.theater.state === "none" && !W.busy() && !W.xr() && !W.player.routing && !W.scrapbook.seated;
    if (prompt.hidden === show){ prompt.hidden = !show; if (show) env.hint.classList.add("gone"); }   // never on top of the walking hint
  };
  music.on(() => drawScreen());
  Object.assign(api, {
    openPanel, close, near, choose, root, screen, print, label, panel,
    state(){ return { open: api.open, near: near(), prompt: !prompt.hidden, tube: +tube.toFixed(3), glow: +glows[2].m.material.opacity.toFixed(3), screen: lastDraw, music: music.state() }; },
  });
  api.U = U; api.mat = mat;      // for tests
  Object.defineProperty(api, "tube", { get: () => tube });
  Object.defineProperty(api, "flashing", { get: () => flashT >= 0 });
  return api;
}
