"""The fountain and the duck sculpture, from the two Polycam scans in source/ (CC BY 4.0, see CREDITS.md).

    blender -b -P src/models/build_fountain.py

Fountain scan ("Texas State aquarium otter sculpture" by EnforcR):
  levelled and centred; the otter sculpture, the ground apron and the scanned water surface are cut away;
  the pedestal top is capped flat; a clean basin floor is modelled under the water; scaled 1.4x;
  decimated, with colour and normal maps baked from the full scan, and the stone given a light limestone finish.
Ducks scan ("Wooden Ducks from Croatia" by Schuetze2000):
  the two ducks are nudged closer together so they fit the pedestal, scaled to about 1 m tall,
  decimated with baked colour and normal maps, and stood on a small oak plinth shaped like the pedestal top.
Writes work/fountain.blend (used by build_world.py) and work/tex/*.png.
"""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "source")
WORK = os.path.join(HERE, "work"); TEX = os.path.join(WORK, "tex")
os.makedirs(TEX, exist_ok=True)

# measured from the scan (measure.py): the hexagon's centre, ground height, and the direction of one face's normal
C = Vector((-0.328, 0.3303)); Z0 = -1.297; HEX_OFF = 29.0
S = 1.4                                     # the fountain is scaled up so the ducks have room on the pedestal
TOP = 0.705                                 # pedestal top, in scan metres above the ground
WATER_CUT = 0.25                            # the scanned water surface lies below this
BASIN_FLOOR = 0.06
DUCK_H = 0.96                               # metres, boots to hat

def hexd(x, y, off=HEX_OFF):
    return max(x*math.cos(math.radians(off + 60*i)) + y*math.sin(math.radians(off + 60*i)) for i in range(6))

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
    sc.cycles.samples = 4; sc.render.bake.margin = 8

def import_glb(path, name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path, merge_vertices=True)
    o = [x for x in bpy.data.objects if x not in before and x.type == 'MESH'][0]
    o.name = name
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    o.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for x in [x for x in bpy.data.objects if x not in before and x != o]: bpy.data.objects.remove(x)
    return o

def edit(o, fn):
    me = o.data; bm = bmesh.new(); bm.from_mesh(me)
    fn(bm); bm.to_mesh(me); bm.free(); me.update()

def drop_small_islands(bm, keep_faces=300):
    bm.faces.ensure_lookup_table(); seen = set(); kill = []
    for f in bm.faces:
        if f in seen: continue
        isle = []; stack = [f]; seen.add(f)
        while stack:
            g = stack.pop(); isle.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen: seen.add(h); stack.append(h)
        if len(isle) < keep_faces: kill += isle
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    return len(kill)

def hex_ring(bm, ap_in, ap_out, z, off, mat=0):
    """a flat hexagonal ring between two apothems (ap_in = 0 gives a full hexagon)"""
    R = lambda a: a/math.cos(math.radians(30))
    P = lambda a, i: (R(a)*math.cos(math.radians(off + 30 + 60*i)), R(a)*math.sin(math.radians(off + 30 + 60*i)), z)
    if ap_in <= 0:
        f = bm.faces.new([bm.verts.new(P(ap_out, i)) for i in range(6)]); f.material_index = mat; return
    for i in range(6):
        v = [bm.verts.new(p) for p in (P(ap_in, i), P(ap_out, i), P(ap_out, i+1), P(ap_in, i+1))]
        bm.faces.new(v).material_index = mat

def hex_wall(bm, ap0, ap1, z0, z1, off, inward, mat=0):
    """a hexagonal band of wall from apothem ap0 at z0 to ap1 at z1, facing in or out"""
    R = lambda a: a/math.cos(math.radians(30))
    P = lambda a, i, z: (R(a)*math.cos(math.radians(off + 30 + 60*i)), R(a)*math.sin(math.radians(off + 30 + 60*i)), z)
    for i in range(6):
        q = [bm.verts.new(p) for p in (P(ap0, i, z0), P(ap0, i+1, z0), P(ap1, i+1, z1), P(ap1, i, z1))]
        f = bm.faces.new(q if not inward else q[::-1]); f.material_index = mat

