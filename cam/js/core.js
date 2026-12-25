/* 21 Cam: core.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   Setup
   =================================================================== */
const SB_URL = "https://pkdktfsqtlunuskpdnov.supabase.co";
const SB_KEY = "sb_publishable_90vBwmQVAi1EyeSLVaafBg_zE7qmJwp";   // publishable key: safe in the page
const HOUSE_ID = "0b401d08-368e-4bb7-b762-4afd324db125";   // 21's own account (@21): always found by id, never by name
const sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, storageKey: "21cam-auth" } });
const MEDIA = SB_URL + "/storage/v1/object/public/cam/";
const VISION = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0";
const FACE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

const W = 720, H = 900, N = 21, SHOT_MS = 300, SX = 7, SY = 3;   // 21 photos, 0.3 s apart: about 6 seconds
const SPEEDS = [["Slow", 2.5], ["Normal", 4], ["Fast", 6]];        // photos a second; each photo holds, then cuts to the next
const LOOKS = [
  { id: "cinematic", name: "Cinematic" }, { id: "vhs", name: "VHS" }, { id: "nightshot", name: "VHS Nightshot" },
  { id: "greenblack", name: "Green & Black" }, { id: "pixel", name: "Pixelated" }, { id: "hearteyes", name: "Heart Eyes" },
  { id: "sparkle", name: "Sparkle" }, { id: "diamonds", name: "Diamonds" }, { id: "rio", name: "Rio" },
  { id: "poster", name: "Poster Frame" },
  // Phase 6 looks: only shown when the cam_looks table makes them available (drops, early members)
  { id: "winter", name: "Winter", lut: true, gated: true }, { id: "gold", name: "Gold", lut: true, gated: true },
  { id: "bridge", name: "Bridge", lut: true, gated: true }, { id: "fog", name: "Fog", lut: true, gated: true },
  { id: "pastel", name: "Pastel", lut: true, gated: true }, { id: "mono", name: "Black & White", lut: true, gated: true },
  { id: "faded", name: "Faded", lut: true, gated: true }, { id: "tungsten", name: "Tungsten", lut: true, gated: true }
];
const LOOK_NUM = { cinematic: 0, vhs: 1, nightshot: 2, greenblack: 3, pixel: 4, hearteyes: 5, poster: 6, sparkle: 7, diamonds: 8, rio: 9,
  winter: 10, gold: 11, bridge: 12, fog: 13, pastel: 14, mono: 15, faded: 16, tungsten: 17 };   // 10+: a LUT, soft glow, film grain
const GRADES = [
  { id: "wwh", name: "WWH" }, { id: "tealorange", name: "Teal & Orange" }, { id: "bleach", name: "Bleach Bypass" },
  { id: "warm35", name: "Warm 35mm" }, { id: "coldnight", name: "Cold Night" }
];
const PIXES = [{ id: "s", db: "small", name: "Small" }, { id: "b", db: "big", name: "Big" }];
const FRAMES = [{ id: "black", name: "Black" }, { id: "white", name: "White" }, { id: "oak", name: "Oak" }];
const S = { look: "cinematic", grade: "wwh", bars: false, pix: "s", frame: "black", adj: null };   // filter settings (+ your own adjustments)
const P = { fps: 4, bounce: false, once: false };                                                    // playback settings
/* The sub-option saved with a post (the grade column), and back again */
function subOf(st){ return st.look === "cinematic" ? st.grade : st.look === "pixel" ? (st.pix === "b" ? "big" : "small") : st.look === "poster" ? st.frame : null; }

