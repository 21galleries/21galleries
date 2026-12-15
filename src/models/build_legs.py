"""Your own legs, seen when you look down: a rigged lower body in slim dark jeans and white leather sneakers.

    blender -b -P src/models/build_legs.py

Body: the MakeHuman base mesh through MPFB2 (CC0), with its "game_engine" rig. Only the lower body is kept: the jeans are
a shell over the legs and hips, a short dark T-shirt hem covers the waist, and the sneakers are modelled here around the
foot bones (upper, cupsole, laces, heel tab). The skin itself is not kept: nothing of it shows.
Detail is baked from a dense copy onto the light one: denim (Poly Haven denim_fabric_04, CC0) with folds at the knees,
the hips and stacked above the hem, stitched seams; leather (Poly Haven leather_white, CC0) with creases over the toes.

Writes work/legs/legs.glb (bones: Root, pelvis, thigh/calf/foot/ball _l and _r) and work/tex/legs_{color,normal,rough}_*.png.
"""
import bpy, bmesh, math, os, time
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.path.join(HERE, "work")
OUT = os.path.join(WORK, "legs"); TEX = os.path.join(WORK, "tex"); PH = os.path.join(WORK, "polyhaven")
os.makedirs(OUT, exist_ok=True); os.makedirs(TEX, exist_ok=True)
T0 = time.time()
def log(*a): print("[legs %4.0fs]" % (time.time() - T0), *a, flush=True)
def smoothstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

WAIST, SHIRT_TOP, HEM = 0.955, 1.10, 0.115
KEEP = ["Root", "pelvis", "thigh_l", "calf_l", "foot_l", "ball_l", "thigh_r", "calf_r", "foot_r", "ball_r"]
ZONES = {"jeans": 0, "shirt": 1, "upper": 2, "sole": 3, "outsole": 4, "lace": 5, "tab": 6}

bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene; SC.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'OPTIX'
    SC.cycles.device = 'GPU'
except Exception as e:
    log("baking on the CPU:", e)
world = bpy.data.worlds.new("W"); SC.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)

# ------------------------------------------------------------------ the body and its rig
bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService
md = TargetService.get_default_macro_info_dict(); md.update(gender=0.62, muscle=0.55, weight=0.48)
body = HumanService.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True,
                                 scale=0.1, macro_detail_dict=md)
TargetService.bake_targets(body)
rig = HumanService.add_builtin_rig(body, "game_engine", import_weights=True)
rig.name = "Legs"; rig.data.name = "Legs"
B = {b.name: b for b in rig.data.bones}
def bone(n, end="head"): return np.array(getattr(B[n], end + "_local"))

