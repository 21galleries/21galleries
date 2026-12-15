// Materials: the Blender export names each surface; here each name gets its real textures,
// its baked light, and reflections of the room.
import * as THREE from "three";

// Shader patches are chained, so one material can have several.
export function patch(m, fn){
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r); fn(sh, r); };
  m.customProgramCacheKey = () => (m.userData.key || "") ;
  return m;
}
function addKey(m, k){ m.userData.key = (m.userData.key || "") + k; }

// world position for the fragment shader
function worldPos(m){
  if (m.userData.wpos) return; m.userData.wpos = true; addKey(m, "w");
  patch(m, sh => {
    sh.vertexShader = "varying vec3 vWPos;\n" + sh.vertexShader.replace("#include <worldpos_vertex>",
      "#include <worldpos_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = "varying vec3 vWPos;\n" + sh.fragmentShader;
  });
  return m;
}

// Reflections from a cube map taken in the room, corrected for the room's box shape.
// Surfaces lit by a lightmap take only the reflections from it, not its diffuse light (the lightmap has that).
export function boxProject(m, box){
  worldPos(m); addKey(m, "b");
  patch(m, sh => {
    sh.uniforms.uBoxMin = { value: box.min }; sh.uniforms.uBoxMax = { value: box.max }; sh.uniforms.uBoxPos = { value: box.pos };
    const env = THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
      "reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );",
      "reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );\n reflectVec = boxCorrect( reflectVec );");
    sh.fragmentShader = sh.fragmentShader.replace("#include <envmap_physical_pars_fragment>", `
uniform vec3 uBoxMin; uniform vec3 uBoxMax; uniform vec3 uBoxPos;
vec3 boxCorrect(vec3 v){
  vec3 d = normalize(v);
  vec3 a = (uBoxMax - vWPos) / d, b = (uBoxMin - vWPos) / d;
  vec3 f = max(a, b); float t = min(min(f.x, f.y), f.z);
  return vWPos + d * t - uBoxPos;
}
` + env);
    if (m.lightMap) sh.fragmentShader = sh.fragmentShader.replace("#include <lights_fragment_maps>",
      THREE.ShaderChunk.lights_fragment_maps.replace("iblIrradiance += getIBLIrradiance( geometryNormal );", ""));
  });
  return m;
}

// The art, frames and wall labels are hung by the site, so they are not in the baked light:
// they get their own spotlight (the same one Blender used on the wall behind them) and the room's bounce.
export function spotLit(m, U){
  worldPos(m); addKey(m, "s");
  patch(m, sh => {
    Object.assign(sh.uniforms, { uSpotPos: U.pos, uSpotDir: U.dir, uSpotCone: U.cone, uSpotI: U.i, uAmb: U.amb, uDim: U.dim });
    sh.fragmentShader = "uniform vec3 uSpotPos, uSpotDir, uSpotI, uAmb; uniform vec2 uSpotCone; uniform float uDim;\n" +
      sh.fragmentShader.replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
  {
    vec3 L = uSpotPos - vWPos; float d2 = dot(L, L); L *= inversesqrt(d2);
    float cone = smoothstep(uSpotCone.x, uSpotCone.y, dot(-L, uSpotDir));
    vec3 Lv = normalize((viewMatrix * vec4(L, 0.0)).xyz);
    irradiance += (uAmb + uSpotI * cone * max(dot(normal, Lv), 0.0) / d2) * uDim;
  }`);
  });
  return m;
}

// The theater's own light: the house lights are the lightmap, the steps and the screen are a second map
export function theaterMix(m, aux, U){
  addKey(m, "t");
  patch(m, sh => {
    sh.uniforms.uAux = { value: aux }; sh.uniforms.uStepCol = U.step; sh.uniforms.uScreenCol = U.screen;
    sh.fragmentShader = "uniform sampler2D uAux; uniform vec3 uStepCol, uScreenCol;\n" +
      sh.fragmentShader.replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
  #ifdef USE_LIGHTMAP
    vec3 ax = texture2D(uAux, vLightMapUv).rgb;
    irradiance += ax.r * uStepCol + ax.g * uScreenCol;
  #endif`);
  });
  return m;
}

