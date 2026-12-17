// Where you can walk: the floor areas from layout.json, minus the fountain, benches and seat rows.
// Also the floor height (the theater's steps) and routes between places (A* on a 0.2 m grid).

export function createNav(L){
  const R = 0.32;                       // body radius
  let rects = L.walk.slice();
  const blockers = L.blockers;
  const T = L.theater;

  function setVisitLength(len){        // the visitor hall grows with its photos
    rects = L.walk.filter(r => r.name !== "visit");
    rects.push({ name: "visit", x0: L.visit.x0 - len, z0: L.visit.z0, x1: L.visit.x0, z1: L.visit.z1 });
    grid = null;
  }

  function inRects(x, z, r){
    for (const q of rects) if (x >= q.x0 + r && x <= q.x1 - r && z >= q.z0 + r && z <= q.z1 - r) return true;
    // doorways: thin strips through the wall. Reach through them into both rooms (past the rooms' own margin),
    // keeping a small margin from the door jambs along their length
    for (const q of rects){
      if (!/door|gap/.test(q.name)) continue;
      const thinX = q.x1 - q.x0 < q.z1 - q.z0, e = r + 0.12, j = Math.min(0.12, (thinX ? q.z1 - q.z0 : q.x1 - q.x0) / 4);
      if (thinX ? (x >= q.x0 - e && x <= q.x1 + e && z >= q.z0 + j && z <= q.z1 - j) : (z >= q.z0 - e && z <= q.z1 + e && x >= q.x0 + j && x <= q.x1 - j)) return true;
    }
    return false;
  }
  function hexDist(x, z, b){
    let m = 0; const o = b.offset_deg * Math.PI / 180;
    for (let k = 0; k < 6; k++){ const a = o + k * Math.PI / 3; m = Math.max(m, (x - b.x) * Math.cos(a) + (z - b.z) * Math.sin(a)); }
    return m;
  }
  function hitBlocker(x, z, r){
    for (const b of blockers){
      if (b.type === "hex"){ if (hexDist(x, z, b) < b.apothem + r) return b; }
      else if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return b;
    }
    return null;
  }
  const radiusAt = x => x > T.x0 ? 0.24 : R;            // the theater's side aisles are narrow
  // the theater loads after the first view: until it's there, its door is shut
  let closed = false;
  function setClosed(v){ if (closed !== v){ closed = v; grid = null; } }
  function blocked(x, z){ const r = radiusAt(x); return (closed && x > T.x0 - 0.35) || !inRects(x, z, r) || !!hitBlocker(x, z, r); }

  function floorY(x, z){
    if (x < T.x0 - 0.05) return 0;
    if (x < T.rowX0) return 0;
    const i = Math.floor((x - T.rowX0) / T.rowD);
    if (i >= T.rows) return T.frontY;
    const y = -T.rowRise * (i + 1);
    const inAisle = Math.abs(z) < T.centerAisle || Math.abs(z) > T.z1 - T.sideAisle;
    if (inAisle && (x - T.rowX0 - i * T.rowD) < T.rowD / 2) return y + T.rowRise / 2;   // the half step
    return y;
  }
  function area(x, z){
    if (x > T.x0) return "theater";
    if (L.nook && x > L.hall.x1 - 0.2 && x <= L.nook.x1 + 0.1 && z > L.nook.z0 - 0.05) return "hall";   // the jukebox nook is part of the hall
    if (x > L.hall.x1) return "foyer";
    if (x < L.hall.x0 && z < 0) return "collectors";
    if (x < L.hall.x0) return "visit";
    return "hall";
  }

  // ---- routes
  const C = 0.2; let grid = null, gx0 = 0, gz0 = 0, gw = 0, gh = 0;
  function build(){
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const q of rects){ x0 = Math.min(x0, q.x0); x1 = Math.max(x1, q.x1); z0 = Math.min(z0, q.z0); z1 = Math.max(z1, q.z1); }
    gx0 = x0; gz0 = z0; gw = Math.ceil((x1 - x0) / C) + 1; gh = Math.ceil((z1 - z0) / C) + 1;
    grid = new Uint8Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++){
      const x = gx0 + i * C, z = gz0 + j * C;
      // routes keep a little further from things than you can walk yourself
      grid[j * gw + i] = blocked(x, z) || !!hitBlocker(x, z, radiusAt(x) + 0.12) ? 1 : 0;
    }
  }
  const cell = (x, z) => [Math.round((x - gx0) / C), Math.round((z - gz0) / C)];
  const free = (i, j) => i >= 0 && j >= 0 && i < gw && j < gh && !grid[j * gw + i];
  function nearestFree(i, j){
    for (let r = 0; r < 12; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++)
      if (Math.max(Math.abs(di), Math.abs(dj)) === r && free(i + di, j + dj)) return [i + di, j + dj];
    return null;
  }
  function lineFree(ax, az, bx, bz){
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.1);
    for (let k = 1; k <= n; k++){ const t = k / n; if (blocked(ax + (bx - ax) * t, az + (bz - az) * t)) return false; }
    return true;
  }
  function route(ax, az, bx, bz){
    if (!grid) build();
    if (lineFree(ax, az, bx, bz)) return [[bx, bz]];
    let s = cell(ax, az), g = cell(bx, bz);
    if (!free(...s)) s = nearestFree(...s); if (!free(...g)) g = nearestFree(...g);
    if (!s || !g) return null;
    const N = gw * gh, cost = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const si = s[1] * gw + s[0], gi = g[1] * gw + g[0];
    const heap = [[0, si]]; cost[si] = 0;
    const push = (f, i) => { heap.push([f, i]); let c = heap.length - 1; while (c > 0){ const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length){ heap[0] = last; let c = 0; for (;;){ const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
    const hx = g[0], hz = g[1];
    let found = false, steps = 0;
    while (heap.length && steps++ < 200000){
      const [, i] = pop(); if (done[i]) continue; done[i] = 1;
      if (i === gi){ found = true; break; }
      const ci = i % gw, cj = (i / gw) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++){
        if (!di && !dj) continue; const ni = ci + di, nj = cj + dj; if (!free(ni, nj)) continue;
        if (di && dj && (!free(ci + di, cj) || !free(ci, cj + dj))) continue;
        const k = nj * gw + ni, c = cost[i] + (di && dj ? 1.4142 : 1);
        if (c < cost[k]){ cost[k] = c; from[k] = i; push(c + Math.hypot(ni - hx, nj - hz), k); }
      }
    }
    if (!found) return null;
    const pts = []; for (let i = gi; i !== -1; i = from[i]) pts.push([gx0 + (i % gw) * C, gz0 + ((i / gw) | 0) * C]);
    pts.reverse(); pts[pts.length - 1] = [bx, bz];
    // pull the string tight: keep only the corners you need
    const out = []; let cur = [ax, az], k = 0;
    while (k < pts.length){
      let far = k;
      for (let m = pts.length - 1; m > k; m--) if (lineFree(cur[0], cur[1], pts[m][0], pts[m][1])){ far = m; break; }
      out.push(pts[far]); cur = pts[far]; k = far + 1;
    }
    return out;
  }
  return { blocked, floorY, area, route, setVisitLength, setClosed, hitBlocker, inRects, R };
}
