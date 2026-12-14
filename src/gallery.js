/* ===== Walkable gallery + print purchase =====
   The room hangs everything in WORKS, in order. Nothing here needs editing to add a piece. */
(function(){
"use strict";
const $ = id => document.getElementById(id);
const track = (e, d, once) => { if (window.g21track) window.g21track(e, d, once); };

/* ---------- print purchase panel ---------- */
const buy = $("buy"), buyGo = $("buyGo"), buySoon = $("buySoon"), buySizes = $("buySizes");
let buyWork = null, buyFinish = "print", buySize = null;
const linkFor = (w, s, f) => ((w.print && w.print.links) || {})[!f || f === "print" ? s.id : s.id + "-" + f];
const priceFor = (s, f) => f === "framed" ? s.framed : s.price;
const SZ = () => (buyWork && buyWork.print && buyWork.print.sizes) || (buyFinish === "puzzle" ? PUZZLE_SIZES : PRINT_SIZES);   // stills have their own size
function drawFinish(){
  const box = $("buyFinish"); box.replaceChildren();
  const own = !!(buyWork.print && buyWork.print.sizes);                 // stills: one finish only
  const hasFramed = PRINT_SIZES.some(s => s.framed && linkFor(buyWork, s, "framed"));
  const show = own ? [] : ["print"].concat(hasFramed ? ["framed"] : []);          // puzzles have their own section
  box.hidden = show.length < 2; if (!show.includes(buyFinish)) buyFinish = "print";
  Object.entries(PRINT_FINISH).filter(([id]) => show.includes(id)).forEach(([id, f]) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = f.label;
    b.setAttribute("aria-pressed", String(id === buyFinish));
    b.addEventListener("click", () => { if (buyFinish !== id) buySize = null; buyFinish = id; drawFinish(); drawSizes(); });
    box.appendChild(b);
  });
  $("buyNote").textContent = (buyWork.print && buyWork.print.note) || PRINT_FINISH[buyFinish].note;
}
function drawSizes(){
  buySizes.replaceChildren();
  SZ().forEach(s => {
    const b = document.createElement("button"); b.type = "button"; b.dataset.id = s.id;
    const p = document.createElement("b"); p.textContent = "$" + priceFor(s, buyFinish);
    b.append(p, document.createTextNode(s.label));
    b.addEventListener("click", () => pickSize(s));
    buySizes.appendChild(b);
  });
  pickSize(SZ().find(x => buySize && x.id === buySize.id) || SZ()[0]);
}
function pickSize(s){
  buySize = s;
  [...buySizes.children].forEach(b => b.setAttribute("aria-pressed", String(b.dataset.id === s.id)));
  const href = linkFor(buyWork, s, buyFinish);
  buyGo.hidden = !href; buySoon.hidden = !!href; $("buyTest").hidden = !(href && PRINT_TEST);
  if (href) buyGo.href = href; else buyGo.removeAttribute("href");
  buyGo.textContent = "Checkout · " + (buyFinish === "framed" ? "Framed " : buyFinish === "puzzle" ? "Puzzle, " : "") + s.label + " · $" + priceFor(s, buyFinish);
  $("buyWall").hidden = !!(buyWork.print && buyWork.print.puzzle);
}
function openPurchase(w){
  buyWork = w; track("buy", "opened: " + w.title);
  $("buyImg").src = w.src; $("buyImg").alt = w.alt || w.title;
  $("buyTitle").textContent = w.title; $("buyLine").textContent = w.line || "";
  buyFinish = "print"; buySize = null;
  drawFinish(); drawSizes();
  if (!buy.open) buy.showModal();
}
$("buyClose").addEventListener("click", () => buy.close());

/* ---------- see it on your wall: a true-size 3D model of the print, placed with the phone camera ---------- */
const wallDlg = $("wallView");
const loadScript = (src, mod) => new Promise((ok, no) => {
  if (document.querySelector('script[src="' + src + '"]')) return ok();
  const s = document.createElement("script"); s.src = src; if (mod) s.type = "module";
  s.onload = ok; s.onerror = no; document.head.appendChild(s);
});
const MV = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4/dist/model-viewer.min.js";
const QR = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
const isPhone = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;
async function openWall(){
  if (!buyWork || !buyWork.print || !buyWork.print.slug) return;
  const slug = buyWork.print.slug, size = (buySize || SZ()[0]).id, framed = buyFinish === "framed";
  const base = location.pathname.replace(/[^/]*$/, "");
  const src = base + "media/wall/" + slug + "_" + size + (framed ? "_framed" : "") + ".glb";
  const link = location.origin + base + "?wall=" + slug + "&size=" + size + (framed ? "&frame=1" : "");
  $("wallSub").textContent = buyWork.title + " · " + (buySize || SZ()[0]).label + (framed ? " · framed" : "");
  ["wallAR", "wallTip", "wallQR", "wallNoAR", "wallCopy"].forEach(id => $(id).hidden = true); $("wallCopy").textContent = "Copy link";
  const stage = $("wallStage"); stage.querySelectorAll("model-viewer").forEach(m => m.remove()); $("wallLoad").hidden = false;
  track("wall", buyWork.title + " · " + size + (framed ? " framed" : ""));
  if (!wallDlg.open) wallDlg.showModal();
  try { await loadScript(MV, true); await customElements.whenDefined("model-viewer"); }
  catch (_){ $("wallLoad").textContent = "The 3D preview didn't load. Check your connection and try again."; return; }
  const mv = document.createElement("model-viewer");
  Object.entries({ src, alt: buyWork.title + " print, shown at real size", ar: "", "ar-modes": "webxr scene-viewer quick-look",
    "ar-placement": "wall", "ar-scale": "fixed", "quick-look-browsers": "safari chrome", "camera-controls": "", "touch-action": "pan-y", "shadow-intensity": "0.7",
    "camera-orbit": "15deg 80deg auto", "interaction-prompt": "none", exposure: "1.05" }).forEach(([k, v]) => mv.setAttribute(k, v));
  const hide = document.createElement("span"); hide.slot = "ar-button"; hide.hidden = true; mv.appendChild(hide);   // we use our own button
  stage.appendChild(mv);
  mv.addEventListener("load", () => {
    $("wallLoad").hidden = true;
    if (mv.canActivateAR){ $("wallAR").hidden = false; $("wallTip").hidden = false; $("wallAR").onclick = () => { track("wall_ar", slug); mv.activateAR(); }; }
    else if (!isPhone){
      $("wallQR").hidden = false;
      loadScript(QR).then(() => { const q = window.qrcode(0, "M"); q.addData(link); q.make(); $("wallQRImg").innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }).catch(() => { $("wallQRImg").textContent = link; });
    } else {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const inApp = /Instagram|FBAN|FBAV|TikTok|musical_ly|Snapchat|Line\//i.test(navigator.userAgent);
      $("wallNoAR").textContent = inApp ? "To put it on your wall, open this page in " + (ios ? "Safari" : "Chrome") + ": tap ··· and choose Open in browser."
        : ios ? "To put it on your wall, open this page in Safari." : "This phone can't show it on the wall, but you can turn the print around here.";
      $("wallNoAR").hidden = false;
      if (inApp || ios){ const c = $("wallCopy"); c.hidden = false; c.onclick = async () => { try { await navigator.clipboard.writeText(link); c.textContent = "Link copied"; } catch (_){ prompt("Copy this link:", link); } }; }
    }
  }, { once: true });
  mv.addEventListener("error", () => { $("wallLoad").hidden = false; $("wallLoad").textContent = "The 3D preview didn't load."; }, { once: true });
}
$("buyWall").addEventListener("click", openWall);
$("wallClose").addEventListener("click", () => wallDlg.close());
wallDlg.addEventListener("click", e => { if (e.target === wallDlg) wallDlg.close(); });
window.openWall = openWall;
/* a link like ?wall=julys-swell&size=8x10&frame=1 (from the QR code) opens that print straight on the wall view */
(function(){
  const q = new URLSearchParams(location.search), slug = q.get("wall"); if (!slug) return;
  const w = WORKS.concat(window.STILLS || []).find(x => x.print && x.print.slug === slug); if (!w) return;
  setTimeout(() => {
    openPurchase(w);
    if (q.get("frame") && PRINT_SIZES.some(s => linkFor(w, s, "framed"))){ buyFinish = "framed"; drawFinish(); }
    const s = SZ().find(x => x.id === q.get("size")); buySize = s || SZ()[0]; drawSizes();
    openWall();
  }, 300);
})();
buyGo.addEventListener("click", () => { const p = buySizes.querySelector('[aria-pressed="true"]'); track("buy", "checkout: " + buyWork.title + " · " + (p ? p.dataset.id : "") + (buyFinish === "framed" ? " framed" : "")); });
buy.addEventListener("click", e => { if (e.target === buy) buy.close(); });
window.openPurchase = openPurchase;

/* ---------- forms: drop alerts and project inquiries (sent by Formspree to 21galleriescontact@gmail.com) ---------- */
function netlifyForm(form, msg, busy, done){
  if (!form) return;
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit], button"); btn.disabled = true; msg.textContent = busy;
    try {
      const r = await fetch(form.action, { method: "POST", headers: { "Accept": "application/json" }, body: new FormData(form) });
      if (!r.ok) throw new Error(r.status);
      track(form.id === "dropForm" ? "signup" : "inquiry", "");
      form.reset(); msg.textContent = done;
    } catch (err){
      msg.textContent = "That didn't go through. Try again, or message @21galleries__ on Instagram.";
    }
    btn.disabled = false;
  });
}
netlifyForm($("dropForm"), $("dropMsg"), "Adding you…", "You're on the list. See you at the next drop.");
netlifyForm($("askForm"), $("askMsg2"), "Sending…", "Got it. I'll get back to you by email soon.");

/* ---------- the room ---------- */
const root = $("g3d"), canvas = $("g3dCanvas"), loadEl = $("g3dLoad"), hintEl = $("g3dHint");
const stick = $("g3dStick"), knob = $("g3dKnob"), toast = $("g3dToast"), toastLink = $("g3dToastLink"), chip = $("g3dChip");
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const HX = 11, HZ = 6.5, H = 4.8;            // room half-width, half-depth, height (metres)
const PHX = 5, PHZ = 0.25, PH = 3.6;          // freestanding wall in the middle
const EYE = 1.6, ART_Y = 1.55;
const PLW = 1.6, PLH = 1.6, GAP = 0.34, MAT = 0.08, FW = 0.03, FD = 0.045;
const BENCH = [[0, 3.45, 0.9, 0.24], [0, -3.45, 0.9, 0.24]];   // cx, cz, half x, half z

// The theater, through an archway in the east wall
const WT = 0.5, TX0 = HX + WT, TL = 16, TX1 = TX0 + TL, TZ = 6.5, TH = 7.2;   // wall thickness, room x from TX0 to TX1, half-width, height
const DW = 1.3, DH0 = 2.7;                    // archway half-width, height where the curve starts (top at DH0+DW)
const SW = 9.6, SH = 5.4, SY0 = 0.95;         // screen width, height, bottom edge
const SCREEN_C = [TX1 - 0.06, SY0 + SH/2, 0];
const SEAT_ROWS = [15.4, 17.0, 18.6, 20.2];
const SEATS = [];                              // cx, cz, half x, half z: two blocks per row with an aisle down the middle
SEAT_ROWS.forEach(x => { SEATS.push([x, -3.45, 0.36, 2.3], [x, 3.45, 0.36, 2.3]); });
const SEAT_EYE = 1.15;

// The visitor wall: a hall through a second archway, in the west wall
const VX0 = -(HX + WT), VZ = 3.4, VH = 4.4, VMAX = 60;
let VL = 16, VX1 = VX0 - VL, VSLOTS = [];
// Every approved photo gets its own spot, oldest first, so a new one never moves or replaces an earlier one.
// Pairs face each other across the hall every 3.4 m; the hall grows longer to fit them all.
function layoutHall(n){
  const pairs = Math.max(4, Math.ceil(n / 2));
  VL = Math.max(16, 2.0 + (pairs - 1) * 3.4 + 3.4); VX1 = VX0 - VL; VSLOTS = [];
  for (let i = 0; i < pairs; i++){
    const x = VX0 - 2.0 - i * 3.4;
    VSLOTS.push({ x, z:-VZ, nx:0, nz:1, small:true }, { x, z:VZ, nx:0, nz:-1, small:true });
  }
}
layoutHall(0);
// someone's own room (?room=...) and the photos on the visitor wall, loaded by the page before the room opens
let ROOM = null, VISIT = [], roomImgs = [], wallImgs = [];
const ROOM_MODE = !!new URLSearchParams(location.search).get("room");

// Where pieces hang, in WORKS order. x,z = point on the wall, n = direction the wall faces.
// Photos only: the films have their own theater now. The middle of the east wall is the archway.
const SLOTS = [
  { x:2.5, z:-PHZ, nx:0, nz:-1, part:true }, { x:-2.5, z:-PHZ, nx:0, nz:-1, part:true },
  { x:-2.5, z:PHZ, nx:0, nz:1, part:true }, { x:2.5, z:PHZ, nx:0, nz:1, part:true },
  { x:-5.5, z:-HZ, nx:0, nz:1 }, { x:5.5, z:-HZ, nx:0, nz:1 },
  { x:5.5, z:HZ, nx:0, nz:-1 }, { x:-5.5, z:HZ, nx:0, nz:-1 },
  { x:HX, z:-4.2, nx:-1, nz:0 }, { x:HX, z:4.2, nx:-1, nz:0 },
  { x:-HX, z:-4.2, nx:1, nz:0 }, { x:-HX, z:4.2, nx:1, nz:0 }
];

