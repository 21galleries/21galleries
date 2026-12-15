/* 21 Cam: render.js (plain script; files share one global scope, loaded in order by index.html) */
"use strict";

/* ===================================================================
   The renderer. Raw frames stay untouched; the filter is applied each time a frame is drawn.
   Per frame: a small glow pyramid (for bloom, halation, phosphor glow and local contrast),
   a block-average pass for Pixelated, then one pass that draws the filter.
   =================================================================== */
const VS = "attribute vec2 p; varying vec2 v; void main(){ v = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }";
/* Downsample by 4 (16 pixels per output pixel). On the first level it keeps highlight light (linear) in rgb and brightness in alpha. */
const FS_DOWN = `precision highp float; varying vec2 v; uniform sampler2D uIn; uniform vec2 uTexel; uniform float uFirst;
vec4 tap(vec2 t){ vec4 c = texture2D(uIn, t);
  if (uFirst > .5){ vec3 lin = pow(c.rgb, vec3(2.2)); float y = dot(lin, vec3(.2126, .7152, .0722)); return vec4(lin * smoothstep(.4, .95, y), dot(c.rgb, vec3(.299, .587, .114))); }
  return c; }
void main(){ vec2 t = uFirst > .5 ? v : vec2(v.x, 1. - v.y);
  gl_FragColor = .25 * (tap(t + uTexel * vec2(-1., -1.)) + tap(t + uTexel * vec2(1., -1.)) + tap(t + uTexel * vec2(-1., 1.)) + tap(t + uTexel * vec2(1., 1.))); }`;
const FS_BLUR = `precision highp float; varying vec2 v; uniform sampler2D uIn; uniform vec2 uDir;
void main(){ vec2 t = vec2(v.x, 1. - v.y);
  vec4 s = texture2D(uIn, t) * .227;
  s += (texture2D(uIn, t + uDir) + texture2D(uIn, t - uDir)) * .1945;
  s += (texture2D(uIn, t + uDir * 2.) + texture2D(uIn, t - uDir * 2.)) * .1216;
  s += (texture2D(uIn, t + uDir * 3.) + texture2D(uIn, t - uDir * 3.)) * .054;
  s += (texture2D(uIn, t + uDir * 4.) + texture2D(uIn, t - uDir * 4.)) * .0162;
  gl_FragColor = s; }`;
/* Pixelated: average every pixel of each block (in linear light), then snap it to a limited 16-bit-game palette:
   a few brightness steps per hue, ramps that shift warmer in highlights and cooler in shadows, and a light ordered dither. */