me = body.data; nv = len(me.vertices)
co = np.empty(nv * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
no = np.empty(nv * 3, np.float32); me.vertices.foreach_get("normal", no); no = no.reshape(-1, 3)
gi = {g.name: g.index for g in body.vertex_groups}
W = np.zeros((nv, len(body.vertex_groups)), np.float32)
for v in me.vertices:
    for g in v.groups: W[v.index, g.group] = g.weight
is_body = W[:, gi["body"]] > 0.5
# the rest pose holds the hands at the hips: nothing of the arms belongs in the jeans or the shirt
arm = sum(W[:, gi[n]] for n in B if n in gi and any(k in n for k in ("clavicle", "upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky")))
# fold the spine's weights into the pelvis, and any other bone's into the nearest kept one
bones_w = {n: W[:, gi[n]].copy() for n in B if n in gi}
for n in list(bones_w):
    if n.startswith("spine") : bones_w["pelvis"] += bones_w.pop(n)
for n in [n for n in bones_w if n not in KEEP]: bones_w["pelvis"] += bones_w.pop(n)

def side_angle(p, leg):
    """angle round the leg (0 = front, +-90 = the sides), for the seams"""
    if leg == "torso": c = np.array([0.0, 0.0])
    else:
        s = "l" if leg == "l" else "r"
        h, k, a = bone("thigh_" + s), bone("calf_" + s), bone("foot_" + s)
        z = p[:, 2]; c = np.stack([np.interp(z, [a[2], k[2], h[2]], [a[0], k[0], h[0]]), np.interp(z, [a[2], k[2], h[2]], [a[1], k[1], h[1]])], 1)
    d = p[:, :2] - c
    return np.degrees(np.arctan2(d[:, 0], -d[:, 1]))

def region_mesh(name, sel, offset, zone):
    """a shell over the body faces whose corners are all in sel, pushed out along the normals"""
    keep = [f.index for f in me.polygons if all(sel[v] for v in f.vertices)]
    used = np.unique(np.concatenate([np.array(me.polygons[i].vertices) for i in keep]))
    remap = -np.ones(nv, np.int64); remap[used] = np.arange(len(used))
    V = co[used] + no[used] * offset[used][:, None]
    F = [[int(remap[v]) for v in me.polygons[i].vertices] for i in keep]
    m = bpy.data.meshes.new(name); m.from_pydata(V.tolist(), [], F); m.update()
    o = bpy.data.objects.new(name, m); SC.collection.objects.link(o)
    for n, w in bones_w.items():
        if w[used].max() > 1e-4:
            vg = o.vertex_groups.new(name=n)
            for i, wv in enumerate(w[used]):
                if wv > 1e-4: vg.add([i], float(wv), 'REPLACE')
    za = m.attributes.new("zone", 'FLOAT', 'FACE'); za.data.foreach_set("value", [float(zone)] * len(m.polygons))
    return o, used

z = co[:, 2]; knee_z = bone("calf_l")[2]
def trim(o, zlo, zhi):
    """clean straight cuts at zlo and zhi (weights and zones carry over to the new edge)"""
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zlo), plane_no=(0, 0, 1), clear_inner=True)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zhi), plane_no=(0, 0, 1), clear_outer=True)
    bm.to_mesh(o.data); bm.free(); o.data.update()

jeans_sel = is_body & (arm < 0.01) & (z < WAIST + 0.04) & (z > HEM - 0.04)
off = 0.009 + 0.009 * smoothstep(0.88, 0.62, z) - 0.002 * smoothstep(0.6, knee_z, z) + 0.012 * smoothstep(knee_z + 0.1, HEM + 0.05, z)   # slim, straight below the knee
jeans, j_used = region_mesh("Jeans", jeans_sel, off, ZONES["jeans"])
trim(jeans, HEM, WAIST)
# the hem: falls a little lower at the back, breaks on top of the shoe at the front, and turns up inside
bm = bmesh.new(); bm.from_mesh(jeans.data)
for ring in range(2):
    edges = [e for e in bm.edges if e.is_boundary and all(v.co.z < 0.3 for v in e.verts)]
    vs = {v for e in edges for v in e.verts}
    cen = {}
    for v in vs: cen.setdefault(v.co.x > 0, []).append(v.co.copy())
    cen = {k: sum(c, Vector()) / len(c) for k, c in cen.items()}
    res = bmesh.ops.extrude_edge_only(bm, edges=edges)
    for v in [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]:
        c = cen[v.co.x > 0]; d = Vector((v.co.x - c.x, v.co.y - c.y, 0)); r = d.length or 1
        if ring == 0:
            front = -d.y / r
            v.co += d / r * 0.010 + Vector((0, 0, -(0.040 - 0.022 * max(0.0, front))))
        else:
            v.co += -d / r * 0.004 + Vector((0, 0, 0.014))
bm.to_mesh(jeans.data); bm.free()

shirt_sel = is_body & (arm < 0.3) & (z > WAIST - 0.10) & (z < SHIRT_TOP + 0.04)
shirt, s_used = region_mesh("Shirt", shirt_sel, 0.016 + 0.012 * smoothstep(1.0, WAIST - 0.07, z), ZONES["shirt"])
trim(shirt, WAIST - 0.06, SHIRT_TOP)
# close the top of the shirt with a low dome: seen from your eyes it is your own front, and it hides the open tops
bm = bmesh.new(); bm.from_mesh(shirt.data)
top = [e for e in bm.edges if e.is_boundary and all(v.co.z > SHIRT_TOP - 0.03 for v in e.verts)]
res = bmesh.ops.holes_fill(bm, edges=top, sides=0)
zl = bm.faces.layers.float.get("zone")
for f in res["faces"]: f[zl] = ZONES["shirt"]
pk = bmesh.ops.poke(bm, faces=res["faces"])
for v in pk["verts"]: v.co.z += 0.02
for f in pk["faces"]: f[zl] = ZONES["shirt"]
bmesh.ops.subdivide_edges(bm, edges=list({e for f in pk["faces"] for e in f.edges}), cuts=2, use_grid_fill=True)
bm.to_mesh(shirt.data); bm.free()
log("jeans faces", len(jeans.data.polygons), "shirt faces", len(shirt.data.polygons))