def bake_maps(high, low, prefix, size, extrusion, ray):
    """colour and tangent-space normal from the full scan onto the decimated mesh"""
    sc = bpy.context.scene
    imgs = {}
    for kind in ("color", "normal"):
        img = bpy.data.images.new(prefix + "_" + kind, size, size, alpha=False, float_buffer=(kind == "normal"))
        if kind == "normal": img.colorspace_settings.name = 'Non-Color'
        mat = low.data.materials[0]; nt = mat.node_tree
        for n in [n for n in nt.nodes if n.name.startswith("BAKE_")]: nt.nodes.remove(n)
        node = nt.nodes.new("ShaderNodeTexImage"); node.name = "BAKE_" + kind; node.image = img
        nt.nodes.active = node
        bpy.ops.object.select_all(action='DESELECT'); high.select_set(True); low.select_set(True)
        bpy.context.view_layer.objects.active = low
        sc.render.bake.use_selected_to_active = True; sc.render.bake.cage_extrusion = extrusion; sc.render.bake.max_ray_distance = ray
        if kind == "color":
            sc.render.bake.use_pass_direct = False; sc.render.bake.use_pass_indirect = False; sc.render.bake.use_pass_color = True
            bpy.ops.object.bake(type='DIFFUSE')
        else:
            sc.render.bake.normal_space = 'TANGENT'
            bpy.ops.object.bake(type='NORMAL')
        imgs[kind] = img
    return imgs

def bake_position(o, size):
    """world position of every texel of o's own UV layout"""
    img = bpy.data.images.new(o.name + "_pos", size, size, alpha=False, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    nt = o.data.materials[0].node_tree
    for n in [n for n in nt.nodes if n.name.startswith("BAKE_")]: nt.nodes.remove(n)
    node = nt.nodes.new("ShaderNodeTexImage"); node.name = "BAKE_pos"; node.image = img; nt.nodes.active = node
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    sc = bpy.context.scene; sc.render.bake.use_selected_to_active = False
    n = sc.cycles.samples; sc.cycles.samples = 1          # a position bake adds samples up instead of averaging them
    bpy.ops.object.bake(type='POSITION'); sc.cycles.samples = n
    return px(img)[..., :3]

def px(img):
    a = np.array(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], 4)
    return a

def save_png(arr, path, colorspace='sRGB'):
    h, w = arr.shape[:2]
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.ascontiguousarray(arr, dtype=np.float32).ravel())
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    return img

def box_blur(a, r):
    """separable box blur (twice = roughly gaussian) on an H x W array"""
    for _ in range(2):
        for ax in (0, 1):
            c = np.cumsum(np.pad(a, [(r+1, r) if i == ax else (0, 0) for i in range(a.ndim)], mode='edge'), axis=ax)
            a = (np.take(c, range(2*r+1, c.shape[ax]), axis=ax) - np.take(c, range(0, c.shape[ax]-2*r-1), axis=ax)) / (2*r+1)
    return a

def downsize(arr, n):
    h, w = arr.shape[:2]; f = h // n
    return arr.reshape(n, f, n, f, -1).mean(axis=(1, 3))

def shrink(arr, mask, n):
    """average down to n x n, counting only baked texels"""
    m = mask.astype(np.float32)[..., None]
    a = downsize(arr * m, n); w = downsize(m, n)
    return a / np.maximum(w, 1e-6), w[..., 0] > 0.2

def fill_empty(arr, mask, rounds=20):
    """spread colour into the empty space between UV islands so mip levels don't bleed black"""
    a = arr.copy(); m = mask.astype(np.float32)
    for _ in range(rounds):
        s = box_blur(a * m[..., None], 2); w = box_blur(m, 2)
        grow = (w > 1e-3) & (m < 0.5)
        a[grow] = s[grow] / w[grow][..., None]; m[grow] = 1
    return a

