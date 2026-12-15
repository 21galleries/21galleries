// Your own legs, seen when you look down: a rigged lower body (src/models/build_legs.py) moved here by hand, not by clips.
// Each foot stays planted on the floor until the hips have moved or turned far enough from it, then takes a step to where
// the hips will be; so the stride follows the real speed (keys, the stick's partial push, walking to a picture), turning on
// the spot makes small steps, and stopping settles the feet side by side. Two-bone IK puts the knee between hip and ankle.
// Sitting (a bench with the scrapbook, a theater recliner) blends into a seated pose with the feet on the floor.
import * as THREE from "three";

const UP = new THREE.Vector3(0, 1, 0);
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const ease = u => u * u * (3 - 2 * u);

export function createLegs(W, glb, tex, Q){
  const root = new THREE.Group(); root.name = "you"; root.visible = false;
  const model = glb.scene; root.add(model);
  const B = {}; let skin = null;
  model.traverse(o => { if (o.isBone) B[o.name] = o; if (o.isMesh){ o.frustumCulled = false; o.userData.noPick = true; if (o.isSkinnedMesh) skin = o; } });
  if (tex.legs_col) tex.legs_col.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex.legs_col, normalMap: tex.legs_nor, roughnessMap: tex.legs_rough, roughness: 1, metalness: 0, name: "Legs" });
  // light: the room's own reflections (the same light the room shows) where there are any, otherwise a soft light from above
  const LU = { sky: { value: new THREE.Color(0, 0, 0) }, ground: { value: new THREE.Color(0, 0, 0) }, add: { value: new THREE.Color(0, 0, 0) } };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uSky = LU.sky; sh.uniforms.uGround = LU.ground; sh.uniforms.uAdd = LU.add;
    sh.fragmentShader = "uniform vec3 uSky, uGround, uAdd;\n" + sh.fragmentShader.replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
  { vec3 wn = inverseTransformDirection(normal, viewMatrix); irradiance += mix(uGround, uSky, 0.5 + 0.5 * wn.y) + uAdd; }`);
  };
  mat.userData.key = "legs"; mat.customProgramCacheKey = () => mat.userData.key;
  if (skin) skin.material = mat;

  /* ---------- the rest pose, measured once ---------- */
  root.updateMatrixWorld(true);
  const restQ = {}, restP = {}, off = {};
  for (const n in B){ restQ[n] = B[n].getWorldQuaternion(new THREE.Quaternion()); restP[n] = B[n].getWorldPosition(new THREE.Vector3()); }
  const m4 = new THREE.Matrix4(), vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3();
  function frame(d, p, out){
    vy.copy(d).normalize(); vz.copy(p).addScaledVector(vy, -p.dot(vy)).normalize(); vx.crossVectors(vy, vz);
    return out.setFromRotationMatrix(m4.makeBasis(vx, vy, vz));
  }
  const FWD = new THREE.Vector3(0, 0, 1);       // the model faces +z
  const tip = s => { const b = B["ball_" + s]; const t = new THREE.Vector3(0, 1, 0).applyQuaternion(restQ["ball_" + s]); return restP["ball_" + s].clone().addScaledVector(t, 0.067); };
  for (const s of ["l", "r"]){
    const chain = [["thigh_" + s, restP["calf_" + s], FWD], ["calf_" + s, restP["foot_" + s], FWD], ["foot_" + s, restP["ball_" + s], UP], ["ball_" + s, tip(s), UP]];
    for (const [n, end, pole] of chain){
      const q = frame(end.clone().sub(restP[n]), pole, new THREE.Quaternion());
      off[n] = q.invert().multiply(restQ[n]);
    }
  }
  const L1 = restP.calf_l.distanceTo(restP.thigh_l), L2 = restP.foot_l.distanceTo(restP.calf_l);
  const ANK_H = restP.foot_l.y, BALL_F = restP.ball_l.z - restP.foot_l.z, BALL_H = restP.ball_l.y, HIP_Y = restP.thigh_l.y, HIP_W = restP.thigh_l.x;
  const PELVIS_UP = restP.pelvis.y - HIP_Y;
  const STANCE_W = 0.105, TOE_OUT = 0.09, BACK = 0.13;    // feet apart, toes turned out, and how far the body is behind your eyes

  /* ---------- posing helpers ---------- */
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), va = new THREE.Vector3();
  function setWorldQuat(bone, q){
    bone.parent.getWorldQuaternion(qa); bone.quaternion.copy(qa.invert().multiply(q)); bone.updateMatrixWorld(true);
  }
  function aim(n, dir, pole){ setWorldQuat(B[n], frame(dir, pole, qb).multiply(off[n])); }

  /* ---------- the feet ---------- */
  const feet = ["l", "r"].map((s, i) => ({ s, side: i === 0 ? 1 : -1, x: 0, z: 0, yaw: 0, sw: null, heel: 0, lift: 0, pitch: 0, landed: 0 }));
  const shadowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "#fff"); g.addColorStop(0.45, "#999"); g.addColorStop(1, "#000"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; })();
  const shade = (w, d, o) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: shadowTex, transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.userData.noPick = true; m.renderOrder = 2; return m; };
  for (const f of feet){ f.shadow = shade(0.17, 0.36, 0.5); W.scene.add(f.shadow); f.shadow.visible = false; }
  const bodyShadow = shade(0.75, 0.6, 0.2); W.scene.add(bodyShadow); bodyShadow.visible = false;

  let ready = false, vel = new THREE.Vector2(), last = null, still = 0, sitW = 0, hipY = HIP_Y - 0.02, hidden = 99, t = 0;
  const fwdOf = yaw => [Math.sin(yaw), -Math.cos(yaw)];            // where yaw faces, on the floor
  function home(f, ax, az, yaw){
    // your left, facing yaw, is (-cos yaw, -sin yaw)
    return { x: ax - Math.cos(yaw) * f.side * STANCE_W, z: az - Math.sin(yaw) * f.side * STANCE_W, yaw: yaw - f.side * TOE_OUT };
  }
  function resetFeet(ax, az, yaw){ for (const f of feet){ const h = home(f, ax, az, yaw); f.x = h.x; f.z = h.z; f.yaw = h.yaw; f.sw = null; f.heel = f.lift = f.pitch = 0; } }

  // where each joint of a foot goes: on the floor at (x, z) facing yaw, lifted by `lift`, heel up (pitch > 0) or toes up (< 0)
  function footPose(x, y, z, yaw, lift, pitch){
    const [fx, fz] = fwdOf(yaw);
    const fwd = new THREE.Vector3(fx, 0, fz);
    const pivotF = pitch >= 0 ? BALL_F : -0.06;
    // ankle and ball in the foot's (forward, up) plane, turned about the pivot
    const turn = (f, h) => { const df = f - pivotF, c = Math.cos(pitch), s = Math.sin(pitch); return [pivotF + df * c + h * s, -df * s + h * c]; };
    const an = turn(0, ANK_H), bl = pitch >= 0 ? [BALL_F, BALL_H] : turn(BALL_F, BALL_H), tp = pitch >= 0 ? [BALL_F + 0.067, BALL_H + 0.002] : turn(BALL_F + 0.067, BALL_H + 0.002);
    const at = (p) => new THREE.Vector3(x, y + lift, z).addScaledVector(fwd, p[0]).addScaledVector(UP, p[1]);
    return { ankle: at(an), ball: at(bl), tip: at(tp), fwd };
  }

  const tmpH = new THREE.Vector3(), tmpK = new THREE.Vector3(), tmpD = new THREE.Vector3(), tmpN = new THREE.Vector3(), tmpA = new THREE.Vector3();
  function legIK(s, H, A, pole){
    tmpD.copy(A).sub(H); let d = tmpD.length(); const dmax = (L1 + L2) * 0.999; tmpA.copy(A); if (d > dmax){ tmpD.multiplyScalar(dmax / d); tmpA.copy(H).add(tmpD); d = dmax; }
    d = Math.max(d, Math.abs(L1 - L2) + 0.02); tmpD.normalize();
    const ca = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))), sa = Math.sqrt(1 - ca * ca);
    tmpN.copy(pole).addScaledVector(tmpD, -pole.dot(tmpD)).normalize();
    tmpK.copy(H).addScaledVector(tmpD, ca * L1).addScaledVector(tmpN, sa * L1);
    aim("thigh_" + s, va.copy(tmpK).sub(H), tmpN);
    aim("calf_" + s, va.copy(tmpA).sub(tmpK), tmpN);
  }

  /* ---------- every frame ---------- */
  // st: { x, z, yaw, pitch, show, seat: null | { x, y, z, yaw, kind } , sitGoal }
  function update(dt, st){
    t += dt;
    const sitTo = st.seat ? st.sitGoal : 0;
    sitW += Math.sign(sitTo - sitW) * Math.min(Math.abs(sitTo - sitW), dt / 0.7);
    if (sitW > 0 && !st.seat) sitW = 0;
    const show = st.show && (sitW > 0.02 ? true : st.pitch < -0.3);
    root.visible = show; for (const f of feet) f.shadow.visible = show; bodyShadow.visible = show && sitW < 0.5;
    // the body: a little behind your eyes, facing where you face
    const [cfx, cfz] = fwdOf(st.yaw);
    const ax = st.x - cfx * BACK, az = st.z - cfz * BACK;
    if (last){ const k = Math.min(1, dt * 10), dx = (ax - last.x) / Math.max(dt, 1e-3), dz = (az - last.z) / Math.max(dt, 1e-3); if (Math.hypot(ax - last.x, az - last.z) > 0.6) { vel.set(0, 0); hidden = 99; } else vel.set(vel.x + (dx - vel.x) * k, vel.y + (dz - vel.y) * k); }
    last = { x: ax, z: az };
    if (!show){ hidden += dt; return; }
    if (!ready || hidden > 0.4){ resetFeet(ax, az, st.yaw); ready = true; }
    hidden = 0;
    const floor = (x, z) => W.nav.floorY(x, z);
    const sp = vel.length();
    still = sp < 0.08 ? still + dt : 0;

    /* stepping (standing) */
    const f2 = 0.95 + 0.55 * Math.min(sp, 3), Tc = 1 / f2;
    const swingDur = sp > 0.2 ? 0.42 * Tc : 0.3;
    const lead = sp > 0.2 ? 0.3 * Tc : 0;
    for (const f of feet){
      const h = home(f, ax, az, st.yaw);
      if (f.sw){
        f.sw.t += dt; const u = Math.min(1, f.sw.t / f.sw.dur), rem = Math.max(0, f.sw.dur - f.sw.t);
        const tx = h.x + vel.x * (rem + lead), tz = h.z + vel.y * (rem + lead), e = ease(u);
        f.x = f.sw.x + (tx - f.sw.x) * e; f.z = f.sw.z + (tz - f.sw.z) * e; f.yaw = f.sw.yaw + angDiff(h.yaw, f.sw.yaw) * e;
        const len = Math.hypot(tx - f.sw.x, tz - f.sw.z);
        f.lift = Math.min(0.085, 0.02 + len * 0.22) * Math.sin(Math.PI * u);
        f.pitch = Math.min(1, len / 0.35) * 0.42 * Math.sin(Math.PI * u) * Math.cos(Math.PI * u) * 2 + (1 - u) * f.sw.heel0 * (1 - e);
        if (u >= 1){ f.sw = null; f.lift = 0; f.pitch = 0; f.landed = t; }
      }
    }
    if (sitW < 0.98 && !feet[0].sw && !feet[1].sw){
      let best = null, bestK = 1;
      for (const f of feet){
        if (t - Math.max(feet[0].landed, feet[1].landed) < (sp > 0.2 ? 0.06 * Tc : 0.08)) break;
        const h = home(f, ax, az, st.yaw), dx = f.x - (h.x + vel.x * lead), dz = f.z - (h.z + vel.y * lead), err = Math.hypot(dx, dz);
        const lim = sp > 0.2 ? Math.max(0.1, sp * 0.6 * Tc * 0.95) : (still > 0.25 ? 0.035 : 0.13);
        const yawErr = Math.abs(angDiff(f.yaw, h.yaw)) / (still > 0.25 ? 0.12 : 0.55);
        const k = Math.max(err / lim, yawErr);
        if (k > bestK){ bestK = k; best = f; }
      }
      if (best) best.sw = { t: 0, dur: swingDur, x: best.x, z: best.z, yaw: best.yaw, heel0: best.heel };
    }

    /* the hips */
    const hipStand = { x: ax, z: az, yaw: st.yaw };
    let px = hipStand.x, pz = hipStand.z, pyaw = st.yaw;
    if (st.seat && sitW > 0){ px += (st.seat.x - px) * ease(sitW); pz += (st.seat.z - pz) * ease(sitW); pyaw = st.yaw + angDiff(st.seat.yaw, st.yaw) * ease(sitW); }
    const fl = floor(px, pz);
    root.position.set(px, fl, pz); root.rotation.set(0, Math.PI - pyaw, 0); root.updateMatrixWorld(true);
    // standing hip height: knees soft, lower when the feet are far apart, a slight dip as you walk
    const [bfx, bfz] = fwdOf(pyaw), lx = -Math.cos(pyaw), lz = -Math.sin(pyaw);
    let want = HIP_Y - 0.022 - 0.012 * Math.min(1, sp / 2.5) + 0.002 * Math.sin(t * 1.6);
    const poses = feet.map(f => {
      // heel off the floor late in a step, as the body passes over the foot
      let heel = 0;
      if (!f.sw){ const b = (ax - f.x) * bfx + (az - f.z) * bfz; heel = Math.max(0, Math.min(0.5, (b - 0.09) * 2.6)); }
      f.heel += (heel - f.heel) * Math.min(1, dt * 14);
      return footPose(f.x, floor(f.x, f.z), f.z, f.yaw, f.lift, f.sw ? f.pitch : f.heel);
    });
    for (let i = 0; i < 2; i++){
      const f = feet[i], hx = px + lx * f.side * HIP_W, hz = pz + lz * f.side * HIP_W, A = poses[i].ankle;
      const horiz = Math.hypot(A.x - hx, A.z - hz), reach = (L1 + L2) * 0.985;
      want = Math.min(want, A.y - fl + Math.sqrt(Math.max(0, reach * reach - horiz * horiz)));
    }
    hipY += (want - hipY) * Math.min(1, dt * (want < hipY ? 30 : 8));
    const sway = sitW < 1 ? 0.012 * Math.min(1, sp) * Math.sin(t * Math.PI * f2) : 0;
    let hy = hipY;
    if (st.seat) hy += (st.seat.y + 0.08 - fl - hipY) * ease(sitW);
    const pelvisW = new THREE.Vector3(px + lx * sway, fl + hy + PELVIS_UP, pz + lz * sway);
    B.pelvis.parent.updateWorldMatrix(true, false);
    B.pelvis.position.copy(B.pelvis.parent.worldToLocal(pelvisW.clone()));
    const pq = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI - pyaw).multiply(restQ.pelvis);
    setWorldQuat(B.pelvis, pq);

    /* each leg */
    for (let i = 0; i < 2; i++){
      const f = feet[i], s = f.s, P = poses[i];
      let A = P.ankle, ball = P.ball, tp = P.tip;
      const kneeFwd = new THREE.Vector3(P.fwd.x + bfx, 0, P.fwd.z + bfz).normalize();
      let pole = kneeFwd;
      if (st.seat && sitW > 0){
        const e = ease(sitW), sy = st.seat.yaw, [sfx, sfz] = fwdOf(sy), slx = -Math.cos(sy), slz = -Math.sin(sy);
        const reach = st.seat.kind === "theater" ? 0.62 : 0.5, w = 0.125;
        const sx = st.seat.x + sfx * reach + slx * f.side * w, sz = st.seat.z + sfz * reach + slz * f.side * w;
        const S = footPose(sx, floor(sx, sz), sz, sy - f.side * 0.12, 0, 0);
        A = A.clone().lerp(S.ankle, e); ball = ball.clone().lerp(S.ball, e); tp = tp.clone().lerp(S.tip, e);
        pole = kneeFwd.clone().lerp(new THREE.Vector3(sfx * 0.5, 0.85, sfz * 0.5), e).normalize();
      }
      B["thigh_" + s].getWorldPosition(tmpH);
      legIK(s, tmpH, A, pole);
      const up = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(ball, A), new THREE.Vector3(-P.fwd.z, 0, P.fwd.x)).normalize();
      aim("foot_" + s, va.copy(ball).sub(B["foot_" + s].getWorldPosition(tmpK)), up.y < 0 ? up.negate() : up);
      aim("ball_" + s, va.copy(tp).sub(B["ball_" + s].getWorldPosition(tmpK)), UP);
      // a soft shadow under the foot, fainter as it lifts
      const sh = f.shadow, gy = floor(f.x, f.z), cx = (A.x + ball.x) / 2, cz = (A.z + ball.z) / 2, lift = Math.max(0, ball.y - gy - BALL_H);
      sh.position.set(cx, floor(cx, cz) + 0.004, cz); sh.rotation.set(0, Math.PI - f.yaw - (st.seat ? angDiff(st.seat.yaw, f.yaw) * ease(sitW) : 0), 0);
      sh.material.opacity = 0.42 * Math.max(0, 1 - lift / 0.12);
    }
    bodyShadow.position.set(px, fl + 0.003, pz); bodyShadow.rotation.set(0, Math.PI - pyaw, 0);
  }

  /* ---------- light, per area ---------- */
  function light(area, house, screen, hasEnv){
    const theater = area === "theater";
    mat.envMapIntensity = hasEnv ? (theater ? 0.03 + 0.12 * house : 1.0) : 0;
    if (!hasEnv){ const k = theater ? 0.1 + 0.6 * house : 1; LU.sky.value.setRGB(2.5, 2.42, 2.28).multiplyScalar(k); LU.ground.value.setRGB(1.05, 0.9, 0.72).multiplyScalar(k); }
    else { LU.sky.value.setRGB(0, 0, 0); LU.ground.value.setRGB(0, 0, 0); }
    if (theater && screen) LU.add.value.copy(screen).multiplyScalar(0.6); else LU.add.value.setRGB(0, 0, 0);
  }

  return { root, mat, update, light, get sit(){ return sitW; }, feet, bones: B };
}