# seams down the sides of each leg (outer and inner) and the back of the shirt: the UV islands split there,
# and every island edge of the jeans gets stitched
def mark_seams(o, used, legs):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    p = np.array([v.co[:] for v in bm.verts])
    ang = {}
    for leg in legs: ang[leg] = side_angle(p, leg)
    for e in bm.edges:
        a, b = e.verts[0].index, e.verts[1].index
        leg = "torso" if "torso" in legs else ("l" if p[a, 0] > 0 else "r")
        if leg != "torso" and (abs(p[a, 0]) < 0.02 and p[a, 2] > 0.80): leg = "torso"
        A = ang[leg][a] if leg in ang else side_angle(p[[a, b]], "torso")[0]
        Bb = ang[leg][b] if leg in ang else side_angle(p[[a, b]], "torso")[1]
        for cut in (90.0, -90.0, 180.0):
            if leg == "torso" and cut != 180.0: continue
            if cut == 180.0 and leg != "torso": continue
            da, db = (A - cut + 180) % 360 - 180, (Bb - cut + 180) % 360 - 180
            if da * db < 0 and abs(da) < 30 and abs(db) < 30: e.seam = True
    bm.to_mesh(o.data); bm.free()
mark_seams(jeans, j_used, ["l", "r"])
mark_seams(shirt, s_used, ["torso"])