let gl = null, isGL2 = false, prog = null, U = {}, aniso = null, maxAniso = 1;
let meshes = {}, pieces = [], images = [], woodTex = null, textTex = null;
let lightPos = new Float32Array(96), lightDir = new Float32Array(72), lightCount = 0;
let inited = false, ready = false, isOpen = false, running = false, last = 0;
const cam = { x:-7.5, z:2.8, yaw:0.80, pitch:-0.02 };
let vel = { f:0, s:0 }, fov = 1.08, aspect = 1.6, bob = 0, simT = 0, filmed = false, eyeY = EYE;
const keys = Object.create(null);
const joy = { x:0, y:0, id:null };
let route = null;          // auto-walk: { pts:[[x,z],...], yaw, stuck }
let moved = false;

/* --- tiny vector helpers --- */
const add = (a,b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const mul = (a,s) => [a[0]*s, a[1]*s, a[2]*s];
const frameOf = s => ({ C:[s.x,0,s.z], n:[s.nx,0,s.nz], r:[s.nz,0,-s.nx] });
const WP = (f,u,y,d) => [f.C[0]+f.r[0]*u+f.n[0]*d, y, f.C[2]+f.r[2]*u+f.n[2]*d];

/* --- geometry --- */
function quad(m, o, a, b, n){
  const p1 = add(o,a), p2 = add(p1,b), p3 = add(o,b);
  const v = (p,u,w) => m.push(p[0],p[1],p[2],u,w,n[0],n[1],n[2]);
  v(o,0,0); v(p1,1,0); v(p2,1,1); v(o,0,0); v(p2,1,1); v(p3,0,1);
}
function q4(m, a, b, c, d, n){
  const v = (p,u,w) => m.push(p[0],p[1],p[2],u,w,n[0],n[1],n[2]);
  v(a,0,0); v(b,1,0); v(c,1,1); v(a,0,0); v(c,1,1); v(d,0,1);
}
function wquad(m, f, u0, u1, y0, y1, d){ quad(m, WP(f,u0,y0,d), mul(f.r,u1-u0), [0,y1-y0,0], f.n); }
function wbox(m, f, u0, u1, y0, y1, d0, d1){
  wquad(m, f, u0, u1, y0, y1, d1);
  quad(m, WP(f,u0,y1,d0), mul(f.r,u1-u0), mul(f.n,d1-d0), [0,1,0]);
  quad(m, WP(f,u0,y0,d0), mul(f.r,u1-u0), mul(f.n,d1-d0), [0,-1,0]);
  quad(m, WP(f,u0,y0,d0), mul(f.n,d1-d0), [0,y1-y0,0], mul(f.r,-1));
  quad(m, WP(f,u1,y0,d0), mul(f.n,d1-d0), [0,y1-y0,0], f.r);
}
function abox(m, x0, x1, y0, y1, z0, z1){
  quad(m, [x0,y0,z1], [x1-x0,0,0], [0,y1-y0,0], [0,0,1]);
  quad(m, [x1,y0,z0], [x0-x1,0,0], [0,y1-y0,0], [0,0,-1]);
  quad(m, [x1,y0,z1], [0,0,z0-z1], [0,y1-y0,0], [1,0,0]);
  quad(m, [x0,y0,z0], [0,0,z1-z0], [0,y1-y0,0], [-1,0,0]);
  quad(m, [x0,y1,z1], [x1-x0,0,0], [0,0,z0-z1], [0,1,0]);
  quad(m, [x0,y0,z0], [x1-x0,0,0], [0,0,z1-z0], [0,-1,0]);
}

/* --- shaders --- */
const VS = `
attribute vec3 aP; attribute vec2 aUv; attribute vec3 aN;
uniform mat4 uVP; uniform mat4 uM;
varying vec3 vP; varying vec2 vUv; varying vec3 vN;
void main(){ vec4 w = uM*vec4(aP,1.0); vP=w.xyz; vUv=aUv; vN=(uM*vec4(aN,0.0)).xyz; gl_Position=uVP*w; }`;
const FS = n => `#define NL ${Math.max(1, Math.min(24, n))}
${window.matchMedia("(pointer: coarse)").matches ? "" : "#define HQ"}
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vP; varying vec2 vUv; varying vec3 vN;
uniform int uMode; uniform sampler2D uTex; uniform vec3 uColor; uniform float uAlpha; uniform vec2 uUvS;
uniform vec3 uCam; uniform vec3 uRoom; uniform vec3 uPart;
uniform vec2 uRC; uniform float uPan; uniform float uLight; uniform vec3 uGlow; uniform vec3 uScreen;
uniform vec4 uLp[24]; uniform vec3 uLd[24]; uniform vec4 uBench[2]; uniform vec4 uShadow;
uniform float uTime; uniform vec2 uRes;
const float AMB = 0.76;
const vec3 WARM = vec3(1.0, 0.93, 0.83);     // halogen-warm gallery spots
const vec3 COOL = vec3(0.975, 0.985, 1.0);   // daylight-cool fill from the skylights
float hash(vec3 p){ p = fract(p*0.3183099 + vec3(0.1,0.2,0.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i), hash(i+vec3(1.0,0.0,0.0)), f.x), mix(hash(i+vec3(0.0,1.0,0.0)), hash(i+vec3(1.0,1.0,0.0)), f.x), f.y),
             mix(mix(hash(i+vec3(0.0,0.0,1.0)), hash(i+vec3(1.0,0.0,1.0)), f.x), mix(hash(i+vec3(0.0,1.0,1.0)), hash(i+vec3(1.0,1.0,1.0)), f.x), f.y), f.z);
}
float shine(vec3 P, vec3 N, vec3 V, float k){     // highlights of the spotlights on glossy things
  float s = 0.0;
  for (int i = 0; i < NL; i++){
    vec3 L = uLp[i].xyz - P; float d2 = dot(L,L);
    if (d2 < 30.0){ vec3 h = normalize(normalize(L) + V); s += uLp[i].w*pow(max(dot(N,h),0.0), k)*(6.0/(d2+3.0)); }
  }
  return s;
}
float spots(vec3 P, vec3 N){
  float s = 0.0;
  for (int i = 0; i < NL; i++){
    vec3 q = P - uLd[i]; q.y *= 0.8;            // distance from where the lamp is aimed
    float d2 = dot(q,q);
    if (d2 < 11.0){                             // further out the lamp adds nothing you could see
      vec3 Ln = normalize(P - uLp[i].xyz);      // from the lamp to this point
      s += uLp[i].w*exp(-d2/2.4)*smoothstep(0.0, 0.35, dot(N,-Ln));
    }
  }
  return s;
}
vec3 glow(vec3 P, vec3 N){                 // light thrown by the theater screen
  vec3 d = uScreen - P; float r2 = dot(d,d);
  return uGlow*(0.3 + 0.7*max(dot(N, normalize(d)), 0.0))*(40.0/(r2 + 40.0));
}
float panel(vec2 q, float hw, float hl, float blur){
  float px = abs(mod(q.x + 2.0, 4.0) - 2.0);
  float a = 1.0 - smoothstep(hw-blur, hw+blur, px);
  float b = 1.0 - smoothstep(hl-blur, hl+blur, abs(q.y));
  return a*b*step(abs(q.x), 9.5);
}
void main(){
  vec3 col; float alpha = 1.0;
  if (uMode == 0){                      // walls and mats
    float aoY = 1.0 - 0.22*exp(-vP.y/0.20) - 0.10*exp(-(uRoom.z-vP.y)/0.5);
    vec2 rp = vP.xz - uRC;
    float dx = uRoom.x-abs(rp.x), dz = uRoom.y-abs(rp.y);
    float aoC = 1.0 - 0.15*exp(-dx/0.5)*abs(vN.z) - 0.15*exp(-dz/0.5)*abs(vN.x);
    vec2 wuv = abs(vN.x) > 0.5 ? vP.zy : vP.xy;
    float plaster = 0.983 + 0.034*texture2D(uTex, wuv*0.31).r;
    vec3 light = COOL*AMB*aoY*aoC*(0.95+0.05*vN.y) + WARM*spots(vP,vN)*1.3;
    col = (uColor*plaster*light + vec3(0.04,0.024,0.008)*exp(-vP.y/0.9))*uLight + uColor*glow(vP,vN);
  } else if (uMode == 1){               // floor
    vec3 wood = texture2D(uTex, vP.xz/2.4).rgb;
    vec2 rp = vP.xz - uRC;
    float dW = min(uRoom.x-abs(rp.x), uRoom.y-abs(rp.y));
    float dP = length(max(abs(vP.xz)-uPart.xy, 0.0));
    float ao = 1.0 - 0.30*exp(-dW/0.35) - 0.30*exp(-dP/0.30);
    for (int i = 0; i < 2; i++){
      float dB = length(max(abs(vP.xz-uBench[i].xy)-uBench[i].zw, 0.0));
      ao -= 0.38*exp(-dB/0.16);
    }
    float light = AMB*max(ao,0.2) + spots(vP, vec3(0.0,1.0,0.0))*0.9;
    vec3 R = reflect(normalize(vP-uCam), vec3(0.0,1.0,0.0));
    float t = uRoom.z/max(R.y,0.02); vec2 q = rp + R.xz*t;
    float inside = step(abs(q.x),uRoom.x)*step(abs(q.y),uRoom.y);
    vec3 env = mix(vec3(0.80), mix(vec3(0.84), vec3(0.72,0.81,0.77), uPan*panel(q,0.55,4.6,0.25+0.03*t)), inside);
    float fres = (0.04 + 0.5*pow(1.0-clamp(R.y,0.0,1.0), 5.0))*(0.6 + 0.9*wood.g);
    vec3 V = normalize(uCam - vP);
    float hi = spots(vP, vec3(0.0,1.0,0.0))*fres*1.6;     // the lamps' glow in the varnish, from the light already worked out
    col = (wood*light*COOL*(1.0-fres*0.6) + env*fres*0.55 + WARM*hi*0.35)*uLight + wood*glow(vP, vec3(0.0,1.0,0.0))*1.3;
  } else if (uMode == 2){               // ceiling with glass panels
    float dW = min(uRoom.x-abs(vP.x), uRoom.y-abs(vP.z));
    vec3 base = vec3(0.86,0.86,0.84)*(1.0-0.10*exp(-dW/0.6));
    float pf = panel(vP.xz,0.60,4.65,0.012), pg = panel(vP.xz,0.54,4.59,0.012);
    float rib = step(0.94, fract(vP.z/1.15));
    col = mix(base, vec3(0.50,0.52,0.50), pf);
    col = mix(col, mix(vec3(0.70,0.79,0.75), vec3(0.58,0.64,0.61), rib), pg)*uLight;
  } else if (uMode == 3){               // artwork
    vec3 tex = texture2D(uTex, (vUv-0.5)*uUvS+0.5).rgb;
    vec3 V = normalize(uCam - vP);
    float fr = pow(1.0 - max(dot(V, vN), 0.0), 4.0);
    float sp = spots(vP,vN);
    col = tex*min(0.84 + sp*0.9, 1.06)*uLight;
    col += (vec3(0.05)*fr + WARM*sp*sp*0.06*(0.4 + fr*3.0))*uLight; alpha = uAlpha;
  } else if (uMode == 4){               // frames, bench, fittings
    float sp = spots(vP,vN);
    float l = 0.45 + 0.35*max(vN.y,0.0) + 0.2*abs(vN.x) + sp*0.6;
    col = uColor*l*uLight + WARM*sp*sp*0.12*uLight + uColor*glow(vP,vN)*2.0;
  } else if (uMode == 5){               // soft shadow behind a frame
    vec2 p = (vUv-0.5)*2.0*uShadow.zw - vec2(0.0,-0.09);
    vec2 d = abs(p)-uShadow.xy;
    float sd = length(max(d,0.0)) + min(max(d.x,d.y),0.0);
    col = vec3(0.02,0.015,0.01); alpha = 0.42*exp(-max(sd,0.0)/0.09)*(1.0-smoothstep(0.14,0.3,sd));
  } else if (uMode == 8){               // the viewer's legs and shoes
    vec3 N = normalize(vN);
    float l = 0.5 + 0.3*(N.y*0.5+0.5) + spots(vP,N)*0.5;
    col = uColor*l*COOL*uLight + uColor*glow(vP,N)*2.0;
  } else if (uMode == 7){               // the theater screen: lit from within, letterboxed
    vec2 uv = (vUv-0.5)*uUvS + 0.5;
    float inside = step(0.0,uv.x)*step(uv.x,1.0)*step(0.0,uv.y)*step(uv.y,1.0);
    col = texture2D(uTex, uv).rgb*inside;
  } else {                              // wall text
    vec4 t = texture2D(uTex, vUv); col = t.rgb*uLight; alpha = t.a*uAlpha;
  }
  if (uMode != 7){
    vec2 sc = gl_FragCoord.xy/uRes;
    float vg = length((sc-0.5)*vec2(uRes.x/uRes.y, 1.0)*0.9);
    col *= 1.0 - 0.16*smoothstep(0.35, 1.05, vg);
    float lum = dot(col, vec3(0.299,0.587,0.114));
    col *= mix(vec3(0.985,0.995,1.018), vec3(1.012,1.0,0.985), smoothstep(0.25, 0.9, lum));
  }
  col += (fract(sin(dot(gl_FragCoord.xy + floor(uTime*24.0)*17.0, vec2(12.9898, 78.233)))*43758.5453) - 0.5)*0.026;
  gl_FragColor = vec4(col, alpha);
}`;

function compile(type, src){
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
  return s;
}
function pot(n, cap){ let p = 1; while (p < n && p < cap) p *= 2; return p; }
function makeTexture(src, opt){
  opt = opt || {};
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  const cap = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
  let source = src; const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
  if (!isGL2 || w > cap || h > cap){
    const c = document.createElement("canvas");
    c.width = isGL2 ? Math.min(w,cap) : pot(w,cap); c.height = isGL2 ? Math.min(h,cap) : pot(h,cap);
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height); source = c;
  }
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); }
  catch (e){ gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([60,60,60,255])); }
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const wrap = opt.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
  return t;
}
function buffer(arr){
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
  return { b, n: arr.length/8 };
}