const $ = id => document.getElementById(id);
function el(tag, cls, text){ const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(cls, text, fn, label){ const b = el("button", cls, text); b.type = "button"; if (label) b.setAttribute("aria-label", label); if (fn) b.addEventListener("click", fn); return b; }
function icon(paths, fill){ const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", fill ? "currentColor" : "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "1.5"); s.setAttribute("stroke-linejoin", "round"); s.setAttribute("aria-hidden", "true"); s.innerHTML = paths; return s; }
const IC = {
  heart: '<path d="M12 20.2s-7.6-4.6-9.3-9.2C1.4 7.4 3.6 4.2 6.9 4.2c2.1 0 3.6 1.2 5.1 3 1.5-1.8 3-3 5.1-3 3.3 0 5.5 3.2 4.2 6.8-1.7 4.6-9.3 9.2-9.3 9.2z"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  share: '<path d="M12 4v11M7.5 8.5 12 4l4.5 4.5M5 13v7h14v-7"/>',
  dots: '<circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  repost: '<path d="M4 11V9a3 3 0 0 1 3-3h12m0 0-3.5-3.5M19 6l-3.5 3.5M20 13v2a3 3 0 0 1-3 3H5m0 0 3.5 3.5M5 18l3.5-3.5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  compass: '<circle cx="12" cy="12" r="8.6"/><path d="m15.6 8.4-2.2 5-5 2.2 2.2-5z"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.4 15.4 4.6 4.6"/>',
  plane: '<path d="M21 3 3 10.4l7.2 3.1L13.4 21z"/><path d="M21 3 10.2 13.5"/>',
  people: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.6-3.4 3-5.3 6-5.3s5.4 1.9 6 5.3"/><path d="M15.2 5.6a3 3 0 0 1 0 5.8M17.6 14.6c1.8.7 3 2.4 3.4 4.9"/>',
  pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>',
  muted: '<path d="M6.5 16.5V11a5.5 5.5 0 0 1 9.4-3.9M17.5 11v5.5l1.5 1.5H9M10 20.5a2 2 0 0 0 4 0M4 4l16 16"/>'
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = t => new Promise(r => setTimeout(r, Math.max(0, t - performance.now())));
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
const pad = n => String(n).padStart(2, "0");
const coarse = matchMedia("(pointer: coarse)").matches;
const UA = navigator.userAgent || "";
const IOS = /iP(hone|ad|od)/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const SAFARI = IOS || (/Safari\//.test(UA) && !/Chrome|Chromium|Edg\//.test(UA));
const INAPP = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Line\/|TikTok|musical_ly|Snapchat|Twitter/i.test(UA);

function hit(e, d){
  try { fetch(SB_URL + "/functions/v1/hit", { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ e, d: d || "" }), keepalive: true }).catch(() => {}); } catch (_){}
}
function toast(msg){
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = el("div", "toast", msg); t.setAttribute("role", "status"); document.body.appendChild(t); setTimeout(() => t.remove(), 2800);
}
function announce(t){ const l = $("live"); l.textContent = ""; setTimeout(() => { l.textContent = t; }, 30); }
function ago(ts){
  const s = (Date.now() - new Date(ts).getTime()) / 1000;
  if (s < 60) return "now"; if (s < 3600) return Math.floor(s / 60) + "m"; if (s < 86400) return Math.floor(s / 3600) + "h";
  if (s < 604800) return Math.floor(s / 86400) + "d"; return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
}
function agoLong(ts){
  const s = (Date.now() - new Date(ts).getTime()) / 1000, u = (n, w) => n + " " + w + (n === 1 ? "" : "s") + " ago";
  if (s < 60) return "just now"; if (s < 3600) return u(Math.floor(s / 60), "minute"); if (s < 86400) return u(Math.floor(s / 3600), "hour");
  return u(Math.floor(s / 86400), "day");
}
function lookName(look, grade){
  const l = LOOKS.find(x => x.id === look); if (!l) return "";
  let sub = null;
  if (look === "cinematic") sub = GRADES.find(x => x.id === grade);
  else if (look === "pixel") sub = PIXES.find(x => x.db === grade);
  else if (look === "poster") sub = FRAMES.find(x => x.id === grade);
  return sub ? l.name + " · " + sub.name : l.name;
}
function postFps(p){ const f = +p.fps || 4; return f > 6 ? (f >= 14 ? 6 : f >= 10 ? 4 : 2.5) : f; }
/* Play order. Bounce goes 0…20…1 and then back to 0, so the end photos never show twice in a row.
   timing (optional) holds a frame for 2 or 3 beats: it simply repeats in the order, so every player (feed, profile,
   messages, the dashboard and the saved video) plays it the same way. */
function seqOf(n, bounce, timing){
  const hold = i => { const t = timing && +timing[i]; return t === 2 || t === 3 ? t : 1; };
  const a = [], put = i => { for (let k = hold(i); k > 0; k--) a.push(i); };
  for (let i = 0; i < n; i++) put(i); if (bounce) for (let i = n - 2; i > 0; i--) put(i); return a;
}
/* Your own look: sliders on top of any filter. Stored with posts and presets as whole numbers. */
const ADJ_KEYS = ["strength", "exposure", "contrast", "warmth", "tint", "fade", "grain", "vignette"];
const ADJ_DEF = { strength: 100, exposure: 0, contrast: 0, warmth: 0, tint: 0, fade: 0, grain: 0, vignette: 0 };
function adjOn(a){ return !!a && ADJ_KEYS.some(k => a[k] != null && +a[k] !== ADJ_DEF[k]); }
function adjClean(a){ if (!adjOn(a)) return null; const o = {}; ADJ_KEYS.forEach(k => { const v = Math.round(+a[k]); if (a[k] != null && v !== ADJ_DEF[k]) o[k] = v; }); return o; }
function canvas(w, h){ const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
/* 21²: "21" with a small raised 2. In code and the database it's "sq". SQ is set while you're making one (sq.js). */
let SQ = null;
function sqMark(cls){
  const s = el("span", "sq" + (cls ? " " + cls : "")); s.setAttribute("role", "img"); s.setAttribute("aria-label", "21²");
  const two = el("sup", "", "2"); two.setAttribute("aria-hidden", "true"); s.append("21", two); return s;
}
function toBlob(c, type, q){ return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error("Couldn't make the image.")), type, q)); }

/* ===================================================================
   Colour grades: 33³ LUTs made by luts/make-luts.mjs (graded in linear light,
   filmic tone curve, skin guard). Loaded when a filter needs one.
   =================================================================== */
const LUTS = {};
function lutId(st){
  if (st.look === "cinematic") return st.grade;
  if (st.look === "vhs" || st.look === "rio") return st.look;
  const L = LOOKS.find(l => l.id === st.look); if (L && L.lut) return st.look;
  if (st.look === "hearteyes" || st.look === "sparkle" || st.look === "diamonds") return "natural";
  return null;
}
function loadLut(id){
  if (!id) return Promise.resolve();
  if (!LUTS[id]){
    const img = new Image(), L = LUTS[id] = { img, ok: false };
    L.p = new Promise(r => { img.onload = () => { L.ok = true; rv.dirty = true; r(); }; img.onerror = () => { delete LUTS[id]; r(); }; });
    img.src = "luts/" + id + ".png";
  }
  return LUTS[id].p;
}