# ------------------------------------------------------------------ sneakers
def sneaker(s):
    """a white leather sneaker on the foot bones of side s ('l' or 'r'), as (V, F, zones, weight on the ball bone)"""
    ank, ball, tip = bone("foot_" + s), bone("ball_" + s), bone("ball_" + s, "tail")
    heel_y, toe_y = ank[1] + 0.058, tip[1] - 0.016
    L = heel_y - toe_y; SOLE = 0.03
    K, R = 22, 18
    def width(t): return 0.034 + 0.012 * math.sin(math.pi * min(1, t * 1.25)) ** 0.6 + 0.006 * smoothstep(0.45, 0.7, t) - 0.012 * smoothstep(0.86, 1.0, t)
    def top(t): return float(np.interp(t, [0, 0.08, 0.3, 0.45, 0.7, 0.88, 1.0], [0.092, 0.098, 0.088, 0.083, 0.060, 0.052, 0.046]))
    def cx(t): return float(np.interp(t, [0, 0.55, 1], [ank[0], (ank[0] + ball[0]) / 2, tip[0]]))
    V, F, Z, WB = [], [], [], []
    # upper: rings across the foot from the sole edge on one side, over the top, to the other side
    for k in range(K):
        t = k / (K - 1); y = heel_y - t * L
        hw = width(t) * (0.35 + 0.65 * math.sin(math.pi / 2 * min(1, (t + 0.04) / 0.12))) if t < 0.12 else width(t)
        if t > 0.86: hw *= 1 - 0.42 * ((t - 0.86) / 0.14) ** 2
        tp = max(SOLE + 0.012, top(t) - (0.012 * ((t - 0.9) / 0.1) ** 2 if t > 0.9 else 0))
        for j in range(R):
            a = math.pi * j / (R - 1)                      # 0 = outer side at the sole, pi = inner side
            x = cx(t) + hw * math.cos(a) * (1 + 0.06 * math.sin(a))
            zz = SOLE - 0.002 + (tp - SOLE) * math.sin(a) ** 0.55
            V.append((x, y, zz)); WB.append(float(smoothstep(0.62, 0.8, t)))
    for k in range(K - 1):
        for j in range(R - 1):
            F.append([k * R + j, k * R + j + 1, (k + 1) * R + j + 1, (k + 1) * R + j])
            tz = (k + 0.5) / (K - 1); aa = (j + 0.5) / (R - 1)
            Z.append(ZONES["tab"] if tz < 0.1 and 0.3 < aa < 0.7 else ZONES["upper"])
    # the heel and toe ends
    for kk in (0, K - 1):
        c = len(V); ring = [kk * R + j for j in range(R)]
        p = np.array([V[i] for i in ring]); V.append(tuple(p.mean(0))); WB.append(WB[ring[0]])
        for j in range(R - 1):
            F.append([ring[j], ring[j + 1], c] if kk == K - 1 else [ring[j + 1], ring[j], c]); Z.append(ZONES["upper"])
    # cupsole: the footprint, a little proud of the upper, extruded down with a darker outsole band
    outline = []
    for k in range(K):
        t = k / (K - 1); y = heel_y - t * L; hw = width(t) + 0.004
        if t < 0.06: hw *= 0.6 + 0.4 * t / 0.06
        if t > 0.86: hw *= 1 - 0.40 * ((t - 0.86) / 0.14) ** 2
        outline.append((cx(t) + hw, heel_y + 0.006 - t * (L + 0.012), t))
    outline = outline + [(2 * cx(t) - x, y, t) for (x, y, t) in outline[::-1]]
    n = len(outline); base = len(V)
    for (x, y, t) in outline:
        for zz in (SOLE + 0.004, 0.008, 0.0):
            V.append((x, y, zz)); WB.append(float(smoothstep(0.62, 0.8, t)))
    for i in range(n):
        j = (i + 1) % n
        for r, zone in ((0, ZONES["sole"]), (1, ZONES["outsole"])):
            F.append([base + i * 3 + r, base + i * 3 + r + 1, base + j * 3 + r + 1, base + j * 3 + r]); Z.append(zone)
    for r, zz_, zone in ((0, SOLE + 0.004, "sole"), (2, 0.0, "outsole")):          # top (hidden) and bottom, as fans
        c0 = len(V); V.append((cx(0.5), heel_y - 0.5 * L, zz_)); WB.append(0.5)
        for i in range(n):
            j = (i + 1) % n
            F.append([base + j * 3 + r, base + i * 3 + r, c0] if r == 0 else [base + i * 3 + r, base + j * 3 + r, c0]); Z.append(ZONES[zone])
    # laces: five flat bars across the tongue
    for q in range(5):
        t = 0.40 + q * 0.065; y = heel_y - t * L; hz = top(t) + 0.0012; w = 0.019; d = 0.0035
        for dir_ in (1, -1):
            c = len(V); x0, x1 = cx(t) - w, cx(t) + w
            y0, y1 = y + dir_ * 0.006, y - dir_ * 0.006
            hw_ = width(t); tp_ = top(t)
            def surf(x): return SOLE - 0.002 + (tp_ - SOLE) * max(0.0, 1 - ((x - cx(t)) / hw_) ** 2) ** 0.275 + (hz - tp_)
            pts = [(x0, y0 - d, surf(x0)), (x1, y1 - d, surf(x1)), (x1, y1 + d, surf(x1)), (x0, y0 + d, surf(x0)),
                   (x0, y0 - d, surf(x0) - 0.0025), (x1, y1 - d, surf(x1) - 0.0025), (x1, y1 + d, surf(x1) - 0.0025), (x0, y0 + d, surf(x0) - 0.0025)]
            V.extend(pts); WB.extend([float(smoothstep(0.62, 0.8, t))] * 8)
            for f in ([0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]):
                F.append([c + i for i in f]); Z.append(ZONES["lace"])
            hz += 0.0008
    return V, F, Z, WB

def shoe_obj(s):
    V, F, Zn, WB = sneaker(s)
    m = bpy.data.meshes.new("Shoe_" + s); m.from_pydata(V, [], F); m.update(); m.validate()
    o = bpy.data.objects.new("Shoe_" + s, m); SC.collection.objects.link(o)
    za = m.attributes.new("zone", 'FLOAT', 'FACE'); za.data.foreach_set("value", [float(z) for z in Zn])
    wb = np.array(WB)
    for bn, w in (("foot_" + s, 1 - wb), ("ball_" + s, wb)):
        vg = o.vertex_groups.new(name=bn)
        for i, wv in enumerate(w):
            if wv > 1e-4: vg.add([i], float(wv), 'REPLACE')
    bm = bmesh.new(); bm.from_mesh(m); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(50): e.seam = True
    bm.to_mesh(m); bm.free()
    return o