function woodCanvas(){
  const S = 1024, c = document.createElement("canvas"); c.width = c.height = S;
  const x = c.getContext("2d"); let seed = 11;
  const rnd = () => (seed = (seed*16807) % 2147483647) / 2147483647;
  const rows = 16, rh = S/rows;
  for (let r = 0; r < rows; r++){
    const y0 = r*rh; let px = rnd()*S; const end = px + S;
    while (px < end){
      let len = 240 + rnd()*440; if (end - (px+len) < 140) len = end - px;
      const hue = 28 + rnd()*4, sat = 33 + rnd()*7, lit = 43 + rnd()*5;
      const lines = []; for (let i = 0; i < 16; i++) lines.push([rnd()*rh, 0.04 + rnd()*0.09, rnd() < 0.3]);
      for (const off of [0, -S]){
        const x0 = px + off; if (x0 + len < 0 || x0 > S) continue;
        x.save(); x.beginPath(); x.rect(x0, y0, len, rh); x.clip();
        x.fillStyle = `hsl(${hue},${sat}%,${lit}%)`; x.fillRect(x0, y0, len, rh);
        for (const [ly, a, light] of lines){
          x.strokeStyle = light ? `rgba(255,236,205,${a})` : `rgba(48,26,8,${a})`; x.lineWidth = 1 + (a > 0.1 ? 1 : 0);
          x.beginPath(); x.moveTo(x0, y0+ly); x.bezierCurveTo(x0+len*0.3, y0+ly+3, x0+len*0.7, y0+ly-3, x0+len, y0+ly+1); x.stroke();
        }
        x.fillStyle = "rgba(20,10,2,.45)"; x.fillRect(x0, y0, 2, rh);
        x.restore();
      }
      px += len;
    }
    x.fillStyle = "rgba(20,10,2,.4)"; x.fillRect(0, y0, S, 2);
  }
  return c;
}

/* --- wall text --- */
const pc = document.createElement("canvas"); pc.width = pc.height = 1024;
const pctx = pc.getContext("2d");
const SERIF = '"Bodoni Moda","Didot","Bodoni 72",Georgia,serif';
let act = -1, typed = 0, textAlpha = 0, btnAlpha = 0, lay = null, textDirty = false, textWait = 0;

function wrapText(text, font, maxW){
  pctx.font = font; const out = []; let cur = "";
  for (const w of String(text).split(/\s+/)){
    const t = cur ? cur + " " + w : w;
    if (cur && pctx.measureText(t).width > maxW){ out.push(cur); cur = w; } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
}
function layout(p){
  const w = p.work, X = 36, W = 1024 - 72; let y = 26; const runs = [];
  const put = (text, font, size, lh, color, stroke) => {
    for (const ln of wrapText(text, font, W)){ y += lh; runs.push({ text: ln, font, size, x: X, y, color, stroke }); }
  };
  put(w.title, "italic 400 90px " + SERIF, 90, 100, "#0c0c0c", 1.3);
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
  return { runs, btns, total };
}
function drawText(){
  pctx.clearRect(0, 0, 1024, 1024);
  pctx.textBaseline = "alphabetic"; pctx.lineJoin = "round";
  const n = Math.floor(typed);
  for (const r of lay.runs){
    const k = Math.max(0, Math.min(r.text.length, n - r.start)); if (k <= 0) break;
    const sub = r.text.slice(0, k);
    pctx.font = r.font; pctx.fillStyle = r.color; pctx.fillText(sub, r.x, r.y);
    if (r.stroke){ pctx.strokeStyle = r.color; pctx.lineWidth = r.stroke; pctx.strokeText(sub, r.x, r.y); }
    if (n < lay.total && n - r.start <= r.text.length){
      pctx.fillStyle = "#0c0c0c"; pctx.fillRect(r.x + pctx.measureText(sub).width + 5, r.y - r.size*0.72, 5, r.size*0.8);
    }
  }
  if (btnAlpha > 0){
    pctx.globalAlpha = btnAlpha;
    for (const b of lay.btns){
      pctx.fillStyle = "#0a0a0a"; pctx.fillRect(b.x, b.y, b.w, b.h);
      pctx.fillStyle = "#F3F3F1"; pctx.font = "700 42px " + SERIF; let tx = b.x + 38;
      if (b.a.play){ pctx.beginPath(); pctx.moveTo(tx, b.y+28); pctx.lineTo(tx+30, b.y+45); pctx.lineTo(tx, b.y+62); pctx.closePath(); pctx.fill(); tx += 48; }
      pctx.fillText(b.a.label, tx, b.y + 60);
    }
    pctx.globalAlpha = 1;
  }
  gl.bindTexture(gl.TEXTURE_2D, textTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pc);
  gl.generateMipmap(gl.TEXTURE_2D);
}
function updateText(dt){
  // the piece you are near wins; between two, the one you are facing
  let best = -1, bd = 1e9, dAct = 1e9;
  const fx = Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
  for (let i = 0; i < pieces.length; i++){
    const p = pieces[i], dx = cam.x - p.f.C[0], dz = cam.z - p.f.C[2];
    const front = dx*p.f.n[0] + dz*p.f.n[2], d = Math.hypot(dx, dz);
    if (front < 0.35 || d > (i === act ? 4.0 : 3.4)) continue;
    const score = d - 1.6*Math.max(0, -(fx*p.f.n[0] + fz*p.f.n[2]));
    if (i === act) dAct = score;
    if (score < bd){ bd = score; best = i; }
  }
  if (act !== -1 && dAct < bd + 0.5) best = act;
  if (best !== act){
    if (act === -1){
      act = best; track("piece", pieces[best].work.title || "", true); lay = layout(pieces[act]); typed = REDUCED ? lay.total : 0; btnAlpha = 0; textAlpha = 1; textDirty = true;
      videoStart(act);
    } else {
      textAlpha -= dt/0.3;
      if (textAlpha <= 0){ textAlpha = 0; act = -1; lay = null; videoStop(); }
    }
  } else if (act !== -1){
    textAlpha = Math.min(1, textAlpha + dt/0.2);
    if (typed < lay.total){ const b = Math.floor(typed); typed = Math.min(lay.total, typed + dt*62); if (Math.floor(typed) !== b) textDirty = true; }
    else if (btnAlpha < 1 && lay.btns.length){ btnAlpha = Math.min(1, btnAlpha + dt*4); textDirty = true; }
  }
  // redraw the wall text at most 20 times a second while it types: each redraw sends a full picture to the graphics card
  textWait -= dt;
  if (textDirty && act !== -1){
    const done = typed >= lay.total && (btnAlpha >= 1 || !lay.btns.length);
    if (textWait <= 0 || done){ drawText(); textDirty = false; textWait = 0.05; }
  }
}

/* --- a film plays in its frame, silently, while you stand at it --- */
const CLIP = 12;                  // seconds of the film that loop on the wall
let vidWait = 0, vid = null, vidFor = -1, vidTex = null, vidReady = false, vidAlpha = 0, vidTime = -1, vidCors = false, vidDead = false;
const vidUv = [1, 1];
function videoStart(i){
  const w = pieces[i].work;
  if (REDUCED || vidDead || w.type !== "video" || !w.src) return;
  if (!vid){
    vid = document.createElement("video");
    vid.muted = true; vid.defaultMuted = true; vid.playsInline = true; vid.setAttribute("playsinline", ""); vid.setAttribute("muted", ""); vid.preload = "auto";
    vid.addEventListener("ended", () => { try { vid.currentTime = 0; vid.play().catch(() => {}); } catch (_){} });
    vid.addEventListener("error", () => { if (vidCors && vidFor !== -1){ vidDead = true; videoStop(); } });
  }
  vidFor = i; vidReady = false; vidAlpha = 0; vidTime = -1;
  if (vidCors) vid.crossOrigin = "anonymous";
  vid.src = w.src;
  if (!filmed){ const pr = vid.play(); if (pr && pr.catch) pr.catch(() => {}); }
}
function videoStop(){
  if (vid && vidFor !== -1){ try { vid.pause(); vid.removeAttribute("src"); vid.load(); } catch (_){} }
  vidFor = -1; vidReady = false; vidAlpha = 0;
}
function videoFrame(dt, dialogOpen){
  if (vidFor === -1 || !vid) return;
  if (!filmed){
    if (dialogOpen){ if (!vid.paused) vid.pause(); return; }
    if (vid.paused && vid.readyState >= 2){ const pr = vid.play(); if (pr && pr.catch) pr.catch(() => {}); }
    if (vid.currentTime >= CLIP){ try { vid.currentTime = 0; } catch (_){} }
  }
  vidWait -= dt;
  if (vid.readyState >= 2 && vid.videoWidth && vid.currentTime !== vidTime && (vidWait <= 0 || filmed)){
    vidWait = 1/30;
    try {
      gl.bindTexture(gl.TEXTURE_2D, vidTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, vid);
      vidTime = vid.currentTime;
      if (!vidReady){                // fill the frame without stretching the picture
        const p = pieces[vidFor], qa = p.artW/p.artH, va = vid.videoWidth/vid.videoHeight;
        vidUv[0] = va > qa ? qa/va : 1; vidUv[1] = va > qa ? 1 : va/qa; vidReady = true;
      }
    } catch (e){                     // the page may not read this file's pixels: try once more asking permission, else keep the still
      const i = vidFor; videoStop();
      if (!vidCors){ vidCors = true; videoStart(i); } else vidDead = true;
      return;
    }
  }
  if (vidReady) vidAlpha = Math.min(1, vidAlpha + dt/0.6);
}

/* --- the theater --- */
const FILMS = WORKS.filter(w => w.type === "video");
const thPrompt = $("thPrompt"), thMenu = $("thMenu"), thCtrl = $("thCtrl"), thEnd = $("thEnd");
let tState = "none", tDismissed = false, tPick = 0, tGlide = null, tVid = null, tWait = 0, ctrlTimer = 0, seatAspect = 0;
let collTex = null, COLLECTORS = [];
let screenTex = null, signTex = null, vSignTex = null, vNoteTex = null, theaterTex = null, scrMode = "menu", filmReady = false;
const filmUv = [1, 1];
let lightLvl = 1, lightGoal = 1, glowAmt = 0.08, glowGoal = 0.08, glowCol = [0.6, 0.6, 0.6];
const sc = document.createElement("canvas"); sc.width = 1600; sc.height = 900;
const sctx = sc.getContext("2d");
const glowC = document.createElement("canvas"); glowC.width = glowC.height = 8;
const glowX = glowC.getContext("2d", { willReadFrequently: true });

function blankTex(){
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
function upload(tex, src){
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
}
function sampleGlow(src){            // the screen's average colour, for the light it throws into the room
  try {
    glowX.drawImage(src, 0, 0, 8, 8); const d = glowX.getImageData(0, 0, 8, 8).data; let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4){ r += d[i]; g += d[i+1]; b += d[i+2]; }
    const n = d.length/4*255; glowCol = [r/n, g/n, b/n];
  } catch (e){}
}
function drawCollectors(){            // the Collectors wall: everyone who owns a print and said yes to their name here
  if (!collTex) return;
  const W = 2048, Hh = 1024, c = document.createElement("canvas"); c.width = W; c.height = Hh; const x = c.getContext("2d");
  x.textAlign = "center"; x.textBaseline = "middle";
  x.fillStyle = "#0c0c0c"; x.font = "italic 400 170px " + SERIF; x.fillText("Collectors", W/2, 140);
  x.fillStyle = "#4a4a4a"; x.font = "400 62px " + SERIF; x.fillText("The people who own a 21 Galleries print", W/2, 255);
  x.fillStyle = "#bdbdbd"; x.fillRect(W/2 - 130, 318, 260, 4);
  const names = COLLECTORS.map(p => p.name + (p.place ? "  ·  " + p.place : ""));
  if (!names.length){
    x.fillStyle = "#1a1a1a"; x.font = "italic 400 96px " + SERIF; x.fillText("Be the first.", W/2, 560);
    x.fillStyle = "#4a4a4a"; x.font = "400 66px " + SERIF; x.fillText("Buy a print and your name can hang here.", W/2, 690);
  } else {
    const cols = names.length <= 7 ? 1 : names.length <= 18 ? 2 : 3;
    const rows = Math.ceil(names.length / cols), size = Math.max(34, Math.min(92, Math.floor(620 / rows / 1.35)));
    const lh = size * 1.35, top = 380 + Math.max(0, (620 - rows*lh) / 2) + lh/2, cw = W / (cols + 0.6);
    x.fillStyle = "#111"; x.font = "500 " + size + "px " + SERIF;
    names.forEach((n, i) => {
      const col = Math.floor(i / rows), row = i % rows;
      const cx = W/2 + (col - (cols-1)/2) * cw;
      let t = n; while (x.measureText(t).width > cw - 40 && t.length > 4) t = t.slice(0, -2);
      x.fillText(t === n ? n : t + "…", cx, top + row*lh);
    });
  }
  upload(collTex, c);
}
function drawSign(){
  drawCollectors();
  const c = document.createElement("canvas"); c.width = 1024; c.height = 205; const x = c.getContext("2d");
  x.clearRect(0, 0, 1024, 205); x.fillStyle = "#0c0c0c"; x.textAlign = "center"; x.textBaseline = "middle";
  x.font = "italic 400 128px " + SERIF; x.fillText("Theater", 512, 104);
  upload(signTex, c);
  const v = document.createElement("canvas"); v.width = 1024; v.height = 205; const y = v.getContext("2d");
  y.fillStyle = "#0c0c0c"; y.textAlign = "center"; y.textBaseline = "middle";
  y.font = "italic 400 112px " + SERIF; y.fillText("Visitor wall", 512, 104);
  upload(vSignTex, v);
  const n = document.createElement("canvas"); n.width = 1600; n.height = 300; const z = n.getContext("2d");
  z.fillStyle = "#1a1a1a"; z.textAlign = "center"; z.textBaseline = "middle";
  z.font = "italic 400 96px " + SERIF; z.fillText("Hang your photo here", 800, 110);
  z.font = "400 54px " + SERIF; z.fillStyle = "#555"; z.fillText("Make a room on the site and pick one for this wall", 800, 220);
  upload(vNoteTex, n);
}
function filmPoster(i){ const k = WORKS.indexOf(FILMS[i]); return images[k]; }
function drawMenu(){                 // what the screen shows while you choose
  const W = 1600, Hh = 900, film = FILMS[tPick], img = filmPoster(tPick);
  sctx.fillStyle = "#050505"; sctx.fillRect(0, 0, W, Hh);
  if (img){
    const s = Math.max(W/img.naturalWidth, Hh/img.naturalHeight), w = img.naturalWidth*s, h = img.naturalHeight*s;
    sctx.globalAlpha = 0.9; sctx.drawImage(img, (W-w)/2, (Hh-h)/2, w, h); sctx.globalAlpha = 1;
  }
  const g = sctx.createLinearGradient(0, Hh*0.35, 0, Hh); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.88)");
  sctx.fillStyle = g; sctx.fillRect(0, 0, W, Hh);
  sctx.fillStyle = "rgba(0,0,0,.55)"; sctx.fillRect(0, 0, W, 92);
  sctx.fillStyle = "#F3F3F1"; sctx.textBaseline = "alphabetic"; sctx.textAlign = "left";
  sctx.font = "700 34px " + SERIF; sctx.fillText("NOW SHOWING", 70, 60);
  sctx.textAlign = "right"; sctx.font = "400 34px " + SERIF; sctx.fillText((tPick+1) + " / " + FILMS.length, W-70, 60);
  sctx.textAlign = "left"; sctx.font = "italic 400 104px " + SERIF;
  let title = film.title; while (sctx.measureText(title).width > W-140 && title.length > 4) title = title.slice(0, -2);
  if (title !== film.title) title = title.trim() + "…";
  sctx.fillText(title, 70, Hh-150);
  sctx.font = "700 40px " + SERIF; sctx.fillStyle = "#D6D6D3"; if (film.line) sctx.fillText(film.line, 74, Hh-88);
  sctx.font = "400 40px " + SERIF; sctx.textAlign = "center"; sctx.fillStyle = "#F3F3F1";
  sctx.fillText("‹", 40, Hh/2 + 14); sctx.fillText("›", W-40, Hh/2 + 14);
  upload(screenTex, sc); sampleGlow(sc);
  $("thTitle").textContent = film.title; $("thLine").textContent = film.line || "";
}
function seatPose(){                 // where to sit so the whole screen fits this window
  const th = Math.tan(fov/2), dist = Math.min(TL-1.6, Math.max(9.6, 1.12*(SW/2+0.4)/(th*aspect), 1.15*(SH/2+0.4)/th));
  const x = TX1 - dist, pitch = 0.75*Math.atan2(SCREEN_C[1] - SEAT_EYE, dist);   // look up a little less than the centre, like a real seat
  return { x, z: 0, yaw: Math.PI/2, pitch, eye: SEAT_EYE };
}
function theaterLocked(){ return tState === "sitting" || tState === "menu" || tState === "playing" || tState === "ended" || tState === "standing"; }
function show(el, on){ el.hidden = !on; }
function uiFor(state){
  show(thPrompt, state === "prompt"); show(thMenu, state === "menu"); show(thEnd, state === "ended");
  show(thCtrl, false);
  stick.hidden = theaterLocked(); chip.hidden = true;
  $("thTurn").hidden = !(state === "menu" && aspect < 0.9);
}
function setState(s){ tState = s; uiFor(s); root.classList.toggle("th-dark", s === "playing"); root.classList.toggle("th-seated", theaterLocked()); }
function glide(to, dur, done){
  tGlide = { from: { x: cam.x, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, eye: eyeY }, to, t: 0, dur: REDUCED ? 0.01 : dur, done };
  route = null; vel.f = vel.s = 0;
}
function sitDown(){
  setState("sitting"); seatAspect = aspect;
  const to = seatPose(); to.yaw = cam.yaw + angDiff(to.yaw, cam.yaw);
  glide(to, 2.4, () => { setState("menu"); drawMenu(); });
}
function standUp(){
  stopFilm(); lightGoal = 1; glowGoal = 0.08; scrMode = "menu"; drawMenu();
  setState("standing"); tDismissed = true;
  const to = { x: cam.x, z: 0, yaw: cam.yaw + angDiff(-Math.PI/2, cam.yaw), pitch: 0, eye: EYE };
  glide(to, 1.8, () => setState("none"));
}
function choose(d){ tPick = (tPick + d + FILMS.length) % FILMS.length; drawMenu(); }
function shuffle(){
  if (FILMS.length < 2) return;
  let n = tPick; while (n === tPick) n = Math.floor(Math.random()*FILMS.length);
  tPick = n; drawMenu();
}
function playFilm(){
  const film = FILMS[tPick]; if (!film) return;
  if (!tVid){
    tVid = document.createElement("video"); tVid.playsInline = true; tVid.setAttribute("playsinline", ""); tVid.preload = "auto";
    tVid.addEventListener("ended", () => { if (tState === "playing") filmEnded(); });
    tVid.addEventListener("error", () => { if (tState === "playing"){ filmEnded(true); } });
  }
  track("film", film.title || "");
  filmReady = false; scrMode = "film";
  tVid.muted = false; tVid.src = film.src;
  try { tVid.currentTime = 0; } catch (e){}
  const pr = tVid.play(); if (pr && pr.catch) pr.catch(() => { tVid.muted = true; tVid.play().catch(() => {}); });
  setState("playing"); lightGoal = 0; glowGoal = 0.32; pokeCtrl();
  $("thPause").textContent = "Pause";
}
function stopFilm(){
  if (tVid){ try { tVid.pause(); tVid.removeAttribute("src"); tVid.load(); } catch (e){} }
  filmReady = false; scrMode = "menu";
}
function filmEnded(failed){
  setState("ended"); lightGoal = 0.32; glowGoal = 0.2;
  $("thEndMsg").textContent = failed ? "That film didn't load. Try another one." : "Thanks for watching.";
  const film = FILMS[tPick]; const a = $("thLink");
  if (film && film.link){ a.href = film.link; a.textContent = linkLabel(film.link); a.hidden = false; } else a.hidden = true;
}
function backToFilms(){ stopFilm(); lightGoal = 1; glowGoal = 0.08; drawMenu(); setState("menu"); }
function pokeCtrl(){
  if (tState !== "playing") return;
  show(thCtrl, true); root.classList.add("th-poke"); clearTimeout(ctrlTimer);
  ctrlTimer = setTimeout(() => { if (tState === "playing" && tVid && !tVid.paused){ show(thCtrl, false); root.classList.remove("th-poke"); } }, 2600);
}
function theaterReset(){
  stopFilm(); tGlide = null; lightLvl = lightGoal = 1; glowAmt = glowGoal = 0.08; eyeY = EYE; tDismissed = false;
  if (ready) drawMenu();
  setState("none");
}
function theaterEscape(){
  if (tState === "playing" || tState === "ended") backToFilms();
  else if (tState === "menu") standUp();
  else if (tState === "prompt"){ tDismissed = true; setState("none"); }
}
function theaterKey(e){
  if (tState === "menu"){
    if (e.code === "ArrowLeft"){ choose(-1); e.preventDefault(); return true; }
    if (e.code === "ArrowRight"){ choose(1); e.preventDefault(); return true; }
    if (e.code === "Enter"){ playFilm(); e.preventDefault(); return true; }
    if (e.code === "KeyS"){ shuffle(); e.preventDefault(); return true; }
    return /^(Key[WASDQE]|Arrow(Up|Down))$/.test(e.code);
  }
  if (tState === "playing"){
    if (e.code === "Space"){ togglePause(); e.preventDefault(); return true; }
    pokeCtrl(); return /^(Key[WASDQE]|Arrow(Up|Down|Left|Right))$/.test(e.code);
  }
  if (tState === "prompt" && e.code === "Enter"){ sitDown(); e.preventDefault(); return true; }
  return theaterLocked();
}
function togglePause(){
  if (!tVid) return;
  if (tVid.paused){ tVid.play().catch(() => {}); $("thPause").textContent = "Pause"; lightGoal = 0; }
  else { tVid.pause(); $("thPause").textContent = "Play"; lightGoal = 0.2; }
  pokeCtrl();
}
function theaterStep(dt){
  // lights and screen glow ease toward where they're going
  lightLvl += (lightGoal - lightLvl)*Math.min(1, dt*(lightGoal < lightLvl ? 1.6 : 2.4));
  glowAmt += (glowGoal - glowAmt)*Math.min(1, dt*2);
  if (tGlide){
    tGlide.t += dt; const u = Math.min(1, tGlide.t/tGlide.dur), e = u*u*(3-2*u), a = tGlide.from, b = tGlide.to;
    cam.x = a.x + (b.x-a.x)*e; cam.z = a.z + (b.z-a.z)*e; cam.yaw = a.yaw + (b.yaw-a.yaw)*e; cam.pitch = a.pitch + (b.pitch-a.pitch)*e;
    eyeY = a.eye + (b.eye-a.eye)*e; bob = 0;
    if (u >= 1){ const d = tGlide.done; tGlide = null; if (d) d(); }
  }
  // the prompt to sit, once you're inside
  const inTheater = cam.x > TX0 + 0.8;
  if (tState === "none" && inTheater && !tDismissed && !document.querySelector("dialog[open]")){ setState("prompt"); track("theater", "", true); }
  if (tState === "prompt" && !inTheater) setState("none");
  if (cam.x < TX0 - 0.2) tDismissed = false;
  // seated: keep the whole screen in view if the window changes shape
  if ((tState === "menu" || tState === "playing" || tState === "ended") && !tGlide && Math.abs(aspect - seatAspect) > 0.05){
    seatAspect = aspect; const p = seatPose(); cam.x = p.x; cam.pitch = p.pitch; uiFor(tState);
  }
  // the film, painted onto the screen
  if (tVid && scrMode === "film" && tVid.readyState >= 2 && tVid.videoWidth){
    tWait -= dt;
    if (tWait <= 0){
      tWait = 1/30;
      try {
        upload(theaterTex, tVid);
        if (!filmReady){
          const va = tVid.videoWidth/tVid.videoHeight, sa = SW/SH;
          filmUv[0] = va < sa ? sa/va : 1; filmUv[1] = va < sa ? 1 : va/sa; filmReady = true;
        }
        if ((frames % 6) === 0) sampleGlow(tVid);
      } catch (e){}
    }
  }
}
$("thSit").addEventListener("click", sitDown);
$("thNot").addEventListener("click", () => { tDismissed = true; setState("none"); });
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
root.addEventListener("pointermove", pokeCtrl);
root.addEventListener("pointerdown", pokeCtrl);
if (!COARSE_HINT()) hintEl.textContent = "Walk with W A S D or the arrow keys. Hold Shift to go faster. Drag to look around.";
function COARSE_HINT(){ return window.matchMedia("(pointer: coarse)").matches; }