# ------------------------------------------------------------------ fountain
reset()
hi = import_glb(os.path.join(SRC, "Texas_State_aquarium_otter_sculpture_.glb"), "FountainScan")
hi.data.transform(Matrix.Translation((-C.x, -C.y, -Z0)))
rot = math.radians(270 - (HEX_OFF + 240))   # turn it so one flat face points at -Y (towards the entrance)
hi.data.transform(Matrix.Rotation(rot, 4, 'Z')); OFF = HEX_OFF + math.degrees(rot)

def clean(bm):
    # 1. the otters: cut the pedestal flat at its top and cap it
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, TOP), plane_no=(0, 0, 1), clear_outer=True)
    cut = [e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
    # 2. the ground apron and 3. the scanned water surface
    kill = []
    for f in bm.faces:
        c = f.calc_center_median(); d = hexd(c.x, c.y, OFF)
        if d > 1.385 and c.z < 0.06: kill.append(f)
        elif 0.47 < d < 1.115 and c.z < WATER_CUT: kill.append(f)
        elif d > 1.6: kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]; bmesh.ops.delete(bm, geom=loose, context='VERTS')
    n = drop_small_islands(bm)
    # fill the cap on the pedestal and any small holes in the scan
    top_edges = [e for e in bm.edges if e.is_boundary and all(v.co.z > TOP - 0.004 for v in e.verts)]
    if top_edges:
        res = bmesh.ops.holes_fill(bm, edges=top_edges, sides=0)
        for f in res['faces']:
            for v in f.verts: v.co.z = TOP
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=40)
    print("fountain: dropped", n, "faces in small islands")
edit(hi, clean)

# the clean basin under the water: floor, and the inner wall and pedestal carried down to it
basin = bpy.data.meshes.new("FountainBasin")
bm = bmesh.new()
hex_ring(bm, 0.0, 1.13, BASIN_FLOOR, OFF)                                       # floor (the pedestal stands on it)
hex_wall(bm, 1.13, 1.13, BASIN_FLOOR - 0.01, WATER_CUT + 0.02, OFF, inward=True)  # inner face of the curb
hex_wall(bm, 0.52, 0.47, BASIN_FLOOR - 0.01, WATER_CUT + 0.02, OFF, inward=False) # foot of the pedestal
bm.to_mesh(basin); bm.free()
bo = bpy.data.objects.new("FountainBasin", basin); bpy.context.scene.collection.objects.link(bo)

for o in (hi, bo): o.data.transform(Matrix.Scale(S, 4))

# decimated copy for the site
low = hi.copy(); low.data = hi.data.copy(); low.name = "FountainStone"; bpy.context.scene.collection.objects.link(low)
print("fountain high tris", sum(len(p.vertices) - 2 for p in hi.data.polygons))
dec = low.modifiers.new("dec", 'DECIMATE'); dec.ratio = 26000 / sum(len(p.vertices) - 2 for p in hi.data.polygons)
bpy.context.view_layer.objects.active = low; bpy.ops.object.select_all(action='DESELECT'); low.select_set(True)
bpy.ops.object.modifier_apply(modifier="dec")
while low.data.uv_layers: low.data.uv_layers.remove(low.data.uv_layers[0])
low.data.uv_layers.new(name="UVMap")
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, scale_to_bounds=True)
bpy.ops.object.mode_set(mode='OBJECT')
low.data.materials.clear(); m = bpy.data.materials.new("FountainStone"); m.use_nodes = True; low.data.materials.append(m)
print("fountain low tris", sum(len(p.vertices) - 2 for p in low.data.polygons))
imgs = bake_maps(hi, low, "fountain", 4096, 0.03, 0.08)