shoes = [shoe_obj("l"), shoe_obj("r")]
for o in shoes: o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(55))

# ------------------------------------------------------------------ light copy and dense copy
def apply_mods(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    for md_ in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md_.name)

def dup(o, name):
    c = o.copy(); c.data = o.data.copy(); c.name = name; SC.collection.objects.link(c); return c

for o in (jeans, shirt):
    sm = o.modifiers.new("smooth", 'SMOOTH'); sm.factor = 0.5; sm.iterations = 4; apply_mods(o); o.data.shade_smooth()
highs = []
for o in (jeans, shirt, *shoes):
    h = dup(o, o.name + "_hi"); ss = h.modifiers.new("sub", 'SUBSURF'); ss.levels = 2 if o in shoes else 1; apply_mods(h); highs.append(h)

def fold_jeans(h):
    """knee wrinkles, whiskers at the hips, and the hem stacking on the shoe, pushed out along the normals"""
    m = h.data; n = len(m.vertices)
    p = np.empty(n * 3, np.float32); m.vertices.foreach_get("co", p); p = p.reshape(-1, 3)
    nn = np.empty(n * 3, np.float32); m.vertices.foreach_get("normal", nn); nn = nn.reshape(-1, 3)
    zz = p[:, 2]; rng = np.random.default_rng(7)
    ph = np.sin(p[:, 0] * 37 + 1.3) * 0.6 + np.sin(p[:, 1] * 29) * 0.5
    d = np.zeros(n, np.float32)
    knee = np.exp(-((zz - knee_z) / 0.075) ** 2) * (0.6 + 0.4 * (nn[:, 1] > 0))
    d += 0.0045 * knee * np.sin(zz * 2 * np.pi / 0.032 + ph * 2.0 + 0.8 * np.abs(p[:, 0]) * 40)
    stack = smoothstep(0.30, HEM + 0.01, zz)
    d += 0.0055 * stack * np.sin(zz * 2 * np.pi / 0.026 + ph * 2.6 + p[:, 0] * 30)
    hip = np.exp(-((zz - 0.74) / 0.05) ** 2) * (nn[:, 1] < -0.2)
    d += 0.0025 * hip * np.sin((zz + 0.6 * np.abs(p[:, 0])) * 2 * np.pi / 0.03)
    d += 0.0012 * np.sin(p[:, 0] * 90 + zz * 7) * np.sin(zz * 11 + p[:, 1] * 50)
    p += nn * d[:, None]; m.vertices.foreach_set("co", p.ravel()); m.update()
fold_jeans(highs[0])

def crease_shoes(h, s):
    m = h.data; n = len(m.vertices)
    p = np.empty(n * 3, np.float32); m.vertices.foreach_get("co", p); p = p.reshape(-1, 3)
    nn = np.empty(n * 3, np.float32); m.vertices.foreach_get("normal", nn); nn = nn.reshape(-1, 3)
    ank, tip = bone("foot_" + s), bone("ball_" + s, "tail")
    t = (ank[1] + 0.058 - p[:, 1]) / (ank[1] + 0.058 - tip[1] + 0.016)
    up = (p[:, 2] > 0.04) & (nn[:, 2] > 0.3)
    c = np.exp(-((t - 0.71) / 0.05) ** 2) * up
    d = -0.0012 * c * (np.sin(t * 2 * np.pi / 0.035 + np.abs(p[:, 0] - ank[0]) * 60) ** 2)
    p += nn * d[:, None]; m.vertices.foreach_set("co", p.ravel()); m.update()
crease_shoes(highs[2], "l"); crease_shoes(highs[3], "r")

# the light copy: jeans and shirt decimated, everything joined into one skinned mesh
for o, ratio in ((jeans, 0.62), (shirt, 0.3)):
    dm = o.modifiers.new("dec", 'DECIMATE'); dm.ratio = ratio; dm.use_collapse_triangulate = False
    dm.delimit = {'SEAM'}; apply_mods(o)

# ------------------------------------------------------------------ UVs: one atlas for everything
def unwrap(o, smart):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    if not o.data.uv_layers: o.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    if smart: bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0)
    else: bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0.0)
    bpy.ops.object.mode_set(mode='OBJECT')