/* --- build the room --- */
function linkLabel(href){
  let h = ""; try { h = new URL(href).hostname; } catch (e){}
  if (/youtu/.test(h)) return "Watch on YouTube";
  if (/instagram/.test(h)) return "View on Instagram";
  if (/tiktok/.test(h)) return "View on TikTok";
  if (/vimeo/.test(h)) return "Watch on Vimeo";
  return "Open link";
}
function buildScene(){
  const wall = [], floor = [], ceil = [], mats = [], dark = [], pale = [];
  quad(floor, [-HX,0,HZ], [2*HX,0,0], [0,0,-2*HZ], [0,1,0]);
  quad(ceil, [-HX,H,-HZ], [2*HX,0,0], [0,0,2*HZ], [0,-1,0]);
  wquad(wall, frameOf({ x:0, z:-HZ, nx:0, nz:1 }), -HX, HX, 0, H, 0);
  wquad(wall, frameOf({ x:0, z:HZ, nx:0, nz:-1 }), -HX, HX, 0, H, 0);
  archWall(wall, -HX, 1, H, HZ);                     // west wall, with the archway to the visitor wall
  archWall(wall, HX, -1, H, HZ);                     // east wall, with the archway to the theater
  abox(wall, -PHX, PHX, 0, PH, -PHZ, PHZ);
  // the archway's own surfaces: the curved underside, the straight sides, and the floor through it
  const N = 20, tw = [], tf = [];
  for (let i = 0; i < N; i++){
    const a0 = Math.PI*i/N, a1 = Math.PI*(i+1)/N;
    const z0 = DW*Math.cos(a0), y0 = DH0 + DW*Math.sin(a0), z1 = DW*Math.cos(a1), y1 = DH0 + DW*Math.sin(a1), am = (a0+a1)/2;
    q4(wall, [HX,y0,z0], [TX0,y0,z0], [TX0,y1,z1], [HX,y1,z1], [0, -Math.sin(am), -Math.cos(am)]);
  }
  q4(wall, [HX,0,DW], [TX0,0,DW], [TX0,DH0,DW], [HX,DH0,DW], [0,0,-1]);
  q4(wall, [HX,0,-DW], [TX0,0,-DW], [TX0,DH0,-DW], [HX,DH0,-DW], [0,0,1]);
  quad(floor, [HX,0,DW], [WT,0,0], [0,0,-2*DW], [0,1,0]);
  for (let i = 0; i < N; i++){                       // the west archway's passage
    const a0 = Math.PI*i/N, a1 = Math.PI*(i+1)/N;
    const z0 = DW*Math.cos(a0), y0 = DH0 + DW*Math.sin(a0), z1 = DW*Math.cos(a1), y1 = DH0 + DW*Math.sin(a1), am = (a0+a1)/2;
    q4(wall, [VX0,y0,z0], [-HX,y0,z0], [-HX,y1,z1], [VX0,y1,z1], [0, -Math.sin(am), -Math.cos(am)]);
  }
  q4(wall, [VX0,0,DW], [-HX,0,DW], [-HX,DH0,DW], [VX0,DH0,DW], [0,0,-1]);
  q4(wall, [VX0,0,-DW], [-HX,0,-DW], [-HX,DH0,-DW], [VX0,DH0,-DW], [0,0,1]);
  quad(floor, [VX0,0,DW], [WT,0,0], [0,0,-2*DW], [0,1,0]);
  // the visitor hall: long white walls for visitors' photos
  const vw = [], vf = [], vc = [];
  quad(vf, [VX1,0,VZ], [VL,0,0], [0,0,-2*VZ], [0,1,0]);
  quad(vc, [VX1,VH,-VZ], [VL,0,0], [0,0,2*VZ], [0,-1,0]);
  wquad(vw, frameOf({ x:(VX0+VX1)/2, z:-VZ, nx:0, nz:1 }), -VL/2, VL/2, 0, VH, 0);
  wquad(vw, frameOf({ x:(VX0+VX1)/2, z:VZ, nx:0, nz:-1 }), -VL/2, VL/2, 0, VH, 0);
  wquad(vw, frameOf({ x:VX1, z:0, nx:1, nz:0 }), -VZ, VZ, 0, VH, 0);
  archWall(vw, VX0, -1, VH, VZ);
  skirt(wall, -HX, -HZ, HX, -HZ, 0, 1); skirt(wall, HX, HZ, -HX, HZ, 0, -1);
  skirt(wall, -HX, -HZ, -HX, -DW, 1, 0); skirt(wall, -HX, DW, -HX, HZ, 1, 0);
  skirt(wall, HX, -HZ, HX, -DW, -1, 0); skirt(wall, HX, DW, HX, HZ, -1, 0);
  skirt(vw, VX1, -VZ, VX0, -VZ, 0, 1); skirt(vw, VX0, VZ, VX1, VZ, 0, -1);
  skirt(vw, VX1, -VZ, VX1, VZ, 1, 0); skirt(vw, VX0, -VZ, VX0, -DW, -1, 0); skirt(vw, VX0, DW, VX0, VZ, -1, 0);
  const coll = []; wquad(coll, frameOf({ x:0, z:HZ, nx:0, nz:-1 }), -2.2, 2.2, 0.95, 3.15, 0.006);   // Collectors, middle of the south wall
  const vsign = []; wquad(vsign, frameOf({ x:-HX, z:0, nx:1, nz:0 }), -1.25, 1.25, DH0+DW+0.18, DH0+DW+0.68, 0.006);
  const vnote = []; wquad(vnote, frameOf({ x:VX1, z:0, nx:1, nz:0 }), -2.4, 2.4, 2.45, 3.35, 0.006);
  // the theater: white walls, a big screen on the far wall, rows of seats
  quad(tf, [TX0,0,TZ], [TL,0,0], [0,0,-2*TZ], [0,1,0]);
  const tc = []; quad(tc, [TX0,TH,-TZ], [TL,0,0], [0,0,2*TZ], [0,-1,0]);
  wquad(tw, frameOf({ x:(TX0+TX1)/2, z:-TZ, nx:0, nz:1 }), -TL/2, TL/2, 0, TH, 0);
  wquad(tw, frameOf({ x:(TX0+TX1)/2, z:TZ, nx:0, nz:-1 }), -TL/2, TL/2, 0, TH, 0);
  wquad(tw, frameOf({ x:TX1, z:0, nx:-1, nz:0 }), -TZ, TZ, 0, TH, 0);
  archWall(tw, TX0, 1, TH, TZ);
  const td = [], sf = frameOf({ x:TX1, z:0, nx:-1, nz:0 }), B = 0.14;
  wbox(td, sf, -SW/2-B, SW/2+B, SY0+SH, SY0+SH+B, 0, 0.08); wbox(td, sf, -SW/2-B, SW/2+B, SY0-B, SY0, 0, 0.08);
  wbox(td, sf, -SW/2-B, -SW/2, SY0, SY0+SH, 0, 0.08); wbox(td, sf, SW/2, SW/2+B, SY0, SY0+SH, 0, 0.08);
  for (const st of SEATS){
    const [cx, cz, hx, hz] = st, z0 = cz-hz, z1 = cz+hz;
    abox(td, cx-0.28, cx+0.30, 0.38, 0.52, z0, z1);          // cushions
    abox(td, cx-0.30, cx+0.26, 0, 0.38, z0+0.05, z1-0.05);   // base
    abox(td, cx-0.38, cx-0.26, 0.38, 1.08, z0, z1);          // backs
    for (let k = 0; k <= 7; k++){ const z = z0 + k*(z1-z0)/7; abox(td, cx-0.30, cx+0.30, 0.52, 0.68, z-0.035, z+0.035); }   // armrests
  }
  const scr = []; wquad(scr, sf, -SW/2, SW/2, SY0, SY0+SH, 0.07);
  const sign = []; wquad(sign, frameOf({ x:HX, z:0, nx:-1, nz:0 }), -1.25, 1.25, DH0+DW+0.18, DH0+DW+0.68, 0.006);
  for (const b of BENCH){
    abox(dark, b[0]-b[2], b[0]+b[2], 0.37, 0.46, b[1]-b[3], b[1]+b[3]);
    abox(dark, b[0]-b[2]+0.12, b[0]-b[2]+0.18, 0, 0.37, b[1]-b[3]+0.03, b[1]+b[3]-0.03);
    abox(dark, b[0]+b[2]-0.18, b[0]+b[2]-0.12, 0, 0.37, b[1]-b[3]+0.03, b[1]+b[3]-0.03);
  }
  pieces = []; lightPos.fill(0); lightDir.fill(0);
  let li = 0;
  lightCount = 0;
  const main = ROOM ? ROOM.works.map((w, i) => ({ w, img: roomImgs[i] }))
                    : WORKS.map((w, i) => ({ w, img: images[i] })).filter(e => e.w.type !== "video");
  const hung = [];
  main.forEach(e => { if (e.img && hung.length < SLOTS.length) hung.push({ ...e, s: SLOTS[hung.length] }); });
  VISIT.forEach((w, i) => { const img = wallImgs[i]; if (img && i < VSLOTS.length) hung.push({ w, img, s: VSLOTS[i] }); });
  hung.forEach(({ w, img, s }) => {
    const f = frameOf(s), asp = img.naturalWidth/img.naturalHeight;
    let h = s.small ? (asp < 0.9 ? 1.15 : 0.95) : (asp < 0.9 ? 1.4 : 1.15), wd = h*asp;
    const maxW = s.small ? 1.5 : 2.1;
    if (wd > maxW){ wd = maxW; h = wd/asp; }
    const ow = wd + 2*(MAT+FW), oh = h + 2*(MAT+FW), total = ow + GAP + PLW;
    const uc = -total/2 + ow/2, ou0 = uc-ow/2, ou1 = uc+ow/2, oy0 = ART_Y-oh/2, oy1 = ART_Y+oh/2;
    wbox(dark, f, ou0, ou1, oy1-FW, oy1, 0, FD); wbox(dark, f, ou0, ou1, oy0, oy0+FW, 0, FD);
    wbox(dark, f, ou0, ou0+FW, oy0+FW, oy1-FW, 0, FD); wbox(dark, f, ou1-FW, ou1, oy0+FW, oy1-FW, 0, FD);
    wquad(mats, f, ou0+FW, ou1-FW, oy0+FW, oy1-FW, 0.018);
    const art = []; wquad(art, f, uc-wd/2, uc+wd/2, ART_Y-h/2, ART_Y+h/2, 0.022);
    const sh = []; wquad(sh, f, ou0-0.3, ou1+0.3, oy0-0.3, oy1+0.3, 0.003);
    const pl0 = ou1 + GAP, pl1 = pl0 + PLW, plTop = oy1;
    const tx = []; wquad(tx, f, pl0, pl1, plTop-PLH, plTop, 0.004);
    // one spotlight per piece, hung from the ceiling 2.3 m out from the wall
    if (li < 24){
      const top = s.small ? VH : H;
      const c = WP(f, uc+0.3, ART_Y, 0), L = [c[0]+f.n[0]*2.1, top-0.35, c[2]+f.n[2]*2.1];
      lightPos.set([L[0], L[1], L[2], 0.2], li*4); lightDir.set(c, li*3);
      cylY(pale, L[0], L[2], L[1]-0.11, L[1]+0.09, 0.05, 0.042, 12);      // the lamp head
      abox(pale, L[0]-0.03, L[0]+0.03, L[1]+0.09, L[1]+0.13, L[2]-0.03, L[2]+0.03);
      abox(pale, L[0]-0.01, L[0]+0.01, L[1]+0.1, top, L[2]-0.012, L[2]+0.012);
      li++; lightCount = li;
    }
    const actions = [];
    if (w.print) actions.push({ label: "Purchase print", buy: true });
    if (w.type === "video") actions.push({ label: "Play film", play: true });
    if (w.link) actions.push({ label: linkLabel(w.link), href: w.link });
    if (w.descLink) actions.push({ label: w.descLink.text + " on Instagram", href: w.descLink.href });
    pieces.push({
      work: w, f, part: !!s.part, ou0, ou1, oy0, oy1, pl0, pl1, plTop, uc,
      desc: (w.desc || "") + (w.descLink ? w.descLink.text : ""),
      actions, art: buffer(art), shadow: buffer(sh), text: buffer(tx),
      tex: makeTexture(img), shadowU: [ow/2, oh/2, ow/2+0.3, oh/2+0.3], artW: wd, artH: h
    });
  });
  meshes = { wall: buffer(wall), floor: buffer(floor), ceil: buffer(ceil), mats: buffer(mats), dark: buffer(dark), pale: buffer(pale),
             tWall: buffer(tw), tFloor: buffer(tf), tCeil: buffer(tc), tDark: buffer(td), screen: buffer(scr), sign: buffer(sign),
             vWall: buffer(vw), vFloor: buffer(vf), vCeil: buffer(vc), vSign: buffer(vsign), vNote: buffer(vnote), coll: buffer(coll) };
}
function skirt(m, x0, z0, x1, z1, nx, nz){   // 9 cm board, 1.4 cm proud of the wall
  const t = 0.014, h = 0.09, ox = nx*t, oz = nz*t;
  const ax = Math.min(x0, x1), bx = Math.max(x0, x1), az = Math.min(z0, z1), bz = Math.max(z0, z1);
  abox(m, ax + Math.min(0, ox), bx + Math.max(0, ox), 0, h, az + Math.min(0, oz), bz + Math.max(0, oz));
}
function ellipsoid(m, cx, cy, cz, a, b, c, nu, nv, cut){   // a rounded shape; points below cut (-1..1, in y) are skipped
  const P = (u, v) => { const th = u/nu*Math.PI*2, ph = -Math.PI/2 + v/nv*Math.PI;
    const x = Math.cos(ph)*Math.cos(th), y = Math.sin(ph), z = Math.cos(ph)*Math.sin(th);
    const yy = Math.max(y, cut);
    const nn = [x/a, yy/b, z/c], l = Math.hypot(nn[0], nn[1], nn[2]) || 1;
    return { p: [cx + x*a, cy + yy*b, cz + z*c], n: [nn[0]/l, nn[1]/l, nn[2]/l] }; };
  for (let u = 0; u < nu; u++) for (let v = 0; v < nv; v++){
    const A = P(u, v), B = P(u+1, v), C = P(u+1, v+1), D = P(u, v+1);
    const n = [(A.n[0]+C.n[0])/2, (A.n[1]+C.n[1])/2, (A.n[2]+C.n[2])/2];
    q4(m, A.p, D.p, C.p, B.p, n);
  }
}
function cylY(m, cx, cz, y0, y1, r0, r1, n){    // an upright cylinder, tapered from r0 at the bottom to r1 at the top
  for (let i = 0; i < n; i++){
    const a0 = i/n*Math.PI*2, a1 = (i+1)/n*Math.PI*2, am = (a0+a1)/2;
    const P = (a, r, y) => [cx + Math.cos(a)*r, y, cz + Math.sin(a)*r];
    q4(m, P(a0, r0, y0), P(a1, r0, y0), P(a1, r1, y1), P(a0, r1, y1), [Math.cos(am), 0, Math.sin(am)]);
    q4(m, [cx, y1, cz], P(a1, r1, y1), P(a0, r1, y1), [cx, y1, cz], [0, 1, 0]);
    q4(m, [cx, y0, cz], P(a0, r0, y0), P(a1, r0, y0), [cx, y0, cz], [0, -1, 0]);
  }
}
function archWall(m, x, nx, top, half){      // a wall across the room at x, with the archway cut out of its middle
  const f = frameOf({ x, z:0, nx, nz:0 }), sgn = nx < 0 ? 1 : -1;   // sgn maps wall-u to z
  quad(m, [x,0,-half], [0,0,half-DW], [0,top,0], [nx,0,0]);
  quad(m, [x,0,DW], [0,0,half-DW], [0,top,0], [nx,0,0]);
  const N = 20;
  for (let i = 0; i < N; i++){
    const a0 = Math.PI*i/N, a1 = Math.PI*(i+1)/N;
    const z0 = DW*Math.cos(a0), y0 = DH0 + DW*Math.sin(a0), z1 = DW*Math.cos(a1), y1 = DH0 + DW*Math.sin(a1);
    q4(m, [x,y0,z0], [x,y1,z1], [x,top,z1], [x,top,z0], [nx,0,0]);
  }
  void f; void sgn;
}

