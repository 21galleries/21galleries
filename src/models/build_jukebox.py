# Jukebox for the gallery, from a photogrammetry scan (src/models/source/jukebox_scan.glb, not published).
# Cleans the scan (drops the floor patch, the four drum risers and cables), levels and scales it to 1.5 m,
# decimates to ~70k triangles, and bakes colour + normal (2048, dilated 24 px) from the full scan.
# Also writes a material mask (R = red tube glass, G = metal trim, B = screen glass) and the
# screen / tube positions for the site.
# Run: blender -b -P src/models/build_jukebox.py, then python3 src/models/clean_jukebox.py (a new UV layout and clean paint)
import bpy, bmesh, math, json, os, time
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "source", "jukebox_scan.glb")
OUT = os.path.join(HERE, "work", "jukebox"); os.makedirs(OUT, exist_ok=True)
TEX = os.path.join(HERE, "work", "tex"); os.makedirs(TEX, exist_ok=True)
T0 = time.time()
def log(*a): print("[jukebox %4ds]" % (time.time() - T0), *a, flush=True)

HEIGHT = 1.50          # a real jukebox is about 1.5 m
ZCUT = 0.242           # just above the plinth's underside, clear of the risers' rims
ANG = 61.0             # the body's long axis in the scan (degrees from +X)
CEN = (0.038, 0.031)   # the body's centre in the scan
U_HALF, V_LO, V_HI = 0.445, -0.235, 0.305   # footprint in body axes (u = width, v = depth, front at -v)
TARGET_TRIS = 72000
RES = 2048

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
scans = [o for o in bpy.data.objects if o.type == 'MESH']
for o in scans:
    o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix()
bpy.ops.object.select_all(action='DESELECT')
for o in scans: o.select_set(True)
bpy.context.view_layer.objects.active = scans[0]
bpy.ops.object.join()
scan = bpy.context.view_layer.objects.active; scan.name = "Scan"
log("scan tris", sum(len(p.vertices) - 2 for p in scan.data.polygons))

# --- body axes: rotate so the front faces -Y in Blender (+Z in three.js), centre on the origin
a = math.radians(ANG)
to_body = Matrix.Rotation(-a, 4, 'Z') @ Matrix.Translation((-CEN[0], -CEN[1], 0))   # u along X, v along Y
face_front = Matrix.Rotation(0, 4, 'Z')   # front is at -v = -Y already
scan.data.transform(face_front @ to_body)

# --- cut away everything that is not the jukebox
bm = bmesh.new(); bm.from_mesh(scan.data)
dead = [v for v in bm.verts if v.co.z < ZCUT - 0.004 or abs(v.co.x) > U_HALF or v.co.y < V_LO or v.co.y > V_HI]
bmesh.ops.delete(bm, geom=dead, context='VERTS')
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, ZCUT), plane_no=(0, 0, 1), clear_inner=True)
# weld the scan's texture-seam splits first, so the only loose pieces left are real specks
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0004)
# keep only big connected pieces (drops cable ends and specks)
bm.verts.ensure_lookup_table()
seen = set(); parts = []
for v in bm.verts:
    if v in seen: continue
    stack = [v]; part = []; seen.add(v)
    while stack:
        x = stack.pop(); part.append(x)
        for e in x.link_edges:
            y = e.other_vert(x)
            if y not in seen: seen.add(y); stack.append(y)
    parts.append(part)
parts.sort(key=len, reverse=True)
log("pieces", len(parts), "largest", [len(p) for p in parts[:6]])
junk = [v for p in parts if len(p) < 0.002 * len(parts[0]) for v in p]
bmesh.ops.delete(bm, geom=junk, context='VERTS')
# fill holes: small scan holes, plus the open bottom of the plinth
edges = [e for e in bm.edges if e.is_boundary]
log('open edges', len(edges))
ol = bm.faces.layers.int.new("scanned")
for f in bm.faces: f[ol] = 1   # faces made by the hole fill keep 0: no texture, so they stay out of the bake source
bmesh.ops.holes_fill(bm, edges=edges, sides=600)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bm.to_mesh(scan.data); bm.free()
log("clean tris", sum(len(p.vertices) - 2 for p in scan.data.polygons))

