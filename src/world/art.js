// Hanging the work: frames, mats, the wall label beside each piece, films on their wall,
// signs, the Collectors board, and the visitor wall. All drawn here, sized to each picture.
import * as THREE from "three";
import { spotLit } from "./mats.js";

export const SERIF = '"Bodoni Moda","Didot","Bodoni 72",Georgia,serif';
const FW = 0.035, FD = 0.045, MAT = 0.085;      // frame width and depth, mat width (metres)
export const PLW = 0.95, PLH = 0.95;             // the wall label

function frameOf(s){
  const n = new THREE.Vector3(s.nx, 0, s.nz), r = new THREE.Vector3(s.nz, 0, -s.nx);
  const C = new THREE.Vector3(s.x, 0, s.z);
  return { C, n, r, at(u, y, d){ return C.clone().addScaledVector(r, u).addScaledVector(n, d).setY(y); },
    yaw: Math.atan2(s.nx, s.nz),            // turns a plane's front (+z) to face out of the wall
    look: Math.atan2(-s.nx, s.nz) };        // the camera's yaw when you face the wall
}
export { frameOf };

function spotUniforms(pos, aim, cone, power, color, amb){
  const dir = new THREE.Vector3().subVectors(aim, pos).normalize();
  const half = cone * Math.PI / 360;
  const I = power / (4 * Math.PI);                 // Blender: a spot's watts spread as if over a whole sphere
  return {
    pos: { value: pos.clone() }, dir: { value: dir }, cone: { value: new THREE.Vector2(Math.cos(half), Math.cos(half * 0.55)) },
    i: { value: new THREE.Color(...color).multiplyScalar(I) }, amb: { value: new THREE.Color(amb, amb, amb * 0.97) }, dim: { value: 1 },
  };
}

// a soft dark shadow, drawn once
let shadowTex = null;
// a frame's shadow on the wall: a blurred rectangle (drawn as a canvas shadow, which every browser blurs the same way)
export function softShadow(){
  if (shadowTex) return shadowTex;
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d");
  x.shadowColor = "rgba(0,0,0,1)"; x.shadowBlur = 26; x.shadowOffsetX = 1000; x.fillStyle = "#000";
  x.fillRect(48 - 1000, 48, 160, 160);
  shadowTex = new THREE.CanvasTexture(c); return shadowTex;
}
// the soft light a screen throws on the wall round it
let glowTex = null;
function screenGlow(){
  if (glowTex) return glowTex;
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d");
  x.shadowColor = "#fff"; x.shadowBlur = 60; x.shadowOffsetX = 1000; x.fillStyle = "#fff"; x.fillRect(70 - 1000, 70, 116, 116);
  glowTex = new THREE.CanvasTexture(c); return glowTex;
}
function averageColour(img){
  try { const c = document.createElement("canvas"); c.width = c.height = 8; const x = c.getContext("2d"); x.drawImage(img, 0, 0, 8, 8);
    const d = x.getImageData(0, 0, 8, 8).data; let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4){ r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    return new THREE.Color().setRGB(r / 64 / 255, g / 64 / 255, b / 64 / 255, THREE.SRGBColorSpace);
  } catch (_){ return new THREE.Color(0.35, 0.35, 0.38); }
}

export function imageTexture(img, renderer, max){
  let src = img; const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (Math.max(w, h) > max){
    const k = max / Math.max(w, h), c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); src = c;
  }
  const t = new THREE.Texture(src); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;   // sharp up close and at an angle
  return t;
}