const IDENT = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
let legMesh = null, stride = 0, strideAmp = 0, lastPos = null;
function buildLegs(){
  // one tapered limb pointing down from y=0 (local), a shoe, a soft shadow; all posed with matrices
  const thigh = [], shin = [], upper = [], sole = [], blob = [];
  cylY(thigh, 0, 0, -0.43, 0, 0.062, 0.085, 14);
  cylY(shin, 0, 0, -0.42, 0, 0.048, 0.06, 14);
  // rounded sneakers: toes point along -z, the way the viewer faces
  ellipsoid(upper, 0, -0.05, -0.065, 0.052, 0.048, 0.145, 16, 10, -0.2);
  cylY(upper, 0, 0.005, -0.06, 0.03, 0.048, 0.05, 12);             // the collar round the ankle
  ellipsoid(sole, 0, -0.088, -0.065, 0.058, 0.016, 0.152, 16, 8, -1);
  quad(blob, [-0.4, 0.004, 0.4], [0.8, 0, 0], [0, 0, -0.8], [0, 1, 0]);
  const pelvis = [], torso = [];
  cylY(pelvis, 0, 0, -0.12, 0.1, 1.0, 1.0, 18);             // unit radius; scaled into an oval when drawn
  cylY(torso, 0, 0, 0.08, 0.3, 1.0, 0.97, 18);            // the bottom of a hoodie, below the chest
  legMesh = { thigh: buffer(thigh), shin: buffer(shin), upper: buffer(upper), sole: buffer(sole), blob: buffer(blob),
              pelvis: buffer(pelvis), torso: buffer(torso) };
}
function m4mul(a, b){ const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++){ let s = 0; for (let k = 0; k < 4; k++) s += a[k*4+r]*b[c*4+k]; o[c*4+r] = s; } return o; }
const m4T = (x, y, z) => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]);
const m4Rx = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]); };
const m4S = (x, y, z) => new Float32Array([x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1]);
const m4Ry = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); };
function poseLegs(dt){
  // walking: the stride follows the distance actually walked, so feet never skate
  if (lastPos){ const d = Math.hypot(cam.x - lastPos[0], cam.z - lastPos[1]); stride += d/0.72*Math.PI; strideAmp += (Math.min(1, d/Math.max(dt, 1e-3)/2.2) - strideAmp)*Math.min(1, dt*6); }
  lastPos = [cam.x, cam.z];
}
function drawLegs(){
  if (!legMesh) return;
  const seated = typeof theaterLocked === "function" && theaterLocked() && eyeY < 1.4;
  const fwd = [Math.sin(cam.yaw), -Math.cos(cam.yaw)];
  const look = Math.min(1, Math.max(0, (-cam.pitch - 0.45)/0.8));
  const back = seated ? 0.2 : 0.08 + 0.2*look*look*(3 - 2*look);        // looking down, the head tips forward over the hips                                     // a body stands a little behind its eyes
  const bx = cam.x - fwd[0]*back, bz = cam.z - fwd[1]*back;
  const hipY = seated ? 0.52 : 0.98;                                   // hip joints sit 4 cm lower; ankles 10 cm up, so soles rest on the floor
  const body = m4mul(m4T(bx, hipY, bz), m4Ry(-cam.yaw));
  gl.uniform1i(U.uMode, 8);
  // hips and a dark hoodie: what you see first when you look down
  gl.uniform3f(U.uColor, 0.17, 0.18, 0.21);
  gl.uniformMatrix4fv(U.uM, false, m4mul(m4mul(body, m4T(0, -0.02, 0.015)), m4S(0.17, 0.8, 0.095))); draw(legMesh.pelvis, 8);
  for (const side of [-1, 1]){
    let a, k, ank;
    if (seated){ a = 1.5; k = 1.45; ank = -0.05; }
    else {
      const ph = stride + (side > 0 ? Math.PI : 0), amp = strideAmp;
      a = 0.05 + 0.42*Math.sin(ph)*amp;                            // thigh swing, from a relaxed stance
      k = (0.06 + 0.75*Math.max(0, Math.sin(ph + 1.3))*amp);         // knee folds while the leg swings through
      ank = -0.25*Math.max(0, -Math.sin(ph))*amp;                   // toe-off
    }
    const hip = m4mul(body, m4T(side*0.095, -0.04, 0));
    const T = m4mul(hip, m4Rx(a));
    const S = m4mul(m4mul(T, m4T(0, -0.43, 0)), m4Rx(-k));
    const F = m4mul(m4mul(S, m4T(0, -0.42, 0)), m4Rx(ank + k - a));  // keep the foot roughly level
    gl.uniform3f(U.uColor, 0.17, 0.18, 0.21);                         // washed black denim
    gl.uniformMatrix4fv(U.uM, false, T); draw(legMesh.thigh, 8);
    gl.uniformMatrix4fv(U.uM, false, S); draw(legMesh.shin, 8);
    gl.uniform3f(U.uColor, 0.09, 0.09, 0.1);                          // black sneakers
    gl.uniformMatrix4fv(U.uM, false, F); draw(legMesh.upper, 8);
    gl.uniform3f(U.uColor, 0.86, 0.85, 0.82);                         // white soles
    draw(legMesh.sole, 8);
  }
  gl.uniformMatrix4fv(U.uM, false, IDENT);
}
function drawBlob(){                         // the soft shadow the body casts on the floor
  if (!legMesh || (typeof theaterLocked === "function" && theaterLocked())) return;
  gl.uniformMatrix4fv(U.uM, false, m4mul(m4T(cam.x, 0, cam.z + 0.0), m4Ry(-cam.yaw)));
  gl.uniform4f(U.uShadow, 0.13, 0.16 - 0.09, 0.4, 0.4);
  draw(legMesh.blob, 5);
  gl.uniformMatrix4fv(U.uM, false, IDENT);
}
function plasterCanvas(){            // soft, tileable mottling for the walls
  const S = 256, c = document.createElement("canvas"); c.width = c.height = S;
  const x = c.getContext("2d"), img = x.createImageData(S, S); let seed = 7;
  const rnd = () => (seed = (seed*16807) % 2147483647) / 2147483647;
  const grid = (n) => { const g = []; for (let i = 0; i < n*n; i++) g.push(rnd()); return (u, v) => {
    const fu = u*n, fv = v*n, i0 = Math.floor(fu), j0 = Math.floor(fv), tu = fu - i0, tv = fv - j0;
    const at = (i, j) => g[((j % n + n) % n)*n + ((i % n + n) % n)];
    const su = tu*tu*(3-2*tu), sv = tv*tv*(3-2*tv);
    return (at(i0,j0)*(1-su) + at(i0+1,j0)*su)*(1-sv) + (at(i0,j0+1)*(1-su) + at(i0+1,j0+1)*su)*sv; }; };
  const a = grid(8), b = grid(32), d = grid(128);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++){
    const u = i/S, v = j/S, val = a(u,v)*0.5 + b(u,v)*0.3 + d(u,v)*0.2;
    const k = (j*S + i)*4; img.data[k] = img.data[k+1] = img.data[k+2] = Math.round(val*255); img.data[k+3] = 255;
  }
  x.putImageData(img, 0, 0); return c;
}
let plasterTex = null;
function setupGL(){
  isGL2 = (typeof WebGL2RenderingContext !== "undefined") && gl instanceof WebGL2RenderingContext;
  aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  maxAniso = aniso ? gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
  woodTex = makeTexture(woodCanvas(), { repeat: true });
  plasterTex = makeTexture(plasterCanvas(), { repeat: true });
  textTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, textTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
  vidTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, vidTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  videoStop();
  screenTex = blankTex(); signTex = blankTex(); vSignTex = blankTex(); collTex = blankTex(); vNoteTex = blankTex(); theaterTex = blankTex();
  drawSign();
  buildScene(); buildLegs();
  prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS(lightCount)));
  gl.bindAttribLocation(prog, 0, "aP"); gl.bindAttribLocation(prog, 1, "aUv"); gl.bindAttribLocation(prog, 2, "aN");
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "link");
  gl.useProgram(prog);
  for (const n of ["uM","uTime","uRes","uVP","uMode","uTex","uColor","uAlpha","uUvS","uCam","uRoom","uPart","uLp","uLd","uBench","uShadow","uRC","uPan","uLight","uGlow","uScreen"]) U[n] = gl.getUniformLocation(prog, n);
  gl.uniform1i(U.uTex, 0);
  gl.uniform3f(U.uRoom, HX, HZ, H); gl.uniform3f(U.uPart, PHX, PHZ, PH);
  gl.uniform4fv(U.uLp, lightPos); gl.uniform3fv(U.uLd, lightDir);
  gl.uniform4fv(U.uBench, new Float32Array([].concat(BENCH[0], BENCH[1])));
  gl.uniform3f(U.uScreen, SCREEN_C[0], SCREEN_C[1], SCREEN_C[2]);
  drawMenu();
  gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0.92, 0.92, 0.90, 1);
  act = -1; lay = null; textAlpha = 0;
}