const FS_PIX = `precision highp float; varying vec2 v; uniform sampler2D uIn; uniform vec2 uRes; uniform float uCell;
float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
float bayer4(vec2 a){ return bayer2(.5 * a) * .25 + bayer2(a); }
float cb(float x){ return sign(x) * pow(abs(x), 1. / 3.); }
vec3 lab(vec3 c){
  float l = cb(.4122214708 * c.r + .5363325363 * c.g + .0514459929 * c.b), m = cb(.2119034982 * c.r + .6806995451 * c.g + .1073969566 * c.b), s = cb(.0883024619 * c.r + .2817188376 * c.g + .6299787005 * c.b);
  return vec3(.2104542553 * l + .7936177850 * m - .0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .8086757660 * s); }
vec3 lin(vec3 L){
  float l = L.x + .3963377774 * L.y + .2158037573 * L.z, m = L.x - .1055613458 * L.y - .0638541728 * L.z, s = L.x - .0894841775 * L.y - 1.2914855480 * L.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  return vec3(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.7076147010 * s); }
void main(){
  vec2 grid = floor(uRes / uCell), cell = floor(v * grid), o = cell * uCell;
  int n = int(uCell * .5); vec3 acc = vec3(0.); float k = 0.;
  for (int j = 0; j < 12; j++){ if (j >= n) break;
    for (int i = 0; i < 12; i++){ if (i >= n) break;
      acc += pow(texture2D(uIn, (o + vec2(float(i) * 2. + 1., float(j) * 2. + 1.)) / uRes).rgb, vec3(2.2)); k += 1.; } }
  vec3 L = lab(acc / k);
  float Lx = clamp((L.x - .5) * 1.12 + .52, 0., 1.);
  float C = length(L.yz) * 1.35, h = atan(L.z, L.y);
  float d = bayer4(cell) - .5;
  float hd = mod(degrees(h) + 360., 360.), skin = smoothstep(25., 40., hd) * (1. - smoothstep(80., 95., hd));
  C *= mix(1., .82, skin);                                               // skin stays peach, not orange
  float lv = clamp(floor(Lx * 10. + d * .3 + .5), 0., 10.), Lq = lv / 10. * .93 + .04;
  float cq = C < .02 ? 0. : min(floor(C / .05 + .5) * .05, .3);
  h += (Lq - .55) * .35;                                                  // shadows lean cool, highlights lean warm
  float sec = 6.2831853 / 20., off = .96;                                 // hue steps line up with skin tones
  float hq = floor((h - off) / sec + .5) * sec + off;
  cq *= smoothstep(0., .12, Lq) * (1. - smoothstep(.9, 1., Lq) * .6);
  vec3 c = lin(vec3(Lq, cq * cos(hq), cq * sin(hq)));
  for (int i = 0; i < 6; i++){ if (all(greaterThanEqual(c, vec3(0.))) && all(lessThanEqual(c, vec3(1.)))) break; cq *= .82; c = lin(vec3(Lq, cq * cos(hq), cq * sin(hq))); }
  gl_FragColor = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), 1.);
}`;
const FS = `
precision highp float;
varying vec2 v;
uniform sampler2D uTex, uLut, uL1, uL2, uPix;
uniform vec2 uRes;
uniform float uSeed, uBars, uBandY, uLutOn, uMean, uMeanP, uAdjOn;
uniform vec4 uAdjA, uAdjB;   // your own look: strength, exposure, contrast, warmth / tint, fade, grain, vignette
uniform int uLook, uGrade, uFrame;

float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
const vec3 LW = vec3(.2126, .7152, .0722);
const vec3 PW = vec3(.299, .587, .114);
vec3 toLin(vec3 c){ return pow(max(c, 0.), vec3(2.2)); }
vec3 toSrgb(vec3 c){ return pow(max(c, 0.), vec3(1. / 2.2)); }
vec3 shoulder(vec3 x){ vec3 k = vec3(.8); return mix(x, k + (1. - k) * (1. - exp(-(x - k) / (1. - k))), step(k, x)); }
vec3 src(vec2 uv){ return texture2D(uTex, clamp(uv, vec2(0.), vec2(1.))).rgb; }
vec4 l1(vec2 uv){ return texture2D(uL1, vec2(uv.x, 1. - uv.y)); }
vec4 l2(vec2 uv){ return texture2D(uL2, vec2(uv.x, 1. - uv.y)); }
vec3 lut(vec3 c){
  if (uLutOn < .5) return c;
  c = clamp(c, 0., 1.) * 32.;
  float b0 = min(floor(c.b), 31.), f = c.b - b0;
  vec2 t = vec2((b0 * 33. + c.r + .5) / 1089., (c.g + .5) / 33.);
  return mix(texture2D(uLut, t).rgb, texture2D(uLut, t + vec2(33. / 1089., 0.)).rgb, f);
}
/* Film grain: fine, a little soft, slightly different per colour, strongest in the midtones, new every frame. */
vec3 grain(vec3 c, vec2 px, float amt){
  vec2 o = vec2(fract(uSeed * 7.13), fract(uSeed * 3.71)) * 613.;
  vec2 q = px * .85 + o;
  float m = noise(q) * .62 + hash(px + o) * .38;
  vec3 ch = vec3(noise(q + 19.7), noise(q + 41.3), noise(q + 73.1));
  vec3 g = mix(vec3(m), ch, .3) - .5;
  float L = dot(clamp(c, 0., 1.), PW);
  return c + g * amt * 2. * (.18 + 3.3 * L * (1. - L));
}
float vig(vec2 uv, float k){ vec2 d = (uv - .5) * vec2(1., 1.25); return 1. - k * smoothstep(.1, .9, dot(d, d) * 2.); }
vec3 softlight(vec3 a, vec3 b){ return (1. - 2. * b) * a * a + 2. * b * a; }
vec3 rgb2yiq(vec3 c){ return vec3(dot(c, vec3(.299, .587, .114)), dot(c, vec3(.596, -.274, -.322)), dot(c, vec3(.211, -.523, .312))); }
vec3 yiq2rgb(vec3 y){ return vec3(y.x + .956 * y.y + .621 * y.z, y.x - .272 * y.y - .647 * y.z, y.x - 1.106 * y.y + 1.703 * y.z); }

vec3 cinematic(vec2 uv){
  vec3 s = src(uv), c = lut(s);
  vec4 b1 = l1(uv), b2 = l2(uv);
  float detail = dot(s, PW) - b2.a;
  if (uGrade == 2) c += detail * .34 * (1. - .7 * smoothstep(.55, .92, dot(c, PW)));   // bleach: metallic local contrast
  else c += detail * .05;
  vec3 lin = toLin(c);
  if (uGrade == 0) lin += b2.rgb * .14;
  else if (uGrade == 1) lin += (b1.rgb * .1 + b2.rgb * .16) * vec3(1., .86, .7);
  else if (uGrade == 2) lin += (b1.rgb * .12 + b2.rgb * .08);
  else if (uGrade == 3){ float hl = dot(b1.rgb * .8 + b2.rgb * 1.2, LW); lin += hl * vec3(1., .3, .09) * .75 + (b1.rgb * .22 + b2.rgb * .28) * vec3(1., .9, .74); }
  else lin += (b1.rgb * .22 + b2.rgb * .32) * vec3(.72, .9, 1.);
  return shoulder(toSrgb(lin));
}

vec3 vhs(vec2 uv, vec2 px){
  float fr = floor(uSeed * 997.), ln = floor(px.y), dx = 1. / uRes.x;
  uv.x += (noise(vec2(ln * .11, fr * 3.1)) - .5) * .8 * dx;                          // slight line wobble
  float hs = smoothstep(uRes.y - 13., uRes.y - 4., px.y);                              // head-switching strip at the very bottom
  uv.x += hs * (5. + 12. * noise(vec2(ln * .6, fr))) * dx;
  float ev = step(.94, hash(vec2(fr, 4.2)));                                           // a thin tracking blip, rarely
  float ty = (.12 + .76 * hash(vec2(fr, 7.7))) * uRes.y, th = 2. + 3. * hash(vec2(fr, 1.3));
  float band = ev * (1. - smoothstep(th, th + 2.5, abs(px.y - ty)));
  uv.x += band * (noise(vec2(px.y * .9, fr)) - .2) * 8. * dx;
  float Y = dot(src(uv - vec2(2.6 * dx, 0.)), PW) * .0625 + dot(src(uv - vec2(1.3 * dx, 0.)), PW) * .25 + dot(src(uv), PW) * .375
          + dot(src(uv + vec2(1.3 * dx, 0.)), PW) * .25 + dot(src(uv + vec2(2.6 * dx, 0.)), PW) * .0625;   // soft picture
  float Yw = 0.; for (int i = -3; i <= 3; i++) Yw += dot(src(uv + vec2(float(i) * 3.4 * dx, 0.)), PW); Yw /= 7.;
  Y += (Y - Yw) * .55;                                                                 // the sharpening halo VHS decks add
  vec2 IQ = vec2(0.); for (int i = 0; i < 10; i++) IQ += rgb2yiq(src(uv + vec2(((float(i) - 4.5) * 2.5 - 3.5) * dx, 0.))).yz;
  IQ /= 10.;                                                                           // colour smeared sideways, a little late
  float sh = 1. - smoothstep(.04, .42, Y);
  IQ += (vec2(noise(vec2(px.x * .06, ln * .8 + fr * 13.)), noise(vec2(px.x * .06 + 40., ln * .8 + fr * 17.))) - .5) * .09 * sh;
  vec3 c = lut(clamp(yiq2rgb(vec3(Y, IQ)), 0., 1.));
  c += (noise(px * vec2(.7, 1.) + fr * 11.) - .5) * .04;
  c = mix(c, c * .7 + noise(vec2(px.x * .03 + fr * 5., ln * 1.3)) * .32, hs * .85);
  c = mix(c, c * .82 + (noise(vec2(px.x * .08 + fr * 9., ln * .7)) - .5) * .12, band * .6);
  return c;
}

vec3 nightshot(vec2 uv, vec2 px){
  float fr = floor(uSeed * 997.); vec2 d = 1. / uRes;
  vec3 c = (src(uv) * 2. + src(uv + vec2(d.x, 0.)) + src(uv - vec2(d.x, 0.)) + src(uv + vec2(0., d.y)) + src(uv - vec2(0., d.y))) / 6.;
  float gain = clamp(2.5 * pow(.05 / max(uMean, .004), .75), .12, 5.);   // the camcorder's auto gain
  float ir = dot(toLin(c), vec3(.62, .32, .06)) * gain;               // skin and leaves glow under infrared
  vec2 q = (uv - vec2(.5, .45)) * vec2(1., 1.2);
  ir *= 1. - .6 * smoothstep(.02, .62, length(q));                     // the IR lamp falls off toward the edges
  ir += dot(l1(uv).rgb * 1.4 + l2(uv).rgb * 1.8, LW) * .5 * gain;       // soft bloom on bright areas
  float t = pow(ir / (ir + .5) * 1.5, .92);
  t += ((noise(px * .9 + fr * 31.7) * .6 + hash(px + fr * 7.3) * .4) - .5) * (.06 + .07 * (1. - t)) * clamp(.6 + gain * .2, .7, 1.5);
  t = clamp(t, 0., 1.);
  vec3 col = mix(vec3(0., .025, .008), vec3(.13, .46, .16), smoothstep(0., .48, t));
  col = mix(col, vec3(.58, .95, .55), smoothstep(.34, .86, t));
  return mix(col, vec3(.9, 1., .88), smoothstep(.82, 1., t));
}

vec3 greenblack(vec2 uv, vec2 px){
  float k = clamp(log(.45) / log(clamp(uMeanP, .05, .95)), .75, 1.8);
  float l = pow(dot(src(uv), PW), k), lb = pow(l2(uv).a, k);
  float x = clamp(l + (l - lb) * .7, 0., 1.);                          // keep the detail of faces, flatten big areas
  x = clamp((x - .05) / .9, 0., 1.); x = mix(x, x * x * (3. - 2. * x), .4);
  vec3 g = mix(vec3(0.), vec3(0., .15, .035), smoothstep(0., .28, x));
  g = mix(g, vec3(.1, .7, .22), smoothstep(.2, .68, x));
  g = mix(g, vec3(.74, 1., .7), smoothstep(.64, 1., x));
  g += vec3(.04, .3, .09) * smoothstep(.45, 1., l1(uv).a) * .4;          // phosphor glow
  return g * (.9 + .1 * (.5 + .5 * cos(px.y * 6.2832 / 3.)));        // faint scanlines
}

float prof(float u){
  return .55 * smoothstep(0., .16, u) + .25 * smoothstep(.12, .3, u) - .32 * exp(-pow((u - .5) / .14, 2.))
       + .22 * exp(-pow((u - .84) / .055, 2.)) - .5 * smoothstep(.93, 1., u);
}
vec3 oak(float along, float d, float side){
  float w = fbm(vec2(along / 170., d / 16. + side * 7.3));
  float lines = pow(.5 + .5 * sin(d * 1.15 + w * 22. + side * 9.), 3.);
  float pores = noise(vec2(along / 2.2, d * 1.6 + side * 5.));
  float flecks = smoothstep(.72, .92, noise(vec2(along / 22., d / 1.8 + side * 3.)));
  vec3 c = mix(vec3(.74, .56, .36), vec3(.54, .36, .2), lines * .7 + w * .3);
  c *= .9 + .14 * pores;
  return mix(c, vec3(.82, .66, .46), flecks * .3);
}
vec3 poster(vec2 px){
  float F = 40.;
  vec2 p0 = vec2(110., 128.), p1 = vec2(610., 753.);                  // a 500 × 625 opening: the photo's full 4:5 shape
  float dl = px.x, dr = uRes.x - px.x, dt = px.y, db = uRes.y - px.y, d = min(min(dl, dr), min(dt, db));
  if (d < F){
    vec2 inw; float along, side;
    if (d == dt){ inw = vec2(0., 1.); along = px.x; side = 0.; }
    else if (d == db){ inw = vec2(0., -1.); along = px.x; side = 1.; }
    else if (d == dl){ inw = vec2(1., 0.); along = px.y; side = 2.; }
    else { inw = vec2(-1., 0.); along = px.y; side = 3.; }
    float u = d / F, e = .012, dh = (prof(u + e) - prof(u - e)) / (2. * e);
    vec3 n = normalize(vec3(-inw * dh * .8, 1.)), Lv = normalize(vec3(-.5, -.66, .75));
    float diff = max(dot(n, Lv), 0.), sp = max(dot(n, normalize(Lv + vec3(0., 0., 1.))), 0.);
    vec3 base; float spec;
    if (uFrame == 0){ base = vec3(.035, .035, .04); spec = .5 * pow(sp, 38.) + .05 * pow(sp, 6.); }
    else if (uFrame == 1){ base = vec3(.93, .925, .91); spec = .1 * pow(sp, 20.); }
    else { base = oak(along, d, side); spec = .16 * pow(sp, 22.); }
    vec3 c = uFrame == 1 ? base * (.6 + .44 * diff) + spec : base * (.3 + .82 * diff) + spec;
    vec2 a = vec2(min(dl, dr), min(dt, db));
    c *= mix(.5, 1., smoothstep(.25, 1.2, abs(a.x - a.y)));             // mitred corners
    c *= mix(.5, 1., smoothstep(0., 1.5, d)) * mix(.55, 1., smoothstep(0., 1.5, F - d));
    return c;
  }
  vec2 q0 = p0 - px, q1 = px - p1; float ox = max(q0.x, q1.x), oy = max(q0.y, q1.y), ov = max(ox, oy);
  if (ov <= 0.){
    vec3 c = src((px - p0) / (p1 - p0));
    float st = px.y - p0.y, sl = px.x - p0.x, sb = p1.y - px.y, sr = p1.x - px.x;
    return c * (1. - .34 * exp(-st / 5.) - .24 * exp(-sl / 5.) - .07 * exp(-sb / 2.5) - .07 * exp(-sr / 2.5));   // the mat's soft shadow
  }
  if (ov <= 6.){                                                          // the bevel: the white core of the board, lit from the top left
    float lit = oy > ox ? step(px.y, p0.y) : step(px.x, p0.x);
    vec3 b = mix(vec3(.83, .825, .81), vec3(1., .995, .985), lit);
    return b * mix(.84, 1., smoothstep(0., 1.2, ov)) * mix(1., .96, smoothstep(4.6, 6., ov));
  }
  vec3 mat = vec3(.955, .95, .935) * (1. + (noise(px * .7) - .5) * .018 + (noise(px * .09) - .5) * .012);
  float ft = px.y - F, fl = px.x - F, fb = uRes.y - F - px.y, fr = uRes.x - F - px.x;
  return mat * (1. - .24 * exp(-ft / 9.) - .15 * exp(-fl / 9.) - .04 * exp(-fb / 4.) - .04 * exp(-fr / 4.));
}

vec3 natural(vec2 uv, float bloom){
  vec3 c = lut(src(uv)), lin = toLin(c);
  lin += (l1(uv).rgb * .6 + l2(uv).rgb) * bloom;
  return shoulder(toSrgb(lin));
}
vec3 rio(vec2 uv){
  vec3 c = lut(src(uv)), lin = toLin(c);
  lin += (l1(uv).rgb * .3 + l2(uv).rgb * .55) * vec3(1., .84, .92);  // dreamy glow
  c = shoulder(toSrgb(lin));
  float t = clamp(dot(uv - vec2(.05, .02), normalize(vec2(.75, 1.))) * 1.02, 0., 1.);
  vec3 wash = mix(vec3(1., .58, .64), vec3(.6, .5, 1.), smoothstep(0., 1., t));
  float y = dot(c, PW);
  vec3 tint = mix(c, softlight(c, wash), .32);
  c = tint * (y / max(dot(tint, PW), .001)) * .6 + tint * .4;            // tint the colour, keep the brightness
  return mix(c, 1. - (1. - c) * (1. - wash * .85), .045);              // a little airy screen
}

void main(){
  vec2 uv = v, px = v * uRes, suv = uv; vec3 c;
  if (uLook == 0 && uBars > .5){
    float hb = uRes.x / 2.39 / uRes.y * .5;
    if (abs(uv.y - .5) > hb){ gl_FragColor = vec4(0., 0., 0., 1.); return; }
    suv = vec2(uv.x, uBandY + (uv.y - .5));                              // the band follows the person
  }
  float gr = 0., vk = 0.;
  if (uLook == 0){ c = cinematic(suv);
    gr = uGrade == 2 ? .05 : (uGrade == 3 ? .046 : (uGrade == 4 ? .04 : .034));
    vk = uGrade == 2 ? .16 : (uGrade == 4 ? .14 : (uGrade == 3 ? .1 : .08)); }
  else if (uLook == 1) c = vhs(uv, px);
  else if (uLook == 2) c = nightshot(uv, px);
  else if (uLook == 3) c = greenblack(uv, px);
  else if (uLook == 4) c = texture2D(uPix, vec2(uv.x, 1. - uv.y)).rgb;
  else if (uLook == 6) c = poster(px);
  else if (uLook == 9){ c = rio(uv); gr = .018; }
  else if (uLook >= 10){ c = natural(uv, .05); gr = .03; vk = .08; }
  else { c = natural(uv, uLook == 5 ? .05 : .12); gr = .012; }
  c = clamp(c, 0., 1.);
  if (vk > 0.) c *= vig(uv, vk);
  if (gr > 0.) c = grain(c, px, gr);
  if (uLook == 15) c = vec3(dot(c, PW));                                 // Black & White stays grey after the grain
  if (uAdjOn > .5){                                                      // your own look, on top of the filter
    if (uLook != 6) c = mix(src(suv), c, uAdjA.x);
    c *= exp2(uAdjA.y);
    c = (c - .5) * (1. + uAdjA.z * (uAdjA.z > 0. ? 1. : .75)) + .5;
    c += vec3(uAdjA.w * .07 + uAdjB.x * .02, -uAdjB.x * .06, -uAdjA.w * .07 + uAdjB.x * .02);
    c = mix(c, c * .8 + .13, uAdjB.y);
    c = clamp(c, 0., 1.);
    if (uAdjB.z > 0.) c = grain(c, px, uAdjB.z * .08);
    if (uAdjB.w > 0.) c *= vig(uv, uAdjB.w * .6);
  }
  if (uLook != 4) c += (hash(px + fract(uSeed * 13.7) * 97.) + hash(px.yx * 1.37 + fract(uSeed * 5.3) * 59.) - 1.) / 255.;   // tiny dither: no banding in skies
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`;