# a light, clean limestone finish that keeps the scan's carving, joints and wear
col = px(imgs["color"])[..., :3]
filled4 = col.sum(-1) > 1e-4
col, filled = shrink(col, filled4, 2048)
col = fill_empty(col, filled)
lum = col @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
# the aquarium's bronze plaques on the curb: thick dark patches (thin joints don't survive the opening). Paint stone over them.
pos = bake_position(low, 4096)
pos, _ = shrink(pos, filled4, 2048)
on_top = (np.abs(pos[..., 2] - 0.36*S) < 0.05) & filled
hd = np.max(np.stack([pos[..., 0]*math.cos(math.radians(OFF + 60*i)) + pos[..., 1]*math.sin(math.radians(OFF + 60*i)) for i in range(6)]), axis=0)
on_top &= (hd > 1.10*S) & (hd < 1.40*S)
print("pos z range", float(pos[...,2][filled].min()), float(pos[...,2][filled].max()), "on_top", int(on_top.sum()), "median top lum", float(np.median(lum[on_top])) if on_top.any() else -1, "p5", float(np.percentile(lum[on_top],5)) if on_top.any() else -1)
dark = (on_top & (lum < 0.6 * np.median(lum[on_top]))).astype(np.float32)
print("dark", int(dark.sum()))
thick = box_blur(dark, 4) > 0.75
plaque = box_blur(thick.astype(np.float32), 6) > 0.02
print("fountain: plaque texels painted over", int(plaque.sum()))
col = fill_empty(col, filled & ~plaque, rounds=40)
lum = col @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
local = box_blur(lum, 12); detail = np.clip(lum / np.maximum(local, 1e-3), 0.55, 1.5)
broad = np.clip(local / np.median(local[filled]), 0.75, 1.25)
tone = np.array([0.62, 0.585, 0.53], dtype=np.float32)       # linear albedo: pale warm limestone
out = tone * (detail ** 0.85)[..., None] * (0.92 + 0.08 * broad)[..., None]
out = np.clip(out, 0, 1)
for n in (2048, 1024):
    d = downsize(out, n); save_png(np.dstack([d, np.ones(d.shape[:2])]), os.path.join(TEX, f"fountain_color_{n}.png"))
nrm = px(imgs["normal"])[..., :3]; nrm, f2 = shrink(nrm, nrm.sum(-1) > 1e-4, 2048); nrm = fill_empty(nrm, f2)
for n in (2048, 1024):
    d = downsize(nrm, n); save_png(np.dstack([d, np.ones(d.shape[:2])]), os.path.join(TEX, f"fountain_normal_{n}.png"), 'Non-Color')