for o in (jeans, shirt, *shoes):
    if not o.data.uv_layers: o.data.uv_layers.new(name="UVMap")
bpy.ops.object.select_all(action='DESELECT')
for o in (jeans, shirt, *shoes): o.select_set(True)
bpy.context.view_layer.objects.active = jeans; bpy.ops.object.join()
low = bpy.context.view_layer.objects.active; low.name = "LegsMesh"; low.data.name = "LegsMesh"
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(52), island_margin=0.0)
bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin=10.0 / 1024)
bpy.ops.object.mode_set(mode='OBJECT')
tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
log("legs triangles", tris)

# ------------------------------------------------------------------ materials for the bake
def load_G():
    """the small shader-graph builder from build_fountain.py"""
    src = open(os.path.join(HERE, "build_fountain.py"), encoding="utf8").read()
    a = src.index("class G:"); b = src.index("def srgb_mean_lum")
    ns = {"bpy": bpy, "np": np}; exec(src[a:b], ns); return ns["G"]
G = load_G()
DEN = lambda k: os.path.join(PH, "denim_fabric_04_%s_1k.jpg" % k)
LEA = lambda k: os.path.join(PH, "leather_white_%s_1k.jpg" % k)

def mat_legs():
    g = G("LegsBake"); p = g.obj(); zone = g.attr("zone")["Fac"]
    def is_z(k): return g.math('COMPARE', zone, float(ZONES[k]), 0.5)
    # denim: dark rinse indigo, the weave from the scan, a touch lighter where it is worn (thigh fronts, knees)
    dt = g.image(DEN("Diffuse"), g.scale(p, 3.2), box=True); dl = g.lum(dt)
    worn = g.noise(g.vmul(p, (16, 16, 2.2)), 1.0, 4.0)
    den = g.scale((0.010, 0.0145, 0.033), g.mad(g.math('DIVIDE', dl, 0.25), 0.7, 0.3))
    den = g.lerp(den, g.vmul(den, (1.35, 1.32, 1.22)), g.mul(g.smooth(0.42, 0.72, worn), 0.45))
    shirt = g.scale((0.022, 0.022, 0.025), g.mad(g.noise(p, 400.0, 2.0), 0.2, 0.9))
    lt = g.image(LEA("Diffuse"), g.scale(p, 6.0), box=True)
    leather = g.vmul(g.scale(lt, g.math('DIVIDE', 0.82, g.math('MAXIMUM', g.lum(lt), 0.2))), (0.86, 0.84, 0.80))
    sole = (0.80, 0.80, 0.78); outsole = (0.46, 0.45, 0.43); lace = (0.82, 0.82, 0.80); tab = (0.46, 0.47, 0.50)
    col = den
    for k, c in (("shirt", shirt), ("upper", leather), ("sole", sole), ("outsole", outsole), ("lace", lace), ("tab", tab)):
        col = g.lerp(col, c, is_z(k))
    rough = 0.86
    for k, r in (("shirt", 0.9), ("upper", 0.42), ("sole", 0.6), ("outsole", 0.8), ("lace", 0.85), ("tab", 0.5)):
        rough = g.lerpf(rough, r, is_z(k))
    # surface: the denim twill and the leather grain, as bumps
    dh = g.mul(g.lum(g.image(DEN("Diffuse"), g.scale(p, 3.2), box=True)), is_z("jeans"))
    lh = g.mul(g.lum(lt), g.add(is_z("upper"), is_z("tab")))
    sh = g.mul(g.noise(g.vmul(p, (2, 2, 900)), 1.0, 1.0), is_z("sole"))
    height = g.add(g.add(g.mul(dh, 0.8), g.mul(lh, 0.5)), g.mul(sh, 0.3))
    m = g.output(col, rough, height, strength=0.25, dist=0.0008)
    # a switch, so the same graph can also bake a mask of the denim
    sw = g.node("ShaderNodeValue"); sw.name = "MASK"; sw.outputs[0].default_value = 0.0
    p_ = [n for n in g.nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]
    mixed = g.lerp(p_.inputs["Base Color"].links[0].from_socket, g.vm('ADD', (0, 0, 0), g.vmul((1, 1, 1), g.mul(is_z("jeans"), 1.0))), sw.outputs[0])
    g.nt.links.new(mixed, p_.inputs["Base Color"])
    return m