/* One renderer per size. The filters always work in 720 × 900 "pixels" (uRes), so a 1440 × 1800 copy looks the same, only sharper. */
function makeGL(CW, CH){
  try {
    const c = canvas(CW, CH);
    const opts = { preserveDrawingBuffer: true, antialias: false, alpha: false };
    const gl = c.getContext("webgl", opts) || c.getContext("experimental-webgl", opts);
    if (!gl) return { ok: false };
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const sh = (type, s) => { const o = gl.createShader(type); gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const vs = sh(gl.VERTEX_SHADER, VS);
    const prog = (fs, samplers) => {
      const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(pr, 0, "p"); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      const u = {}; for (let i = 0, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i < n; i++){ const a = gl.getActiveUniform(pr, i); u[a.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(pr, a.name); }
      gl.useProgram(pr); Object.entries(samplers).forEach(([k, unit]) => { if (u[k]) gl.uniform1i(u[k], unit); });
      return { pr, u };
    };
    const PM = prog(FS, { uTex: 0, uLut: 1, uL1: 2, uL2: 3, uPix: 4 }), PD = prog(FS_DOWN, { uIn: 5 }), PB = prog(FS_BLUR, { uIn: 5 }), PX = prog(FS_PIX, { uIn: 5 });
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const tex = filter => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter]].forEach(([k, x]) => gl.texParameteri(gl.TEXTURE_2D, k, x)); return t; };
    const fbo = (w, h, filter) => { const t = tex(filter || gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("framebuffer"); return { t, f, w, h }; };
    const tx = tex(gl.LINEAR);
    const A1 = fbo(180, 225), B1 = fbo(180, 225), A2 = fbo(45, 56), B2 = fbo(45, 56);
    const PIXF = { s: fbo(60, 75, gl.NEAREST), b: fbo(36, 45, gl.NEAREST) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const luts = {};
    const lutTex = id => { const L = id && LUTS[id]; if (!L || !L.ok) return null;
      if (!luts[id]){ luts[id] = tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, L.img); } return luts[id]; };
    const pass = (p, target, input) => { gl.useProgram(p.pr); gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null);
      gl.viewport(0, 0, target ? target.w : CW, target ? target.h : CH);
      if (input){ gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, input); } };
    const quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const unit = (n, t) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); };
    const draw = (srcImg, st, o) => {
      unit(0, tx); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcImg);
      pass(PD, A1, tx); gl.uniform2f(PD.u.uTexel, 1 / W, 1 / H); gl.uniform1f(PD.u.uFirst, 1); quad();
      pass(PB, B1, A1.t); gl.uniform2f(PB.u.uDir, 1 / 180, 0); quad();
      pass(PB, A1, B1.t); gl.uniform2f(PB.u.uDir, 0, 1 / 225); quad();
      pass(PD, A2, A1.t); gl.uniform2f(PD.u.uTexel, 1 / 180, 1 / 225); gl.uniform1f(PD.u.uFirst, 0); quad();
      pass(PB, B2, A2.t); gl.uniform2f(PB.u.uDir, 1 / 45, 0); quad();
      pass(PB, A2, B2.t); gl.uniform2f(PB.u.uDir, 0, 1 / 56); quad();
      const pf = PIXF[st.pix === "b" ? "b" : "s"];
      if (st.look === "pixel"){ pass(PX, pf, tx); gl.uniform2f(PX.u.uRes, W, H); gl.uniform1f(PX.u.uCell, st.pix === "b" ? 20 : 12); quad(); }
      pass(PM, null, null);
      unit(0, tx); unit(2, A1.t); unit(3, A2.t); unit(4, pf.t);
      const lt = lutTex(lutId(st)); if (lt) unit(1, lt);
      const u = PM.u;
      gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uLutOn, lt ? 1 : 0);
      gl.uniform1i(u.uLook, LOOK_NUM[st.look] || 0);
      gl.uniform1i(u.uGrade, Math.max(0, GRADES.findIndex(g => g.id === st.grade)));
      gl.uniform1i(u.uFrame, Math.max(0, FRAMES.findIndex(f => f.id === st.frame)));
      gl.uniform1f(u.uBars, st.bars ? 1 : 0); gl.uniform1f(u.uBandY, o.bandY || .5); gl.uniform1f(u.uMean, o.mean ? o.mean[0] : .05); gl.uniform1f(u.uMeanP, o.mean ? o.mean[1] : .45);
      gl.uniform1f(u.uSeed, o.seed);
      const a = st.adj, on = adjOn(a);
      if (u.uAdjOn) gl.uniform1f(u.uAdjOn, on ? 1 : 0);
      if (on && u.uAdjA){ const v = k => (a[k] == null ? ADJ_DEF[k] : +a[k]) / 100;
        gl.uniform4f(u.uAdjA, v("strength"), v("exposure"), v("contrast"), v("warmth")); gl.uniform4f(u.uAdjB, v("tint"), v("fade"), v("grain"), v("vignette")); }
      quad();
    };
    return { ok: true, canvas: c, draw, gl, w: CW, h: CH };
  } catch (e){ console.warn("WebGL filters are off:", e); return { ok: false }; }
}
const GL = makeGL(W, H);
let GLHI = null;
function glHi(w, h){
  if (GLHI && GLHI.w === w && GLHI.h === h) return GLHI;
  if (GLHI && GLHI.gl){ const x = GLHI.gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); }
  GLHI = makeGL(w, h); return GLHI;
}