# --- level: fit a plane to the plinth's lower rim and tilt it flat
P = np.array([v.co[:] for v in scan.data.vertices])
rim = P[(P[:, 2] < ZCUT + 0.03)]
A = np.c_[rim[:, 0], rim[:, 1], np.ones(len(rim))]
k, *_ = np.linalg.lstsq(A, rim[:, 2], rcond=None)
n = Vector((-k[0], -k[1], 1)).normalized()
log("plinth tilt (deg)", round(math.degrees(n.angle(Vector((0, 0, 1)))), 3))
lev = n.rotation_difference(Vector((0, 0, 1))).to_matrix().to_4x4()
scan.data.transform(lev)
P = np.array([v.co[:] for v in scan.data.vertices])
zmin, zmax = P[:, 2].min(), P[:, 2].max()
s = HEIGHT / (zmax - zmin)
cx, cy = (P[:, 0].min() + P[:, 0].max()) / 2, (P[:, 1].min() + P[:, 1].max()) / 2
scan.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation((-cx, -cy, -zmin)))
P = np.array([v.co[:] for v in scan.data.vertices])
log("size (m) w %.3f d %.3f h %.3f, scale %.3f" % tuple(list(P.max(0) - P.min(0)) + [s]))

# --- low-poly copy
low = scan.copy(); low.data = scan.data.copy(); low.name = "Jukebox"
bpy.context.scene.collection.objects.link(low)
tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
d = low.modifiers.new("dec", 'DECIMATE'); d.ratio = TARGET_TRIS / tris; d.use_collapse_triangulate = True
bpy.context.view_layer.objects.active = low
bpy.ops.object.select_all(action='DESELECT'); low.select_set(True)
bpy.ops.object.modifier_apply(modifier="dec")
low.data.materials.clear()
while low.data.uv_layers: low.data.uv_layers.remove(low.data.uv_layers[0])
low.data.uv_layers.new(name="UVMap")
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(78), island_margin=0.0, area_weight=0.0, correct_aspect=True)
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=0.007, rotate=True, shape_method='CONCAVE')
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.shade_smooth()
# the bake source keeps its holes: a ray through one misses, and the miss is filled from its neighbours
bm = bmesh.new(); bm.from_mesh(scan.data); ol = bm.faces.layers.int.get("scanned")
fill = [f for f in bm.faces if not f[ol]]; log("hole-fill faces left out of the bake source", len(fill))
bmesh.ops.delete(bm, geom=fill, context='FACES'); bm.to_mesh(scan.data); bm.free()
log("low tris", sum(len(p.vertices) - 2 for p in low.data.polygons))

# --- bake from the full scan
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 4; sc.cycles.device = 'GPU'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for dv in pr.devices: dv.use = True
except Exception as e: log("gpu", e)
# scan materials: emit their texture so the bake is the plain colour
for m in scan.data.materials:
    nt = m.node_tree; img = next(nd for nd in nt.nodes if nd.type == 'TEX_IMAGE')
    out = next(nd for nd in nt.nodes if nd.type == 'OUTPUT_MATERIAL')
    em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(img.outputs[0], em.inputs[0]); nt.links.new(em.outputs[0], out.inputs[0])
mat = bpy.data.materials.new("Jukebox"); mat.use_nodes = True; low.data.materials.append(mat)
nt = mat.node_tree
def bake(kind, name, colorspace):
    im = bpy.data.images.new(name, RES, RES, alpha=True, float_buffer=(kind == 'NORMAL'))
    im.pixels[:] = np.zeros(RES * RES * 4, np.float32)   # alpha 0 = a texel the bake never reached
    im.colorspace_settings.name = colorspace
    nd = nt.nodes.new('ShaderNodeTexImage'); nd.image = im; nt.nodes.active = nd
    bpy.ops.object.select_all(action='DESELECT'); scan.select_set(True); low.select_set(True)
    bpy.context.view_layer.objects.active = low
    b = sc.render.bake; b.use_selected_to_active = True; b.cage_extrusion = 0.03; b.max_ray_distance = 0.09; b.margin = 24; b.margin_type = 'EXTEND'
    if kind == 'NORMAL': b.normal_space = 'TANGENT'
    bpy.ops.object.bake(type=kind)
    return im
col = bake('EMIT', "jb_color", 'sRGB'); log("baked colour")
nor = bake('NORMAL', "jb_normal", 'Non-Color'); log("baked normal")

def arr(im): a = np.array(im.pixels[:], dtype=np.float32).reshape(RES, RES, 4); return a
def heal(im, flat):
    # fill every texel the bake missed (alpha 0) from its baked neighbours, then pad 24+ px past the islands
    a = arr(im); ok = a[..., 3] > 0.5; log(im.name, "missed texels inside the bake:", int((~ok).sum()))
    rgb = a[..., :3] * ok[..., None]; w = ok.astype(np.float32)
    for i in range(64):
        if w.min() > 0: break
        S = np.zeros_like(rgb); N = np.zeros_like(w)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            S += np.roll(rgb * w[..., None], (dy, dx), (0, 1)); N += np.roll(w, (dy, dx), (0, 1))
        grow = (w == 0) & (N > 0)
        rgb[grow] = S[grow] / N[grow][:, None]; w[grow] = 1
    if flat is not None: rgb[w == 0] = flat
    a[..., :3] = rgb; a[..., 3] = 1; im.pixels[:] = a.ravel(); return a