MB_ = mat_legs()
for h in highs: h.data.materials.clear(); h.data.materials.append(MB_)
low.data.materials.clear(); low.data.materials.append(bpy.data.materials.new("Legs")); low.data.materials[0].use_nodes = True

# ------------------------------------------------------------------ bake
def bake(kind, size, samples=8):
    img = bpy.data.images.new("legs_" + kind, size, size, alpha=True, float_buffer=True)
    img.colorspace_settings.name = 'Linear Rec.709' if kind == "color" else 'Non-Color'
    img.pixels.foreach_set(np.zeros(size * size * 4, np.float32))
    nt = low.data.materials[0].node_tree
    n = nt.nodes.get("BAKE") or nt.nodes.new("ShaderNodeTexImage"); n.name = "BAKE"; n.image = img; nt.nodes.active = n
    bpy.ops.object.select_all(action='DESELECT')
    for h in highs: h.select_set(kind != "position")
    low.select_set(True); bpy.context.view_layer.objects.active = low
    bk = SC.render.bake; bk.use_selected_to_active = kind != "position"; bk.cage_extrusion = 0.012; bk.max_ray_distance = 0.03
    bk.margin = 16; bk.margin_type = 'EXTEND'; SC.cycles.samples = samples
    if kind in ("color", "mask"):
        bk.use_pass_direct = False; bk.use_pass_indirect = False; bk.use_pass_color = True; bpy.ops.object.bake(type='DIFFUSE')
    elif kind == "normal": bk.normal_space = 'TANGENT'; bpy.ops.object.bake(type='NORMAL')
    elif kind == "position":
        SC.cycles.samples = 1; bpy.ops.object.bake(type='POSITION')
    else: bpy.ops.object.bake(type=kind.upper())
    a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); bpy.data.images.remove(img)
    log("baked", kind); return a.reshape(size, size, 4)

S = 2048
col = bake("color", S); rough = bake("roughness", S); nrm = bake("normal", S)
world.light_settings.distance = 0.05; ao = bake("ao", S, 64)
MB_.node_tree.nodes["MASK"].outputs[0].default_value = 1.0; jm = bake("mask", S)
pos = bake("position", S)
log("texels the bake missed", int(((col[..., 3] > 0.5) & (col[..., :3].sum(-1) < 1e-5)).sum()))

# ------------------------------------------------------------------ stitches where real jeans have them
# found from each texel's place on the body: the outseam, the flat-felled inseam (two rows), and the hem
filled = col[..., 3] > 0.5
den = (jm[..., 0] > 0.5) & filled
P = pos[..., :3]; sgn = np.where(P[..., 0] > 0, 1.0, -1.0)
cx_ = np.zeros(P.shape[:2]); cy_ = np.zeros(P.shape[:2])
for s_, side in ((1.0, "l"), (-1.0, "r")):
    h, k, a = bone("thigh_" + side), bone("calf_" + side), bone("foot_" + side)
    m_ = sgn == s_; zz = P[..., 2][m_]
    cx_[m_] = np.interp(zz, [a[2], k[2], h[2]], [a[0], k[0], h[0]]); cy_[m_] = np.interp(zz, [a[2], k[2], h[2]], [a[1], k[1], h[1]])
