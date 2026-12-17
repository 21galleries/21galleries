// VR: walk with the left stick, snap-turn with the right, push the right stick forward to aim a teleport and let go to land.
// Point at a piece and pull the trigger for its panel; buying takes the headset off first, since checkout is a web page.
// In the theater the same panel lets you sit, pick a film and watch.
import * as THREE from "three";
import { SERIF } from "./art.js";

export function createXR(W){
  const { renderer, rig, scene, nav, env, L } = W;
  const api = { step(){}, supported: false, state(){ return { supported: api.supported, presenting: renderer.xr.isPresenting }; } };
  const btn = env.vrBtn;
  if (!navigator.xr || !btn) return api;
  renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType("local-floor");
  navigator.xr.isSessionSupported("immersive-vr").then(ok => { api.supported = ok; btn.hidden = !ok; }).catch(() => {});
  let session = null;
  btn.addEventListener("click", async () => {
    if (session){ session.end(); return; }
    try {
      session = await navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] });
      await renderer.xr.setSession(session);
      env.track("vr", "entered", true); btn.textContent = "Exit VR";
      session.addEventListener("end", () => { session = null; btn.textContent = "Enter VR"; panel.visible = false; hidePanel(); });
    } catch (e){ session = null; env.toastText("VR didn't start on this device."); }
  });

  /* ---------- controllers: a pointer ray each ---------- */
  const ctrls = [0, 1].map(i => {
    const c = renderer.xr.getController(i); rig.add(c);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
    line.scale.z = 4; c.add(line);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.12), new THREE.MeshBasicMaterial({ color: 0x222222 })); body.position.z = 0.04; c.add(body);
    c.userData = { line, hand: null, gamepad: null };
    c.addEventListener("connected", e => { c.userData.hand = e.data.handedness; c.userData.gamepad = e.data.gamepad; });
    c.addEventListener("disconnected", () => { c.userData.gamepad = null; });
    c.addEventListener("selectstart", () => select(c));
    return c;
  });

  /* ---------- the floating panel ---------- */
  const PC = document.createElement("canvas"); PC.width = 1024; PC.height = 640;
  const ptex = new THREE.CanvasTexture(PC); ptex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.4), new THREE.MeshBasicMaterial({ map: ptex, toneMapped: false, transparent: true }));
  panel.visible = false; panel.renderOrder = 10; scene.add(panel);
  let pBtns = [], pFor = null;
  function drawPanel(title, line, buttons){
    const x = PC.getContext("2d"); x.clearRect(0, 0, 1024, 640);
    x.fillStyle = "rgba(10,10,10,0.92)"; x.fillRect(0, 0, 1024, 640);
    x.fillStyle = "#f3f3f1"; x.font = "italic 400 64px " + SERIF; x.textBaseline = "alphabetic";
    let t = title; while (x.measureText(t).width > 940 && t.length > 4) t = t.slice(0, -2); x.fillText(t, 42, 100);
    x.font = "400 34px " + SERIF; x.fillStyle = "#bdbdba"; if (line) x.fillText(line.slice(0, 60), 44, 156);
    pBtns = []; let bx = 42, by = 240;
    for (const b of buttons){
      x.font = "700 40px " + SERIF; const w = x.measureText(b.label).width + 70;
      if (bx + w > 990){ bx = 42; by += 130; }
      x.fillStyle = b.main ? "#f3f3f1" : "rgba(0,0,0,0)"; x.fillRect(bx, by, w, 100); x.strokeStyle = "#f3f3f1"; x.lineWidth = 3; x.strokeRect(bx, by, w, 100);
      x.fillStyle = b.main ? "#111" : "#f3f3f1"; x.fillText(b.label, bx + 35, by + 64);
      pBtns.push({ x: bx, y: by, w, h: 100, run: b.run }); bx += w + 24;
    }
    ptex.needsUpdate = true;
  }
  function showPanelAt(pos, normal, title, line, buttons, owner){
    drawPanel(title, line, buttons); pFor = owner;
    panel.position.copy(pos); panel.lookAt(pos.clone().add(normal)); panel.visible = true;
  }
  function hidePanel(){ panel.visible = false; pFor = null; }
  const head = new THREE.Vector3(), headDir = new THREE.Vector3();
  function inFront(d){
    const cam = renderer.xr.getCamera(); cam.getWorldPosition(head); cam.getWorldDirection(headDir); headDir.y = 0; headDir.normalize();
    return { pos: head.clone().addScaledVector(headDir, d).add(new THREE.Vector3(0, -0.15, 0)), normal: headDir.clone().negate() };
  }
  function piecePanel(p){
    const f = inFront(0.9), w = p.work, bs = [];
    if (w.print) bs.push({ label: "Buy a print", main: true, run: () => { const s = session; hidePanel(); if (s) s.end().then(() => env.openPurchase(w)); else env.openPurchase(w); } });
    if (w.type === "video") bs.push({ label: "Watch in the theater", main: !w.print, run: () => { hidePanel(); W.theater.watch(W.theater.FILMS.indexOf(w)); } });
    if (w.link) bs.push({ label: "Open the link", run: () => { const s = session; hidePanel(); if (s) s.end().then(() => env.openLink(w.link)); else env.openLink(w.link); } });
    bs.push({ label: "Close", run: hidePanel });
    showPanelAt(f.pos, f.normal, w.title || "Untitled", w.line || "", bs, p);
    env.track("piece", w.title || "", true);
  }
  function theaterPanel(){
    const th = W.theater, f = inFront(1.0), film = th.FILMS[th.pick] || {};
    const s = th.state;
    let bs;
    if (s === "none" || s === "prompt") bs = [{ label: "Sit down", main: true, run: () => { th.sitDown(); setTimeout(theaterPanel, 2600); } }, { label: "Close", run: hidePanel }];
    else if (s === "menu") bs = [{ label: "‹", run: () => { th.choose(-1); theaterPanel(); } }, { label: "Play", main: true, run: () => { th.playFilm(); hidePanel(); } }, { label: "›", run: () => { th.choose(1); theaterPanel(); } }, { label: "Stand up", run: () => { th.standUp(); hidePanel(); } }];
    else if (s === "playing") bs = [{ label: "Pause", main: true, run: () => { th.togglePause(); theaterPanel(); } }, { label: "Films", run: () => { th.backToFilms(); theaterPanel(); } }, { label: "Exit theater", run: () => { th.standUp(); hidePanel(); } }];
    else bs = [{ label: "Choose another film", main: true, run: () => { th.backToFilms(); theaterPanel(); } }, { label: "Exit theater", run: () => { th.standUp(); hidePanel(); } }];
    showPanelAt(f.pos, f.normal, s === "menu" ? film.title || "" : "Theater", s === "menu" ? "Now showing · " + (th.pick + 1) + " / " + th.FILMS.length : "", bs, "theater");
  }

  // the jukebox: point at it and pull the trigger
  function jukeboxPanel(){
    const mu = env.music; if (!mu || !W.jukebox) return;
    const s = mu.state(), f = inFront(0.9), redo = fn => () => { fn(); W.jukebox.choose(); setTimeout(jukeboxPanel, 60); };
    const bs = [
      { label: s.playing ? "Pause" : "Play", main: true, run: redo(() => { if (!s.started) mu.play(s.track >= 0 ? s.track : 0); else mu.toggle(); }) },
      { label: "Next", run: redo(() => mu.next()) },
      { label: "Shuffle play", run: redo(() => { mu.shufflePlay(); env.track("jukebox_shuffle", "shuffle play vr", false); }) },
      { label: "Close", run: hidePanel },
    ];
    showPanelAt(f.pos, f.normal, s.started ? s.title : "Jukebox", "Soundtrack by Valery Karbia" + (s.started ? (s.playing ? " · playing" : " · paused") : ""), bs, "jukebox");
    env.track("jukebox_open", "vr", true);
  }
  api.jukeboxPanel = jukeboxPanel;

  /* ---------- pointing and pulling the trigger ---------- */
  const ray = new THREE.Raycaster(), m4 = new THREE.Matrix4();
  function aim(c){ m4.identity().extractRotation(c.matrixWorld); ray.ray.origin.setFromMatrixPosition(c.matrixWorld); ray.ray.direction.set(0, 0, -1).applyMatrix4(m4); ray.far = 30; return ray; }
  function select(c){
    const r = aim(c);
    if (panel.visible){
      const h = r.intersectObject(panel, false)[0];
      if (h){ const px = h.uv.x * 1024, py = (1 - h.uv.y) * 640; const b = pBtns.find(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h); if (b) b.run(); return; }
    }
    if (W.theater.locked() || (W.cam.x > L.theater.x0 + 0.5 && W.theater.state !== "none")){ theaterPanel(); return; }
    const h = W.player.hitRay(r);
    if (!h){ if (W.cam.x > L.theater.x0 + 0.5) theaterPanel(); return; }
    if (h.type === "piece" || h.type === "text" || h.type === "btn") piecePanel(W.pieces[h.i !== undefined ? h.i : W.pieces.indexOf(h.p)]);
    else if (h.type === "floor") teleport(h.point.x, h.point.z);
    else if (h.type === "jukebox") jukeboxPanel();
    else if (h.type === "album"){ showPanelAt(inFront(0.9).pos, inFront(0.9).normal, "While We're Here", "The scrapbook opens outside VR.", [{ label: "Open it", main: true, run: () => { const s = session; hidePanel(); const go = () => W.scrapbook.sit(h.bench); if (s) s.end().then(go); else go(); } }, { label: "Close", run: hidePanel }], "album"); }
  }
  function teleport(x, z){
    if (W.theater.locked() || nav.blocked(x, z)) return false;
    W.cam.x = x; W.cam.z = z; hidePanel(); return true;
  }

  /* ---------- sticks: walk, snap turn, teleport arc ---------- */
  const arcPts = new Float32Array(40 * 3), arcGeo = new THREE.BufferGeometry(); arcGeo.setAttribute("position", new THREE.BufferAttribute(arcPts, 3));
  const arc = new THREE.Line(arcGeo, new THREE.LineBasicMaterial({ color: 0x7fffd4 })); arc.visible = false; arc.frustumCulled = false; scene.add(arc);
  const ringM = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.28, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7fffd4, toneMapped: false })); ringM.visible = false; scene.add(ringM);
  let turnLatch = false, aiming = null;
  function arcFrom(c){
    const r = aim(c), p = r.ray.origin.clone(), v = r.ray.direction.clone().multiplyScalar(7.5); let hit = null, n = 0;
    for (let i = 0; i < 40; i++){
      arcPts[i * 3] = p.x; arcPts[i * 3 + 1] = p.y; arcPts[i * 3 + 2] = p.z; n = i;
      const fy = nav.floorY(p.x, p.z);
      if (p.y <= fy && i > 0){ hit = new THREE.Vector3(p.x, fy, p.z); break; }
      p.addScaledVector(v, 0.03); v.y -= 9.81 * 0.03;
    }
    for (let i = n + 1; i < 40; i++){ arcPts[i * 3] = p.x; arcPts[i * 3 + 1] = p.y; arcPts[i * 3 + 2] = p.z; }
    arcGeo.attributes.position.needsUpdate = true;
    return hit && !nav.blocked(hit.x, hit.z) ? hit : null;
  }
  api.step = dt => {
    if (!renderer.xr.isPresenting){ arc.visible = ringM.visible = false; return; }
    const cam = renderer.xr.getCamera(); cam.getWorldDirection(headDir); headDir.y = 0; headDir.normalize();
    for (const c of ctrls){
      const gp = c.userData.gamepad; if (!gp || !gp.axes) continue;
      const ax = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] || 0, ay = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] || 0;
      const left = c.userData.hand === "left";
      if (W.theater.locked()) continue;
      if (left){
        if (Math.hypot(ax, ay) > 0.15){
          const sp = 2.0 * dt, fx = headDir.x, fz = headDir.z;
          const dx = (fx * -ay + -fz * ax) * sp, dz = (fz * -ay + fx * ax) * sp;
          if (!nav.blocked(W.cam.x + dx, W.cam.z)) W.cam.x += dx; if (!nav.blocked(W.cam.x, W.cam.z + dz)) W.cam.z += dz;
        }
      } else {
        if (Math.abs(ax) > 0.7 && !turnLatch){ turnLatch = true; W.cam.yaw += Math.sign(ax) * Math.PI / 6; }
        if (Math.abs(ax) < 0.3) turnLatch = false;
        if (ay < -0.6){ aiming = arcFrom(c); arc.visible = true; ringM.visible = !!aiming; if (aiming) ringM.position.copy(aiming).add(new THREE.Vector3(0, 0.01, 0)); }
        else if (arc.visible){ arc.visible = false; ringM.visible = false; if (aiming) teleport(aiming.x, aiming.z); aiming = null; }
      }
    }
    if (pFor === "theater" && W.theater.state === "playing" && panel.visible && !W.theater.info().paused){ /* keep it up until they choose */ }
  };
  api.enter = () => btn.click();
  api.select = i => select(ctrls[i || 0]);
  api.panel = () => ({ visible: panel.visible, buttons: pBtns.length, for: pFor && pFor.work ? pFor.work.title : pFor });
  api.pressPanel = label => { /* for tests: press a panel button by its index */ const b = pBtns[label]; if (b) b.run(); };
  api.teleport = teleport;
  return api;
}