/* --- camera --- */
const COARSE = window.matchMedia("(pointer: coarse)").matches;
let quality = 1, slowFor = 0.016, frames = 0, holdUp = 0;      // quality steps down if frames keep arriving late
/* how wide the view is. Portrait phones are set by how much you see across, landscape screens by how much you see top to bottom */
const FOV_NAMES = ["Normal", "Wide", "Ultra wide"];
const FOV_ACROSS = [0.85, 1.05, 1.25];          // radians across a portrait screen: about 49°, 60°, 72°
const FOV_TALL = [1.08, 1.24, 1.42];            // radians top to bottom on a landscape screen: about 62°, 71°, 81°
let fovMode = (() => { try { const v = +localStorage.getItem("21g-fov"); if (v >= 0 && v <= 2 && localStorage.getItem("21g-fov") !== null) return v; } catch (_){} return COARSE ? 1 : 0; })();
function fovFor(a){
  if (a >= 1) return FOV_TALL[fovMode];
  const v = 2*Math.atan(Math.tan(FOV_ACROSS[fovMode]/2)/a);
  return Math.min(2.15, Math.max(FOV_TALL[fovMode], v));
}
function setFov(m){
  fovMode = (m + 3) % 3; try { localStorage.setItem("21g-fov", String(fovMode)); } catch (_){}
  const b = document.getElementById("g3dFov"); if (b) b.textContent = "View: " + FOV_NAMES[fovMode];
}
function resize(){
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const cw = Math.max(1, canvas.clientWidth), ch = Math.max(1, canvas.clientHeight);
  const cap = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
  const fit = Math.sqrt((coarse ? 1.2e6 : 1.9e6)/(cw*ch));          // a pixel budget, so huge or very sharp screens stay smooth
  const dpr = Math.max(0.5, Math.min(cap, fit)*quality);
  const w = Math.max(1, Math.round(cw*dpr)), h = Math.max(1, Math.round(ch*dpr));
  if (canvas.width !== w || canvas.height !== h){ canvas.width = w; canvas.height = h; }
  aspect = w/h; fov = fovFor(aspect);
}
function basis(){
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const f = [sy*cp, sp, -cy*cp], r = [cy, 0, sy];
  const u = [r[1]*f[2]-r[2]*f[1], r[2]*f[0]-r[0]*f[2], r[0]*f[1]-r[1]*f[0]];
  return { f, r, u };
}
function viewProj(){
  const tb = performance.now()/1000;
  const { f, r, u } = basis(), p = [cam.x, eyeY + bob + (filmed ? 0 : Math.sin(tb*1.4)*0.0025), cam.z];
  const near = 0.08, far = 60, t = 1/Math.tan(fov/2);
  const dot3 = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const V = [r[0],u[0],-f[0],0, r[1],u[1],-f[1],0, r[2],u[2],-f[2],0, -dot3(r,p),-dot3(u,p),dot3(f,p),1];
  const Pm = [t/aspect,0,0,0, 0,t,0,0, 0,0,(far+near)/(near-far),-1, 0,0,2*far*near/(near-far),0];
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let rw = 0; rw < 4; rw++){
    let s = 0; for (let k = 0; k < 4; k++) s += Pm[k*4+rw]*V[c*4+k];
    o[c*4+rw] = s;
  }
  return o;
}