/* ===================================================================
   Drawn on top, at full resolution, so they're in saved videos too:
   camcorder text, hearts, glints, starbursts and the "21" mark.
   =================================================================== */
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
function timeStr(d){ let h = d.getHours(); const ap = h < 12 ? "AM" : "PM"; h = h % 12 || 12; return ap + " " + h + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); }
function dateStr(d){ return MON[d.getMonth()] + ". " + pad(d.getDate()) + " " + d.getFullYear(); }
/* The camcorder's character generator: a 5 × 7 dot font with a dark edge */
const GLYPH = (() => {
  const g = {}, R = {
    "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."], "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
    "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"], "3": ["#####", "...#.", "..#..", "...#.", "....#", "#...#", ".###."],
    "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."], "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
    "6": ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."], "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
    "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."], "9": [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
    "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"], "B": ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
    "C": [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."], "D": ["###..", "#..#.", "#...#", "#...#", "#...#", "#..#.", "###.."],
    "E": ["#####", "#....", "#....", "####.", "#....", "#....", "#####"], "F": ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
    "G": [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".####"], "J": ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
    "L": ["#....", "#....", "#....", "#....", "#....", "#....", "#####"], "M": ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
    "N": ["#...#", "#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#"], "O": [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    "P": ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."], "R": ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    "S": [".####", "#....", "#....", ".###.", "....#", "....#", "####."], "T": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    "U": ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."], "V": ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
    "Y": ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."], ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
    ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."], "▶": ["#....", "##...", "###..", "####.", "###..", "##...", "#...."],
    " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."], "/": ["....#", "...#.", "...#.", "..#..", ".#...", ".#...", "#...."],
    "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."], "'": ["..#..", "..#..", ".#...", ".....", ".....", ".....", "....."]
  };
  for (const [k, rows] of Object.entries(R)){ g[k] = []; rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === "#") g[k].push([c, r]); })); }
  return g;
})();
function osd(ctx, text, x, y, o){
  const s = o.s, adv = 6 * s, w = text.length * adv - s, e = Math.max(1, Math.round(s * .34));
  x = Math.round(o.align === "right" ? x - w : x); y = Math.round(y);
  const dots = []; [...text].forEach((ch, k) => (GLYPH[ch] || []).forEach(([c, r]) => dots.push([x + k * adv + c * s, y + r * s])));
  const path = (grow, dx) => { ctx.beginPath(); dots.forEach(([a, b]) => ctx.rect(a - grow + (dx || 0), b - grow, s + 2 * grow, s + 2 * grow)); };
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,.62)"; path(e); ctx.fill();                                    // the dark edge around each character
  if (o.bleed){                                                                               // recorded onto tape: colour bleeds sideways
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(255,50,70,.3)"; path(0, o.bleed); ctx.fill();
    ctx.fillStyle = "rgba(60,130,255,.22)"; path(0, -o.bleed * .6); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
  if (o.glow){ ctx.shadowColor = "rgba(255,255,255," + (o.glowA || .45) + ")"; ctx.shadowBlur = o.glow; }
  ctx.fillStyle = o.color || "#fff"; path(0); ctx.fill();
  ctx.restore();
}
/* Heart Eyes: glossy vector hearts, drawn at full size */
function heartPath(ctx){
  ctx.beginPath(); ctx.moveTo(0, .95);
  ctx.bezierCurveTo(-.4, .62, -1.12, .16, -1.04, -.36);
  ctx.bezierCurveTo(-.97, -.86, -.32, -1.04, 0, -.52);
  ctx.bezierCurveTo(.32, -1.04, .97, -.86, 1.04, -.36);
  ctx.bezierCurveTo(1.12, .16, .4, .62, 0, .95); ctx.closePath();
}
function glossyHeart(ctx, x, y, s, ang){
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.save(); ctx.shadowColor = "rgba(70,0,20,.42)"; ctx.shadowBlur = s * .34; ctx.shadowOffsetY = s * .12;
  ctx.scale(s, s); heartPath(ctx);
  const body = ctx.createRadialGradient(-.3, -.42, .05, 0, 0, 1.25);
  body.addColorStop(0, "#ff7a93"); body.addColorStop(.38, "#f2183f"); body.addColorStop(.82, "#b3001f"); body.addColorStop(1, "#7a0014");
  ctx.fillStyle = body; ctx.fill(); ctx.restore();
  ctx.scale(s, s); heartPath(ctx); ctx.save(); ctx.clip();
  const rim = ctx.createRadialGradient(.35, .55, .1, .35, .55, .9);                   // warm rim light low on the right
  rim.addColorStop(0, "rgba(255,120,140,.0)"); rim.addColorStop(.7, "rgba(255,110,130,.0)"); rim.addColorStop(1, "rgba(255,150,165,.35)");
  ctx.fillStyle = rim; ctx.fillRect(-1.2, -1.1, 2.4, 2.2);
  const hl = ctx.createRadialGradient(-.48, -.5, 0, -.48, -.5, .42);                 // glossy highlight
  hl.addColorStop(0, "rgba(255,255,255,.95)"); hl.addColorStop(.35, "rgba(255,255,255,.55)"); hl.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = hl; ctx.beginPath(); ctx.ellipse(-.46, -.46, .32, .19, -.7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.beginPath(); ctx.ellipse(.42, -.52, .07, .045, -.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  heartPath(ctx); ctx.lineWidth = .035; ctx.strokeStyle = "rgba(90,0,20,.55)"; ctx.stroke();
  ctx.restore();
}
function drawHearts(ctx, faces, ph){
  const pulse = 1 + .06 * Math.sin(ph * Math.PI * 2 * 3);
  for (const f of faces){
    const [ax, ay] = f.a, [bx, by] = f.b, dist = Math.hypot(bx - ax, by - ay); if (dist < 4) continue;
    let ang = Math.atan2(by - ay, bx - ax); if (Math.abs(ang) > Math.PI / 2) ang -= Math.sign(ang) * Math.PI;
    const s = dist * .43 * pulse;
    glossyHeart(ctx, ax, ay + dist * .03, s, ang); glossyHeart(ctx, bx, by + dist * .03, s, ang);
  }
}
/* Average brightness of a frame: [linear, perceptual] */
const mC = canvas(16, 20), mX = mC.getContext("2d", { willReadFrequently: true });
function meanOf(img){
  mX.drawImage(img, 0, 0, 16, 20); const d = mX.getImageData(0, 0, 16, 20).data; let a = 0, b = 0;
  for (let j = 0; j < d.length; j += 4){ const y = (d[j] * .299 + d[j + 1] * .587 + d[j + 2] * .114) / 255; a += Math.pow(y, 2.2); b += y; }
  return [a / 320, b / 320];
}
/* Bright spots for Sparkle and Diamonds, found on a small copy of the frame */
const SPW = 180, SPH = 225, spC = canvas(SPW, SPH), spX = spC.getContext("2d", { willReadFrequently: true });
function findSpots(img){
  spX.drawImage(img, 0, 0, SPW, SPH);
  const d = spX.getImageData(0, 0, SPW, SPH).data, L = new Float32Array(SPW * SPH), out = [];
  for (let i = 0, j = 0; i < L.length; i++, j += 4) L[i] = (d[j] * .299 + d[j + 1] * .587 + d[j + 2] * .114) / 255;
  for (let y = 4; y < SPH - 4; y++) for (let x = 4; x < SPW - 4; x++){
    const i = y * SPW + x, v = L[i]; if (v < .55) continue;
    let top = true;
    for (let dy = -2; dy <= 2 && top; dy++) for (let dx = -2; dx <= 2; dx++){ const w = L[i + dy * SPW + dx]; if (w > v || (w === v && (dy < 0 || (dy === 0 && dx < 0)))){ top = false; break; } }
    if (!top) continue;
    const ring = (L[i - 4] + L[i + 4] + L[i - 4 * SPW] + L[i + 4 * SPW] + L[i - 3 - 3 * SPW] + L[i + 3 - 3 * SPW] + L[i - 3 + 3 * SPW] + L[i + 3 + 3 * SPW]) / 8;
    const j = i * 4; out.push({ x: (x + .5) * W / SPW, y: (y + .5) * H / SPH, v, k: v - ring, c: [d[j], d[j + 1], d[j + 2]] });
  }
  out.sort((a, b) => b.v - a.v);
  return out.slice(0, 400);
}
function onFace(p, faces){
  return (faces || []).some(f => { const c = faceC(f), d = faceD(f), dx = (p.x - c[0]) / (d * 1.35), dy = (p.y - c[1] - d * .35) / (d * 1.75); return dx * dx + dy * dy < 1; });
}
function pickSpots(all, mode, faces){
  const dia = mode === "diamonds", minD = dia ? 150 : 46, max = dia ? 4 : 16;
  const score = p => dia ? p.v + p.k * .9 : p.v * .45 + p.k * 2.2;
  const strong = p => dia ? p.v > .84 && p.k > .02 : (p.k > .08 && p.v > .64) || (p.k > .035 && p.v > .82);
  const sorted = all.filter(p => !onFace(p, faces)).sort((a, b) => score(b) - score(a)), out = [];
  all = sorted;
  const far = p => out.every(q => Math.hypot(q.x - p.x, q.y - p.y) > minD);
  for (const p of sorted){ if (out.length >= max) break; if (strong(p) && far(p)) out.push(Object.assign({ s: dia ? Math.min(1, .45 + (p.v - .84) * 3 + p.k * 2) : Math.min(1, .35 + p.k * 3 + (p.v - .68)) }, p)); }
  const want = dia ? 2 : 4;
  if (out.length < want) for (const p of all){ if (out.length >= want) break; if (far(p)) out.push(Object.assign({ s: dia ? .4 : .32, weak: true }, p)); }
  return out;
}
const phaseOf = p => { const n = Math.sin(Math.round(p.x / 40) * 12.9898 + Math.round(p.y / 40) * 78.233) * 43758.5453; return n - Math.floor(n); };
const tintOf = (c, k) => c.map(v => Math.round(255 - (255 - v) * k));
function glint(ctx, x, y, len, a, col){
  const cs = al => "rgba(" + col[0] + "," + col[1] + "," + col[2] + "," + al.toFixed(3) + ")";
  ctx.save(); ctx.translate(x, y); ctx.rotate(.38);
  const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, len * .3);
  cg.addColorStop(0, "rgba(255,255,255," + a.toFixed(3) + ")"); cg.addColorStop(.2, cs(a * .5)); cg.addColorStop(1, cs(0));
  ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, 0, len * .3, 0, Math.PI * 2); ctx.fill();
  const w = Math.max(.7, len * .026);
  for (let k = 0; k < 2; k++){
    const lg = ctx.createLinearGradient(-len, 0, len, 0);
    lg.addColorStop(0, cs(0)); lg.addColorStop(.4, cs(a * .28)); lg.addColorStop(.5, "rgba(255,255,255," + a.toFixed(3) + ")"); lg.addColorStop(.6, cs(a * .28)); lg.addColorStop(1, cs(0));
    ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(-len, 0); ctx.lineTo(0, -w); ctx.lineTo(len, 0); ctx.lineTo(0, w); ctx.closePath(); ctx.fill();
    ctx.rotate(Math.PI / 2);
  }
  ctx.restore();
}
const PRISM = [[-1.5, "255,70,90", 1.05, 1.15], [0, "120,255,150", 1, 1], [1.5, "90,120,255", .94, .9]];
const SPECTRUM = ["255,60,60", "255,200,60", "90,255,110", "60,220,255", "90,90,255", "200,80,255"];
function starburst(ctx, x, y, R, a, rot){
  ctx.save(); ctx.translate(x, y);
  const bg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * .5);
  bg.addColorStop(0, "rgba(255,248,236," + (a * .5).toFixed(3) + ")"); bg.addColorStop(.3, "rgba(255,240,225," + (a * .16).toFixed(3) + ")"); bg.addColorStop(1, "rgba(255,240,225,0)");
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(0, 0, R * .5, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(rot);
  const w = Math.max(1.1, R * .011);
  for (let k = 0; k < 8; k++){
    const len = k % 2 ? R * .5 : R;
    ctx.save(); ctx.rotate(k * Math.PI / 4);
    for (const [off, col, lm, wm] of PRISM){                                                    // red, green and blue copies: white in the middle, prism colours at the edges
      const lg = ctx.createLinearGradient(0, 0, len * lm, 0);
      lg.addColorStop(0, "rgba(" + col + "," + (a * .95).toFixed(3) + ")"); lg.addColorStop(.22, "rgba(" + col + "," + (a * .45).toFixed(3) + ")"); lg.addColorStop(1, "rgba(" + col + ",0)");
      ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(0, off - w * wm); ctx.lineTo(len * lm, off * .3); ctx.lineTo(0, off + w * wm); ctx.closePath(); ctx.fill();
    }
    const sg = ctx.createLinearGradient(len * .28, 0, len * .62, 0);                            // a faint spectrum along the ray
    SPECTRUM.forEach((c, i) => sg.addColorStop(i / (SPECTRUM.length - 1), "rgba(" + c + "," + (a * .22).toFixed(3) + ")"));
    ctx.fillStyle = sg; ctx.fillRect(len * .28, -w * 1.7, len * .34, w * 3.4);
    ctx.restore();
  }
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, R * .1);
  core.addColorStop(0, "rgba(255,255,255," + a.toFixed(3) + ")"); core.addColorStop(.5, "rgba(255,252,245," + (a * .55).toFixed(3) + ")"); core.addColorStop(1, "rgba(255,250,240,0)");
  ctx.fillStyle = core; ctx.beginPath(); ctx.arc(0, 0, R * .1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawLights(ctx, spots, look, ph, faces){
  const pts = pickSpots(spots, look, faces), TAU = Math.PI * 2;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  for (const p of pts){
    const f = phaseOf(p);
    if (look === "sparkle"){
      const tw = .18 + .82 * Math.pow(.5 + .5 * Math.sin(TAU * (ph * 2 + f)), 1.6);
      glint(ctx, p.x, p.y, (20 + 58 * p.s) * (.45 + .55 * tw), (p.weak ? .5 : 1) * tw * (.6 + .4 * p.s), tintOf(p.c, .45));
    } else {
      const pu = .5 + .5 * Math.sin(TAU * (ph + f));
      starburst(ctx, p.x, p.y, (90 + 170 * p.s) * (.9 + .1 * pu), (p.weak ? .42 : .92) * (.72 + .28 * pu) * (.6 + .4 * p.s), .18 + .05 * Math.sin(TAU * (ph + f)));
    }
  }
  ctx.restore();
}
function overlay(ctx, st, o){
  const d = o.when || new Date(), look = st.look;
  ctx.save();
  if (look === "vhs"){
    osd(ctx, timeStr(d), 44, H - 132, { s: 5, bleed: 2.5, glow: 5, glowA: .35 });
    osd(ctx, dateStr(d), 44, H - 82, { s: 5, bleed: 2.5, glow: 5, glowA: .35 });
  } else if (look === "nightshot"){
    osd(ctx, "PLAY ▶", 40, 40, { s: 4, glow: 3, glowA: .3 });
    osd(ctx, "SP", W - 40, 40, { s: 4, glow: 3, glowA: .3, align: "right" });
    osd(ctx, timeStr(d), 40, H - 116, { s: 4, glow: 3, glowA: .3 });
    osd(ctx, dateStr(d), 40, H - 76, { s: 4, glow: 3, glowA: .3 });
  } else if (look === "hearteyes" && o.faces && o.faces.length) drawHearts(ctx, o.faces, o.ph || 0);
  else if ((look === "sparkle" || look === "diamonds") && o.spots) drawLights(ctx, o.spots, look, o.ph || 0, o.faces);
  ctx.restore();
  if (o.burn) burnText(ctx, o.burn, look);
  if (o.noMark) return;   // a 21²: the mark goes on the two halves together (sq.js)
  ctx.save(); ctx.textAlign = "right"; ctx.textBaseline = "alphabetic";
  if (look === "poster"){ ctx.font = "500 15px Inter, sans-serif"; ctx.fillStyle = "rgba(80,76,70,.72)"; ctx.fillText("21", 606, 790); }
  else { ctx.font = "600 26px Inter, sans-serif"; ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 6; ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillText("21", W - 30, H - 34); }
  ctx.restore();
}
/* The same finished frame at scale × (a high-res copy for prints). The camcorder text and hearts are drawn at that scale too. */
function renderHi(ctx, srcImg, st, o, scale, dx, dy){
  const w = Math.round(W * scale), h = Math.round(H * scale), G = glHi(w, h);
  ctx.save(); ctx.translate(dx || 0, dy || 0); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  if (G.ok){ G.draw(srcImg, st, o); ctx.drawImage(G.canvas, 0, 0); } else ctx.drawImage(srcImg, 0, 0, w, h);
  ctx.scale(scale, scale); overlay(ctx, st, o); ctx.restore();
}
/* Draw one finished frame into ctx (at an offset, for the sprite sheet). */
function render(ctx, src, st, o, dx, dy){
  dx = dx || 0; dy = dy || 0;
  ctx.save();
  if (dx || dy){ ctx.beginPath(); ctx.rect(dx, dy, W, H); ctx.clip(); ctx.translate(dx, dy); }
  if (GL.ok){ GL.draw(src, st, o); ctx.drawImage(GL.canvas, 0, 0); }
  else ctx.drawImage(src, 0, 0, W, H);
  overlay(ctx, st, o);
  ctx.restore();
}
function drawCover(ctx, src, sw, sh, mirror, zoom, tw, th){
  tw = tw || W; th = th || H;
  const s = Math.max(tw / sw, th / sh) * (zoom || 1), dw = sw * s, dh = sh * s;
  ctx.save(); if (mirror){ ctx.translate(tw, 0); ctx.scale(-1, 1); }
  ctx.drawImage(src, (tw - dw) / 2, (th - dh) / 2, dw, dh); ctx.restore();
}
const fontsReady = document.fonts ? Promise.all(["600 26px Inter", "500 15px Inter", "600 34px Inter", "800 60px Inter"].map(f => document.fonts.load(f))).catch(() => {}) : Promise.resolve();

/* Text burned into the frames: film subtitles, a camcorder date stamp, and title cards */
const DATE_FMTS = [
  { id: "vhs", name: "DEC. 13 2026", f: d => dateStr(d) },
  { id: "us", name: "12/13/2026", f: d => pad(d.getMonth() + 1) + "/" + pad(d.getDate()) + "/" + d.getFullYear() },
  { id: "eu", name: "13.12.2026", f: d => pad(d.getDate()) + "." + pad(d.getMonth() + 1) + "." + d.getFullYear() },
  { id: "iso", name: "2026-12-13", f: d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) },
  { id: "film", name: "'26 12 13", f: d => "'" + String(d.getFullYear()).slice(2) + " " + pad(d.getMonth() + 1) + " " + pad(d.getDate()) }
];
function wrapLines(ctx, text, max, most){
  const words = String(text).trim().split(/\s+/), lines = []; let line = "";
  words.forEach(w => { const t = line ? line + " " + w : w; if (ctx.measureText(t).width <= max || !line) line = t; else { lines.push(line); line = w; } });
  if (line) lines.push(line);
  if (lines.length > most){ lines.length = most; let l = lines[most - 1]; while (l.length > 1 && ctx.measureText(l + "…").width > max) l = l.slice(0, -1); lines[most - 1] = l + "…"; }
  return lines;
}
function burnText(ctx, b, look){
  if (b.date && look !== "vhs" && look !== "nightshot"){
    const fm = DATE_FMTS.find(x => x.id === b.date) || DATE_FMTS[0];
    osd(ctx, fm.f(b.when || new Date()), 44, H - 76, { s: 4, glow: 3, glowA: .3 });
  }
  if (b.sub){
    ctx.save(); ctx.font = "600 34px Inter, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    const lines = wrapLines(ctx, b.sub, 620, 2), lh = 44, y0 = H - 112 - (lines.length - 1) * lh;
    ctx.lineJoin = "round"; ctx.lineWidth = 7; ctx.strokeStyle = "rgba(0,0,0,.82)"; ctx.fillStyle = "#fff";
    ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 8;
    lines.forEach((l, k) => ctx.strokeText(l, W / 2, y0 + k * lh));
    ctx.shadowBlur = 0; lines.forEach((l, k) => ctx.fillText(l, W / 2, y0 + k * lh));
    ctx.restore();
  }
}
/* A title card: a black frame with big white text (drawn in 720 × 900 units; scale the context for a bigger copy) */
function titleCard(ctx, text){
  ctx.save(); ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const t = String(text || "").toUpperCase(); let size = 76, lines;
  for (; size >= 34; size -= 4){ ctx.font = "800 " + size + "px Inter, sans-serif"; lines = wrapLines(ctx, t, 600, 5); if (lines.every(l => ctx.measureText(l).width <= 600) && !lines.some(l => l.endsWith("…"))) break; }
  ctx.font = "800 " + Math.max(size, 34) + "px Inter, sans-serif"; lines = wrapLines(ctx, t, 600, 5);
  const lh = Math.max(size, 34) * 1.12, y0 = H / 2 - (lines.length - 1) * lh / 2;
  lines.forEach((l, k) => ctx.fillText(l, W / 2, y0 + k * lh));
  ctx.restore();
}