/* ---- wall text: typed onto a canvas, with buttons ---- */
const pc = document.createElement("canvas"); pc.width = pc.height = 1024;
const pctx = pc.getContext("2d");
function wrapText(text, font, maxW){
  pctx.font = font; const out = []; let cur = "";
  for (const w of String(text).split(/[^\S\u00a0]+/)){      // a non-breaking space keeps its words together
    const t = cur ? cur + " " + w : w;
    if (cur && pctx.measureText(t).width > maxW){ out.push(cur); cur = w; } else cur = t;
  }
  if (cur) out.push(cur); return out;
}
export function layoutText(p){
  const w = p.work, X = 36, W = 1024 - 72; let y = 26; const runs = [];
  const put = (text, font, size, lh, color, stroke) => {
    for (const ln of wrapText(text, font, W)){ y += lh; runs.push({ text: ln, font, size, x: X, y, color, stroke }); }
  };
  put(w.title || "", "italic 400 90px " + SERIF, 90, 100, "#0c0c0c", 1.3);
  y += 12;
  if (w.line) put(w.line, "700 38px " + SERIF, 38, 52, "#3a3a38", 0);
  y += 24;
  if (p.desc) put(p.desc, "400 48px " + SERIF, 48, 66, "#141414", 1.0);
  y += 40;
  const btns = [];
  for (const a of p.actions){
    pctx.font = "700 42px " + SERIF;
    const bw = Math.min(W, pctx.measureText(a.label).width + (a.play ? 124 : 76));
    btns.push({ x: X, y, w: bw, h: 90, a }); y += 106;
  }
  let total = 0; runs.forEach(r => { r.start = total; total += r.text.length; });
  return { runs, btns, total, bottom: y };
}
export function drawText(lay, typed, btnAlpha){
  pctx.clearRect(0, 0, 1024, 1024);
  pctx.textBaseline = "alphabetic"; pctx.lineJoin = "round";
  const n = Math.floor(typed);
  for (const r of lay.runs){
    const k = Math.max(0, Math.min(r.text.length, n - r.start)); if (k <= 0) break;
    const sub = r.text.slice(0, k);
    pctx.font = r.font; pctx.fillStyle = r.color; pctx.fillText(sub, r.x, r.y);
    if (r.stroke){ pctx.strokeStyle = r.color; pctx.lineWidth = r.stroke; pctx.strokeText(sub, r.x, r.y); }
    if (n < lay.total && n - r.start <= r.text.length){
      pctx.fillStyle = "#0c0c0c"; pctx.fillRect(r.x + pctx.measureText(sub).width + 5, r.y - r.size * 0.72, 5, r.size * 0.8);
    }
  }
  if (btnAlpha > 0){
    pctx.globalAlpha = btnAlpha;
    for (const b of lay.btns){
      pctx.fillStyle = "#0a0a0a"; pctx.fillRect(b.x, b.y, b.w, b.h);
      pctx.fillStyle = "#F3F3F1"; pctx.font = "700 42px " + SERIF; let tx = b.x + 38;
      if (b.a.play){ pctx.beginPath(); pctx.moveTo(tx, b.y + 28); pctx.lineTo(tx + 30, b.y + 45); pctx.lineTo(tx, b.y + 62); pctx.closePath(); pctx.fill(); tx += 48; }
      pctx.fillText(b.a.label, tx, b.y + 60);
    }
    pctx.globalAlpha = 1;
  }
  return pc;
}

// one line of text that has to fit: a little smaller first, and only cut short if that isn't enough. Sets the font; returns the text.
export function fitText(x, text, font, size, min, maxW){
  const at = s => { x.font = font.replace("{s}", String(s)); return x.measureText(text).width; };
  for (let s = size; s >= min; s--) if (at(s) <= maxW) return text;
  at(size); let t = text; while (x.measureText(t).width > maxW && t.length > 4) t = t.slice(0, -2);
  return t.trim() + "…";
}

// the small permanent label: title and where
function miniLabel(w){
  const c = document.createElement("canvas"); c.width = 512; c.height = 200; const x = c.getContext("2d");
  x.fillStyle = "#fbfaf7"; x.fillRect(0, 0, 512, 200);
  x.fillStyle = "#111"; x.textBaseline = "alphabetic";
  x.fillText(fitText(x, w.title || "", "italic 400 {s}px " + SERIF, 46, 34, 470), 22, 70);
  x.fillStyle = "#555"; if (w.line) x.fillText(fitText(x, w.line, "400 {s}px " + SERIF, 26, 19, 470), 22, 118);
  if (w.print){ x.fillStyle = "#111"; x.font = "700 24px " + SERIF; x.fillText("Prints available", 22, 168); }
  else if (w.type === "video"){ x.fillStyle = "#111"; x.font = "700 24px " + SERIF; x.fillText("Film · plays in the theater", 22, 168); }
  const t2 = new THREE.CanvasTexture(c); t2.colorSpace = THREE.SRGBColorSpace; t2.anisotropy = 4; return t2;
}

export function linkLabel(href){
  let h = ""; try { h = new URL(href).hostname; } catch (e){}
  if (/youtu/.test(h)) return "Watch on YouTube";
  if (/instagram/.test(h)) return "View on Instagram";
  if (/tiktok/.test(h)) return "View on TikTok";
  if (/vimeo/.test(h)) return "Watch on Vimeo";
  return "Open link";
}