// Light rippling on the basin floor under the water
export function caustics(m, U, waterY){
  worldPos(m); addKey(m, "c");
  patch(m, sh => {
    sh.uniforms.uTime = U.time; sh.uniforms.uCaus = U.caus;
    sh.fragmentShader = "uniform float uTime, uCaus;\n" + sh.fragmentShader.replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
  if (vWPos.y < ${waterY.toFixed(3)} && uCaus > 0.0){
    vec2 p = vWPos.xz * 5.0; float t = uTime * 0.6; vec2 i = p; float c = 1.0;
    for (int n = 0; n < 4; n++){
      float tt = t * (1.0 - 3.5 / float(n + 1));
      i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005)));
    }
    c = clamp(c / 4.0, 0.0, 1.17); c = pow(1.17 - pow(c, 1.4), 8.0); c = min(c, 2.5);   // the formula spikes where sin() nears 0: keep it finite
    irradiance *= 0.82 + 0.5 * c * uCaus;
  }`);
  });
  return m;
}

export class Materials {
  constructor(tex, lms, opts){
    this.tex = tex; this.lms = lms; this.opts = opts; this.cache = new Map();
    this.U = {
      time: { value: 0 }, caus: { value: 1 },
      step: { value: new THREE.Color(0, 0, 0) }, screen: { value: new THREE.Color(0, 0, 0) },
    };
    this.theaterMats = []; this.theaterGlow = []; this.envMats = [];
  }
  t(name){ return this.tex[name] || null; }
  make(name, group){
    name = name.replace(/\.\d+$/, "");
    const key = name + "|" + group; if (this.cache.has(key)) return this.cache.get(key);
    const T = (n, rep) => { const x = this.t(n); if (x && rep){ x.wrapS = x.wrapT = THREE.RepeatWrapping; } return x; };
    const std = o => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.8, metalness: 0 }, o));
    const glow = (c, i) => std({ color: 0x000000, emissive: new THREE.Color(...c), emissiveIntensity: i, roughness: 0.6 });
    let m;
    switch (name){
      case "OakFloor": {    // wide oak planks: one 3.4 m tile of them, on a floor whose UVs run 1.7 m to the unit
        const rep = x => { if (x) x.repeat.set(0.5, 0.5); return x; };
        m = std({ map: rep(T("floor_col", 1)), normalMap: rep(T("floor_nor", 1)), roughnessMap: rep(T("floor_rough", 1)), roughness: 0.95, normalScale: new THREE.Vector2(0.6, 0.6), color: new THREE.Color(0.84, 0.82, 0.79) }); this.envMats.push(m); break;
      }
      case "Plaster": m = std({ color: new THREE.Color(0.86, 0.855, 0.835), normalMap: T("wall_nor", 1), normalScale: new THREE.Vector2(0.18, 0.18), roughnessMap: T("wall_rough", 1), roughness: 1 }); break;
      case "Ceiling": m = std({ color: new THREE.Color(0.86, 0.86, 0.85), roughness: 0.95 }); break;
      case "ShadowGap": m = std({ color: 0x050505, roughness: 0.8 }); break;
      case "BlackMetal": m = std({ color: 0x0b0b0b, metalness: 0.55, roughness: 0.42 }); this.envMats.push(m); break;
      case "BrushedMetal": m = std({ color: 0x9a9a9a, metalness: 1, roughness: 0.32 }); this.envMats.push(m); break;
      case "Brass": m = std({ color: 0xc8a064, metalness: 1, roughness: 0.32 }); this.envMats.push(m); break;
      case "Oak": m = std({ map: T("oak_col", 1), normalMap: T("oak_nor", 1), normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.55 }); this.envMats.push(m); break;
      case "BenchOak": m = std({ map: T("oak_col", 1), normalMap: T("oak_nor", 1), normalScale: new THREE.Vector2(0.35, 0.35), color: new THREE.Color(0.95, 0.9, 0.84), roughness: 0.48 }); this.envMats.push(m); break;    // oiled oak
      case "Baseboard": m = std({ color: new THREE.Color(0.80, 0.80, 0.78), roughness: 0.42 }); this.envMats.push(m); break;
      case "Bronze": m = std({ color: new THREE.Color(0.40, 0.26, 0.15), metalness: this.opts.env ? 1 : 0.35, roughness: 0.38 }); this.envMats.push(m); break;
      case "Stitch": m = std({ color: new THREE.Color(0.55, 0.45, 0.32), roughness: 0.7 }); break;
      case "Leather": m = std({ map: T("leather_col", 1), normalMap: T("leather_nor", 1), color: new THREE.Color(0.38, 0.36, 0.35), roughness: 0.5 }); this.envMats.push(m); break;
      case "Recliner": m = std({ map: T("leather_col", 1), normalMap: T("leather_nor", 1), normalScale: new THREE.Vector2(0.7, 0.7), color: new THREE.Color(0.26, 0.24, 0.23), roughness: 0.36 }); this.envMats.push(m); break;
      case "Glass": m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, roughness: 0.03, metalness: 0, depthWrite: false }); this.envMats.push(m); break;
      case "Paving": m = std({ color: 0x77736c, roughness: 0.85 }); break;
      case "Emit_Sky": m = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.75, 2.9) }); break;
      case "Skylight": m = glow([0.93, 0.96, 1.0], 3.2); break;
      case "Emit_Exit": m = glow([0.12, 1.0, 0.35], 2.0); break;
      case "SignTheater": m = glow([1.0, 0.86, 0.72], 2.4); break;
      case "Lightbox": case "Marquee": m = glow([1, 0.97, 0.92], 1.4); break;
      case "Carpet": m = std({ map: T("wool_col", 1), normalMap: T("wool_nor", 1), color: new THREE.Color(0.28, 0.28, 0.32), roughness: 1 }); break;
      case "WallPanel": m = std({ map: T("oak_col", 1), normalMap: T("oak_nor", 1), normalScale: new THREE.Vector2(0.3, 0.3), color: new THREE.Color(0.5, 0.44, 0.4), roughness: 0.5 }); this.envMats.push(m); break;
      case "FoyerCeiling": m = std({ color: 0x0f0f0f, roughness: 0.9 }); break;
      case "Emit_Downlight": m = glow([1.0, 0.86, 0.72], 3.0); break;
      case "Acoustic": m = std({ map: T("wool_col", 1), normalMap: T("wool_nor", 1), color: new THREE.Color(0.22, 0.22, 0.24), roughness: 1 }); break;
      case "TheaterCeiling": m = std({ color: 0x050505, roughness: 0.95 }); break;
      case "Masking": m = std({ color: 0x010101, roughness: 1 }); break;
      case "SeatBase": m = std({ color: 0x080808, roughness: 0.5 }); break;
      case "Emit_Sconce": case "Emit_Step": m = glow([1.0, 0.62, 0.3], 3.0); break;
      case "Emit_Projector": m = glow([0.8, 0.85, 1.0], 0.7); break;
      case "CollBoard": m = std({ color: 0xf4f3ef, roughness: 0.92 }); break;
      case "BasinTile": m = std({ color: new THREE.Color(0.55, 0.57, 0.56), roughness: 0.55 }); break;
      case "FountainStone": m = std({ map: T("fountain_col"), normalMap: T("fountain_nor"), roughnessMap: T("fountain_rough"), roughness: 1, color: new THREE.Color(0.8, 0.79, 0.77) }); this.envMats.push(m); break;
      case "Ducks": m = std({ map: T("ducks_col"), normalMap: T("ducks_nor"), roughnessMap: T("ducks_rough"), roughness: 1, color: new THREE.Color(0.78, 0.78, 0.78) }); this.envMats.push(m); break;
      case "Screen": m = std({ color: 0xd6d6d4, roughness: 0.95 }); break;    // a matte white screen, lit by the room (and dark when the room is)
      default: m = std({ color: 0x888888 });
    }
    m.name = name;
    const lm = this.lms[group];
    if (lm && !(m instanceof THREE.MeshBasicMaterial)){
      m.lightMap = lm.tex; m.lightMapIntensity = lm.intensity; m.userData.lmBase = lm.intensity;
      if (group === "theater"){ theaterMix(m, this.lms.theater_aux.tex, this.U); this.theaterMats.push(m); }
    }
    if (group === "theater" && /^Emit_(Sconce|Downlight)/.test(name)) this.theaterGlow.push({ m, base: m.emissiveIntensity });
    if (group === "theater" && name === "Emit_Step") this.theaterStep = { m, base: m.emissiveIntensity };
    if (name === "BasinTile" || name === "FountainStone") caustics(m, this.U, 0.28);
    if (m.normalMap){ m.normalMap.channel = 0; }
    if (m.emissiveIntensity !== undefined) m.userData.emBase = m.emissiveIntensity;
    this.cache.set(key, m);
    return m;
  }
}