/* ===================================================================
   Faces (MediaPipe), for Heart Eyes and for framing the 2.39 : 1 band.
   Loaded only when one of those is picked.
   =================================================================== */
let FL = null, flPromise = null, flTs = 0, flFailed = false, flNote = "";
const needFaces = st => st.look === "hearteyes" || st.look === "sparkle" || st.look === "diamonds" || (st.look === "cinematic" && st.bars);
function loadFaces(){
  if (flPromise) return flPromise;
  flFailed = false; flNote = "";
  if (!loadFaces.quiet){
    // MediaPipe prints its own startup notes ("INFO: Created TensorFlow Lite…") through console.error. They aren't errors.
    // (and its GPU notes, "W1213 … OpenGL error checking is disabled", through console.warn)
    const note = a => typeof a[0] === "string" && /^(INFO: |[IW]\d{4} )/.test(a[0]);
    const ce = console.error.bind(console), cw = console.warn.bind(console); loadFaces.quiet = true;
    console.error = (...a) => { if (note(a)) console.info(...a); else ce(...a); };
    console.warn = (...a) => { if (note(a)) console.info(...a); else cw(...a); };
  }
  const work = (async () => {
    if (typeof WebAssembly !== "object") throw new Error("no WebAssembly");
    const vision = await import(VISION + "/vision_bundle.mjs");
    const files = await vision.FilesetResolver.forVisionTasks(VISION + "/wasm");
    const make = delegate => vision.FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: FACE_MODEL, delegate }, runningMode: "VIDEO", numFaces: 4 });
    // Safari and iPhone browsers run it on the CPU: their GPU path is unreliable. Others try the GPU first.
    let fl; if (SAFARI) fl = await make("CPU"); else { try { fl = await make("GPU"); } catch (_){ fl = await make("CPU"); } }
    const probe = canvas(64, 80); probe.getContext("2d").fillRect(0, 0, 64, 80); fl.detectForVideo(probe, ++flTs);   // make sure it really runs
    return fl;
  })();
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("timed out")), 45000));
  flPromise = Promise.race([work, timeout]).then(fl => { FL = fl; faceHint(); rv.dirty = true; if (rv.frames && needFaces(S)) ensureFaces(rv.frames); return FL; })
    .catch(e => {
      flFailed = true; flPromise = null; console.warn("Face tracking didn't load:", e);
      flNote = INAPP ? "Heart Eyes doesn't work in this app's browser. Open 21 Cam in Safari or Chrome." : "Heart Eyes couldn't load. Check your connection, then pick Heart Eyes again.";
      faceHint(); return null;
    });
  faceHint();
  return flPromise;
}
function findFaces(img){
  if (!FL) return null;
  flTs = Math.max(flTs + 1, performance.now());
  let r; try { r = FL.detectForVideo(img, flTs); } catch (e){ return []; }
  return (r.faceLandmarks || []).map(lm => {
    const mid = (i, j) => [(lm[i].x + lm[j].x) / 2 * W, (lm[i].y + lm[j].y) / 2 * H];
    return lm.length > 473 ? { a: [lm[468].x * W, lm[468].y * H], b: [lm[473].x * W, lm[473].y * H] } : { a: mid(33, 133), b: mid(362, 263) };
  });
}
const faceC = f => [(f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2];
const faceD = f => Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
const lerpFace = (p, q, k) => ({ a: [p.a[0] + (q.a[0] - p.a[0]) * k, p.a[1] + (q.a[1] - p.a[1]) * k], b: [p.b[0] + (q.b[0] - p.b[0]) * k, p.b[1] + (q.b[1] - p.b[1]) * k] });
/* Live: ease each heart toward the newest detection, so they glide instead of jumping */
function followFaces(prev, now, k){
  return (now || []).map(f => {
    const c = faceC(f); let best = null, bd = faceD(f) * .9;
    for (const p of prev || []){ const pc = faceC(p), d = Math.hypot(pc[0] - c[0], pc[1] - c[1]); if (d < bd){ bd = d; best = p; } }
    return best ? lerpFace(best, f, k) : f;
  });
}
/* Shot frames: follow each face through the 21 frames, fill short gaps and smooth, so hearts don't jitter */
function smoothFaces(frames){
  const n = frames.length, tracks = [];
  frames.forEach((f, i) => {
    const used = new Set();
    (f.faces || []).slice().sort((a, b) => faceD(b) - faceD(a)).forEach(fc => {
      const c = faceC(fc); let best = -1, bd = faceD(fc) * .9;
      tracks.forEach((t, k) => { if (used.has(k)) return; for (let j = i - 1; j >= Math.max(0, i - 4); j--){ if (t[j]){ const pc = faceC(t[j]), d = Math.hypot(pc[0] - c[0], pc[1] - c[1]); if (d < bd){ bd = d; best = k; } break; } } });
      if (best < 0){ tracks.push(new Array(n).fill(null)); best = tracks.length - 1; }
      tracks[best][i] = fc; used.add(best);
    });
  });
  frames.forEach(f => { f.hearts = []; });
  const WT = [1, 2, 3, 2, 1];
  for (const t of tracks){
    const filled = t.map((p, i) => {
      if (p) return p;
      let a = -1, b = -1;
      for (let j = i - 1; j >= Math.max(0, i - 3); j--) if (t[j]){ a = j; break; }
      for (let j = i + 1; j <= Math.min(n - 1, i + 3); j++) if (t[j]){ b = j; break; }
      return a >= 0 && b >= 0 ? lerpFace(t[a], t[b], (i - a) / (b - a)) : null;
    });
    filled.forEach((p, i) => {
      if (!p) return;
      const acc = { a: [0, 0], b: [0, 0] }; let sw = 0;
      for (let d = -2; d <= 2; d++){ const q = filled[i + d]; if (!q) continue; const w = WT[d + 2]; acc.a[0] += q.a[0] * w; acc.a[1] += q.a[1] * w; acc.b[0] += q.b[0] * w; acc.b[1] += q.b[1] * w; sw += w; }
      frames[i].hearts.push({ a: [acc.a[0] / sw, acc.a[1] / sw], b: [acc.b[0] / sw, acc.b[1] / sw] });
    });
  }
}
/* Where to put the 2.39 : 1 band: centred on the face (a bit below the eyes), steady across the loop */
function bandFrom(faces){
  const f = (faces || []).slice().sort((a, b) => faceD(b) - faceD(a))[0]; if (!f) return null;
  return (faceC(f)[1] + faceD(f) * .45) / H;
}
function clampBand(y){ if (y == null) return .5; const hb = W / 2.39 / H / 2; return Math.min(1 - hb, Math.max(hb, y)); }