cover = arr(col)[..., 3] > 0.5; log("texels used by the islands %.1f%%" % (100 * cover.mean()))
heal(col, (0.5, 0.45, 0.42)); heal(nor, (0.5, 0.5, 1.0))
C = arr(col)[..., :3]
# covered texels: count what the bake reached (unreached texels stay pure black before dilation)
# material mask from colour: red tube glass, warm/grey metal trim, blue-ish screen glass
mx, mn = C.max(-1), C.min(-1); sat = (mx - mn) / np.maximum(mx, 1e-4)
r, g, b_ = C[..., 0], C[..., 1], C[..., 2]
d = np.maximum(mx - mn, 1e-4)
hue = np.where(mx == r, ((g - b_) / d) % 6, np.where(mx == g, (b_ - r) / d + 2, (r - g) / d + 4)) * 60
def band(x, lo, hi, soft): return np.clip((x - lo) / soft + 1, 0, 1) * np.clip((hi - x) / soft + 1, 0, 1)
redh = np.maximum(band(hue, -1, 14, 6), band(hue, 340, 361, 6))
red = redh * np.clip((sat - 0.55) / 0.15, 0, 1) * np.clip((mx - 0.35) / 0.15, 0, 1)
gold = band(hue, 30, 58, 6) * np.clip((sat - 0.38) / 0.12, 0, 1) * np.clip((mx - 0.18) / 0.1, 0, 1) * np.clip((0.9 - mx) / 0.1, 0, 1)
screen = band(hue, 195, 235, 10) * np.clip((sat - 0.35) / 0.15, 0, 1) * np.clip((mx - 0.4) / 0.15, 0, 1)
M = np.zeros((RES, RES, 4), np.float32); M[..., 0] = red; M[..., 1] = gold; M[..., 2] = screen; M[..., 3] = 1
mk = bpy.data.images.new("jb_mask", RES, RES, alpha=False); mk.colorspace_settings.name = 'Non-Color'; mk.pixels[:] = M.ravel()
log("mask coverage red %.3f metal %.3f screen %.3f" % (red.mean(), gold.mean(), screen.mean()))

for im, nm in ((col, "jukebox_color_2048"), (nor, "jukebox_normal_2048"), (mk, "jukebox_mask_2048")):
    im.filepath_raw = os.path.join(TEX, nm + ".png"); im.file_format = 'PNG'
    if im.is_float: im.use_half_precision = False
    im.save()

# --- where the screen and tubes are, for the site (in three.js axes: x, y up, z towards the front)
def where(mask, thr):
    me = low.data; uv = me.uv_layers.active.data
    pts = []
    for p in me.polygons:
        u = sum((uv[li].uv for li in p.loop_indices), Vector((0, 0))) / len(p.loop_indices)
        x, y = min(RES - 1, int(u.x * RES)), min(RES - 1, int(u.y * RES))
        if mask[y, x] > thr: pts.append((p.center.copy(), p.normal.copy(), p.area))
    return pts
info = {}
sp = [q for q in where(screen, 0.7) if -q[1].y > 0.6 and 0.75 < q[0].z < 1.15]
if sp:
    w = sum(a for _, _, a in sp); c = sum((p * a for p, _, a in sp), Vector()) / w; n = sum((q * a for _, q, a in sp), Vector()).normalized()
    xs = [p.x for p, _, _ in sp]; zs = [p.z for p, _, _ in sp]
    info["screen"] = {"c": [c.x, c.z, -c.y], "n": [n.x, n.z, -n.y], "w": max(xs) - min(xs), "h": max(zs) - min(zs)}
tp = where(red, 0.5)
if tp:
    L = [p for p, _, _ in tp if p.x < 0]; R = [p for p, _, _ in tp if p.x >= 0]
    def avg(q): v = sum(q, Vector()) / len(q); return [v.x, v.z, -v.y]
    info["tubes"] = [avg(L), avg(R)] if L and R else [avg([p for p, _, _ in tp])]
P = np.array([v.co[:] for v in low.data.vertices])
info["size"] = [float(np.ptp(P[:, 0])), float(np.ptp(P[:, 2])), float(np.ptp(P[:, 1]))]
json.dump(info, open(os.path.join(OUT, "jukebox.json"), "w"), indent=1)
log("info", json.dumps(info))

# --- export the low mesh only
bpy.ops.object.select_all(action='DESELECT'); low.select_set(True); bpy.context.view_layer.objects.active = low
for nd in list(nt.nodes):
    if nd.type == 'TEX_IMAGE': nt.nodes.remove(nd)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "jukebox.glb"), use_selection=True, export_format='GLB',
    export_materials='PLACEHOLDER', export_normals=True, export_texcoords=True, export_apply=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "jukebox.blend"))
log("done")
