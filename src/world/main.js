// The gallery world: loads the rooms baked in Blender, hangs the work, and runs everything you can do inside.
// Built into media/gallery/js/world.js by src/models/tools/pack_world.mjs. The page only loads it when someone walks in.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// a slightly warm white balance, before AgX: gallery light, not daylight
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  "vec3 AgXToneMapping( vec3 color ) {", "vec3 AgXToneMapping( vec3 color ) {\n\tcolor *= vec3( 1.0, 1.0, 0.99 );");
import L from "./layout.json";
import { Materials, boxProject, spotLit } from "./mats.js";
import { hangPiece, wallWords, canvasTex, drawCollectors, imageTexture, fitText, SERIF } from "./art.js";
import { createNav } from "./nav.js";
import { createWater } from "./water.js";
import { createAudio } from "./audio.js";
import { createTheater } from "./theater.js";
import { createPlayer } from "./player.js";
import { createScrapbook } from "./scrapbook.js";
import { createMap } from "./map.js";
import { createXR } from "./xr.js";
import { createJukebox } from "./jukebox.js";

const TIERS = ["high", "medium", "low"];
export function detectTier(renderer){
  try { const s = localStorage.getItem("21g-quality"); if (TIERS.includes(s)) return s; } catch (_){}
  return autoTier(renderer);
}
function autoTier(renderer){
  const coarse = matchMedia("(pointer: coarse)").matches;
  const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
  let gpu = "";
  try { const gl = renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info"); gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ""; } catch (_){}
  if (/SwiftShader|llvmpipe|Basic Render|softpipe/i.test(gpu)) return "low";
  if (coarse) return (mem <= 3 || cores <= 4) ? "low" : "medium";
  if (/Intel|Iris|UHD|HD Graphics|Mali|Adreno|PowerVR/i.test(gpu)) return "medium";
  return "high";
}
const TIER = {
  high:   { lm: 2048, scan: 2048, floor: 2048, env: 256, bloom: true,  water: "high",   aa: true,  px: 2.2e6, dpr: 2, ao: true },
  medium: { lm: 2048, scan: 2048, floor: 1024, env: 128, bloom: false, water: "medium", aa: true,  px: 1.5e6, dpr: 2 },
  low:    { lm: 1024, scan: 1024, floor: 1024, env: 0,   bloom: false, water: "low",    aa: false, px: 0.9e6, dpr: 1.5 },
};

export async function start(env){
  const base = env.base + "media/gallery/";
  const REDUCED = env.REDUCED;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas: env.canvas, antialias: true, powerPreference: "high-performance", alpha: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = Math.pow(2, 0.12);
  renderer.setClearColor(0xdfe2e4);
  let tier = detectTier(renderer), Q = TIER[tier];
  const autoQ = (() => { try { return !localStorage.getItem("21g-quality"); } catch (_){ return true; } })();
  if (coarse){ Q = Object.assign({}, Q, { scan: 1024, floor: 1024 }); }   // phones: 1024 scans, under the memory budget

  /* ---------- loading, with real progress ---------- */
  const files = await fetch(base + "files.json?v=" + env.v).then(r => r.json()).catch(() => ({}));
  const want = [];
  const add = (p, kind) => { want.push({ p, kind, size: files[p] || 300000 }); return p; };
  // the theater (its model and light) comes after the first view, so the hall opens sooner; see loadTheater below
  ["hall", "fountain", "visit", "legs", "jukebox"].forEach(n => add("models/" + n + ".glb", "glb"));
  const lmMan = await fetch(base + "lm/lightmaps.json?v=" + env.v).then(r => r.json());
  const pickSize = (sizes, n) => sizes.reduce((b, s) => Math.abs(s - n) < Math.abs(b - n) ? s : b, sizes[0]);
  // phones take the theater's light at 1024 (it is a dark room; this saves about 3 MB of download)
  const LMNAMES = { hall: Q.lm, fountain: 1024, visit: 1024 };
  const THEATER_LM = { theater_house: coarse ? 1024 : Q.lm, theater_aux: coarse ? 1024 : Q.lm };
  for (const [n, sz] of Object.entries(LMNAMES)) add(`lm/${n}_${pickSize(lmMan[n].sizes, sz)}.ktx2`, "ktx");
  const TEXN = {
    floor_col: Q.floor, floor_nor: 1024, floor_rough: 1024, wall_nor: coarse ? 512 : 1024, wall_rough: 512, oak_col: 1024, oak_nor: 512,
    leather_col: 1024, leather_nor: 512, linen_col: 512, linen_nor: 512, wool_col: 512, wool_nor: 512,
    fountain_col: Q.scan, fountain_nor: Q.scan, ducks_col: Q.scan, ducks_nor: Q.scan, fountain_rough: 1024, ducks_rough: 1024,
    legs_col: tier === "low" ? 512 : 1024, legs_nor: tier === "low" ? 512 : 1024, legs_rough: 512,
    jukebox_col: tier === "low" ? 1024 : 2048, jukebox_nor: Q.scan, jukebox_mask: 1024,   // the colour stays 2048 on phones: up close the jukebox fills the screen
  };
  const texPath = {}; for (const [n, s] of Object.entries(TEXN)) texPath[n] = add(`tex/${n}_${s}.ktx2`, "ktx");
  const IMG_W = 250000;   // what a picture counts for in the progress bar
  const works = env.ROOM ? env.ROOM.works : env.WORKS;
  const imgSrcs = env.WORKS.map(w => w.type === "video" ? w.poster : w.src);
  const roomSrcs = env.ROOM ? env.ROOM.works.map(w => w.src) : [];
  const visitSrcs = env.VISIT.map(w => w.src);
  const total = want.reduce((a, f) => a + f.size, 0) + (imgSrcs.length + roomSrcs.length + visitSrcs.length + 1) * IMG_W;
  let got = 0;
  const bump = n => { got += n; env.progress(Math.min(0.99, got / total)); };
  async function fetchBuf(f){
    const r = await fetch(base + f.p + "?s=" + (files[f.p] || 0)); if (!r.ok) throw new Error(f.p + " " + r.status);   // the size changes when the file does, so a new one is never stale
    if (!r.body || !r.body.getReader){ const b = await r.arrayBuffer(); bump(f.size); return b; }
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;){ const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; bump(value.length); }
    if (n < f.size) bump(f.size - n);
    const out = new Uint8Array(n); let o = 0; for (const p of parts){ out.set(p, o); o += p.length; } return out.buffer;
  }
  const loadImg = src => new Promise(res => {
    if (!src) { bump(IMG_W); return res(null); }
    const im = new Image(); if (/^https?:/.test(src)) im.crossOrigin = "anonymous";
    im.onload = () => { bump(IMG_W); res(im); }; im.onerror = () => { bump(IMG_W); res(null); }; im.src = src;
  });
  const ktx2 = new KTX2Loader().setTranscoderPath(base + "js/basis/").detectSupport(renderer);
  const gltfL = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  // three downloads at a time, so the first room is never waiting behind the last
  const results = {}; let qi = 0;
  async function worker(){ while (qi < want.length){ const f = want[qi++]; results[f.p] = await fetchBuf(f); } }
  const fonts = document.fonts ? Promise.race([
    Promise.all(["italic 400 90px", "700 38px", "400 48px"].map(f => document.fonts.load(f + ' "Bodoni Moda"'))),
    new Promise(r => setTimeout(r, 2500))]).catch(() => {}) : Promise.resolve();
  const [imgs, roomImgs, visitImgs, coverImg] = await Promise.all([
    Promise.all(imgSrcs.map(loadImg)), Promise.all(roomSrcs.map(loadImg)), Promise.all(visitSrcs.map(loadImg)), loadImg(base + "cover_512.jpg"),
    Promise.all([worker(), worker(), worker()]), fonts,
  ]);
  env.images = imgs;
  const parseKTX = p => new Promise((ok, no) => ktx2.parse(results[p], ok, no));
  const parseGLB = p => new Promise((ok, no) => gltfL.parse(results[p], base, ok, no));
  const tex = {};
  await Promise.all(Object.entries(texPath).map(async ([n, p]) => { tex[n] = await parseKTX(p); tex[n].anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); }));
  const lms = {};
  for (const n of Object.keys(LMNAMES)){
    const p = `lm/${n}_${pickSize(lmMan[n].sizes, LMNAMES[n])}.ktx2`, t = await parseKTX(p);
    t.channel = 1; lms[n] = { tex: t, intensity: Math.PI * lmMan[n].max, man: lmMan[n] };
  }
  const glbs = {};
  for (const n of ["hall", "fountain", "visit", "legs", "jukebox"]) glbs[n] = await parseGLB("models/" + n + ".glb");

  /* ---------- the scene ---------- */
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1.6, 0.05, 140);
  const rig = new THREE.Group(); rig.add(camera); scene.add(rig);   // in VR the headset moves the camera inside the rig
  const M = new Materials(tex, lms, Q);
  const groupOf = o => { while (o){ if (o.userData && o.userData.group) return o.userData.group; o = o.parent; } return ""; };
  const pickables = [];   // things a click can land on
  const floors = [];      // for VR teleport
  function adopt(root){
    const meshes = []; root.traverse(o => { if (o.isMesh) meshes.push(o); });
    for (const o of meshes){
      const g = groupOf(o), name = (o.material && o.material.name) || "";
      o.material = M.make(name, g);
      o.matrixAutoUpdate = false; o.updateMatrix();
      if (/^(OakFloor|Carpet|Paving)/.test(name)) floors.push(o);
      if (g === "glass"){ o.renderOrder = 5; }
    }
    scene.add(root); root.updateMatrixWorld(true);
  }
  adopt(glbs.hall.scene); adopt(glbs.fountain.scene);
  // the visitor hall: the entry, as many photo bays as it needs, and the far wall
  const VI = L.visit, nVisit = Math.min(VI.max_photos, env.VISIT.length);
  const pairs = Math.max(4, Math.ceil(nVisit / 2)), nMod = Math.max(5, pairs);
  const visitLen = VI.entry + nMod * VI.module + 0.6;
  {
    const src = []; glbs.visit.scene.traverse(o => { if (o.isMesh) src.push(o); });
    const xa = VI.x0 - VI.entry, m2 = xa - 2 * VI.module, endX = xa - 5 * VI.module;
    const part = (geo, x0, x1) => {
      const pos = geo.attributes.position, idx = geo.index, out = [];
      for (let i = 0; i < idx.count; i += 3){
        const cx = (pos.getX(idx.getX(i)) + pos.getX(idx.getX(i + 1)) + pos.getX(idx.getX(i + 2))) / 3;
        if (cx <= x1 && cx >= x0) out.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
      }
      const g = geo.clone(); g.setIndex(out); return g;
    };
    const root = new THREE.Group(); root.userData.group = "visit";
    for (const o of src){
      o.updateMatrixWorld(true);
      // the export packs positions into small integers (scaled by the node), so unpack to floats before moving them
      const geo = o.geometry.clone();
      for (const k of Object.keys(geo.attributes)){
        const at = geo.attributes[k]; if (at.array instanceof Float32Array && !at.isInterleavedBufferAttribute) continue;
        const f32 = new Float32Array(at.count * at.itemSize);
        for (let i = 0; i < at.count; i++) for (let c = 0; c < at.itemSize; c++) f32[i * at.itemSize + c] = at.getComponent(i, c);
        geo.setAttribute(k, new THREE.BufferAttribute(f32, at.itemSize));
      }
      geo.applyMatrix4(o.matrixWorld);
      const mat = M.make(o.material.name, "visit");
      const put = (g, dx) => { const m = new THREE.Mesh(g, mat); m.position.x = dx; m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m); if (/OakFloor/.test(o.material.name)) floors.push(m); };
      put(part(geo, xa - 0.001, VI.x0 + 0.5), 0);
      const mod = part(geo, m2 - VI.module - 0.001, m2 + 0.001);
      for (let i = 0; i < nMod; i++) put(mod, (xa - i * VI.module) - m2);
      put(part(geo, endX - 1, endX + 0.001), (xa - nMod * VI.module) - endX);
    }
    scene.add(root); root.updateMatrixWorld(true);
  }
  const nav = createNav(L); nav.setVisitLength(visitLen);
  const visitEnd = VI.x0 - visitLen;

  /* ---------- the work on the walls ---------- */
  const SPOT_ART = 190, ceil = L.hall.h;
  const slotLight = s => {
    const C = new THREE.Vector3(s.x, 0, s.z), n = new THREE.Vector3(s.nx, 0, s.nz);
    if (s.small){ const zc = (VI.z0 + VI.z1) / 2; return { pos: [s.x, VI.h - 0.6, zc + (s.z - zc) * 0.08], aim: [s.x, L.artY, s.z], cone: 40, power: 110 }; }
    const p = C.clone().addScaledVector(n, 2.4); return { pos: [p.x, ceil - 0.67, p.z], aim: [s.x, 1.5, s.z], cone: 34, power: SPOT_ART };
  };
  const pieces = [];
  const photos = env.ROOM ? env.ROOM.works.map((w, i) => ({ w, img: roomImgs[i] }))
                          : env.WORKS.map((w, i) => ({ w, img: imgs[i] })).filter(e => e.w.type !== "video");
  let si = 0;
  for (const e of photos){ if (!e.img || si >= L.photoSlots.length) continue; pieces.push(hangPiece(scene, renderer, e.w, e.img, L.photoSlots[si], slotLight(L.photoSlots[si]), { maxTex: coarse ? 1536 : 2048, envMats: M.envMats })); si++; }
  const films = env.WORKS.map((w, i) => ({ w, img: imgs[i] })).filter(e => e.w.type === "video");
  // a film with a wallSlot hangs there; the rest fill the places left, in order, until the wall is full
  const onWall = L.filmSlots.map((_, i) => films.find(e => e.w.wallSlot === i) || null), others = films.filter(e => !onWall.includes(e));
  onWall.forEach((e, i) => { e = e || others.shift(); if (e) pieces.push(hangPiece(scene, renderer, e.w, e.img, L.filmSlots[i], slotLight(L.filmSlots[i]), { maxTex: 1024 })); });
  // the visitor wall: pairs face each other every 3.4 m, oldest first, so a new photo never moves an earlier one
  const vslots = [];
  for (let i = 0; i < pairs; i++){
    const x = VI.x0 - VI.entry - (i + 0.5) * VI.module;
    vslots.push({ x, z: VI.z0, nx: 0, nz: 1, small: true, maxw: 1.5, maxh: 1.15, y: L.artY }, { x, z: VI.z1, nx: 0, nz: -1, small: true, maxw: 1.5, maxh: 1.15, y: L.artY });
  }
  env.VISIT.slice(0, nVisit).forEach((w, i) => { if (visitImgs[i] && vslots[i]) pieces.push(hangPiece(scene, renderer, w, visitImgs[i], vslots[i], slotLight(vslots[i]), { maxTex: 1024, amb: 0.9, envMats: M.envMats })); });
  pieces.forEach(p => { p.g.updateMatrixWorld(true); p.g.traverse(o => { if (o.isMesh) pickables.push(o); }); });

  // signs: the name on the wall, the Collectors board, the visitor wall, the credits
  const spotAt = (pos, aim, cone, power, amb) => ({
    pos: { value: new THREE.Vector3(...pos) }, dir: { value: new THREE.Vector3(...aim).sub(new THREE.Vector3(...pos)).normalize() },
    cone: { value: new THREE.Vector2(Math.cos(cone * Math.PI / 360), Math.cos(cone * Math.PI / 360 * 0.55)) },
    i: { value: new THREE.Color(1, 0.86, 0.72).multiplyScalar(power / (4 * Math.PI)) }, amb: { value: new THREE.Color(amb, amb, amb) }, dim: { value: 1 },
  });
  const NS = L.nameSign;
  wallWords(scene, "21 GALLERIES", { w: NS.w, h: NS.h, pos: [NS.x, NS.y, NS.z + 0.012], font: "500 {s}px " + SERIF, spacing: 60, scale: 0.78, px: 2048,
    lit: spotAt([-1.8, 4.83, -8.6], [-1, 2.6, -11], 46, 150, 1.2) });
  const CW = L.collWall;
  const collTex = canvasTex(2048, Math.round(2048 * CW.h / CW.w), (x, w, h) => drawCollectors(x, w, h, env.COLLECTORS.map(c => c.place ? c.name + " · " + c.place : c.name)));
  const coll = new THREE.Mesh(new THREE.PlaneGeometry(CW.w - 0.06, CW.h - 0.06), new THREE.MeshStandardMaterial({ map: collTex, roughness: 0.9 }));
  coll.position.set(CW.x + 0.045, CW.y, CW.z); coll.rotation.y = Math.PI / 2; scene.add(coll);
  spotLit(coll.material, spotAt([CW.x + 2.4, 3.8, CW.z], [CW.x, CW.y, CW.z], 50, 240, 1.0));
  const vEnd = VI.x0 - visitLen + 0.02, vzc = (VI.z0 + VI.z1) / 2;
  wallWords(scene, "Hang your photo here", { w: 4.2, h: 0.8, pos: [vEnd + 0.01, 2.75, vzc], yaw: Math.PI / 2, font: "italic 400 {s}px " + SERIF, scale: 0.52, px: 2048,
    sub: { text: "Make a room on 21galleries, then pick a photo for this wall.", font: "400 92px " + SERIF, color: "#444" },
    lit: spotAt([vEnd + 1.8, VI.h - 0.5, vzc], [vEnd, 1.9, vzc], 60, 120, 1.0) });
  wallWords(scene, "Visitor wall", { w: 2.4, h: 0.42, pos: [L.hall.x0 + 0.012, 3.45, (L.visitDoor.z0 + L.visitDoor.z1) / 2], yaw: Math.PI / 2, font: "italic 400 {s}px " + SERIF, scale: 0.8, px: 1024,
    lit: spotAt([-13.6, 4.83, 6], [-16, 3.4, 6], 50, 120, 1.3) });
  wallWords(scene, "Collectors", { w: 2.0, h: 0.42, pos: [L.hall.x0 + 0.012, 3.45, (L.collDoor.z0 + L.collDoor.z1) / 2], yaw: Math.PI / 2, font: "italic 400 {s}px " + SERIF, scale: 0.8, px: 1024,
    lit: spotAt([-13.6, 4.83, -6.2], [-16, 3.4, -6.2], 50, 120, 1.3) });
  const credits = canvasTex(1024, 640, (x, w, h) => {
    x.fillStyle = "#f7f6f2"; x.fillRect(0, 0, w, h); x.fillStyle = "#111"; x.textBaseline = "alphabetic";
    x.font = "700 40px " + SERIF; x.fillText("3D models", 56, 92);
    x.font = "400 30px " + SERIF;
    ["Wooden Ducks from Croatia by Schuetze2000, CC BY 4.0", "(captured with Polycam; smoothed and re-textured)", "Your legs: MakeHuman base mesh, CC0",
     "Textures: Poly Haven, CC0.", "Handwriting: Caveat, SIL Open Font License."].forEach((t, i) => x.fillText(t, 56, 158 + i * 50));
    x.font = "700 30px " + SERIF; x.fillText("Soundtrack by Valery Karbia", 56, 438);
    x.font = "400 26px " + SERIF; x.fillStyle = "#444"; x.fillText("@valerykarbia on Instagram (tap to visit)", 56, 476);
    x.fillStyle = "#666"; x.font = "italic 400 28px " + SERIF; x.fillText("Modelled, lit and hung for 21 Galleries.", 56, 540);
  });
  const cred = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.39), new THREE.MeshStandardMaterial({ map: credits, roughness: 0.9 }));
  cred.position.set(-3.4, 1.45, L.hall.z1 - 0.012); cred.rotation.y = Math.PI; scene.add(cred);
  spotLit(cred.material, spotAt([-3.4, 4.83, 8.6], [-3.4, 1.4, 11], 40, 120, 1.1));
  cred.userData.credits = true; cred.userData.href = "https://www.instagram.com/valerykarbia/"; cred.userData.hrefLabel = "Valery Karbia on Instagram"; pickables.push(cred);

  // glowing signs: their faces get words
  // signs light themselves: the face shows only its own light (mirror: the box's UVs run right to left on that face)
  const signFace = (matName, group, draw, w, h, mirror) => {
    const m = M.cache.get(matName + "|" + group); if (!m) return null;
    const t = canvasTex(w, h, draw); t.flipY = false; if (mirror){ t.repeat.x = -1; t.offset.x = 1; }
    m.emissiveMap = t; m.emissive.setRGB(1, 1, 1); if (m.color) m.color.setRGB(0, 0, 0); m.needsUpdate = true; return t;
  };
  signFace("SignTheater", "hall", (x, w, h) => { x.fillStyle = "#0b0907"; x.fillRect(0, 0, w, h); x.fillStyle = "#ffd9a8"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "500 150px " + SERIF; x.letterSpacing = "38px"; x.fillText("THEATER", w / 2 + 19, h / 2 + 6); }, 1536, 288, true);
  signFace("Emit_Exit", "hall", (x, w, h) => { x.fillStyle = "#04140a"; x.fillRect(0, 0, w, h); x.fillStyle = "#3dff7a"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "700 120px Arial, sans-serif"; x.fillText("EXIT", w / 2, h / 2 + 4); }, 512, 224);
  signFace("Marquee", "hall", (x, w, h) => { x.fillStyle = "#f3eee4"; x.fillRect(0, 0, w, h); x.fillStyle = "#111"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "600 84px " + SERIF; x.letterSpacing = "16px"; x.fillText("21 GALLERIES · CINEMA", w / 2, h / 2 + 4); }, 1536, 236, true);
  const nowShowing = signFace("Lightbox", "hall", (x, w, h) => { x.fillStyle = "#111"; x.fillRect(0, 0, w, h); }, 720, 1040);
  function drawLightbox(film, img){
    if (!nowShowing) return;
    const c = nowShowing.userData.canvas, x = c.getContext("2d"), w = c.width, h = c.height;
    x.fillStyle = "#0c0c0c"; x.fillRect(0, 0, w, h);
    x.fillStyle = "#f2efe8"; x.textAlign = "center"; x.font = "700 40px " + SERIF; x.letterSpacing = "10px"; x.fillText("NOW SHOWING", w / 2, 86); x.letterSpacing = "0px";
    if (img){ const iw = w - 90, ih = iw * img.naturalHeight / img.naturalWidth, s = Math.min(1, 560 / ih); x.drawImage(img, (w - iw * s) / 2, 140, iw * s, ih * s); }
    x.fillText(fitText(x, film.title, "italic 400 {s}px " + SERIF, 60, 46, w - 80), w / 2, 820);
    x.fillStyle = "#bbb"; if (film.line) x.fillText(fitText(x, film.line, "400 {s}px " + SERIF, 30, 22, w - 60), w / 2, 880);
    x.font = "700 30px " + SERIF; x.fillStyle = "#f2efe8"; x.fillText("In the theater, through the doors", w / 2, 980);
    nowShowing.needsUpdate = true;
  }

  /* ---------- reflections: the room seen from one point, bent to the room's box ---------- */
  function reflections(){
    if (!Q.env) return;
    const rt = new THREE.WebGLCubeRenderTarget(Q.env, { type: THREE.HalfFloatType });
    const cc = new THREE.CubeCamera(0.05, 80, rt); cc.position.set(0, 2.6, 6.5); scene.add(cc);
    const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; cc.update(renderer, scene); renderer.toneMapping = tm;
    const pm = new THREE.PMREMGenerator(renderer), envTex = pm.fromCubemap(rt.texture).texture; pm.dispose(); rt.dispose(); scene.remove(cc);
    const box = { min: new THREE.Vector3(L.hall.x0, 0, L.hall.z0), max: new THREE.Vector3(L.hall.x1, L.hall.h, L.hall.z1), pos: cc.position.clone() };
    for (const m of M.envMats){
      if (!m.isMeshStandardMaterial) continue;
      const g = [...M.cache.entries()].find(([, v]) => v === m); const grp = g ? g[0].split("|")[1] : "hall";
      if (grp === "theater" || grp === "visit") continue;
      m.envMap = envTex; m.envMapIntensity = m.name === "OakFloor" ? 0.55 : m.name === "Glass" ? 1 : m.name === "ArtGlass" ? 0.05 : m.name === "Jukebox" ? 0.09 : 0.8;
      boxProject(m, box); m.needsUpdate = true;
    }
  }

  /* ---------- the fountain's water and sound ---------- */
  const water = createWater(scene, Object.assign({ inner: L.fountain.inner }, L.fountain), Q.water, { time: M.U.time, envMats: M.envMats });
  renderer.transmissionResolutionScale = 0.5;      // the view through the water (High) is drawn at half size: it is blurred by the ripples anyway
  const audio = createAudio(env.music);
  if (REDUCED) M.U.caus.value = 0.5;

  /* ---------- everyone else ---------- */
  const W = {
    L, env, scene, camera, rig, renderer, nav, M, REDUCED, pieces, pickables, floors, audio, tier: () => tier,
    cam: { x: L.spawn.x, z: L.spawn.z, yaw: L.spawn.yaw, pitch: -0.02 }, fovRad: 1.08, asp: 1.6,
    fov: () => W.fovRad, aspect: () => W.asp, xr: () => renderer.xr.isPresenting,
    busy: () => !!document.querySelector("dialog[open]") || (W.scrapbook && W.scrapbook.open) || (W.map && W.map.open) || (W.jukebox && W.jukebox.open),
    onFilmPick: drawLightbox, visitEnd, announce: msg => { if (typeof msg === "string" && msg.length > 3) env.say(msg); },
  };
  W.THREE = THREE; W.reflections = reflections;      // for tests
  W.legsAsset = { glb: glbs.legs, tex: { legs_col: tex.legs_col, legs_nor: tex.legs_nor, legs_rough: tex.legs_rough } };
  W.player = createPlayer(W);
  W.glide = W.player.glide; W.jumpTo = W.player.jumpTo; W.gliding = () => W.player.gliding;
  W.theater = createTheater(W);
  W.scrapbook = await createScrapbook(W);
  W.map = createMap(W);
  W.xrc = createXR(W);
  {
    const coverTex = coverImg ? new THREE.Texture(coverImg) : null;
    if (coverTex){ coverTex.colorSpace = THREE.SRGBColorSpace; coverTex.anisotropy = 4; coverTex.needsUpdate = true; }
    W.jukebox = createJukebox(W, { glb: glbs.jukebox, col: tex.jukebox_col, nor: tex.jukebox_nor, mask: tex.jukebox_mask, cover: coverImg, coverTex, spotAt, env: !!Q.env });
  }
  reflections();

  /* ---------- drawing ---------- */
  // Bloom on the lights only (High). The room is drawn as usual; then, at half size, only the small light fittings are drawn
  // (everything else black, so walls still hide them), blurred, and added on top. Blooming the whole picture instead would
  // blend the water and other see-through things in raw light values, which washes them out.
  const LIGHTS = /^(Emit_Downlight|Emit_Sconce|Emit_Step|Emit_Exit)$/;
  let glow = null;
  function setupGlow(){
    if (glow){ glow.rt.dispose(); glow.bloom.dispose(); glow.quad.dispose(); glow = null; }
    if (!Q.bloom) return;
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 1.6, 0.6, 0.0);
    const quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tGlow: { value: rt.texture }, uK: { value: 1.1 } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "uniform sampler2D tGlow; uniform float uK; varying vec2 vUv; void main(){ vec3 g = texture2D(tGlow, vUv).rgb; gl_FragColor = vec4(1.0 - exp(-g * uK), 1.0); }",
      blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true,
    }));
    glow = { rt, bloom, quad, size: new THREE.Vector2(), black: [new THREE.MeshBasicMaterial({ color: 0 }), new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide })], swaps: [] };
  }
  const _db = new THREE.Vector2();
  function drawGlow(){
    const g = glow, db = renderer.getDrawingBufferSize(_db), w = Math.max(1, db.x >> 1), h = Math.max(1, db.y >> 1);
    if (g.size.x !== w || g.size.y !== h){ g.size.set(w, h); g.rt.setSize(w, h); g.bloom.setSize(w, h); }
    const sw = g.swaps; sw.length = 0;
    scene.traverseVisible(o => {
      if (o === scene || o.isGroup || (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite)) return;
      const m = o.material;
      if (o.isMesh && !Array.isArray(m) && m && LIGHTS.test(m.name)) return;
      if (!o.isMesh || Array.isArray(m) || !m || m.transparent || m.colorWrite === false){ sw.push(o, null); o.visible = false; return; }
      sw.push(o, m); o.material = g.black[m.side === THREE.FrontSide ? 0 : 1];
    });
    const bg = scene.background; scene.background = null;
    const clr = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(g.rt); renderer.clear(); renderer.render(scene, camera);
    for (let i = 0; i < sw.length; i += 2){ if (sw[i + 1]) sw[i].material = sw[i + 1]; else sw[i].visible = true; }
    scene.background = bg; renderer.setClearColor(clr, ca);
    g.bloom.render(renderer, null, g.rt, 0, false);
    renderer.setRenderTarget(null);
    const ac = renderer.autoClear; renderer.autoClear = false; g.quad.render(renderer); renderer.autoClear = ac;
  }
  setupGlow(); W.glow = () => glow;   // for tests
  // a light ambient occlusion (High): the baked light already has the room's; this adds it where things meet that were
  // not baked (frames on the wall, your feet on the floor, the album on a bench)
  let comp = null;
  function setupAO(){
    if (comp){ comp.dispose(); comp = null; }
    if (!Q.ao) return;
    try {
      comp = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
      comp.addPass(new RenderPass(scene, camera));
      const ao = new GTAOPass(scene, camera, 1, 1);
      ao.output = GTAOPass.OUTPUT.Default; ao.blendIntensity = 0.5;
      ao.updateGtaoMaterial({ radius: 0.3, distanceExponent: 1.6, thickness: 1.0, scale: 1.0, samples: 8, distanceFallOff: 1.0, screenSpaceRadius: false });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 8 });
      const full = ao.setSize.bind(ao); ao.setSize = (w, h) => full(Math.ceil(w / 2), Math.ceil(h / 2));   // soft anyway: half size costs a quarter
      comp.addPass(ao); comp.addPass(new OutputPass()); comp.size = new THREE.Vector3();
    } catch (e){ console.warn("ambient occlusion off:", e && e.message); comp = null; }
  }
  setupAO(); W.ao = () => comp;    // for tests
  let scale = 1, slow = 0.016, frames = 0, holdUp = 0;
  function resize(){
    const cw = Math.max(1, env.canvas.clientWidth), ch = Math.max(1, env.canvas.clientHeight);
    const fit = Math.sqrt(Q.px / (cw * ch)), dpr = Math.max(0.5, Math.min(Q.dpr, window.devicePixelRatio || 1, fit) * scale);
    if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr);
    const sz = renderer.getSize(new THREE.Vector2());
    if (sz.x !== cw || sz.y !== ch) renderer.setSize(cw, ch, false);
    W.asp = cw / ch; W.fovRad = W.player.fovFor(W.asp);
    camera.aspect = W.asp; camera.fov = W.fovRad * 180 / Math.PI; camera.updateProjectionMatrix();
    water.setPixelRatio(ch * dpr / (2 * Math.tan(W.fovRad / 2)));    // pixels per metre at 1 m, for the droplets
    if (comp && (comp.size.x !== cw || comp.size.y !== ch || comp.size.z !== dpr)){ comp.size.set(cw, ch, dpr); comp.setPixelRatio(dpr); comp.setSize(cw, ch); }
  }
  let running = false, last = 0, fps = 0, fpsT = 0, fpsN = 0, held = false;
  const clock = { t: 0 };
  function frame(t){
    const raw = (t - last) / 1000, dt = Math.min(0.05, Math.max(0, raw)); last = t;
    fpsN++; fpsT += raw; if (fpsT > 1){ fps = fpsN / fpsT; fpsN = 0; fpsT = 0; }
    if (raw > 0 && raw < 0.25) slow += (raw - slow) * 0.08;
    frames++;
    if (!renderer.xr.isPresenting && frames > 120 && frames % 30 === 0){   // sharpness steps down if frames stay slow, and back up when quick
      const goal = coarse ? 1 / 30 : 1 / 50;
      if (slow > goal * 1.15 && scale > 0.6){ scale = Math.max(0.6, scale * 0.88); slow = goal; holdUp = frames + 360; }
      else if (slow < goal * 0.8 && scale < 1 && frames > holdUp) scale = Math.min(1, scale / 0.88);
    }
    step(dt);
    render();
  }
  function step(dt){
    clock.t += dt; M.U.time.value = clock.t;
    W.player.step(dt);
    W.theater.step(dt, M);
    W.scrapbook.step(dt);
    W.jukebox.step(dt);
    W.xrc.step(dt);
    const c = W.cam, area = nav.area(c.x, c.z);
    audio.update(c.x, W.player.eye, c.z, Math.sin(c.yaw), -Math.cos(c.yaw), area, W.theater.state === "playing");
  }
  function render(){
    if (!renderer.xr.isPresenting) resize();
    W.player.apply();
    if (comp && !renderer.xr.isPresenting) comp.render(); else renderer.render(scene, camera);
    if (glow && !renderer.xr.isPresenting) drawGlow();
  }
  // the theater's own step and screen light
  M.stepBase = Math.PI * lmMan.theater_aux.channels.step;
  M.screenBase = Math.PI * lmMan.theater_aux.channels.screen;

  /* ---------- the theater, loaded in the background once the hall is up ---------- */
  // Until it's in, the doorway is dark and shut. Anything that would take you inside walks you to the door and waits.
  const door = new THREE.Mesh(new THREE.PlaneGeometry(L.theater.door.z1 - L.theater.door.z0 + 0.1, L.theater.door.h + 0.05), new THREE.MeshBasicMaterial({ color: 0x030303 }));
  door.position.set(L.foyer.x1 + 0.03, (L.theater.door.h + 0.05) / 2, (L.theater.door.z0 + L.theater.door.z1) / 2); door.rotation.y = -Math.PI / 2; scene.add(door);
  nav.setClosed(true); W.theaterReady = false;
  const routeTo = W.player.routeTo;
  W.player.routeTo = (x, z, yaw, done) => {
    if (W.theaterReady || x <= L.theater.x0 - 0.35) return routeTo(x, z, yaw, done);
    env.toastText("Opening the theater…");
    routeTo(L.foyer.x1 - 1.0, 0, Math.PI / 2, () => theaterLoad.then(ok => { if (ok) routeTo(x, z, yaw, done); }));
  };
  async function fetchPlain(p){
    const r = await fetch(base + p + "?s=" + (files[p] || 0)); if (!r.ok) throw new Error(p + " " + r.status); return r.arrayBuffer();
  }
  async function loadTheater(){
    const lmPaths = Object.entries(THEATER_LM).map(([n, sz]) => [n, `lm/${n}_${pickSize(lmMan[n].sizes, sz)}.ktx2`]);
    const [glbBuf, ...lmBufs] = await Promise.all([fetchPlain("models/theater.glb"), ...lmPaths.map(([, p]) => fetchPlain(p))]);
    for (let i = 0; i < lmPaths.length; i++){
      const [n] = lmPaths[i], t = await new Promise((ok, no) => ktx2.parse(lmBufs[i], ok, no));
      t.channel = 1; lms[n] = { tex: t, intensity: Math.PI * lmMan[n].max, man: lmMan[n] };
    }
    lms.theater = lms.theater_house;
    const g = await new Promise((ok, no) => gltfL.parse(glbBuf, base, ok, no));
    adopt(g.scene);
    for (const m of M.theaterMats) m.userData.lmBase = m.lightMapIntensity;
    signFace("Emit_Exit", "theater", (x, w, h) => { x.fillStyle = "#04140a"; x.fillRect(0, 0, w, h); x.fillStyle = "#3dff7a"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "700 120px Arial, sans-serif"; x.fillText("EXIT", w / 2, h / 2 + 4); }, 512, 224);
    try { if (renderer.compileAsync) await renderer.compileAsync(g.scene, camera, scene); } catch (_){}
    scene.remove(door); door.geometry.dispose(); nav.setClosed(false); W.theaterReady = true;
    return true;
  }
  // a few tries, in case the connection drops for a moment
  let theaterLoad = null;
  const startTheater = () => {
    theaterLoad = (async () => {
      for (let i = 0; i < 4; i++){
        try { return await loadTheater(); } catch (e){ console.warn("theater", e); await new Promise(r => setTimeout(r, 2000 * (i + 1))); }
      }
      env.toastText("The theater didn't load. Reload the page to try again."); return false;
    })();
  };

  function run(){ if (running || held) return; running = true; last = performance.now(); renderer.setAnimationLoop(frame); }
  function pause(){ running = false; renderer.setAnimationLoop(null); }
  resize(); W.player.apply();
  // the first picture is drawn before the loading screen goes, so nothing pops in
  renderer.compile(scene, camera); render();
  env.progress(1);
  startTheater();

  const api = {
    W, run, pause,
    reset(){ W.theater.reset(); W.scrapbook.close(true); W.map.close(); W.jukebox.close(); W.player.reset(); audio.suspend(); },
    setTier(t){
      try { if (t === "auto") localStorage.removeItem("21g-quality"); else localStorage.setItem("21g-quality", t); } catch (_){}
      // changing the light-map and texture sizes needs a fresh load; bloom, water and sharpness change now
      const nt = t === "auto" ? autoTier(renderer) : t; const reload = TIER[nt].lm !== Q.lm || TIER[nt].scan !== TIER[tier].scan;
      tier = nt; Q = Object.assign({}, TIER[nt], coarse ? { scan: 1024, floor: 1024 } : {}); setupGlow(); setupAO(); resize();
      return { tier, reload };
    },
    tier: () => ({ tier, auto: (() => { try { return !localStorage.getItem("21g-quality"); } catch (_){ return true; } })() }),
    hold(){ held = true; pause(); },
    tick(dt, paint){ step(dt); if (paint) render(); },
    stats(){
      const info = renderer.info;
      return { fps: Math.round(fps), scale, tier, calls: info.render.calls, tris: info.render.triangles, textures: info.memory.textures, geometries: info.memory.geometries,
        dpr: renderer.getPixelRatio(), size: [renderer.domElement.width, renderer.domElement.height] };
    },
  };
  return api;
}