dx_, dy_ = (P[..., 0] - cx_) * sgn, P[..., 1] - cy_
r_ = np.hypot(dx_, dy_); ang = np.arctan2(dx_, -dy_)                     # 0 front, +pi/2 outside, -pi/2 inside
out_mm = r_ * (ang - np.pi / 2) * 1000; in_mm = r_ * (ang + np.pi / 2) * 1000
hem_z = HEM - 0.040 + 0.022 * np.maximum(0, np.cos(ang))
hem_mm = (P[..., 2] - hem_z) * 1000
W_MM = 0.55
dash_v = ((P[..., 2] / 0.0055) % 1.0) < 0.62; dash_h = ((r_ * ang / 0.0055) % 1.0) < 0.62
legs_ = den & (P[..., 2] < WAIST - 0.08) & (P[..., 2] > HEM - 0.05)
line = legs_ & dash_v & ((np.abs(out_mm + 4.0) < W_MM) | (np.abs(in_mm - 3.5) < W_MM) | (np.abs(in_mm - 9.5) < W_MM))
line |= legs_ & dash_h & (np.abs(hem_mm - 13.0) < W_MM)
seam = legs_ & ((np.abs(out_mm) < 0.9) | (np.abs(in_mm) < 0.9) | (np.abs(hem_mm - 2.0) < 0.9))
thread = np.array([0.50, 0.30, 0.075], np.float32)
c = col[..., :3] * (0.62 + 0.38 * ao[..., :1])
c[line] = thread
c[seam] *= 0.6                                            # the seam itself, tucked in
nn = nrm[..., :3].copy(); nn[line] = nn[line] * 0.5 + np.array([0.5, 0.5, 1.0]) * 0.5
log("stitched texels", int(line.sum()))

# ------------------------------------------------------------------ write textures
def box_blur(a, r):
    for _ in range(2):
        for ax in (0, 1):
            cc = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(a.ndim)], mode='edge'), axis=ax)
            a = (np.take(cc, range(2 * r + 1, cc.shape[ax]), axis=ax) - np.take(cc, range(0, cc.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)
    return a
def downsize(a, n): f = a.shape[0] // n; return a.reshape(n, f, n, f, -1).mean((1, 3))
def fill_empty(a, m, rounds=40):
    a = a.copy(); m = m.astype(np.float32)
    for _ in range(rounds):
        s = box_blur(a * m[..., None], 3); w = box_blur(m, 3); g_ = (w > 1e-3) & (m < 0.5)
        if not g_.any(): break
        a[g_] = s[g_] / w[g_][..., None]; m[g_] = 1
    if (m < 0.5).any(): a[m < 0.5] = a[m > 0.5].mean(0)
    return a
def to_srgb(v): v = np.clip(v, 0, 1); return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)
def save(a, path):
    h, w = a.shape[:2]; img = bpy.data.images.new(os.path.basename(path), w, h, alpha=False); img.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((h, w, 4), np.float32); rgba[..., :3] = a; img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path; img.file_format = 'PNG'; img.save(); bpy.data.images.remove(img)
mask1k = downsize(filled[..., None].astype(np.float32), 1024)[..., 0] > 0.25
def shrink(a): m = filled[..., None].astype(np.float32); return downsize(a * m, 1024) / np.maximum(downsize(m, 1024), 1e-6)
for name, a, enc in (("color", c, to_srgb), ("normal", nn, None), ("rough", np.repeat(rough[..., :1], 3, -1), None)):
    f = fill_empty(shrink(a), mask1k)
    for n in (1024, 512):
        d = downsize(f, n) if n != 1024 else f
        save(enc(d) if enc else d, os.path.join(TEX, "legs_%s_%d.png" % (name, n)))
log("wrote textures")

# ------------------------------------------------------------------ the rig: only the leg bones
for h in highs: bpy.data.objects.remove(h)
bpy.data.objects.remove(body)
bpy.ops.object.select_all(action='DESELECT'); rig.select_set(True); bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for eb in list(rig.data.edit_bones):
    if eb.name not in KEEP: rig.data.edit_bones.remove(eb)
bpy.ops.object.mode_set(mode='OBJECT')
for vg in list(low.vertex_groups):
    if vg.name not in KEEP: low.vertex_groups.remove(vg)
for m_ in list(low.modifiers): low.modifiers.remove(m_)
am = low.modifiers.new("Armature", 'ARMATURE'); am.object = rig
low.parent = rig
for a_ in [a.name for a in low.data.attributes if a.name == "zone"]: low.data.attributes.remove(low.data.attributes[a_])
nb = len(rig.data.bones); log("bones kept", [b.name for b in rig.data.bones])

bpy.ops.object.select_all(action='DESELECT'); rig.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "legs.glb"), export_format='GLB', use_selection=True, export_skins=True,
                          export_animations=False, export_materials='EXPORT', export_image_format='NONE', export_yup=True,
                          export_texcoords=True, export_normals=True, export_apply=False, export_def_bones=False)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "legs.blend"))
log("exported legs.glb")
