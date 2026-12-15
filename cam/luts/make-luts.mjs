// Builds the colour grades for 21 Cam as 33×33×33 LUTs.
// Run:  node cam/luts/make-luts.mjs      (writes cam/luts/<id>.png)
//
// Each PNG is 1089 × 33: 33 tiles side by side, one per blue level; inside a tile red goes
// left→right and green top→bottom. The page reads them with smooth (trilinear) lookups.
//
// How a grade works (all maths in linear light / OKLab, never on raw sRGB numbers):
//   sRGB → linear → white balance & exposure → OKLab
//   → tone curve on lightness (soft toe, smooth highlight roll-off, never a hard clip)
//   → hue zones, saturation, split toning in OKLab
//   → skin guard: skin keeps its own hue and a natural amount of colour
//   → gamut map (lower chroma until it fits) → linear → sRGB
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const N = 33;
const HERE = dirname(fileURLToPath(import.meta.url));

/* ---------- colour maths ---------- */
const toLin = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const toSrgb = v => v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
const cbrt = x => Math.sign(x) * Math.pow(Math.abs(x), 1 / 3);
function oklab([r, g, b]){
  const l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
          1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
          0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
function linFromLab([L, a, b]){
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
          -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
          -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
}
const inGamut = c => c.every(v => v >= -1e-4 && v <= 1 + 1e-4);
/* Keep lightness and hue; take chroma down until the colour fits in sRGB. */
function fit([L, a, b]){
  L = Math.min(1, Math.max(0, L));
  let c = linFromLab([L, a, b]);
  if (inGamut(c)) return c;
  let lo = 0, hi = 1;
  for (let i = 0; i < 18; i++){ const k = (lo + hi) / 2; if (inGamut(linFromLab([L, a * k, b * k]))) lo = k; else hi = k; }
  return linFromLab([L, a * lo, b * lo]).map(v => Math.min(1, Math.max(0, v)));
}
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const deg = r => r * 180 / Math.PI, rad = d => d * Math.PI / 180;
const hueDist = (a, b) => { let d = ((a - b) % 360 + 540) % 360 - 180; return d; };

/* Monotone cubic spline through [x, y] points (Fritsch–Carlson): a tone curve that can't overshoot. */
function curve(pts){
  const n = pts.length, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++){
    if (d[i] === 0){ m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9){ const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return x => {
    if (x <= xs[0]) return ys[0] + m[0] * (x - xs[0]);
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/* How much a colour looks like skin, from its original OKLab values (covers light to very dark skin). */
function skinness(L, C, h){
  const wh = smooth(18, 38, h) * (1 - smooth(82, 102, h));
  const wc = smooth(0.018, 0.04, C) * (1 - smooth(0.16, 0.23, C));
  const wl = smooth(0.16, 0.3, L) * (1 - smooth(0.94, 0.995, L));
  return wh * wc * wl;
}

/* ---------- one grade ---------- */
function makeGrade(g){
  const tone = curve(g.curve);
  return ([R, G, B]) => {
    // linear light: white balance and exposure
    let lin = [toLin(R), toLin(G), toLin(B)];
    const orig = oklab(lin);
    const oC = Math.hypot(orig[1], orig[2]), oh = (deg(Math.atan2(orig[2], orig[1])) + 360) % 360;
    const skin = skinness(orig[0], oC, oh) * g.skin.protect;
    const ex = Math.pow(2, g.exposure || 0), wb = g.wb || [1, 1, 1];
    lin = lin.map((v, i) => v * ex * wb[i]);
    // channel mix (bleach bypass silver, etc.)
    if (g.mono){ const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]; lin = lin.map(v => v + (y - v) * g.mono); }
    let [L, a, b] = oklab(lin.map(v => Math.max(0, v)));
    // tone: curve on lightness, then a gentle chroma roll-off in the brightest highlights
    const L0 = L; L = tone(Math.min(1, Math.max(0, L)));
    let C = Math.hypot(a, b), h = (deg(Math.atan2(b, a)) + 360) % 360;
    C *= 1 - (g.hiRoll ?? 0.55) * smooth(0.82, 1.0, L);
    if (L0 > 1e-4) C *= Math.pow(Math.max(L, 1e-4) / L0, g.chromaFollow ?? 0.35);   // colour follows the curve a little, like film
    // hue zones: [centre°, half width°, hue shift°, chroma ×, lightness +]
    const free = 1 - skin;
    for (const [c0, w, dh, cm, dl] of g.zones || []){
      const t = Math.max(0, 1 - Math.abs(hueDist(h, c0)) / w), k = t * t * (3 - 2 * t) * free * smooth(0.01, 0.04, C);
      h += dh * k; C *= 1 + (cm - 1) * k; L += (dl || 0) * k;
    }
    // saturation and vibrance (vibrance lifts dull colours more than strong ones)
    C *= g.sat; C *= 1 + (g.vib || 0) * (1 - smooth(0.02, 0.2, C));
    // split toning in OKLab, kept off skin mostly
    a = C * Math.cos(rad(h)); b = C * Math.sin(rad(h));
    const ws = Math.pow(1 - smooth(0.0, g.shadowEnd ?? 0.62, L), 1.4), wHi = smooth(g.hiStart ?? 0.55, 1.0, L);
    const keep = 1 - skin * 0.75;
    a += (g.shadow[0] * ws + g.high[0] * wHi) * keep; b += (g.shadow[1] * ws + g.high[1] * wHi) * keep;
    if (g.mid){ const wm = Math.exp(-Math.pow((L - 0.5) / 0.2, 2)); a += g.mid[0] * wm * keep; b += g.mid[1] * wm * keep; }
    // skin guard: skin keeps its own hue (nudged a little) and a natural amount of colour
    if (skin > 0){
      const sh = rad(oh + hueDist(g.skin.hue ?? oh, oh) * (g.skin.pull ?? 0));
      const sC = Math.min(oC * g.skin.sat, 0.2);
      const sa = sC * Math.cos(sh), sb = sC * Math.sin(sh);
      a += (sa - a) * skin; b += (sb - b) * skin; L += (g.skin.lift || 0) * skin;
    }
    const out = fit([L, a, b]).map(v => Math.min(1, Math.max(0, toSrgb(v))));
    return out;
  };
}

/* ---------- the grades ---------- */
const GRADES = {
  // While We're Here: overcast coastal light. Cool, muted, soft; blue-grey shadows, warm skin, fine grain (grain is added live).
  wwh: { wb: [0.97, 1.0, 1.035], exposure: 0.02, curve: [[0, 0.045], [0.18, 0.19], [0.45, 0.45], [0.72, 0.71], [0.9, 0.86], [1, 0.935]],
    sat: 0.64, vib: 0.1, hiRoll: 0.6, chromaFollow: 0.2,
    zones: [[140, 55, 12, 0.62, -0.01], [235, 60, -10, 0.78, 0], [95, 30, 8, 0.7, 0], [25, 20, 6, 0.85, 0]],
    shadow: [-0.006, -0.02], high: [0.001, 0.006], mid: [-0.003, -0.006],
    skin: { protect: 0.85, sat: 0.82, hue: 58, pull: 0.25, lift: 0.005 } },
  // Teal & Orange: teal-cyan shadows and backgrounds, warm natural skin, clean contrast. Warm things really go orange.
  tealorange: { wb: [1.0, 1.0, 1.0], curve: [[0, 0.012], [0.2, 0.17], [0.5, 0.51], [0.78, 0.81], [0.92, 0.925], [1, 0.975]],
    sat: 1.05, vib: 0.15, chromaFollow: 0.3,
    zones: [[205, 110, 0, 1.25, -0.015], [140, 45, 45, 0.85, -0.02], [270, 45, -42, 0.95, 0], [62, 34, -3, 1.4, 0.01], [100, 28, -26, 1.15, 0], [30, 18, 14, 1.2, 0]],
    shadow: [-0.034, -0.024], high: [0.006, 0.022], mid: [-0.008, -0.004], shadowEnd: 0.66,
    skin: { protect: 0.62, sat: 1.08, hue: 56, pull: 0.3, lift: 0.01 } },
  // Bleach bypass: silver, low saturation, hard contrast, metallic highlights (local contrast is added live).
  bleach: { wb: [0.99, 1.0, 1.02], exposure: -0.06, mono: 0.35, curve: [[0, 0.0], [0.12, 0.055], [0.3, 0.22], [0.5, 0.47], [0.7, 0.71], [0.86, 0.85], [1, 0.955]],
    sat: 0.48, vib: -0.1, hiRoll: 0.85, chromaFollow: 0.1,
    zones: [[205, 90, 0, 0.8, 0], [140, 50, 20, 0.6, 0]],
    shadow: [-0.004, -0.008], high: [-0.002, -0.004],
    skin: { protect: 0.8, sat: 0.6, hue: 55, pull: 0.15 } },
  // Warm 35mm: Portra / Gold 200. Warm golden light, creamy highlights, slightly lifted warm blacks, natural greens.
  warm35: { wb: [1.06, 1.0, 0.88], exposure: 0.06, curve: [[0, 0.05], [0.15, 0.17], [0.45, 0.47], [0.75, 0.76], [0.9, 0.875], [1, 0.95]],
    sat: 0.96, vib: 0.08, hiRoll: 0.7, chromaFollow: 0.25,
    zones: [[140, 40, -14, 0.82, 0.01], [180, 35, -10, 0.85, 0], [255, 50, -12, 0.8, 0], [75, 30, 6, 1.08, 0.005], [30, 18, 8, 1.05, 0]],
    shadow: [0.006, 0.012], high: [0.004, 0.018], mid: [0.002, 0.008], hiStart: 0.6,
    skin: { protect: 0.75, sat: 1.0, hue: 60, pull: 0.25, lift: 0.01 } },
  // Cold night: Michael Mann. Blue-cyan, deep clean blacks, skin stays natural.
  coldnight: { wb: [0.9, 0.99, 1.1], exposure: -0.2, curve: [[0, 0.0], [0.1, 0.035], [0.3, 0.23], [0.55, 0.53], [0.8, 0.8], [0.93, 0.9], [1, 0.95]],
    sat: 0.82, vib: 0.05, chromaFollow: 0.3,
    zones: [[230, 80, -18, 1.2, 0], [140, 55, 40, 0.75, -0.02], [62, 30, 0, 0.8, 0], [100, 30, -10, 0.7, 0]],
    shadow: [-0.022, -0.04], high: [-0.012, -0.012], mid: [-0.016, -0.022], shadowEnd: 0.72,
    skin: { protect: 0.85, sat: 0.85, hue: 52, pull: 0.2 } },
  // A clean, natural finish for Heart Eyes, Sparkle and Diamonds: gentle contrast, a little life in the colour.
  natural: { curve: [[0, 0.01], [0.2, 0.19], [0.5, 0.505], [0.8, 0.81], [0.93, 0.925], [1, 0.98]],
    sat: 1.02, vib: 0.12, chromaFollow: 0.25, zones: [],
    shadow: [0, 0], high: [0, 0.002],
    skin: { protect: 0.7, sat: 1.0, pull: 0 } },
  // VHS tape colour: washed blacks, a touch of magenta-warmth, soft highlights, reds a little hot.
  vhs: { wb: [1.03, 0.99, 0.97], curve: [[0, 0.065], [0.2, 0.22], [0.5, 0.5], [0.8, 0.79], [1, 0.93]],
    sat: 1.0, vib: 0.05, hiRoll: 0.4, chromaFollow: 0.2,
    zones: [[28, 25, 0, 1.15, 0], [140, 50, 10, 0.85, 0], [250, 50, -6, 0.9, 0]],
    shadow: [0.004, -0.006], high: [0.004, 0.008],
    skin: { protect: 0.6, sat: 1.0, pull: 0 } },
  // Rio: bright, airy, pink-to-lavender. Lifted lavender shadows, warm pink highlights, flattering skin.
  rio: { wb: [1.02, 0.99, 1.0], exposure: 0.07, curve: [[0, 0.085], [0.2, 0.25], [0.5, 0.56], [0.8, 0.84], [0.93, 0.935], [1, 0.97]],
    sat: 0.9, vib: 0.1, hiRoll: 0.6, chromaFollow: 0.15,
    zones: [[140, 50, 25, 0.7, 0.01], [100, 30, -30, 0.75, 0], [230, 60, 30, 0.9, 0.01], [20, 25, 4, 0.88, 0]],
    shadow: [0.009, -0.02], high: [0.022, 0.006], mid: [0.016, -0.006], shadowEnd: 0.7, hiStart: 0.5,
    skin: { protect: 0.85, sat: 0.95, hue: 45, pull: 0.25, lift: 0.02 } },
  /* ---- Phase 6 looks (availability is set in the cam_looks table) ---- */
  // Bridge (While We're Here pack): Golden Gate at sunset. Warm red-orange light, cool blue-teal shadows, rich reds.
  bridge: { wb: [1.06, 1.0, 0.92], exposure: 0.02, curve: [[0, 0.02], [0.18, 0.17], [0.48, 0.49], [0.78, 0.8], [0.92, 0.915], [1, 0.97]],
    sat: 1.02, vib: 0.12, hiRoll: 0.6, chromaFollow: 0.3,
    zones: [[30, 26, 4, 1.22, 0], [62, 28, -8, 1.12, 0.005], [235, 60, -14, 0.92, 0], [140, 45, 18, 0.78, -0.01]],
    shadow: [-0.036, -0.036], high: [0.022, 0.042], mid: [0.004, 0.008], shadowEnd: 0.68,
    skin: { protect: 0.75, sat: 1.02, hue: 55, pull: 0.25, lift: 0.005 } },
  // Fog (While We're Here pack): Karl the Fog. Soft, lifted and pale; blue-grey everything, warm skin.
  fog: { wb: [0.96, 1.0, 1.05], exposure: 0.06, curve: [[0, 0.1], [0.2, 0.25], [0.5, 0.52], [0.8, 0.78], [0.93, 0.87], [1, 0.91]],
    sat: 0.5, vib: 0.05, hiRoll: 0.7, chromaFollow: 0.1,
    zones: [[140, 55, 16, 0.6, 0.01], [235, 60, -8, 0.8, 0.01]],
    shadow: [-0.008, -0.022], high: [-0.002, -0.004], shadowEnd: 0.75,
    skin: { protect: 0.85, sat: 0.8, hue: 55, pull: 0.25, lift: 0.01 } },
  // Pastel (While We're Here pack): the Painted Ladies. Bright and airy, soft pinks, mint greens, sky blues.
  pastel: { wb: [1.02, 0.99, 1.02], exposure: 0.14, curve: [[0, 0.12], [0.2, 0.3], [0.5, 0.6], [0.8, 0.86], [0.93, 0.94], [1, 0.97]],
    sat: 0.66, vib: 0.3, hiRoll: 0.5, chromaFollow: 0.05,
    zones: [[20, 30, -14, 0.8, 0.06], [140, 50, 28, 0.95, 0.03], [235, 55, -12, 0.85, 0.03], [95, 25, -10, 0.8, 0.02]],
    shadow: [0.018, -0.016], high: [0.014, 0.004], shadowEnd: 0.75, hiStart: 0.45,
    skin: { protect: 0.85, sat: 0.95, hue: 48, pull: 0.2, lift: 0.015 } },
  // Black & White (Film pack): deep blacks, bright whites, a slight red filter so skin glows and skies darken.
  mono: { wb: [1.12, 1.0, 0.8], mono: 1, curve: [[0, 0.0], [0.12, 0.05], [0.3, 0.24], [0.5, 0.5], [0.72, 0.75], [0.9, 0.91], [1, 0.97]],
    sat: 0, vib: 0, hiRoll: 1, chromaFollow: 0, zones: [],
    shadow: [0, 0], high: [0, 0],
    skin: { protect: 0, sat: 0, pull: 0 } },
  // Faded (Film pack): a 1970s print that sat in a drawer. Lifted milky blacks, yellowed highlights, olive greens.
  faded: { wb: [1.04, 1.0, 0.9], exposure: 0.02, curve: [[0, 0.11], [0.2, 0.25], [0.5, 0.51], [0.8, 0.77], [0.93, 0.86], [1, 0.9]],
    sat: 0.72, vib: 0.0, hiRoll: 0.6, chromaFollow: 0.1,
    zones: [[140, 50, -24, 0.8, 0], [235, 60, -20, 0.7, 0.01], [30, 25, 8, 0.9, 0]],
    shadow: [-0.014, 0.006], high: [0.006, 0.026], mid: [0.002, 0.008], shadowEnd: 0.7,
    skin: { protect: 0.7, sat: 0.88, hue: 62, pull: 0.2 } },
  // Tungsten (Film pack): night film balanced for lamps. Blue-cyan night, warm glowing lights, clean blacks.
  tungsten: { wb: [0.88, 0.98, 1.12], exposure: -0.04, curve: [[0, 0.01], [0.12, 0.08], [0.35, 0.32], [0.6, 0.6], [0.85, 0.86], [1, 0.97]],
    sat: 0.95, vib: 0.1, hiRoll: 0.4, chromaFollow: 0.3,
    zones: [[30, 28, 6, 1.25, 0.01], [62, 30, -10, 1.15, 0.01], [230, 70, -16, 1.1, 0], [140, 50, 40, 0.75, -0.01]],
    shadow: [-0.026, -0.04], high: [0.01, 0.02], shadowEnd: 0.65, hiStart: 0.6,
    skin: { protect: 0.8, sat: 0.95, hue: 52, pull: 0.2 } },
  // Winter (a drop): bright cold daylight. Pale blue shadows, clean whites, rosy cheeks.
  winter: { wb: [0.9, 0.99, 1.11], exposure: 0.13, curve: [[0, 0.04], [0.2, 0.21], [0.5, 0.53], [0.8, 0.84], [0.93, 0.94], [1, 0.98]],
    sat: 0.7, vib: 0.08, hiRoll: 0.75, chromaFollow: 0.15,
    zones: [[140, 55, 30, 0.7, 0.01], [235, 60, -6, 1.0, 0.01], [62, 30, -6, 0.75, 0]],
    shadow: [-0.018, -0.042], high: [-0.006, -0.014], mid: [-0.006, -0.014], shadowEnd: 0.75,
    skin: { protect: 0.85, sat: 1.0, hue: 38, pull: 0.25, lift: 0.01 } },
  // Gold (early members): late golden hour. Warm honey light, soft gold highlights, warm deep shadows.
  gold: { wb: [1.1, 1.0, 0.82], exposure: 0.05, curve: [[0, 0.03], [0.18, 0.18], [0.48, 0.5], [0.78, 0.8], [0.92, 0.9], [1, 0.95]],
    sat: 1.0, vib: 0.1, hiRoll: 0.65, chromaFollow: 0.3,
    zones: [[140, 45, -22, 0.85, 0], [235, 60, -10, 0.75, 0], [62, 30, -4, 1.12, 0.01], [30, 22, 6, 1.05, 0]],
    shadow: [0.008, 0.012], high: [0.016, 0.044], mid: [0.004, 0.012], hiStart: 0.5,
    skin: { protect: 0.75, sat: 1.0, hue: 58, pull: 0.25, lift: 0.01 } },
};

/* ---------- PNG writer (RGB, 8-bit) ---------- */
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf){ let c = -1; for (const x of buf) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data){
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "latin1"), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgb){
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++){ raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = ihdr[11] = ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

for (const [id, g] of Object.entries(GRADES)){
  const f = makeGrade(g), w = N * N, rgb = Buffer.alloc(w * N * 3);
  for (let bi = 0; bi < N; bi++) for (let gi = 0; gi < N; gi++) for (let ri = 0; ri < N; ri++){
    const o = f([ri / (N - 1), gi / (N - 1), bi / (N - 1)]), p = (gi * w + bi * N + ri) * 3;
    for (let k = 0; k < 3; k++) rgb[p + k] = Math.round(o[k] * 255);
  }
  const file = join(HERE, id + ".png"); writeFileSync(file, png(w, N, rgb));
  console.log(id.padEnd(11), file.split(/[\\/]/).slice(-3).join("/"));
}