# ------------------------------------------------------------------ ducks
dh = import_glb(os.path.join(SRC, "Wooden_Ducks_from_Croatia_.glb"), "DucksScan")
def split_ducks(bm):
    """move the natural-wood duck (the one on +x) closer to the turquoise one and a little behind it"""
    bm.faces.ensure_lookup_table(); seen = set(); parts = []
    for f in bm.faces:
        if f in seen: continue
        isle = set(); stack = [f]; seen.add(f)
        while stack:
            g = stack.pop(); isle.add(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen: seen.add(h); stack.append(h)
        parts.append(isle)
    moved = 0
    for isle in parts:
        vs = {v for f in isle for v in f.verts}
        cx = sum(v.co.x for v in vs) / len(vs)
        if cx > 0.045:
            for v in vs: v.co.x -= 0.062; v.co.y += 0.035
            moved += 1
    print("ducks: parts", len(parts), "moved", moved)
edit(dh, split_ducks)
co = [v.co for v in dh.data.vertices]
mnx = min(c.x for c in co); mxx = max(c.x for c in co); mny = min(c.y for c in co); mxy = max(c.y for c in co)
mnz = min(c.z for c in co); mxz = max(c.z for c in co)
k = DUCK_H / (mxz - mnz)
dh.data.transform(Matrix.Translation((-(mnx + mxx)/2, -(mny + mxy)/2, -mnz)))
dh.data.transform(Matrix.Scale(k, 4))
print("ducks scale", round(k, 3), "footprint", round((mxx - mnx)*k, 3), "x", round((mxy - mny)*k, 3))
dl = dh.copy(); dl.data = dh.data.copy(); dl.name = "Ducks"; bpy.context.scene.collection.objects.link(dl)
dec = dl.modifiers.new("dec", 'DECIMATE'); dec.ratio = 30000 / len(dh.data.polygons)
bpy.context.view_layer.objects.active = dl; bpy.ops.object.select_all(action='DESELECT'); dl.select_set(True)
bpy.ops.object.modifier_apply(modifier="dec")
while dl.data.uv_layers: dl.data.uv_layers.remove(dl.data.uv_layers[0])
dl.data.uv_layers.new(name="UVMap")
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, scale_to_bounds=True)
bpy.ops.object.mode_set(mode='OBJECT')
dl.data.materials.clear(); m = bpy.data.materials.new("Ducks"); m.use_nodes = True; dl.data.materials.append(m)
print("ducks low tris", sum(len(p.vertices) - 2 for p in dl.data.polygons))
imgs = bake_maps(dh, dl, "ducks", 4096, 0.012, 0.03)
col = px(imgs["color"])[..., :3]; col, filled = shrink(col, col.sum(-1) > 1e-4, 2048); col = fill_empty(col, filled)
col = np.clip(col * 1.08, 0, 1)                    # the scan was lit dimly; lift it a touch
for n in (2048, 1024):
    d = downsize(col, n); save_png(np.dstack([d, np.ones(d.shape[:2])]), os.path.join(TEX, f"ducks_color_{n}.png"))
nrm = px(imgs["normal"])[..., :3]; nrm, f2 = shrink(nrm, nrm.sum(-1) > 1e-4, 2048); nrm = fill_empty(nrm, f2)
for n in (2048, 1024):
    d = downsize(nrm, n); save_png(np.dstack([d, np.ones(d.shape[:2])]), os.path.join(TEX, f"ducks_normal_{n}.png"), 'Non-Color')

# the oak plinth on the pedestal top, a little proud of it all round
ped_ap = 0.205 * S                                  # pedestal top apothem after scaling
pl = bpy.data.meshes.new("DuckPlinth"); bm = bmesh.new()
PH = 0.07
hex_ring(bm, 0, ped_ap + 0.035, TOP*S + PH, OFF); hex_wall(bm, ped_ap + 0.035, ped_ap + 0.035, TOP*S, TOP*S + PH, OFF, inward=False)
hex_ring(bm, 0, ped_ap + 0.035, TOP*S, OFF)
bm.to_mesh(pl); bm.free()
plo = bpy.data.objects.new("DuckPlinth", pl); bpy.context.scene.collection.objects.link(plo)
dl.location = (0, 0, TOP*S + PH)
print("pedestal top apothem", round(ped_ap, 3), "plinth top z", round(TOP*S + PH, 3), "duck top z", round(TOP*S + PH + DUCK_H, 3))

for o in (hi, dh): bpy.data.objects.remove(o)
for img in list(bpy.data.images):
    if img.users == 0 or img.name.startswith(("fountain_", "ducks_")): bpy.data.images.remove(img)
import json
json.dump({"scale": S, "hexOffsetDeg": OFF, "outerApothem": 1.37*S, "innerApothem": 1.13*S, "rimTop": 0.36*S, "water": 0.20*S,
           "basinFloor": BASIN_FLOOR*S, "pedestalBase": 0.50*S, "pedestalTop": TOP*S, "plinthTop": TOP*S + PH, "duckTop": TOP*S + PH + DUCK_H},
          open(os.path.join(WORK, "fountain.json"), "w"), indent=1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "fountain.blend"))
print("saved fountain.blend")