/* --- draw --- */
function draw(m, mode, tex){
  gl.bindBuffer(gl.ARRAY_BUFFER, m.b);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 12);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 32, 20);
  gl.uniform1i(U.uMode, mode);
  if (tex) gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.drawArrays(gl.TRIANGLES, 0, m.n);
}
function render(){
  resize();
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(U.uVP, false, viewProj());
  gl.uniformMatrix4fv(U.uM, false, IDENT);
  gl.uniform1f(U.uTime, performance.now()/1000 % 1000); gl.uniform2f(U.uRes, canvas.width, canvas.height);
  gl.uniform3f(U.uCam, cam.x, eyeY + bob, cam.z);
  gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.uniform1f(U.uAlpha, 1); gl.uniform2f(U.uUvS, 1, 1);
  gl.uniform1f(U.uLight, lightLvl); gl.uniform3f(U.uGlow, glowCol[0]*glowAmt, glowCol[1]*glowAmt, glowCol[2]*glowAmt);
  // the gallery
  gl.uniform2f(U.uRC, 0, 0); gl.uniform3f(U.uRoom, HX, HZ, H); gl.uniform1f(U.uPan, 1);
  gl.uniform3f(U.uColor, 0.955, 0.955, 0.94); draw(meshes.wall, 0, plasterTex);
  draw(meshes.floor, 1, woodTex);
  draw(meshes.ceil, 2);
  // the theater
  gl.uniform2f(U.uRC, (TX0+TX1)/2, 0); gl.uniform3f(U.uRoom, TL/2, TZ, TH); gl.uniform1f(U.uPan, 0);
  gl.uniform3f(U.uColor, 0.955, 0.955, 0.94); draw(meshes.tWall, 0, plasterTex);
  gl.uniform3f(U.uColor, 0.93, 0.93, 0.92); draw(meshes.tCeil, 0, plasterTex);
  draw(meshes.tFloor, 1, woodTex);
  gl.uniform3f(U.uColor, 0.10, 0.10, 0.10); draw(meshes.tDark, 4);
  if (scrMode === "film" && filmReady){ gl.uniform2f(U.uUvS, filmUv[0], filmUv[1]); draw(meshes.screen, 7, theaterTex); gl.uniform2f(U.uUvS, 1, 1); }
  else draw(meshes.screen, 7, screenTex);
  // the visitor hall
  gl.uniform2f(U.uRC, (VX0+VX1)/2, 0); gl.uniform3f(U.uRoom, VL/2, VZ, VH); gl.uniform1f(U.uPan, 0);
  gl.uniform3f(U.uColor, 0.955, 0.955, 0.94); draw(meshes.vWall, 0, plasterTex);
  gl.uniform3f(U.uColor, 0.99, 0.99, 0.98); draw(meshes.vCeil, 0, plasterTex);
  draw(meshes.vFloor, 1, woodTex);
  gl.uniform2f(U.uRC, 0, 0); gl.uniform3f(U.uRoom, HX, HZ, H); gl.uniform1f(U.uPan, 1);
  gl.uniform3f(U.uColor, 0.985, 0.985, 0.97); draw(meshes.mats, 0, plasterTex);
  gl.uniform3f(U.uColor, 0.07, 0.07, 0.07); draw(meshes.dark, 4);
  gl.uniform3f(U.uColor, 0.13, 0.13, 0.135); draw(meshes.pale, 4);
  for (const p of pieces) draw(p.art, 3, p.tex);
  drawLegs();
  gl.enable(gl.BLEND); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -1);
  if (vidReady && vidFor === act && act !== -1 && vidAlpha > 0){     // the film, faded in over its still
    gl.uniform1f(U.uAlpha, Math.min(vidAlpha, textAlpha)); gl.uniform2f(U.uUvS, vidUv[0], vidUv[1]);
    draw(pieces[act].art, 3, vidTex);
    gl.uniform2f(U.uUvS, 1, 1);
  }
  for (const p of pieces){ gl.uniform4fv(U.uShadow, p.shadowU); draw(p.shadow, 5); }
  drawBlob();
  gl.uniform1f(U.uAlpha, 1); draw(meshes.sign, 6, signTex); draw(meshes.vSign, 6, vSignTex); draw(meshes.coll, 6, collTex);
  draw(meshes.vNote, 6, vNoteTex);                                          // the end wall always invites the next photo
  if (act !== -1 && textAlpha > 0){ gl.uniform1f(U.uAlpha, textAlpha); draw(pieces[act].text, 6, textTex); }
}

/* --- moving --- */
function obstacle(x, z){          // the freestanding wall, a bench or a row of seats, grown by body width
  if (Math.abs(x) < PHX+0.45 && Math.abs(z) < PHZ+0.45) return [-PHX-0.45, PHX+0.45, -PHZ-0.45, PHZ+0.45];
  for (const b of BENCH.concat(SEATS)) if (Math.abs(x-b[0]) < b[2]+0.35 && Math.abs(z-b[1]) < b[3]+0.35) return [b[0]-b[2]-0.35, b[0]+b[2]+0.35, b[1]-b[3]-0.35, b[1]+b[3]+0.35];
  return null;
}
function insideRooms(x, z){
  const g = Math.abs(x) <= HX-0.45 && Math.abs(z) <= HZ-0.45;
  const t = x >= TX0+0.45 && x <= TX1-0.45 && Math.abs(z) <= TZ-0.45;
  const d = x > HX-1.2 && x < TX0+1.2 && Math.abs(z) <= DW-0.35;
  const v = x <= VX0-0.45 && x >= VX1+0.45 && Math.abs(z) <= VZ-0.45;
  const e = x < -HX+1.2 && x > VX0-1.2 && Math.abs(z) <= DW-0.35;
  return g || t || d || v || e;
}
function blocked(x, z){ return !insideRooms(x, z) || !!obstacle(x, z); }
function moveBy(dx, dz){
  if (!blocked(cam.x+dx, cam.z)) cam.x += dx;
  if (!blocked(cam.x, cam.z+dz)) cam.z += dz;
}
function angDiff(a, b){ let d = (a-b) % (Math.PI*2); if (d > Math.PI) d -= Math.PI*2; if (d < -Math.PI) d += Math.PI*2; return d; }
function walkTo(i){               // stand in front of a piece
  const p = pieces[i]; if (!p) return;
  const th = Math.tan(fov/2), ow = p.ou1 - p.ou0;
  if (aspect < 1){                // tall screens: the piece fills the view, the text is one tap to the side
    glideTo(p, p.uc, Math.min(3.3, Math.max(2.6, (ow/2 + 0.15)/(th*aspect))));
  } else {                        // wide screens: piece and text together, close enough to read
    const fit = (ow + GAP + PLW)/2 + 0.25, read = canvas.clientHeight/(2*th*173);
    glideTo(p, 0.1, Math.min(3.2, Math.max(fit/(th*aspect), Math.min(2.9, Math.max(1.9, read)))));
  }
}
function readText(i){             // stand in front of a piece's wall text
  const p = pieces[i]; if (!p) return;
  glideTo(p, (p.pl0 + p.pl1)/2, Math.min(3.2, Math.max(1.6, (PLW/2 + 0.12)/(Math.tan(fov/2)*aspect))));
}
function glideTo(p, u, dist){
  const t = WP(p.f, u, 0, dist);
  const inHall = x => x < -HX - 0.1;
  const toHall = inHall(t[0] + p.f.n[0]*0.01) || inHall(WP(p.f, p.uc, 0, 0)[0]);
  const tx = toHall ? Math.max(VX1+0.5, Math.min(VX0-0.5, t[0])) : Math.max(-HX+0.5, Math.min(HX-0.5, t[0]));
  const tz = toHall ? Math.max(-VZ+0.5, Math.min(VZ-0.5, t[2])) : Math.max(-HZ+0.5, Math.min(HZ-0.5, t[2]));
  const yaw = Math.atan2(-p.f.n[0], p.f.n[2]);
  if (REDUCED){ cam.x = tx; cam.z = tz; cam.yaw = yaw; cam.pitch = 0; route = null; return; }
  const pts = [], m = 0.8;
  const DOOR_G = [-HX+0.9, 0], DOOR_H = [VX0-0.9, 0];
  // around the freestanding wall, from (ax,az) to (bx,bz) inside the gallery
  function around(ax, az, bx, bz){
    const sa = az >= 0 ? 1 : -1, sb = bz >= 0 ? 1 : -1;
    if (Math.abs(az) < PHZ+0.9 && ax > -PHX-0.9 && ax < PHX+0.9) return;   // not reachable this way; just go
    if (sa !== sb || Math.abs(bz) < PHZ+0.9){
      const xc = ax + (bx-ax)*(0-az)/((bz-az) || 1e-6);
      if (Math.abs(xc) < PHX+m){
        const e = PHX+m+0.1, sx = (Math.abs(ax-e)+Math.abs(bx-e)) < (Math.abs(ax+e)+Math.abs(bx+e)) ? 1 : -1;
        pts.push([sx*e, sa*(PHZ+m+0.1)]);
        if (Math.abs(bz) >= PHZ+0.9) pts.push([sx*e, sb*(PHZ+m+0.1)]);
      }
    }
  }
  const camHall = inHall(cam.x);
  if (toHall && !camHall){
    if (Math.abs(cam.z) < PHZ+0.9 && cam.x > -PHX-0.9){             // standing beside the freestanding wall: step round its end first
      const zs = cam.z >= 0 ? 1.4 : -1.4;
      if (cam.x > PHX) pts.push([PHX+1.0, zs]);
      pts.push([-PHX-1.0, zs]);
    } else around(cam.x, cam.z, DOOR_G[0], DOOR_G[1]);
    pts.push(DOOR_G, DOOR_H);
  } else if (!toHall && camHall){
    pts.push(DOOR_H, DOOR_G);
    around(DOOR_G[0], DOOR_G[1], tx, tz);
  } else if (!toHall){
    around(cam.x, cam.z, tx, tz);
  }
  pts.push([tx, tz]);
  route = { pts, yaw, stuck: 0, side: 0 };
}
function step(dt){
  simT += dt;
  const dialogOpen = !!document.querySelector("dialog[open]");
  let f = 0, s = 0, turn = 0;
  const seated = theaterLocked();
  if (!dialogOpen && !seated){
    if (keys.KeyW || keys.ArrowUp) f += 1;
    if (keys.KeyS || keys.ArrowDown) f -= 1;
    if (keys.KeyD) s += 1;
    if (keys.KeyA) s -= 1;
    if (keys.ArrowRight || keys.KeyE) turn += 1;
    if (keys.ArrowLeft || keys.KeyQ) turn -= 1;
    if (Math.abs(joy.y) > 0.12) f += joy.y;
    if (Math.abs(joy.x) > 0.18) turn += joy.x*0.9;
  }
  if (f || s || turn){ route = null; if (!moved){ moved = true; hintEl.classList.add("gone"); } }
  if (route){
    const g = route.pts[0], dx = g[0]-cam.x, dz = g[1]-cam.z, d = Math.hypot(dx, dz), lastLeg = route.pts.length === 1;
    const sp = lastLeg ? Math.min(3.4, 0.7 + d*2.2) : 3.4, stepLen = Math.min(d, sp*dt), bx = cam.x, bz = cam.z;
    if (d > 0.001){
      let mx = dx/d*stepLen, mz = dz/d*stepLen;
      const ox = obstacle(cam.x+mx, cam.z), oz = obstacle(cam.x, cam.z+mz);
      const pickSide = (c, t, a, b) => (Math.abs(c-a)+Math.abs(t-a) < Math.abs(c-b)+Math.abs(t-b)) ? -1 : 1;
      if (ox && !oz){ if (!route.side) route.side = pickSide(cam.z, g[1], ox[2], ox[3]); mz = route.side*stepLen; }
      else if (oz && !ox){ if (!route.side) route.side = pickSide(cam.x, g[0], oz[0], oz[1]); mx = route.side*stepLen; }
      else route.side = 0;
      moveBy(mx, mz);
    }
    if (d > 0.04 && Math.hypot(cam.x-bx, cam.z-bz) < stepLen*0.2) route.stuck += dt; else route.stuck = 0;
    const want = (lastLeg && d < 3.5) ? route.yaw : Math.atan2(dx, -dz);
    const dy = angDiff(want, cam.yaw); cam.yaw += Math.sign(dy)*Math.min(Math.abs(dy), 2.6*dt);
    cam.pitch += (0 - cam.pitch)*Math.min(1, dt*3);
    bob += (Math.sin(simT*8.5)*0.012 - bob)*Math.min(1, dt*8);
    if (route.stuck > 1.2) route = null;
    else if (!lastLeg){ if (d < 0.3){ route.pts.shift(); route.side = 0; } }
    else if (d < 0.04 && Math.abs(angDiff(route.yaw, cam.yaw)) < 0.02) route = null;
  } else {
    cam.yaw += turn*1.9*dt;
    const k = Math.min(1, dt*9);
    const fast = (keys.ShiftLeft || keys.ShiftRight) ? 1.8 : 1;      // hold Shift to walk faster
    vel.f += ((f > 0 ? f*2.7*fast : f*1.7*fast) - vel.f)*k; vel.s += (s*2.0*fast - vel.s)*k;
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    moveBy((sy*vel.f + cy*vel.s)*dt, (-cy*vel.f + sy*vel.s)*dt);
    const sp = Math.hypot(vel.f, vel.s);
    bob += ((sp > 0.3 ? Math.sin(simT*8.5)*0.012 : 0) - bob)*Math.min(1, dt*8);
  }
  updateText(dt);
  videoFrame(dt, dialogOpen);
  theaterStep(dt);
}
function ndcX(pt){                  // where a point sits across the screen: -1 left edge, 1 right edge
  const { f, r } = basis(), vx = pt[0]-cam.x, vy = pt[1]-eyeY, vz = pt[2]-cam.z;
  const xc = vx*r[0] + vz*r[2], zc = vx*f[0] + vy*f[1] + vz*f[2];
  return zc > 0.05 ? xc/(zc*Math.tan(fov/2)*aspect) : (xc >= 0 ? 9 : -9);
}
let chipKey = "";
function updateChip(){
  let key = "";
  if (act !== -1 && !route && lay && textAlpha > 0.5 && !document.querySelector("dialog[open]")){
    const p = pieces[act], a = ndcX(WP(p.f, p.uc, ART_Y, 0)), t = ndcX(WP(p.f, (p.pl0+p.pl1)/2, p.plTop-0.5, 0));
    if (Math.abs(t) > 0.8 && Math.abs(a) < 0.8) key = (t > 0 ? "right" : "left") + ":text";
    else if (Math.abs(a) > 1.05 && Math.abs(t) < 0.8) key = (a > 0 ? "right" : "left") + ":piece";
  }
  if (key === chipKey) return;
  chipKey = key; chip.hidden = !key; if (!key) return;
  const [side, to] = key.split(":"), label = to === "text" ? "Read" : "The piece";
  chip.className = "g3d-chip " + side; chip.dataset.to = to;
  chip.textContent = side === "right" ? label + " ›" : "‹ " + label;
}
function frame(t){
  if (!running) return;
  const raw = (t - last)/1000, dt = Math.min(0.05, Math.max(0, raw)); last = t;
  if (raw > 0 && raw < 0.25) slowFor += (raw - slowFor)*0.08;
  // sharpness follows the computer: it steps down only if frames stay slow, and climbs back once they're quick again.
  // The first few seconds are skipped, because loading the films and photos always makes them slow.
  frames++;
  if (!COARSE && frames > 90 && frames % 30 === 0){       // phones were always smooth, so they keep full sharpness
    if (slowFor > 0.021 && quality > 0.55){ quality = Math.max(0.55, quality*0.88); slowFor = 0.0185; holdUp = frames + 360; }
    else if (slowFor < 0.0175 && quality < 1 && frames > holdUp){ quality = Math.min(1, quality/0.88); }   // no back-and-forth: a pause after each step down
  }
  step(dt); poseLegs(dt); render(); updateChip();
  requestAnimationFrame(frame);
}
function start(){ if (running || !ready) return; running = true; last = performance.now(); requestAnimationFrame(frame); }