/* Hang one piece. s = slot, img = its picture (or poster), light = { pos, aim, cone, power } */
export function hangPiece(scene, renderer, w, img, s, light, opts){
  const f = frameOf(s), asp = img ? (img.naturalWidth || img.width) / (img.naturalHeight || img.height) : 1.5;
  const film = s.kind === "film";
  let h = film ? 1.3 : (asp < 0.9 ? Math.min(1.4, s.maxh) : Math.min(1.15, s.maxh)), wd = h * asp;
  if (s.small){ h = asp < 0.9 ? 1.15 : 0.95; wd = h * asp; }
  const maxw = film ? 2.3 : s.small ? 1.5 : s.maxw;
  if (wd > maxw){ wd = maxw; h = wd / asp; }
  const mat = film ? 0.0 : MAT, ow = wd + 2 * (mat + FW), oh = h + 2 * (mat + FW);
  const total = ow + 0.28 + PLW;
  const uc = -total / 2 + ow / 2;                    // the piece left of centre, its label to the right
  const y = s.y || 1.55;
  const g = new THREE.Group(); g.position.copy(f.at(uc, y, 0)); g.rotation.y = f.yaw; scene.add(g);
  const amb = opts.amb ?? 1.1;
  const U = spotUniforms(new THREE.Vector3(...light.pos), new THREE.Vector3(...light.aim), light.cone, light.power, [1, 0.86, 0.72], amb);
  const lit = m => spotLit(m, U);
  // frame: black, thin; films get a slim black screen surround
  const frameMat = lit(new THREE.MeshStandardMaterial({ color: film ? 0x050505 : 0x111111, roughness: film ? 0.35 : 0.5, metalness: 0.1 }));
  const bar = (bw, bh, x, yy) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, FD), frameMat); m.position.set(x, yy, FD / 2); g.add(m); return m; };
  const fw = film ? 0.012 : FW;     // films: a thin screen bezel
  bar(ow, fw, 0, oh / 2 - fw / 2); bar(ow, fw, 0, -oh / 2 + fw / 2); bar(fw, oh - 2 * fw, -ow / 2 + fw / 2, 0); bar(fw, oh - 2 * fw, ow / 2 - fw / 2, 0);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(ow - fw, oh - fw), lit(new THREE.MeshStandardMaterial({ color: film ? 0x020202 : 0xf6f5f0, roughness: 0.95 })));
  back.position.z = 0.012; g.add(back);
  let artMat;
  if (film){ artMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.82, 0.82, 0.82) }); }
  else artMat = lit(new THREE.MeshStandardMaterial({ roughness: 0.62 }));
  if (img){ artMat.map = imageTexture(img, renderer, opts.maxTex || 2048); }
  const art = new THREE.Mesh(new THREE.PlaneGeometry(wd, h), artMat); art.position.z = film ? 0.03 : 0.02; g.add(art);
  if (!film){
    // the mat's bevelled window: a thin white core round the print, a step down from the mat's face
    const bevelMat = lit(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.96, 0.95, 0.91), roughness: 0.9 }));
    const bv = 0.005, bd = 0.008, z = 0.016;
    for (const [bw, bh, x, yy] of [[wd + 2 * bv, bv, 0, h / 2 + bv / 2], [wd + 2 * bv, bv, 0, -h / 2 - bv / 2], [bv, h, -wd / 2 - bv / 2, 0], [bv, h, wd / 2 + bv / 2, 0]]){
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bevelMat); m.position.set(x, yy, z); g.add(m);
    }
    // glass: only a very faint reflection of the room on top of the print
    if (opts.envMats){
      const gm = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.04, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 0.045 });
      gm.name = "ArtGlass"; opts.envMats.push(gm);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(ow - 2 * fw, oh - 2 * fw), gm); gl.position.z = FD - 0.006; gl.renderOrder = 3; gl.userData.noPick = true; g.add(gl);
    }
  } else {
    // a screen lights the wall round it a little, in the picture's own colour
    const c = img ? averageColour(img) : new THREE.Color(0.3, 0.3, 0.32);
    const gw = new THREE.Mesh(new THREE.PlaneGeometry(ow * 1.22, oh * 1.6), new THREE.MeshBasicMaterial({ map: screenGlow(), color: c.multiplyScalar(0.12), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    gw.position.z = 0.002; gw.renderOrder = 1; gw.userData.noPick = true; g.add(gw);
  }
  // a soft shadow on the wall behind and below the frame, from the light above
  const sh = new THREE.Mesh(new THREE.PlaneGeometry((ow + 0.06) * 1.6, (oh + 0.06) * 1.6), new THREE.MeshBasicMaterial({ map: softShadow(), transparent: true, depthWrite: false, opacity: 0.42 }));
  sh.position.set(0.012, -0.035, 0.003); sh.renderOrder = 1; sh.userData.noPick = true; g.add(sh);
  // label to the right
  const pl0 = ow / 2 + 0.28, plTop = oh / 2;
  const mini = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.133), lit(new THREE.MeshStandardMaterial({ map: miniLabel(w), roughness: 0.9 })));
  mini.position.set(pl0 + 0.17, -oh / 2 + 0.067, 0.004); g.add(mini);
  const textMat = lit(new THREE.MeshStandardMaterial({ transparent: true, opacity: 0, roughness: 0.9, depthWrite: false }));
  const text = new THREE.Mesh(new THREE.PlaneGeometry(PLW, PLH), textMat);
  text.position.set(pl0 + PLW / 2, plTop - PLH / 2, 0.006);
  g.add(text); text.visible = false;
  const actions = [];
  if (w.print) actions.push({ label: "Purchase print", buy: true });
  if (w.type === "video") actions.push({ label: "Play film", play: true });
  if (w.link) actions.push({ label: linkLabel(w.link), href: w.link });
  if (w.descLink) actions.push({ label: w.descLink.text + " on Instagram", href: w.descLink.href });
  const piece = {
    work: w, s, f, g, art, text, mini, U, film, uc, ow, oh, wd, h, pl0, plTop, y, textMat, artMat, poster: artMat.map,
    desc: (w.desc || "") + (w.descLink ? w.descLink.text : ""), actions, frameMeshes: g.children.filter(c => c !== text && c !== sh && !c.userData.noPick),
  };
  art.userData.piece = piece; back.userData.piece = piece; mini.userData.piece = piece; text.userData.text = piece;
  g.children.forEach(c => { if (c.geometry && c.geometry.type === "BoxGeometry") c.userData.piece = piece; });
  return piece;
}

