// The fountain's water: a moving surface that bends the view of the basin floor (High) and reflects the room more at
// low angles, six glossy jets from brushed-brass spouts on the pedestal, rings and spray where they land, and droplets.
// Everything moves on the graphics card from the clock alone. Medium and Low draw the surface see-through instead of refracting.
import * as THREE from "three";
import { patch } from "./mats.js";

const G = 9.81;

export function createWater(scene, F, tier, U){
  const group = new THREE.Group(); scene.add(group);
  const off = F.hex_offset_deg * Math.PI / 180, W = F.water;
  const jets = [];
  // pedestal faces slope in: apothem 0.70 at the water, 0.287 at the top (0.987)
  const pedAp = y => 0.70 + (0.287 - 0.70) * (y - 0.28) / (0.987 - 0.28);
  for (let k = 0; k < 6; k++){
    const a = off + k * Math.PI / 3, dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const y0 = 0.6, r0 = pedAp(y0) + 0.05, r1 = 1.24, T = 0.5;
    const p0 = dir.clone().multiplyScalar(r0).setY(y0);
    const v = dir.clone().multiplyScalar((r1 - r0) / T).setY((W - y0 + 0.5 * G * T * T) / T);
    jets.push({ p0, v, T, land: dir.clone().multiplyScalar(r1).setY(W) });
  }
  // spouts: a round flange screwed flat to the sloping stone, and a turned nozzle with a lip, pointing along the jet
  const hi = tier === "high";
  const brass = hi ? new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.80, 0.62, 0.34), metalness: 1, roughness: 0.3, anisotropy: 0.7 })
                   : new THREE.MeshStandardMaterial({ color: new THREE.Color(0.80, 0.62, 0.34), metalness: tier === "low" ? 0.35 : 1, roughness: 0.3 });
  U.envMats.push(brass);
  const V2 = (x, y) => new THREE.Vector2(x, y);
  const flangeGeo = new THREE.LatheGeometry([V2(0, 0), V2(0.030, 0), V2(0.031, 0.002), V2(0.029, 0.0055), V2(0.016, 0.0075), V2(0, 0.0075)], 20);
  const nozzleGeo = new THREE.LatheGeometry([V2(0.0001, 0), V2(0.013, 0), V2(0.0115, 0.035), V2(0.0105, 0.05), V2(0.0135, 0.053), V2(0.0135, 0.058), V2(0.0115, 0.06), V2(0.0065, 0.06), V2(0.0065, 0.045)], 18);
  const slope = Math.atan2(0.70 - 0.287, 0.987 - 0.28);
  for (const j of jets){
    const d = new THREE.Vector3(j.v.x, 0, j.v.z).normalize(), y0 = j.p0.y;
    const face = d.clone().multiplyScalar(pedAp(y0)).setY(y0);
    const nrm = d.clone().multiplyScalar(Math.cos(slope)).setY(Math.sin(slope)).normalize();
    const fl = new THREE.Mesh(flangeGeo, brass); fl.position.copy(face).addScaledVector(nrm, -0.002); fl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm); group.add(fl);
    const nz = new THREE.Mesh(nozzleGeo, brass), vd = j.v.clone().normalize();
    nz.position.copy(face).addScaledVector(nrm, 0.004); nz.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vd); group.add(nz);
    j.p0 = nz.position.clone().addScaledVector(vd, 0.06);       // the water leaves the nozzle's mouth
    j.v.copy(new THREE.Vector3().subVectors(j.land, j.p0).addScaledVector(new THREE.Vector3(0, 0.5 * G * j.T * j.T, 0), 1).divideScalar(j.T));
  }
  // the surface
  const R = F.inner / Math.cos(Math.PI / 6) - 0.004;
  const geo = new THREE.CircleGeometry(R, 6); geo.rotateX(-Math.PI / 2); geo.rotateY(-off + Math.PI / 6 - Math.PI / 6);
  const full = tier !== "low";
  // High: real refraction (the basin floor seen through the moving surface, tinted with depth); otherwise see-through
  const wmat = hi ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transmission: 1, thickness: 0.2, ior: 1.333,
                      attenuationColor: new THREE.Color(0.30, 0.58, 0.56), attenuationDistance: 0.12, specularIntensity: 1.0 })
                  : new THREE.MeshStandardMaterial({ color: new THREE.Color(0.02, 0.07, 0.075), roughness: 0.035, metalness: 0, transparent: true, depthWrite: false });
  const landing = jets.map(j => new THREE.Vector2(j.land.x, j.land.z));
  wmat.userData.key = "water" + (full ? 1 : 0) + (hi ? "t" : "");
  patch(wmat, sh => {
    sh.uniforms.uTime = U.time; sh.uniforms.uLand = { value: landing }; sh.uniforms.uAmb = { value: new THREE.Color(0.9, 0.92, 0.95) };
    sh.vertexShader = "varying vec3 vWPos2;\n" + sh.vertexShader.replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n vWPos2 = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = `varying vec3 vWPos2; uniform float uTime; uniform vec2 uLand[6]; uniform vec3 uAmb;
vec2 waveGrad(vec2 p, float t){
  vec2 g = vec2(0.0);
  // small wind ripples from the jets' stir
  g += vec2(0.9, 0.4) * cos(dot(p, vec2(9.0, 4.0)) + t * 2.1) * 0.010;
  g += vec2(-0.5, 0.8) * cos(dot(p, vec2(-6.0, 11.0)) + t * 2.7) * 0.008;
  ${full ? `g += vec2(0.3, -0.9) * cos(dot(p, vec2(3.5, -13.0)) + t * 3.3) * 0.006;
  g += vec2(-0.8, -0.3) * cos(dot(p, vec2(-17.0, -6.0)) + t * 3.9) * 0.004;` : ""}
  // rings spreading from where each jet lands
  for (int i = 0; i < 6; i++){
    vec2 d = p - uLand[i]; float r = length(d) + 1e-4;
    float ph = r * 38.0 - t * 9.0;
    float a = exp(-r * 4.5) * 0.045;
    g += d / r * cos(ph) * a;
  }
  return g;
}
float foam(vec2 p){
  float f = 0.0;
  for (int i = 0; i < 6; i++){ float r = length(p - uLand[i]); f += smoothstep(0.09, 0.02, r) * (0.55 + 0.45 * sin(r * 90.0 - uTime * 14.0 + float(i))); }
  return clamp(f, 0.0, 1.0);
}
` + sh.fragmentShader
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
  vec2 wg = waveGrad(vWPos2.xz, uTime);
  vec3 nW = normalize(vec3(-wg.x, 1.0, -wg.y));
  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`)
      .replace("#include <lights_fragment_maps>", hi ? "#include <lights_fragment_maps>" : `#include <lights_fragment_maps>
  irradiance += uAmb * 2.0;`)
      .replace("#include <opaque_fragment>", `
  float cv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  float fres = 0.02 + 0.98 * pow(1.0 - cv, 5.0);              // Schlick, water
  float fo = foam(vWPos2.xz);
  outgoingLight = mix(outgoingLight, vec3(0.85), fo * 0.5);
  ${hi ? "" : "diffuseColor.a = clamp(0.34 + 0.6 * fres + fo * 0.4, 0.0, 0.94);"}
#include <opaque_fragment>`);
  });
  const surf = new THREE.Mesh(geo, wmat); surf.position.y = W; surf.renderOrder = 2; group.add(surf); U.envMats.push(wmat);
  // the streams: thin tubes along each arc, with water running down them
  const streamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: U.time },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uTime;
      void main(){
        // a smooth glassy rope of water: clear in the middle, bright at the edges, a highlight from the skylight above
        float flow = 0.9 + 0.1 * sin(vUv.x * 30.0 - uTime * 18.0) * sin(vUv.y * 6.283);
        float rim = pow(1.0 - abs(dot(vN, vV)), 2.0);
        float spec = pow(max(dot(reflect(-vV, vN), vec3(0.0, 1.0, 0.0)), 0.0), 24.0);
        float a = (0.26 + 0.65 * rim + 0.6 * spec) * flow * smoothstep(0.0, 0.06, vUv.x) * (1.0 - 0.5 * smoothstep(0.88, 1.0, vUv.x));
        gl_FragColor = vec4(vec3(1.1, 1.18, 1.22) * (0.75 + 0.5 * rim) + vec3(2.0) * spec, a);
        #include <colorspace_fragment>
      }`,
  });
  for (const j of jets){
    const pts = []; for (let i = 0; i <= 16; i++){ const t = j.T * i / 16; pts.push(j.p0.clone().addScaledVector(j.v, t).add(new THREE.Vector3(0, -0.5 * G * t * t, 0))); }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.0095, 8, false), streamMat);
    tube.renderOrder = 3; group.add(tube);
  }
  // droplets along the arcs and splashing up where they land
  const N = { high: 900, medium: 420, low: 120 }[tier] || 300;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++){ seed[i * 4] = i % 6; seed[i * 4 + 1] = Math.random(); seed[i * 4 + 2] = Math.random(); seed[i * 4 + 3] = Math.random(); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); pg.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
  pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 2.0);
  const P0 = jets.map(j => j.p0), V0 = jets.map(j => j.v);
  const dropMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: U.time, uP0: { value: P0 }, uV0: { value: V0 }, uT: { value: jets[0].T }, uWater: { value: W }, uPx: { value: 1 } },
    vertexShader: `attribute vec4 aSeed; uniform float uTime, uT, uWater, uPx; uniform vec3 uP0[6]; uniform vec3 uV0[6]; varying float vA;
      void main(){
        int j = int(aSeed.x + 0.5); vec3 p0 = uP0[j], v = uV0[j];
        float splash = step(0.7, aSeed.y);              // three in ten splash up from the landing
        float life = mix(uT, 0.35, splash);
        float t = fract(uTime / life + aSeed.z) * life;
        vec3 p;
        if (splash > 0.5){
          vec3 land = p0 + v * uT + vec3(0.0, -0.5 * 9.81 * uT * uT, 0.0);
          float ang = aSeed.w * 6.2831, sp = 0.25 + 0.5 * aSeed.z;
          vec3 vs = vec3(cos(ang) * sp, 0.9 + aSeed.w * 0.8, sin(ang) * sp);
          p = land + vs * t + vec3(0.0, -0.5 * 9.81 * t * t, 0.0);
          p.y = max(p.y, uWater);
          vA = (1.0 - t / life) * 0.55;
        } else {
          vec3 jit = (vec3(aSeed.w, fract(aSeed.w * 7.3), fract(aSeed.w * 13.1)) - 0.5) * 0.02 * (t / uT);
          p = p0 + v * t + vec3(0.0, -0.5 * 9.81 * t * t, 0.0) + jit;
          vA = 0.35;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uPx * (splash > 0.5 ? 0.011 : 0.008) / -mv.z, 1.0, 24.0);
      }`,
    fragmentShader: `varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c, c); if (d > 0.25) discard; gl_FragColor = vec4(vec3(0.9, 0.95, 1.0), vA * 0.6 * (1.0 - d * 4.0)); }`,
  });
  const drops = new THREE.Points(pg, dropMat); drops.renderOrder = 4; group.add(drops);
  return {
    group, surf, jets,
    setPixelRatio(focal){ dropMat.uniforms.uPx.value = focal; },
  };
}
