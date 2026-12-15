// "While We're Here": a black linen album on each bench. Sit down and it opens on your lap.
// Pages turn with a real curl (drag or swipe the corner, click the page edges, or use the arrow keys),
// and every photo can be looked at closer; the stills that are for sale can be ordered from there.
import * as THREE from "three";
import { patch } from "./mats.js";

const PW = 0.30, PH = 0.34, CW = 1024, CH = Math.round(CW * PH / PW);   // a page, in metres and in canvas pixels
const HAND = '"Caveat", "Segoe Print", "Bradley Hand", cursive';
const SERIF = '"Bodoni Moda","Didot","Bodoni 72",Georgia,serif';
const TILT = 35 * Math.PI / 180;

export async function createScrapbook(W){
  const { L, env, scene, REDUCED } = W;
  const base = env.base;
  const data = await fetch(base + "media/gallery/scrapbook.json?v=" + env.v).then(r => r.json()).catch(() => null);
  const api = { open: false, seated: false, step(){}, key(){ return false; }, sit(){}, close(){}, near(){ return -1; }, state(){ return null; } };
  if (!data || !data.photos || !data.photos.length) return api;
  try { const f = new FontFace("Caveat", `url(${base}media/gallery/fonts/caveat-500-latin.woff2)`, { weight: "500" }); document.fonts.add(await f.load()); } catch (_){}

  /* ---------- the pages ---------- */
  const photos = data.photos;
  const photoSides = Math.ceil(photos.length / 2);
  const sides = [{ kind: "endpaper" }, { kind: "title" }];
  for (let i = 0; i < photoSides; i++) sides.push({ kind: "photos", items: photos.slice(i * 2, i * 2 + 2).map((p, k) => ({ p, n: i * 2 + k })) });
  if (sides.length % 2 === 0) sides.push({ kind: "note" });
  sides.push({ kind: "end" });
  const SPREADS = sides.length / 2;
  const imgs = new Map(); let loading = false;
  function loadPhotos(){
    if (loading) return; loading = true;
    photos.forEach((p, i) => {
      const im = new Image(); im.decoding = "async";
      im.onload = () => { imgs.set(i, im); for (const [s, t] of texCache) if (sides[s].kind === "photos" && sides[s].items.some(it => it.n === i)) redraw(s, t); };
      im.src = base + p.src;
    });
  }
  // a little randomness that is the same every visit
  const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  function linen(x, w, h, dark){
    x.fillStyle = dark; x.fillRect(0, 0, w, h);
    x.globalAlpha = 0.05;
    for (let i = 0; i < 1400; i++){ x.fillStyle = i % 2 ? "#fff" : "#000"; x.fillRect(rnd(i, 1) * w, rnd(i, 2) * h, 1 + rnd(i, 3) * 3, 1); x.fillRect(rnd(i, 4) * w, rnd(i, 5) * h, 1, 1 + rnd(i, 6) * 3); }
    x.globalAlpha = 1;
  }
  function paper(x, w, h, left){
    x.fillStyle = "#121212"; x.fillRect(0, 0, w, h);
    x.globalAlpha = 0.035; for (let i = 0; i < 900; i++){ x.fillStyle = "#fff"; x.fillRect(rnd(i, 7) * w, rnd(i, 8) * h, 1, 1); } x.globalAlpha = 1;
    // the gutter: a soft shadow where the page bends into the spine
    const g = left ? x.createLinearGradient(w, 0, w - 140, 0) : x.createLinearGradient(0, 0, 140, 0);
    g.addColorStop(0, "rgba(0,0,0,0.55)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, w, h);
  }
  function hand(x, text, cx, y, size, maxW, align){
    x.font = `500 ${size}px ${HAND}`; x.fillStyle = "#f1efe9"; x.textAlign = align || "center"; x.textBaseline = "alphabetic";
    const words = String(text).split(" "), lines = []; let cur = "";
    for (const w of words){ const t = cur ? cur + " " + w : w; if (cur && x.measureText(t).width > maxW){ lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    lines.forEach((l, i) => x.fillText(l, cx, y + i * size * 1.05));
    return lines.length * size * 1.05;
  }
  const layouts = [];   // per side: [{ x0, y0, x1, y1, n | action }] in 0..1 page coordinates
  function drawSide(s, x){
    const S = sides[s], left = s % 2 === 0, hits = [];
    x.save(); x.textAlign = "center";
    if (S.kind === "endpaper"){ linen(x, CW, CH, "#0c0c0c"); x.fillStyle = "rgba(255,255,255,0.08)"; x.font = `500 60px ${HAND}`; x.fillText("21", CW / 2, CH / 2); }
    else paper(x, CW, CH, left);
    if (S.kind === "title"){
      x.font = `500 150px ${HAND}`; x.fillStyle = "#f4f2ec";
      x.save(); x.translate(CW / 2, CH * 0.40); x.rotate(-0.03); x.fillText(data.title || "While We're Here", 0, 0); x.restore();
      x.font = `500 66px ${HAND}`; x.fillStyle = "#d9d6cf"; x.fillText(data.byline || "a film by Ben Tipper", CW / 2, CH * 0.40 + 120);
      x.font = `400 36px ${SERIF}`; x.fillStyle = "#a9a7a1"; x.letterSpacing = "8px"; x.fillText((data.place || "21 Galleries").toUpperCase(), CW / 2, CH * 0.86); x.letterSpacing = "0px";
      x.strokeStyle = "rgba(240,238,232,0.5)"; x.lineWidth = 2; x.beginPath(); x.moveTo(CW / 2 - 90, CH * 0.40 + 175); x.lineTo(CW / 2 + 90, CH * 0.40 + 175); x.stroke();
    }
    if (S.kind === "photos"){
      S.items.forEach((it, k) => {
        const p = it.p, im = imgs.get(it.n), r = (rnd(it.n, 9) - 0.5) * 0.045, ox = (k % 2 ? 1 : -1) * (14 + rnd(it.n, 10) * 30);
        const asp = im ? im.naturalWidth / im.naturalHeight : 2.39;
        let pw = 760, ph = pw / asp; if (ph > 330){ ph = 330; pw = ph * asp; }
        const B = 16, cx = CW / 2 + ox, cy = 90 + k * 540 + (ph + 2 * B) / 2;
        x.save(); x.translate(cx, cy); x.rotate(r);
        x.shadowColor = "rgba(0,0,0,0.6)"; x.shadowBlur = 18; x.shadowOffsetY = 6;
        x.fillStyle = "#f6f4ee"; x.fillRect(-pw / 2 - B, -ph / 2 - B, pw + 2 * B, ph + 2 * B);
        x.shadowColor = "transparent";
        if (im) x.drawImage(im, -pw / 2, -ph / 2, pw, ph); else { x.fillStyle = "#2a2a2a"; x.fillRect(-pw / 2, -ph / 2, pw, ph); }
        if ((it.n + s) % 2){        // black photo corners
          x.fillStyle = "#0b0b0b";
          for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]){
            const X = sx * (pw / 2 + B + 2), Y = sy * (ph / 2 + B + 2);
            x.beginPath(); x.moveTo(X, Y); x.lineTo(X - sx * 62, Y); x.lineTo(X, Y - sy * 62); x.closePath(); x.fill();
            x.strokeStyle = "rgba(255,255,255,0.08)"; x.lineWidth = 2; x.stroke();
          }
        } else {                     // two strips of tape
          x.fillStyle = "rgba(232,222,196,0.72)";
          for (const sx of [-1, 1]){ x.save(); x.translate(sx * (pw / 2 - 20), -ph / 2 - B + 4); x.rotate(sx * 0.5 + (rnd(it.n, 11) - 0.5) * 0.2); x.fillRect(-60, -18, 120, 36); x.restore(); }
        }
        x.restore();
        const capY = cy + ph / 2 + B + 62;
        hand(x, p.tc + "  —  " + p.caption, CW / 2 + ox * 0.6, capY, 46, 820);
        if (p.still){ x.font = `500 34px ${HAND}`; x.fillStyle = "#c9c4b8"; x.fillText("print available", CW / 2 + ox * 0.6 + 320, capY + 50); }
        const hw = (pw / 2 + B) / CW, hh = (ph / 2 + B) / CH;
        hits.push({ x0: cx / CW - hw, x1: cx / CW + hw, y0: cy / CH - hh, y1: cy / CH + hh, n: it.n });
      });
    }
    if (S.kind === "note"){
      x.save(); x.translate(CW / 2, CH * 0.42); x.rotate(-0.04);
      hand(x, "Ten of these are stills from the film you can have printed. Tap a photo to look closer.", 0, 0, 58, 760);
      x.restore();
    }
    if (S.kind === "end"){
      x.font = `500 84px ${HAND}`; x.fillStyle = "#f4f2ec"; x.fillText("Thanks for looking.", CW / 2, CH * 0.24);
      const btn = (label, y, action) => {
        x.font = `500 64px ${HAND}`; const w = x.measureText(label).width + 110, h = 120;
        x.strokeStyle = "#f4f2ec"; x.lineWidth = 4; x.save(); x.translate(CW / 2, y); x.rotate((rnd(y, 3) - 0.5) * 0.03);
        x.strokeRect(-w / 2, -h / 2, w, h); x.fillStyle = "#f4f2ec"; x.fillText(label, 0, 20); x.restore();
        hits.push({ x0: (CW / 2 - w / 2) / CW, x1: (CW / 2 + w / 2) / CW, y0: (y - h / 2) / CH, y1: (y + h / 2) / CH, action });
      };
      btn("Watch the film", CH * 0.46, "film"); btn("Get a still printed", CH * 0.64, "prints");
      x.font = `400 30px ${SERIF}`; x.fillStyle = "#8d8a84"; x.letterSpacing = "6px"; x.fillText("21 GALLERIES", CW / 2, CH * 0.9); x.letterSpacing = "0px";
    }
    x.restore();
    layouts[s] = hits;
  }
  const texCache = new Map();
  function redraw(s, t){ const c = t.image, x = c.getContext("2d"); drawSide(s, x); t.needsUpdate = true; }
  function sideTex(s){
    if (texCache.has(s)){ const t = texCache.get(s); texCache.delete(s); texCache.set(s, t); return t; }
    const c = document.createElement("canvas"); c.width = CW; c.height = CH;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    redraw(s, t); texCache.set(s, t);
    while (texCache.size > 8){ const [k, old] = texCache.entries().next().value; texCache.delete(k); old.dispose(); }
    return t;
  }
  for (let s = 0; s < sides.length; s++) if (!layouts[s]) layouts[s] = [];

  /* ---------- the closed albums on the benches ---------- */
  const tex = W.M.tex;
  const coverC = document.createElement("canvas"); coverC.width = 1024; coverC.height = Math.round(1024 * 0.35 / 0.31);
  { const x = coverC.getContext("2d"); linen(x, coverC.width, coverC.height, "#141414");
    x.textAlign = "center"; x.font = `500 104px ${HAND}`;
    const ty = coverC.height * 0.42;
    x.fillStyle = "rgba(255,255,255,0.10)"; x.fillText(data.title || "While We're Here", coverC.width / 2 + 2, ty + 3);   // pressed in: a light lower edge
    x.fillStyle = "rgba(0,0,0,0.85)"; x.fillText(data.title || "While We're Here", coverC.width / 2, ty);
    x.font = `400 26px ${SERIF}`; x.letterSpacing = "8px"; x.fillStyle = "rgba(255,255,255,0.08)"; x.fillText("21 GALLERIES", coverC.width / 2 + 1, coverC.height * 0.86 + 2); x.fillStyle = "rgba(0,0,0,0.8)"; x.fillText("21 GALLERIES", coverC.width / 2, coverC.height * 0.86); }
  const coverTex = new THREE.CanvasTexture(coverC); coverTex.colorSpace = THREE.SRGBColorSpace; coverTex.anisotropy = 8;
  const nor = tex.linen_nor ? tex.linen_nor.clone() : null; if (nor){ nor.wrapS = nor.wrapT = THREE.RepeatWrapping; nor.repeat.set(3, 3); nor.needsUpdate = true; }
  const lit = (m, amb, key) => {
    m.userData.key = (m.userData.key || "") + "book" + amb + "_" + key;
    return patch(m, sh => {
      sh.uniforms.uKeyDir = { value: new THREE.Vector3(0.2, 1, 0.3).normalize() };
      sh.fragmentShader = "uniform vec3 uKeyDir;\n" + sh.fragmentShader.replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
  irradiance += vec3(${amb.toFixed(2)}) + vec3(1.0, 0.92, 0.82) * ${key.toFixed(2)} * max(dot(normal, normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz)), 0.0);`);
    });
  };
  const linenMat = lit(new THREE.MeshStandardMaterial({ map: coverTex, normalMap: nor, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92 }), 0.5, 1.6);
  const plainLinen = lit(new THREE.MeshStandardMaterial({ color: 0x151515, normalMap: nor, roughness: 0.92 }), 0.5, 1.6);
  const edgeMat = lit(new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.9 }), 0.5, 1.4);
  const albums = [];
  L.benches.forEach((b, i) => {
    const fwd = new THREE.Vector3(Math.sin(b.yaw), 0, -Math.cos(b.yaw)), right = new THREE.Vector3(Math.cos(b.yaw), 0, Math.sin(b.yaw));
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.045, 0.35), [edgeMat, edgeMat, linenMat, plainLinen, edgeMat, edgeMat]);
    const p = new THREE.Vector3(b.x, L.bench.seat + 0.0225, b.z).addScaledVector(right, 0.62).addScaledVector(fwd, 0.02);
    m.position.copy(p); m.rotation.y = -b.yaw + (rnd(i, 1) - 0.5) * 0.35;
    m.userData.album = i; scene.add(m); albums.push({ m, b, fwd, right });
  });

  /* ---------- the open album ---------- */
  const book = new THREE.Group(); book.visible = false; scene.add(book);
  const pageMat = () => lit(new THREE.MeshStandardMaterial({ roughness: 0.85, color: 0xffffff }), 1.15, 1.25);
  const leftP = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), pageMat()); leftP.position.set(-PW / 2, 0, 0.012); book.add(leftP);
  const rightP = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), pageMat()); rightP.position.set(PW / 2, 0, 0.012); book.add(rightP);
  leftP.userData.side = 0; rightP.userData.side = 1;
  const board = new THREE.Mesh(new THREE.BoxGeometry(2 * PW + 0.026, PH + 0.024, 0.006), plainLinen); board.position.z = -0.003; book.add(board);
  const blockMat = lit(new THREE.MeshStandardMaterial({ color: 0x202020, roughness: 0.9 }), 0.6, 1.2);
  const blockL = new THREE.Mesh(new THREE.BoxGeometry(PW - 0.004, PH - 0.004, 1), blockMat), blockR = blockL.clone();
  book.add(blockL, blockR);
  // the turning leaf: bent along its width by the vertex shader
  const leafGeo = new THREE.PlaneGeometry(PW, PH, 40, 6); leafGeo.translate(PW / 2, 0, 0);
  const LU = { uP: { value: 0 }, uCurl: { value: 0 }, uCorner: { value: 0 }, uBack: { value: null } };
  const leafMat = lit(new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), 1.0, 1.35);
  leafMat.userData.key += "leaf";
  patch(leafMat, sh => {
    Object.assign(sh.uniforms, LU);
    const bend = `
      float sx = position.x, vy = position.y / ${(PH / 2).toFixed(4)};
      float a = 3.14159265 * uP;
      float b = (uCurl * sin(3.14159265 * uP) * (1.0 + uCorner * (-vy))) / ${PW.toFixed(4)};
      float th = a + b * sx;
      vec2 xz = abs(b) < 1e-4 ? vec2(sx * cos(a), sx * sin(a)) : vec2((sin(th) - sin(a)) / b, (cos(a) - cos(th)) / b);
      vec3 bentN = vec3(-sin(th), 0.0, cos(th));`;
    sh.vertexShader = "uniform float uP, uCurl, uCorner;\n" + sh.vertexShader
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n" + bend + "\n objectNormal = bentN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n transformed = vec3(xz.x, position.y, xz.y + 0.0005);");
    sh.fragmentShader = "uniform sampler2D uBack;\n" + sh.fragmentShader.replace("#include <map_fragment>", `
  vec4 sampledDiffuseColor = gl_FrontFacing ? texture2D(map, vMapUv) : texture2D(uBack, vec2(1.0 - vMapUv.x, vMapUv.y));
  diffuseColor *= sampledDiffuseColor;`);
  });
  const leaf = new THREE.Mesh(leafGeo, leafMat); leaf.visible = false; leaf.frustumCulled = false; book.add(leaf);
  // the soft shadow the lifting page throws on the page under it
  const shC = document.createElement("canvas"); shC.width = 256; shC.height = 8;
  { const x = shC.getContext("2d"), g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, "rgba(0,0,0,0.0)"); g.addColorStop(0.7, "rgba(0,0,0,0.55)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 256, 8); }
  const shTex = new THREE.CanvasTexture(shC);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, PH), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0 }));
  shadow.renderOrder = 3; book.add(shadow);

  let spread = 0, turning = null, bench = -1, focus = 0;   // focus: 0 both pages, -1 left page, 1 right page (tall phone screens)
  const total = sides.length;
  function setPages(){
    leftP.material.map = sideTex(2 * spread); leftP.material.needsUpdate = true; leftP.userData.s = 2 * spread;
    rightP.material.map = sideTex(2 * spread + 1); rightP.material.needsUpdate = true; rightP.userData.s = 2 * spread + 1;
    const turnedFrac = spread / (SPREADS - 1 || 1);
    const tL = 0.002 + 0.012 * turnedFrac, tR = 0.002 + 0.012 * (1 - turnedFrac);
    blockL.scale.z = tL; blockL.position.set(-PW / 2, 0, tL / 2); blockR.scale.z = tR; blockR.position.set(PW / 2, 0, tR / 2);
    leftP.position.z = tL + 0.0006; rightP.position.z = tR + 0.0006;
    // prefetch the next pages
    if (2 * spread + 3 < total) sideTex(2 * spread + 3); if (2 * spread + 2 < total) sideTex(2 * spread + 2);
    updateDom();
  }
  function startTurn(dir, dragging){
    if (turning) return false;
    const to = spread + dir; if (to < 0 || to >= SPREADS) return false;
    const front = dir > 0 ? 2 * spread + 1 : 2 * to + 1, back = dir > 0 ? 2 * to : 2 * spread;
    leafMat.map = sideTex(front); LU.uBack.value = sideTex(back); leafMat.needsUpdate = true;
    if (dir > 0){ rightP.material.map = sideTex(2 * to + 1); rightP.userData.s = 2 * to + 1; }
    else { leftP.material.map = sideTex(2 * to); leftP.userData.s = 2 * to; }
    rightP.material.needsUpdate = leftP.material.needsUpdate = true;
    leaf.position.z = Math.max(leftP.position.z, rightP.position.z) + 0.001;
    turning = { dir, to, p: dir > 0 ? 0 : 1, goal: null, dragging: !!dragging, v: 0 };
    LU.uP.value = turning.p; leaf.visible = true; LU.uCorner.value = dragging ? 0.5 : 0.15;
    W.audio.pageTurn();
    return true;
  }
  function finishTurn(done){
    const t = turning; turning = null; leaf.visible = false; shadow.material.opacity = 0;
    if (done){ spread = t.to; env.track("scrapbook", "page " + (spread + 1), true); }
    setPages();
    if (done && tall()) setFocus(t.dir > 0 ? -1 : 1);
  }
  function turn(dir){
    if (turning){ return; }
    if (tall()){
      // on a tall phone screen you see one page at a time: move across the spread first, then turn
      if (dir > 0 && focus === -1){ setFocus(1); return; }
      if (dir < 0 && focus === 1){ setFocus(-1); return; }
    }
    if (!startTurn(dir)) return;
    if (REDUCED){ finishTurn(true); return; }
    turning.goal = dir > 0 ? 1 : 0;
  }
  function stepTurn(dt){
    if (!turning) return;
    const t = turning;
    if (t.goal !== null){
      const sp = 1 / 0.75; t.p += Math.sign(t.goal - t.p) * Math.min(Math.abs(t.goal - t.p), sp * dt * (0.35 + 1.3 * Math.sin(Math.PI * Math.min(1, Math.max(0.05, t.p)))));
      if (Math.abs(t.goal - t.p) < 1e-3){ const done = (t.goal === 1) === (t.dir > 0); t.p = t.goal; LU.uP.value = t.p; finishTurn(done); return; }
    }
    LU.uP.value = t.p; LU.uCurl.value = t.dragging ? -1.1 : -0.8;
    // the shadow lies on the page being uncovered
    const p = t.p, s = Math.sin(Math.PI * p), reach = Math.abs(Math.cos(Math.PI * p)) * PW;
    shadow.material.opacity = 0.75 * s;
    if (p < 0.5){ shadow.scale.x = Math.max(0.001, PW - reach + 0.06); shadow.position.set(reach + shadow.scale.x / 2 - 0.03, 0, rightP.position.z + 0.0004); shadow.rotation.y = 0; }
    else { shadow.scale.x = Math.max(0.001, PW - reach + 0.06); shadow.position.set(-(reach + shadow.scale.x / 2 - 0.03), 0, leftP.position.z + 0.0004); shadow.rotation.z = 0; }
    shadow.scale.y = 1; shadow.material.map.repeat.x = p < 0.5 ? -1 : 1; shadow.material.map.offset.x = p < 0.5 ? 1 : 0;
  }

  /* ---------- sitting down with it ---------- */
  const tall = () => W.aspect() < 0.8;
  const pose = { T: new THREE.Vector3(), N: new THREE.Vector3(), X: new THREE.Vector3(), Y: new THREE.Vector3() };
  function placeBook(i){
    const a = albums[i], up = new THREE.Vector3(0, 1, 0);
    pose.X.copy(a.right); pose.N.copy(up).multiplyScalar(Math.cos(TILT)).addScaledVector(a.fwd, -Math.sin(TILT));
    pose.Y.copy(a.fwd).multiplyScalar(Math.cos(TILT)).addScaledVector(up, Math.sin(TILT));
    pose.T.set(a.b.x, 0.70, a.b.z).addScaledVector(a.fwd, 0.36);
    const m = new THREE.Matrix4().makeBasis(pose.X, pose.Y, pose.N).setPosition(pose.T);
    book.matrixAutoUpdate = false; book.matrix.copy(m); book.matrixWorldNeedsUpdate = true;
  }
  function viewPose(){
    const th = Math.tan(W.fov() / 2), a = W.aspect();
    const w = focus ? PW + 0.03 : 2 * PW + 0.05, h = PH + 0.05;
    // a margin round the book, so it reads as an object on your lap, with room below it for the page buttons
    const d = Math.max(w / 2 / (th * a), h / 2 / th) * (focus ? 1.14 : 1.3);
    const T = pose.T.clone().addScaledVector(pose.X, focus * PW / 2).addScaledVector(pose.Y, -0.035), P = T.clone().addScaledVector(pose.N, d), dir = T.clone().sub(P);
    return { x: P.x, z: P.z, eye: P.y, yaw: Math.atan2(dir.x, -dir.z), pitch: Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) };
  }
  function setFocus(f){ focus = f; if (api.seated) W.glide([viewPose()], () => {}, { shift: true }); updateDom(); }
  let lastAspect = 0;
  function sit(i){
    if (api.open || W.theater.state !== "none") return;
    const a = albums[i]; if (!a) return;
    api.open = true; bench = i; spread = 0; focus = tall() ? 1 : 0; loadPhotos();
    env.track("scrapbook", "opened", true); prompt.hidden = true; env.hint.classList.add("gone");
    const stand = new THREE.Vector3(a.b.x, 0, a.b.z).addScaledVector(a.fwd, 0.95);
    placeBook(i);
    const go = () => {
      a.m.visible = false; book.visible = true; setPages();
      lastAspect = W.aspect();
      W.glide([viewPose()], () => { api.seated = true; showDom(true); });
      api.seated = true;   // no walking while sitting down
    };
    if (Math.hypot(W.cam.x - stand.x, W.cam.z - stand.z) > 0.3) W.player.routeTo(stand.x, stand.z, Math.atan2(-a.fwd.x, a.fwd.z), go); else go();
  }
  function close(now){
    if (!api.open) return;
    if (turning) finishTurn(false);
    const a = albums[bench]; zoomClose();
    showDom(false); api.seated = false; api.open = false;
    book.visible = false; if (a) a.m.visible = true;
    if (a && !now){ const st = new THREE.Vector3(a.b.x, 0, a.b.z).addScaledVector(a.fwd, 0.95); W.glide([{ x: st.x, z: st.z, yaw: Math.atan2(a.fwd.x, -a.fwd.z) + Math.PI, pitch: 0, eye: L.eye }], () => {}); }
    bench = -1;
  }

  /* ---------- the controls around it (and for keyboards and screen readers) ---------- */
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const prompt = el("div", "sb-prompt"); prompt.hidden = true;
  const promptBtn = el("button", "th-btn th-main", "Sit down and look through it"); promptBtn.type = "button";
  prompt.append(el("p", "", "“While We’re Here”, a scrapbook from the film."), promptBtn); env.root.appendChild(prompt);
  promptBtn.addEventListener("click", () => { const n = nearBench(); if (n !== -1) sit(n); });
  const bar = el("div", "sb-bar"); bar.hidden = true; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Scrapbook");
  const prev = el("button", "th-btn", "‹ Back"); prev.type = "button"; prev.setAttribute("aria-label", "Previous page");
  const pageNo = el("span", "sb-page"); pageNo.setAttribute("aria-live", "polite");
  const next = el("button", "th-btn th-main", "Next ›"); next.type = "button"; next.setAttribute("aria-label", "Next page");
  const look = el("span", "sb-look"); look.setAttribute("role", "group"); look.setAttribute("aria-label", "Photos on these pages");
  const stand = el("button", "th-btn th-quiet", "Stand up"); stand.type = "button";
  const endBtns = el("span", "sb-end"); const bFilm = el("button", "th-btn", "Watch the film"), bPrints = el("button", "th-btn", "Get a still printed");
  bFilm.type = bPrints.type = "button"; endBtns.append(bFilm, bPrints);
  bar.append(prev, pageNo, next, look, endBtns, stand); env.root.appendChild(bar);
  prev.addEventListener("click", () => turn(-1)); next.addEventListener("click", () => turn(1)); stand.addEventListener("click", () => close());
  bFilm.addEventListener("click", () => action("film")); bPrints.addEventListener("click", () => action("prints"));
  // looking closer at a photo
  const zoom = el("div", "sb-zoom"); zoom.hidden = true; zoom.setAttribute("role", "dialog"); zoom.setAttribute("aria-modal", "false"); zoom.setAttribute("aria-label", "Photo");
  const zImg = el("img"), zCap = el("p", "sb-zcap"), zRow = el("div", "th-row"), zBuy = el("button", "th-btn th-main", "Get this still printed"), zClose = el("button", "th-btn", "Close");
  zBuy.type = zClose.type = "button"; zRow.append(zBuy, zClose); zoom.append(zImg, zCap, zRow); env.root.appendChild(zoom);
  let zoomN = -1;
  function zoomOpen(n){
    const p = photos[n]; zoomN = n; zImg.src = base + p.src; zImg.alt = p.caption; zCap.textContent = p.tc + "  ·  " + p.caption;
    const st = p.still && (env.STILLS || []).find(s => s.print && s.print.slug === p.still); zBuy.hidden = !st;
    zoom.hidden = false; env.track("scrapbook", "zoom: " + p.tc, true); zClose.focus();
  }
  function zoomClose(){ if (zoom.hidden) return; zoom.hidden = true; zoomN = -1; }
  zClose.addEventListener("click", () => { zoomClose(); next.focus(); });
  zoom.addEventListener("click", e => { if (e.target === zoom) zoomClose(); });
  zBuy.addEventListener("click", () => { const p = photos[zoomN], st = (env.STILLS || []).find(s => s.print && s.print.slug === p.still); if (st) env.openPurchase(st); });
  function action(a){
    if (a === "film"){
      close(true);
      const i = W.theater.FILMS.findIndex(f => /While We/.test(f.title));
      W.theater.watch(i < 0 ? 0 : i);
    } else if (a === "prints"){ close(true); env.leave("stills"); }
  }
  function updateDom(){
    // one page at a time on a tall phone screen, so count pages there (the first left page is the blank endpaper)
    pageNo.textContent = tall() ? "Page " + (2 * spread + (focus === 1 ? 1 : 0)) + " of " + (2 * SPREADS - 1) : "Page " + (spread + 1) + " of " + SPREADS;
    prev.disabled = spread === 0 && !(tall() && focus === 1); next.disabled = spread === SPREADS - 1 && !(tall() && focus === -1);
    look.replaceChildren();
    const vis = tall() ? [2 * spread + (focus === 1 ? 1 : 0)] : [2 * spread, 2 * spread + 1];
    for (const s of vis) for (const h of layouts[s] || []) if (h.n !== undefined){
      const p = photos[h.n], b = el("button", "sb-ph", String(h.n + 1)); b.type = "button";
      b.setAttribute("aria-label", "Look closer: " + p.tc + ", " + p.caption + (p.still ? ". Print available." : ""));
      b.addEventListener("click", () => zoomOpen(h.n)); look.appendChild(b);
    }
    endBtns.hidden = !vis.some(s => sides[s] && sides[s].kind === "end");
  }
  function showDom(on){ bar.hidden = !on; env.stick.hidden = on || W.xr(); if (on) setTimeout(() => next.focus({ preventScroll: true }), 50); else zoomClose(); }

  /* ---------- touching the pages ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pageHit(cx, cy){
    const rc = env.canvas.getBoundingClientRect(); ndc.set((cx - rc.left) / rc.width * 2 - 1, 1 - (cy - rc.top) / rc.height * 2);
    ray.setFromCamera(ndc, W.camera);
    const h = ray.intersectObjects([leftP, rightP], false)[0]; if (!h) return null;
    return { s: h.object.userData.s, u: h.uv.x, v: 1 - h.uv.y, right: h.object === rightP, point: h.point };
  }
  let drag = null;
  env.canvas.addEventListener("pointerdown", e => {
    if (!api.seated || W.gliding() || !zoom.hidden) return;
    const h = pageHit(e.clientX, e.clientY);
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, h, turning: false, lastX: e.clientX, t: performance.now(), v: 0 };
    try { env.canvas.setPointerCapture(e.pointerId); } catch (_){}
  });
  env.canvas.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0, now = performance.now();
    drag.v = (e.clientX - drag.lastX) / Math.max(1, now - drag.t); drag.lastX = e.clientX; drag.t = now;
    if (!drag.turning && Math.abs(dx) > 12 && !turning){
      const dir = dx < 0 ? 1 : -1;
      if (tall() && ((dir > 0 && focus === -1) || (dir < 0 && focus === 1))){ drag.pan = dir; drag.turning = true; return; }
      if (startTurn(dir, true)){ drag.turning = true; drag.dir = dir; }
    }
    if (drag.turning && turning && !drag.pan){
      const w = env.canvas.clientWidth * (tall() ? 0.9 : 0.55);
      turning.p = Math.max(0, Math.min(1, (turning.dir > 0 ? 0 : 1) + (-dx / w) * (turning.dir > 0 ? 1 : 1)));
      if (turning.dir < 0) turning.p = Math.max(0, Math.min(1, 1 - dx / w));
    }
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (d.pan){ setFocus(d.pan > 0 ? 1 : -1); return; }
    if (d.turning && turning){
      const fling = d.v * (turning.dir > 0 ? -1 : 1) > 0.4;
      const far = turning.dir > 0 ? turning.p > 0.4 : turning.p < 0.6;
      turning.goal = (far || fling) ? (turning.dir > 0 ? 1 : 0) : (turning.dir > 0 ? 0 : 1);
      if (REDUCED){ turning.p = turning.goal; }
      return;
    }
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 10 || !d.h) return;
    // a tap: a photo, a button on the last page, or the edge of a page
    const hit = (layouts[d.h.s] || []).find(r => d.h.u >= r.x0 && d.h.u <= r.x1 && d.h.v >= r.y0 && d.h.v <= r.y1);
    if (hit && hit.n !== undefined) zoomOpen(hit.n);
    else if (hit && hit.action) action(hit.action);
    else if (d.h.right && d.h.u > 0.78) turn(1);
    else if (!d.h.right && d.h.u < 0.22) turn(-1);
    else if (tall()) setFocus(d.h.right ? 1 : -1);
  };
  env.canvas.addEventListener("pointerup", endDrag); env.canvas.addEventListener("pointercancel", endDrag);
  env.canvas.addEventListener("pointermove", e => {
    if (!api.seated || drag || e.pointerType !== "mouse") return;
    const h = pageHit(e.clientX, e.clientY);
    const on = h && ((layouts[h.s] || []).some(r => h.u >= r.x0 && h.u <= r.x1 && h.v >= r.y0 && h.v <= r.y1) || (h.right && h.u > 0.78) || (!h.right && h.u < 0.22));
    env.canvas.classList.toggle("point", !!on);
  });

  function nearBench(){
    let best = -1, bd = 2.2;
    albums.forEach((a, i) => { const d = Math.hypot(W.cam.x - a.m.position.x, W.cam.z - a.m.position.z); if (d < bd){ bd = d; best = i; } });
    return best;
  }
  api.near = () => api.open ? -1 : nearBench();
  api.sit = sit; api.close = close;
  api.key = e => {
    if (!zoom.hidden){ if (e.code === "Escape"){ zoomClose(); return true; } return false; }
    if (e.code === "ArrowRight" || e.code === "PageDown"){ turn(1); e.preventDefault(); return true; }
    if (e.code === "ArrowLeft" || e.code === "PageUp"){ turn(-1); e.preventDefault(); return true; }
    return /^(Key[WASDQE]|Arrow(Up|Down))$/.test(e.code);
  };
  api.step = dt => {
    stepTurn(dt);
    const n = (!api.open && W.theater.state === "none" && !W.busy() && !W.xr() && !W.player.routing) ? nearBench() : -1;
    prompt.hidden = n === -1;
    if (api.seated && !W.gliding() && Math.abs(W.aspect() - lastAspect) > 0.05){ lastAspect = W.aspect(); if (!tall()) focus = 0; else if (!focus) focus = 1; W.jumpTo(viewPose()); updateDom(); }
  };
  api.turn = turn; api.zoom = zoomOpen; api.zoomClose = zoomClose; api.action = action;
  // where you sit, for your legs: the bench's middle, facing the way the bench faces
  api.lap = () => (api.seated && albums[bench]) ? { x: albums[bench].b.x, z: albums[bench].b.z, yaw: albums[bench].b.yaw, y: L.bench.seat } : null;
  api.state = () => ({ open: api.open, seated: api.seated, spread, spreads: SPREADS, focus, turning: !!turning, zoom: zoomN, sides: sides.length, page: pageNo.textContent, near: nearBench(), photos: photos.length });
  api.albums = albums.map(a => a.m);
  return api;
}