// "21 GALLERIES" in black vinyl letters, and other words on the wall
export function wallWords(scene, txt, opts){
  const W = opts.px || 2048, H = Math.round(W * opts.h / opts.w);
  const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
  x.fillStyle = opts.color || "#0b0b0b"; x.textAlign = "center"; x.textBaseline = "middle";
  x.font = opts.font.replace("{s}", String(Math.round(H * (opts.scale || 0.8)))) ;
  if (opts.spacing) x.letterSpacing = opts.spacing + "px";
  x.fillText(txt, W / 2, H / 2 + (opts.dy || 0));
  if (opts.sub){ x.font = opts.sub.font; x.fillStyle = opts.sub.color || "#555"; x.fillText(opts.sub.text, W / 2, H * 0.82); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(opts.w, opts.h), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: opts.rough ?? 0.5, depthWrite: false, color: opts.tint || 0xffffff }));
  m.position.set(...opts.pos); m.rotation.y = opts.yaw || 0; scene.add(m);
  if (opts.lit) spotLit(m.material, opts.lit);
  return m;
}

// glowing signs and screens drawn on a canvas: EXIT, THEATER, the light boxes
export function canvasTex(w, h, draw){
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.canvas = c; t.userData.draw = draw;
  return t;
}

export function drawCollectors(x, W, Hh, names){
  x.fillStyle = "#f4f3ef"; x.fillRect(0, 0, W, Hh);
  x.textAlign = "center"; x.textBaseline = "middle";
  x.fillStyle = "#0c0c0c"; x.font = "italic 400 170px " + SERIF; x.fillText("Collectors", W / 2, 140);
  x.fillStyle = "#4a4a4a"; x.font = "400 62px " + SERIF; x.fillText("The people who own a 21 Galleries print", W / 2, 255);
  x.fillStyle = "#bdbdbd"; x.fillRect(W / 2 - 130, 318, 260, 4);
  if (!names.length){
    x.fillStyle = "#1a1a1a"; x.font = "italic 400 96px " + SERIF; x.fillText("Be the first.", W / 2, 560);
    x.fillStyle = "#4a4a4a"; x.font = "400 66px " + SERIF; x.fillText("Buy a print and your name can hang here.", W / 2, 690);
    return;
  }
  const cols = names.length <= 7 ? 1 : names.length <= 18 ? 2 : 3;
  const rows = Math.ceil(names.length / cols), size = Math.max(34, Math.min(92, Math.floor(620 / rows / 1.35)));
  const lh = size * 1.35, top = 380 + Math.max(0, (620 - rows * lh) / 2) + lh / 2, cw = W / (cols + 0.6);
  x.fillStyle = "#111"; x.font = "500 " + size + "px " + SERIF;
  names.forEach((n, i) => {
    const col = Math.floor(i / rows), row = i % rows, cx = W / 2 + (col - (cols - 1) / 2) * cw;
    let t = n; while (x.measureText(t).width > cw - 40 && t.length > 4) t = t.slice(0, -2);
    x.fillText(t === n ? n : t + "…", cx, top + row * lh);
  });
}
