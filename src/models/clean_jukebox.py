# Cleans the jukebox after build_jukebox.py, so it reads sharp and clean in the gallery.
#
# Why: Blender's Smart UV Project cut the decimated scan into ~4,300 islands of one to three triangles that cover
# 7% of the texture, so the 2048 map held only ~2.5 texels per cm, and every mip level smeared neighbouring
# islands into each other (the blur, the brown fringes, the blotches). Also, the normal map is mirrored in x for
# three.js's frame (measured: across UV seams the decoded normals agree best that way), which made the paint look lumpy.
#
# What it does:
#   1. lays the model out again with xatlas: ~930 large charts, ~80% of the texture, aligned to 4x4 blocks
#   2. carries the colour and normal maps over (normals through object space, so the new frame is exact)
#   3. Taubin-smooths the scan's lumps out of the surface (keeps the volume; open edges stay put)
#   4. repaints it by material: every face gets one material (tube, cream, chrome, gold, dark, screen, small light),
#      read from the scan's colour over the face, smoothed over the surface by a majority vote, with islands under
#      15 cm2 (the scan's specks and smudges) given to their surroundings; the plinth is cream and the crown's cap chrome.
#      Each material is then one clean colour with only broad light and shade from the scan:
#        red tubes   one even red; only broad hot lines stay as cores (the shader makes them glow)
#        cream, chrome, gold, dark   even;  the screen and the small lights as scanned
#      (blending materials texel by texel, as before, left brown smudges and black specks in the cream, gold and chrome)
#   5. flattens the normal map on paint and glass, keeps the relief in the grille and trim
#   6. writes the mask (R lit tube, G metal, B screen glass) and prints where the tubes are, for src/world/jukebox.js
#
# Needs: pip install numpy scipy pillow xatlas
# Run:   python3 src/models/clean_jukebox.py        (then: node src/models/tools/pack_world.mjs assets)
# In:    work/jukebox/jukebox.glb, work/tex/jukebox_color_2048.png, work/tex/jukebox_normal_2048.png
# Out:   work/jukebox/jukebox_clean.glb, work/tex/jukebox_{color,normal,mask}_clean_2048.png
import json, os, struct, time
import numpy as np
import scipy.sparse as sp
import scipy.sparse.csgraph as cg
from scipy import ndimage as ndi
from PIL import Image
import xatlas

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get("JUKEBOX_WORK", os.path.join(HERE, "work"))
RES = 2048
T0 = time.time()
def log(*a): print("[clean %4ds]" % (time.time() - T0), *a, flush=True)

# ---------------------------------------------------------------- glb in and out (plain float GLB, one primitive)
def read_glb(path):
    b = open(path, "rb").read(); jl = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + jl]); bin_ = b[20 + jl + 8:]
    pr = g["meshes"][0]["primitives"][0]
    def acc(i):
        a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]
        dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a["componentType"]]
        x = np.frombuffer(bin_, dt, a["count"] * n, v.get("byteOffset", 0) + a.get("byteOffset", 0)).astype(np.float64)
        return x.reshape(a["count"], n) if n > 1 else x
    at = pr["attributes"]
    return acc(at["POSITION"]), acc(at["NORMAL"]), acc(at["TEXCOORD_0"]), acc(pr["indices"]).astype(np.int64).reshape(-1, 3)