/* --- pointing at things --- */
function rayFrom(cx, cy){
  const rc = canvas.getBoundingClientRect(), nx = (cx-rc.left)/rc.width*2-1, ny = 1-(cy-rc.top)/rc.height*2;
  const { f, r, u } = basis(), th = Math.tan(fov/2);
  const d = [f[0]+r[0]*nx*th*aspect+u[0]*ny*th, f[1]+r[1]*nx*th*aspect+u[1]*ny*th, f[2]+r[2]*nx*th*aspect+u[2]*ny*th];
  const l = Math.hypot(d[0], d[1], d[2]);
  return { o: [cam.x, eyeY + bob, cam.z], d: [d[0]/l, d[1]/l, d[2]/l] };
}
function rayBox(ray, mn, mx){
  let t0 = 0, t1 = 1e9;
  for (let a = 0; a < 3; a++){
    const inv = 1/(ray.d[a] || 1e-9); let x = (mn[a]-ray.o[a])*inv, y = (mx[a]-ray.o[a])*inv;
    if (x > y){ const q = x; x = y; y = q; }
    t0 = Math.max(t0, x); t1 = Math.min(t1, y); if (t0 > t1) return 1e9;
  }
  return t0;
}
function pick(ray){
  const tp = rayBox(ray, [-PHX,0,-PHZ], [PHX,PH,PHZ]);
  let hit = null, bt = 1e9;
  pieces.forEach((p, i) => {
    const n = p.f.n, dn = ray.d[0]*n[0] + ray.d[2]*n[2]; if (dn > -1e-4) return;
    const t = ((p.f.C[0]-ray.o[0])*n[0] + (p.f.C[2]-ray.o[2])*n[2])/dn;
    if (t <= 0 || t > bt || (!p.part && t > tp + 0.05)) return;
    const hx = ray.o[0]+ray.d[0]*t, hy = ray.o[1]+ray.d[1]*t, hz = ray.o[2]+ray.d[2]*t;
    const u = (hx-p.f.C[0])*p.f.r[0] + (hz-p.f.C[2])*p.f.r[2];
    if (u >= p.ou0 && u <= p.ou1 && hy >= p.oy0 && hy <= p.oy1){ hit = { type: "piece", i }; bt = t; return; }
    if (i === act && lay && textAlpha > 0.5 && u >= p.pl0 && u <= p.pl1 && hy <= p.plTop && hy >= p.plTop-PLH){
      const px = (u-p.pl0)/PLW*1024, py = (p.plTop-hy)/PLH*1024;
      let on = null;
      for (const b of (btnAlpha > 0.5 ? lay.btns : [])) if (px >= b.x-10 && px <= b.x+b.w+10 && py >= b.y-8 && py <= b.y+b.h+8) on = b;
      const bottom = lay.btns.length ? lay.btns[lay.btns.length-1].y + 100 : (lay.runs.length ? lay.runs[lay.runs.length-1].y + 30 : 0);
      if (on){ hit = { type: "btn", a: on.a, i }; bt = t; }
      else if (py <= bottom){ hit = { type: "text", i }; bt = t; }
    }
  });
  return hit;
}
let toastTimer = 0;
function openLink(href, label){
  toastLink.href = href; toastLink.textContent = label + " ↗"; toast.hidden = false; hintEl.classList.add("gone");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 9000);
  try { toastLink.click(); } catch (e){}
}
function runAction(a, p){
  if (a.buy) openPurchase(p.work);
  else if (a.play) openWork(p.work);
  else if (a.href) openLink(a.href, a.label);
}

/* --- input --- */
let drag = null;
canvas.addEventListener("pointerdown", e => {
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dist: 0 };
  try { canvas.setPointerCapture(e.pointerId); } catch (_){}
  canvas.classList.add("drag");
});
canvas.addEventListener("pointermove", e => {
  if (drag && e.pointerId === drag.id){
    const dx = e.clientX-drag.x, dy = e.clientY-drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.dist += Math.abs(dx)+Math.abs(dy);
    if (drag.dist > 6){
      const k = fov/Math.max(1, canvas.clientHeight)*1.15;
      cam.yaw -= dx*k; cam.pitch = Math.max(-1.4, Math.min(0.7, cam.pitch + dy*k)); route = null;
      if (theaterLocked()){ cam.yaw = Math.max(Math.PI/2-1.1, Math.min(Math.PI/2+1.1, cam.yaw)); cam.pitch = Math.max(-0.35, Math.min(0.65, cam.pitch)); }
      if (!moved){ moved = true; hintEl.classList.add("gone"); }
    }
  } else if (ready && e.pointerType === "mouse" && tState === "none" && cam.x <= HX + 0.2){
    canvas.classList.toggle("point", !!pick(rayFrom(e.clientX, e.clientY)));
  }
});
const endDrag = e => { if (drag && e.pointerId === drag.id){ canvas.classList.remove("drag"); setTimeout(() => { drag = null; }, 0); } };
canvas.addEventListener("pointerup", endDrag); canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("click", e => {
  if (!ready || (drag && drag.dist > 8)) return;
  if (tState !== "none" || cam.x > HX + 0.2) return;
  const h = pick(rayFrom(e.clientX, e.clientY)); if (!h) return;
  if (h.type === "btn") runAction(h.a, pieces[h.i]);
  else { if (h.type === "text") readText(h.i); else walkTo(h.i); hintEl.classList.add("gone"); }
});
chip.addEventListener("click", () => { if (act === -1) return; if (chip.dataset.to === "text") readText(act); else walkTo(act); });
function setJoy(e){
  const rc = stick.getBoundingClientRect(), R = rc.width/2, m = R-22;
  let dx = e.clientX-(rc.left+R), dy = e.clientY-(rc.top+R); const l = Math.hypot(dx, dy);
  if (l > m){ dx *= m/l; dy *= m/l; }
  knob.style.transform = `translate(${dx}px,${dy}px)`; joy.x = dx/m; joy.y = -dy/m;
}
function dropJoy(e){ if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = ""; }
stick.addEventListener("pointerdown", e => { joy.id = e.pointerId; try { stick.setPointerCapture(e.pointerId); } catch (_){} setJoy(e); e.preventDefault(); });
stick.addEventListener("pointermove", e => { if (e.pointerId === joy.id) setJoy(e); });
stick.addEventListener("pointerup", dropJoy); stick.addEventListener("pointercancel", dropJoy);
root.addEventListener("contextmenu", e => e.preventDefault());
window.addEventListener("keydown", e => {
  if (!isOpen || document.querySelector("dialog[open]")) return;
  if (e.code === "Escape"){ if (tState !== "none"){ theaterEscape(); return; } leave(); return; }
  if ((e.code === "Enter" || e.code === "Space") && act !== -1 && lay && btnAlpha > 0.5 && lay.btns.length){ e.preventDefault(); runAction(lay.btns[0].a, pieces[act]); return; }
  if (theaterKey(e)) return;
  if (/^(Key[WASDQE]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(e.code)){ keys[e.code] = true; e.preventDefault(); }
});
window.addEventListener("keyup", e => { keys[e.code] = false; });
window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

/* --- opening and closing --- */
function fail(){
  loadEl.classList.remove("done");
  loadEl.innerHTML = '<p>This browser can’t show the room. <a class="g3d-out" href="#walk">Step outside to see the work.</a></p>';
  stick.hidden = true; hintEl.hidden = true;
}
async function init(){
  try {
    const opts = { antialias: true,   // edge smoothing everywhere, so far frames stay clean
       alpha: false, powerPreference: "high-performance" };
    gl = canvas.getContext("webgl2", opts) || canvas.getContext("webgl", opts);
    if (!gl){ fail(); return; }
    const load = src => new Promise(res => { const im = new Image(); if (/^https?:/.test(src)) im.crossOrigin = "anonymous"; im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
    const G = window.G21 || {};
    const extra = await Promise.race([
      Promise.all([G.room || null, G.wall || [], G.collectors || []]).catch(() => [null, [], []]),
      new Promise(r => setTimeout(() => r([null, [], []]), 6000))
    ]);
    COLLECTORS = extra[2] || [];
    ROOM = extra[0] || null; VISIT = (extra[1] || []).slice(0, VMAX); layoutHall(VISIT.length);
    if (ROOM){
      const nm = root.querySelector(".g3d-name"); if (nm) nm.textContent = ROOM.title + "  ·  " + ROOM.owner;
      roomImgs = await Promise.all(ROOM.works.map(w => load(w.src)));
    } else if (ROOM_MODE){
      toastLink.removeAttribute("href"); toastLink.textContent = "That room isn't open yet. It goes up once it's approved."; toast.hidden = false;
    }
    wallImgs = await Promise.all(VISIT.map(w => load(w.src)));
    const fonts = document.fonts ? Promise.race([
      Promise.all(["italic 400 90px", "700 38px", "400 48px"].map(f => document.fonts.load(f + ' "Bodoni Moda"'))),
      new Promise(r => setTimeout(r, 2500))
    ]).catch(() => {}) : Promise.resolve();
    const got = await Promise.all([Promise.all(WORKS.map(w => load(w.type === "video" ? w.poster : w.src))), fonts]);
    images = got[0];
    setupGL(); ready = true;
    loadEl.classList.add("done");
    setTimeout(() => hintEl.classList.add("gone"), 9000);
    if (isOpen) start();
  } catch (err){ console.error(err); fail(); }
}
(function(){ const b = document.getElementById("g3dFov"); if (!b) return;
  b.textContent = "View: " + FOV_NAMES[fovMode];
  b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); setFov(fovMode + 1); });
})();
canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); running = false; ready = false; });
canvas.addEventListener("webglcontextrestored", () => { try { setupGL(); ready = true; if (isOpen) start(); } catch (e){ fail(); } });

function enter(){
  if (isOpen) return; isOpen = true;
  root.hidden = false; document.documentElement.style.overflow = "hidden";
  track(ROOM_MODE ? "room_open" : "gallery", ROOM_MODE ? new URLSearchParams(location.search).get("room") : "", true);
  if (!inited){ inited = true; init(); } else start();
  try { canvas.focus({ preventScroll: true }); } catch (_){}
}
function leave(to){
  if (ROOM_MODE){ location.href = location.pathname + (to ? "#" + to : ""); return; }   // a fresh page, back to the gallery's own
  if (!isOpen) return; isOpen = false; running = false;
  root.hidden = true; document.documentElement.style.overflow = ""; toast.hidden = true;
  videoStop(); act = -1; lay = null; textAlpha = 0;
  theaterReset();
  for (const k in keys) keys[k] = false;
  if (location.hash === "#gallery"){ try { location.hash = ""; } catch (_){} }   // a clean link opens the room first next time
}
document.querySelectorAll('a[href="#gallery"]').forEach(a => a.addEventListener("click", e => {
  e.preventDefault(); try { location.hash = "gallery"; } catch (_){} enter();
}));
root.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest("a.g3d-exit, a.g3d-out"); if (!a) return;
  e.preventDefault();
  const id = a.getAttribute("href").slice(1);
  leave(id === "top" ? "" : id);
  if (window.showSection) window.showSection(id);
  else { const to = document.getElementById(id); if (to) to.scrollIntoView(); else window.scrollTo(0, 0); }
});
window.addEventListener("hashchange", () => { if (location.hash === "#gallery") enter(); else leave(); });
if (location.hash === "#gallery" || ROOM_MODE) enter();     // a link straight to the room opens it; otherwise the page comes first

window.gallery21 = {
  enter, leave, walkTo, readText,
  place(x, z, yaw, pitch){ cam.x = x; cam.z = z; cam.yaw = yaw; cam.pitch = pitch || 0; route = null; },
  probe(x, y){ const h = ready && pick(rayFrom(x, y)); return h ? h.type : null; },
  hold(){ running = false; filmed = true; hintEl.classList.add("gone"); },  // stop the live loop, for frame-by-frame filming
  drive(x, y){ joy.x = x; joy.y = y; knob.style.transform = `translate(${x*40}px,${-y*40}px)`; },
  filmTo(t){ return new Promise(res => {
    if (!vid || vidFor === -1 || vid.readyState < 1) return res(false);
    const done = () => { vid.removeEventListener("seeked", done); res(true); };
    vid.addEventListener("seeked", done);
    try { vid.currentTime = t; } catch (e){ res(false); }
    setTimeout(() => res(false), 3000);
  }); },
  tick(dt, paint){ step(dt); if (paint) render(); },
  theater(){ return { state: tState, pick: tPick, light: lightLvl, eye: eyeY, filmReady, time: tVid ? tVid.currentTime : 0, paused: tVid ? tVid.paused : true, films: FILMS.length }; },
  endFilm(){ if (tVid && tState === "playing"){ try { tVid.currentTime = Math.max(0, tVid.duration - 0.4); } catch (e){} } },
  fov(m){ if (m !== undefined) setFov(m); return { mode: FOV_NAMES[fovMode], degrees: Math.round(fov*180/Math.PI) }; },
  state(){ return { ready, act, quality, film: vidFor, filmPlaying: vidReady, filmTime: vid ? vid.currentTime : 0, filmGaveUp: vidDead, typed: Math.floor(typed), total: lay ? lay.total : 0, btnAlpha, x: cam.x, z: cam.z, yaw: cam.yaw, pieces: pieces.length }; }
};
})();