def write_glb(path, P, N, T, F):
    arrs = [P.astype(np.float32), N.astype(np.float32), T.astype(np.float32), F.astype(np.uint32).ravel()]
    buf, views = b"", []
    for i, a in enumerate(arrs):
        buf += b"\0" * ((-len(buf)) % 4)
        views.append({"buffer": 0, "byteOffset": len(buf), "byteLength": a.nbytes, "target": 34963 if i == 3 else 34962}); buf += a.tobytes()
    acc = [{"bufferView": 0, "componentType": 5126, "count": len(P), "type": "VEC3", "min": arrs[0].min(0).tolist(), "max": arrs[0].max(0).tolist()},
           {"bufferView": 1, "componentType": 5126, "count": len(N), "type": "VEC3"},
           {"bufferView": 2, "componentType": 5126, "count": len(T), "type": "VEC2"},
           {"bufferView": 3, "componentType": 5125, "count": F.size, "type": "SCALAR"}]
    g = {"asset": {"version": "2.0", "generator": "clean_jukebox.py"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"name": "Jukebox", "mesh": 0}],
         "materials": [{"name": "Jukebox"}], "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": len(buf)}],
         "meshes": [{"name": "Jukebox", "primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}, "indices": 3, "material": 0}]}]}
    j = json.dumps(g).encode(); j += b" " * ((-len(j)) % 4); buf += b"\0" * ((-len(buf)) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(buf)))
        f.write(struct.pack("<II", len(j), 0x4E4F534A)); f.write(j); f.write(struct.pack("<II", len(buf), 0x004E4942)); f.write(buf)

# ---------------------------------------------------------------- helpers
def img(p): return np.asarray(Image.open(p).convert("RGB"), np.float64) / 255.0
def bilinear(I, uv):
    H, W = I.shape[:2]
    x = np.clip(uv[..., 0] * W - 0.5, 0, W - 1.001); y = np.clip(uv[..., 1] * H - 0.5, 0, H - 1.001)
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = (x - x0)[..., None]; fy = (y - y0)[..., None]
    return I[y0, x0] * (1 - fx) * (1 - fy) + I[y0, x0 + 1] * fx * (1 - fy) + I[y0 + 1, x0] * (1 - fx) * fy + I[y0 + 1, x0 + 1] * fx * fy
def grads(P, F, T):
    # per face: the surface gradients of u and v, the frame three.js builds from screen derivatives (perturbNormal2Arb)
    p0, p1, p2 = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    e1, e2 = p1 - p0, p2 - p0; n = np.cross(e1, e2); nn = (n * n).sum(1, keepdims=True); nn[nn == 0] = 1e-20
    a = np.cross(e2, n) / nn; b = np.cross(n, e1) / nn
    t0, t1, t2 = T[F[:, 0]], T[F[:, 1]], T[F[:, 2]]
    gu = (t1[:, 0] - t0[:, 0])[:, None] * a + (t2[:, 0] - t0[:, 0])[:, None] * b
    gv = (t1[:, 1] - t0[:, 1])[:, None] * a + (t2[:, 1] - t0[:, 1])[:, None] * b
    return gu, gv
def frame(gu, gv):
    s = 1 / np.sqrt(np.maximum((gu * gu).sum(-1), (gv * gv).sum(-1)))[..., None]; return gu * s, gv * s
def decode(m, gu, gv, N):
    T, B = frame(gu, gv); o = T * m[..., :1] + B * m[..., 1:2] + N * m[..., 2:3]
    return o / np.linalg.norm(o, axis=-1, keepdims=True)
def encode(o, gu, gv, N):
    T, B = frame(gu, gv); x = np.linalg.solve(np.stack([T, B, N], -1), o[..., None])[..., 0]
    x /= np.linalg.norm(x, axis=-1, keepdims=True); x[..., 2] = np.maximum(x[..., 2], 0.05); x /= np.linalg.norm(x, axis=-1, keepdims=True)
    return x * 0.5 + 0.5
def dilate(A, ok):
    idx = ndi.distance_transform_edt(~ok, return_distances=False, return_indices=True); return A[idx[0], idx[1]]
def soft(x, lo, hi): return np.clip((x - lo) / (hi - lo), 0, 1)
def band(x, lo, hi, s): return soft(x, lo - s, lo) * (1 - soft(x, hi, hi + s))
def hsv(C):
    mx, mn = C.max(-1), C.min(-1); d = np.maximum(mx - mn, 1e-5); s = (mx - mn) / np.maximum(mx, 1e-5)
    r, g, b = C[..., 0], C[..., 1], C[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, s, mx

# what each colour most likely is: tube, cream, chrome, gold, dark, screen, accent (the small purple and amber lights)
TUBE, CREAM, CHROME, GOLD, DARK, SCREEN, ACCENT = range(7)
def scores(C):
    h, s, v = hsv(C)
    red = np.maximum(band(h, -1, 18, 8), band(h, 335, 361, 8))
    tube = np.maximum(red * soft(s, 0.45, 0.6) * soft(v, 0.38, 0.5), red * soft(s, 0.3, 0.45) * soft(v, 0.55, 0.7))   # bright cores wash out to pink
    warm = band(h, 15, 50, 10) * (1 - soft(s, 0.36, 0.46)) * soft(v, 0.4, 0.5)                                       # cream in shadow reads tan
    cream = np.maximum((1 - soft(s, 0.28, 0.42)) * soft(v, 0.5, 0.6), warm) * (1 - tube)
    chrome = (1 - soft(s, 0.12, 0.22)) * band(v, 0.26, 0.5, 0.08) * (1 - tube)
    gold = band(h, 22, 55, 8) * soft(s, 0.38, 0.5) * band(v, 0.22, 0.85, 0.08)
    dark = 1 - soft(v, 0.12, 0.24)
    screen = band(h, 190, 240, 12) * soft(s, 0.3, 0.45) * soft(v, 0.35, 0.5)
    accent = np.maximum(band(h, 255, 330, 10), band(h, 18, 30, 5) * soft(v, 0.7, 0.8)) * soft(s, 0.35, 0.5) * soft(v, 0.3, 0.45)
    S = np.stack([tube, cream, chrome, gold, dark, screen, accent], -1) + 1e-3
    return S / S.sum(-1, keepdims=True)

def raster(T, F, R, grow=1.5):
    # which face covers each texel of the new atlas, with barycentrics; faces reach 1.5 px past their edges
    fid = -np.ones((R, R), np.int32); bary = np.zeros((R, R, 3), np.float32); best = np.full((R, R), 1e9, np.float32)
    px = T * R
    for f in range(len(F)):
        a, b, c = px[F[f]]
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-12: continue
        x0 = int(max(0, np.floor(min(a[0], b[0], c[0]) - grow))); x1 = int(min(R - 1, np.ceil(max(a[0], b[0], c[0]) + grow)))
        y0 = int(max(0, np.floor(min(a[1], b[1], c[1]) - grow))); y1 = int(min(R - 1, np.ceil(max(a[1], b[1], c[1]) + grow)))
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        l1 = ((xs - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (ys - a[1])) / d
        l2 = ((b[0] - a[0]) * (ys - a[1]) - (xs - a[0]) * (b[1] - a[1])) / d
        L = np.stack([1 - l1 - l2, l1, l2], -1)
        h = abs(d) / np.maximum(1e-9, np.array([np.hypot(*(c - b)), np.hypot(*(c - a)), np.hypot(*(b - a))]))
        out = np.maximum(0, -L * h).sum(-1)
        sb = best[y0:y1 + 1, x0:x1 + 1]; m = (out <= grow) & (out < sb)
        if not m.any(): continue
        sb[m] = out[m]; fid[y0:y1 + 1, x0:x1 + 1][m] = f
        Lc = np.clip(L, 0, None); bary[y0:y1 + 1, x0:x1 + 1][m] = (Lc / Lc.sum(-1, keepdims=True))[m]
    return fid, bary.astype(np.float64)

def bilateral(C, ok, rad=3, sc=0.09, ss=2.0):
    acc = np.zeros_like(C); w = np.zeros(C.shape[:2])
    for dy in range(-rad, rad + 1):
        for dx in range(-rad, rad + 1):
            Cs = np.roll(C, (dy, dx), (0, 1)); oks = np.roll(ok, (dy, dx), (0, 1))
            ww = np.exp(-(dx * dx + dy * dy) / (2 * ss * ss)) * np.exp(-((Cs - C) ** 2).sum(-1) / (2 * sc * sc)) * oks
            acc += Cs * ww[..., None]; w += ww
    return acc / np.maximum(w, 1e-6)[..., None]

def main():
    P, N, UV, F = read_glb(os.path.join(WORK, "jukebox", "jukebox.glb"))
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    col = img(os.path.join(WORK, "tex", "jukebox_color_2048.png")); nor = img(os.path.join(WORK, "tex", "jukebox_normal_2048.png"))
    log("in:", len(P), "vertices,", len(F), "faces")

    # ---- 1. a new layout
    at = xatlas.Atlas(); at.add_mesh(P.astype(np.float32), F.astype(np.uint32), N.astype(np.float32))
    co = xatlas.ChartOptions(); co.max_cost = 4.0; co.normal_deviation_weight = 2.0; co.roundness_weight = 0.02; co.straightness_weight = 6.0
    po = xatlas.PackOptions(); po.resolution = RES; po.padding = 8; po.bilinear = True; po.blockAlign = True; po.rotate_charts = True
    at.generate(co, po)
    vm, Fn, Tn = at[0]; vm = vm.astype(np.int64); Fn = Fn.astype(np.int64); Tn = Tn.astype(np.float64)
    assert (vm[Fn] == F).all(), "xatlas changed the face order"
    log("charts", at.chart_count, "texture use %.0f%%" % (100 * at.utilization))
    fid, bary = raster(Tn, Fn, RES); ok = fid >= 0; fi = fid[ok]; b = bary[ok]

    # ---- welded mesh (the scan's texture seams split vertices) and Taubin smoothing
    _, wid = np.unique(np.round(P * 1e5).astype(np.int64), axis=0, return_inverse=True); wid = wid.ravel()
    _, first = np.unique(wid, return_index=True); Pw = P[first].copy(); Fw = wid[F]; n = len(Pw)
    E = np.r_[Fw[:, [0, 1]], Fw[:, [1, 2]], Fw[:, [2, 0]]]
    ue, cnt = np.unique(np.sort(E, 1), axis=0, return_counts=True); fixed = np.zeros(n, bool); fixed[ue[cnt == 1].ravel()] = True
    A = sp.coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(n, n)).tocsr(); A = ((A + A.T) > 0).astype(float)
    Wm = sp.diags(1 / np.asarray(A.sum(1)).ravel()) @ A
    Ps = Pw.copy()
    for _ in range(6):
        for k in (0.5, -0.53):
            d = Wm @ Ps - Ps; d[fixed] = 0; Ps += k * d
    log("smoothed: mean move %.1f mm" % (1000 * np.linalg.norm(Ps - Pw, axis=1).mean()))
    fn_ = np.cross(Ps[Fw[:, 1]] - Ps[Fw[:, 0]], Ps[Fw[:, 2]] - Ps[Fw[:, 0]])
    Nw = np.zeros((n, 3))
    for k in range(3): np.add.at(Nw, Fw[:, k], fn_)
    Nw /= np.linalg.norm(Nw, axis=1, keepdims=True)
    Pn = Ps[wid[vm]]; Nn = Nw[wid[vm]]

    # ---- 2. carry the maps over
    ouv = (b[:, :, None] * UV[F[fi]]).sum(1)
    nrm = (b[:, :, None] * N[F[fi]]).sum(1); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    gu, gv = grads(P, F, UV)
    m = bilinear(nor, ouv) * 2 - 1; m[:, 0] *= -1                 # mirrored in x for three's frame (see the top)
    OBJ = decode(m, gu[fi], gv[fi], nrm)
    C0 = np.zeros((RES, RES, 3)); C0[ok] = bilinear(col, ouv)

    a3 = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1) / 2     # face areas
    # ---- 3b. one material per face: the scan's colour sampled over the face, smoothed over the surface, specks dropped
    #      (blending materials texel by texel left the scan's brown smudges and black specks in the cream, gold and chrome)
    nf = len(F); Sf = np.zeros((nf, 7))
    for w in ((1/3, 1/3, 1/3), (0.6, 0.2, 0.2), (0.2, 0.6, 0.2), (0.2, 0.2, 0.6), (0.45, 0.45, 0.1), (0.1, 0.45, 0.45), (0.45, 0.1, 0.45)):
        Sf += scores(bilinear(col, (np.array(w)[None, :, None] * UV[F]).sum(1)))
    Sf /= 7
    Xf = Pn[Fn].mean(1)
    pl = 1 - soft(Xf[:, 1], 0.3, 0.36)                            # the plinth is cream: its shadow read as metal, its stains as gold
    Sf[:, CREAM] += (Sf[:, CHROME] + Sf[:, GOLD]) * pl; Sf[:, CHROME] *= 1 - pl; Sf[:, GOLD] *= 1 - pl
    capf = soft(Xf[:, 1], 1.17, 1.23) * (1 - soft(np.abs(Xf[:, 0]), 0.1, 0.14 + 0.04 * soft(Xf[:, 1], 1.3, 1.36))) * soft(Xf[:, 2], -0.1, 0.0)
    Sf[:, CHROME] = np.maximum(Sf[:, CHROME], capf * (1 - Sf[:, TUBE]))
    # faces that share an edge
    ek = np.sort(np.r_[Fw[:, [0, 1]], Fw[:, [1, 2]], Fw[:, [2, 0]]], 1); fo = np.tile(np.arange(nf), 3)
    key = ek[:, 0] * n + ek[:, 1]; o = np.argsort(key, kind="stable"); ks = key[o]; same = np.where(ks[1:] == ks[:-1])[0]
    fa, fb = fo[o][same], fo[o][same + 1]
    Af = sp.coo_matrix((np.ones(2 * len(fa)), (np.r_[fa, fb], np.r_[fb, fa])), shape=(nf, nf)).tocsr()
    Wf = sp.diags(1 / np.maximum(np.asarray(Af.sum(1)).ravel(), 1)) @ Af
    for _ in range(8): Sf = 0.5 * Sf + 0.5 * (Wf @ Sf)
    lab = Sf.argmax(1)
    for _ in range(8):                                            # a majority vote over each face's neighbours
        V = Wf @ (np.eye(7)[lab] * a3[:, None]) + 1.5 * np.eye(7)[lab] * a3[:, None]
        lab = V.argmax(1)
    for _ in range(6):                                            # islands under 15 cm2 take their surroundings' material
        same_lab = lab[fa] == lab[fb]
        k, comp = cg.connected_components(sp.coo_matrix((np.ones(same_lab.sum()), (fa[same_lab], fb[same_lab])), shape=(nf, nf)), directed=False)
        area = np.bincount(comp, a3, k); small = area[comp] < 15e-4
        small &= ~np.isin(lab, [SCREEN, ACCENT])                  # the small lights are small on purpose
        if not small.any(): break
        V = Wf @ (np.eye(7)[lab] * (~small)[:, None] * a3[:, None]); has = V.sum(1) > 0
        lab[small & has] = V[small & has].argmax(1)
    log("materials:", {nm: round(float(a3[lab == i].sum() / a3.sum()), 3) for i, nm in enumerate(("tube", "cream", "chrome", "gold", "dark", "screen", "accent"))})
    Lt = lab[fi]                                                  # per texel
    def one(i):                                                   # each material's share of a texel, softened over 1 px at its edges
        A = np.zeros(ok.shape); A[ok] = Lt == i; return ndi.gaussian_filter(dilate(A, ok), 0.7)[ok]
    W7 = np.stack([one(i) for i in range(7)], 1); W7 /= np.maximum(W7.sum(1, keepdims=True), 1e-6)

    # ---- 4. the paint: each material one clean colour, with only broad shading from the scan
    Cb = bilateral(bilateral(dilate(C0, ok), ok), ok, 2, 0.07)
    c = Cb[ok]; h, s, val = hsv(c); lum = c @ [0.2126, 0.7152, 0.0722]
    L = np.zeros(ok.shape); L[ok] = lum; Lb = ndi.gaussian_filter(dilate(L, ok), 6.0)[ok]          # broad light and shade only
    Vs = np.zeros(ok.shape); Vs[ok] = val; Vs = ndi.gaussian_filter(dilate(Vs, ok), 3.0)[ok]      # only broad, real hot lines count as cores
    core = soft(Vs, 0.9, 1.0) ** 2 * 0.8 * (Lt == TUBE)
    shade = lambda lo, hi: (lo + (hi - lo) * soft(Lb, 0.15, 0.75))[:, None]
    paints = np.stack([
        np.array([0.74, 0.035, 0.03]) * (1 - core)[:, None] + np.array([1.0, 0.42, 0.32]) * core[:, None],
        np.array([0.86, 0.82, 0.74]) * shade(0.88, 1.0),
        np.array([0.80, 0.81, 0.83]) * shade(0.85, 1.0),
        np.array([0.80, 0.60, 0.29]) * shade(0.8, 1.05),
        np.broadcast_to(np.array([0.045, 0.04, 0.038]), c.shape),
        c, c], 1)
    out = (W7[:, :, None] * paints).sum(1)
    C = np.zeros_like(C0); C[ok] = np.clip(out, 0, 1); C = dilate(C, ok)
    in_tube = W7[:, TUBE]; in_chrome = W7[:, CHROME]; in_gold = W7[:, GOLD]

    # ---- 5. the normal map, against the smoothed surface and the new frame
    G = (b[:, :, None] * Nn[Fn[fi]]).sum(1); G /= np.linalg.norm(G, axis=1, keepdims=True)
    keep = (0.15 * W7[:, [TUBE, CREAM, CHROME, SCREEN]].sum(1) + 0.3 * W7[:, GOLD] + 0.65 * W7[:, [DARK, ACCENT]].sum(1))[:, None]
    on = G * (1 - keep) + OBJ * keep; on /= np.linalg.norm(on, axis=1, keepdims=True)
    gu2, gv2 = grads(Pn, Fn, Tn)
    NO = np.zeros_like(C0); NO[ok] = encode(on, gu2[fi], gv2[fi], G); NO = dilate(NO, ok)

    # ---- 6. the mask
    M = np.zeros_like(C0)
    M[ok, 0] = in_tube
    M[ok, 1] = np.clip(in_chrome + in_gold, 0, 1)
    M[ok, 2] = W7[:, SCREEN]
    M = dilate(M, ok)

    save = lambda A, name: Image.fromarray((A * 255 + 0.5).clip(0, 255).astype(np.uint8)).save(os.path.join(WORK, "tex", name))
    save(C, "jukebox_color_clean_2048.png"); save(NO, "jukebox_normal_clean_2048.png"); save(M, "jukebox_mask_clean_2048.png")
    write_glb(os.path.join(WORK, "jukebox", "jukebox_clean.glb"), Pn, Nn, Tn, Fn)

    # where the lit tubes are, for TUBES in src/world/jukebox.js
    R = M[..., 0][ok] > 0.6; Xt = (b[R][:, :, None] * Pn[Fn[fi[R]]]).sum(1)
    for name, sel in (("left", Xt[:, 0] < -0.2), ("right", Xt[:, 0] > 0.2)):
        sel &= (Xt[:, 1] < 1.05) & (Xt[:, 2] > 0)
        if sel.any(): log("tube", name, Xt[sel].mean(0).round(3).tolist(), "from %.2f to %.2f m" % tuple(np.percentile(Xt[sel, 1], [5, 95])))
    log("done")

if __name__ == "__main__": main()
