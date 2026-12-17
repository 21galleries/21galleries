"""Builds the walkable gallery world in Blender, bakes its lighting and exports it for the site.

    blender -b -P build_world.py -- preview [view ...]   renders test photos of the lit world to work/world/preview/
    blender -b -P build_world.py -- bake [group ...]     bakes lightmaps and exports work/world/*.glb + lightmaps
    blender -b -P build_world.py -- blend                just saves work/world/world.blend to look at

Needs work/fountain.blend (build_fountain.py) and the Poly Haven textures (tools/fetch_textures.mjs).
Then tools/pack_world.mjs compresses everything into media/gallery/.

Everything is laid out from layout.py, in the site's coordinates (x east, y up, z south);
V() turns those into Blender's (x, -z, y).
"""
import bpy, bmesh, math, os, sys, json, time
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import layout as L

WORK = os.path.join(HERE, "work"); PH = os.path.join(WORK, "polyhaven"); OUT = os.path.join(WORK, "world")
os.makedirs(OUT, exist_ok=True)
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MODE = ARGS[0] if ARGS else "blend"
T0 = time.time()
def log(*a): print("[world %5.0fs]" % (time.time() - T0), *a, flush=True)

def V(x, y, z): return Vector((x, -z, y))

# ------------------------------------------------------------------ scene
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
SC.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
    for d in prefs.devices: d.use = d.type in ('OPTIX',)
    SC.cycles.device = 'GPU'
except Exception as e:
    log("GPU not available, baking on the CPU:", e)
SC.view_settings.view_transform = 'AgX'; SC.view_settings.look = 'None'
SC.view_settings.exposure = 0.3            # the site uses the same exposure (renderer.toneMappingExposure = 2^0.3)
SC.cycles.max_bounces = 8; SC.cycles.diffuse_bounces = 6; SC.cycles.glossy_bounces = 2; SC.cycles.transmission_bounces = 4
SC.cycles.caustics_reflective = False; SC.cycles.caustics_refractive = False
SC.cycles.sample_clamp_indirect = 8.0
world = bpy.data.worlds.new("World"); SC.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)

# ------------------------------------------------------------------ materials
# Colours here are only what the light bounces off while baking; the site puts the real textures on by name.
def srgb_mean(fname):
    img = bpy.data.images.load(os.path.join(PH, fname)); n = img.size[0] * img.size[1]
    a = np.empty(n * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(-1, 4)[::7, :3]
    bpy.data.images.remove(img)
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    return tuple(float(c) for c in lin.mean(0))

MATS = {}
def mat(name, base=(0.8, 0.8, 0.8), rough=0.6, metal=0.0, emit=None, strength=0.0, transmission=0.0):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*base, 1); p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit is not None:
        p.inputs["Emission Color"].default_value = (*emit, 1); p.inputs["Emission Strength"].default_value = strength
    if transmission: p.inputs["Transmission Weight"].default_value = transmission
    MATS[name] = m; return m

def textured(name, image, uv="UVMap", rough=0.6):
    m = mat(name, rough=rough); nt = m.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = bpy.data.images.load(image)
    uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = uv
    nt.links.new(uvn.outputs[0], tex.inputs[0]); nt.links.new(tex.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
    return m

OAK_FLOOR = srgb_mean("../tex/floor_color_2048.png")              # make_floor.py
OAK = srgb_mean("oak_veneer_01_Diffuse_2k.jpg")
LEATHER = srgb_mean("brown_leather_Diffuse_1k.jpg")
WOOL = srgb_mean("poly_wool_herringbone_Diffuse_1k.jpg")
log("albedo floor", [round(c, 3) for c in OAK_FLOOR], "oak", [round(c, 3) for c in OAK], "leather", [round(c, 3) for c in LEATHER])
def tint(c, k): return tuple(min(1.0, x * k) for x in c)

WARM = (1.0, 0.86, 0.72); AMBER = (1.0, 0.62, 0.30); DAY = (0.93, 0.96, 1.0)
mat("OakFloor", OAK_FLOOR, 0.45)
mat("Plaster", (0.80, 0.80, 0.78), 0.92)
mat("Ceiling", (0.82, 0.82, 0.81), 0.95)
mat("ShadowGap", (0.025, 0.025, 0.025), 0.8)
mat("BlackMetal", (0.025, 0.025, 0.025), 0.45, 0.6)
mat("BrushedMetal", (0.62, 0.62, 0.62), 0.35, 1.0)
mat("Oak", OAK, 0.55)
mat("BenchOak", OAK, 0.45)
mat("Leather", tint(LEATHER, 0.35), 0.5)          # dark leather on the benches
mat("Glass", (0.95, 0.97, 0.97), 0.02, transmission=1.0)
mat("Paving", (0.38, 0.37, 0.35), 0.8)
mat("Emit_Sky", DAY, 1.0, emit=DAY, strength=6.0)
mat("Emit_Exit", (0.1, 0.8, 0.3), 0.5, emit=(0.15, 1.0, 0.35), strength=4.0)
mat("Skylight", (0.9, 0.9, 0.9), 0.9, emit=DAY, strength=10.0)
mat("SignTheater", (0.9, 0.85, 0.7), 0.5, emit=WARM, strength=8.0)
mat("Lightbox", (0.9, 0.9, 0.9), 0.5, emit=(1, 0.97, 0.92), strength=5.0)
mat("Marquee", (0.9, 0.9, 0.9), 0.5, emit=(1, 0.95, 0.85), strength=5.0)
mat("Carpet", tint(WOOL, 0.25), 0.95)
mat("WallPanel", tint(OAK, 0.42), 0.5)
mat("FoyerCeiling", (0.05, 0.05, 0.05), 0.9)
mat("Emit_Downlight", (1, 1, 1), 0.5, emit=WARM, strength=12.0)
mat("Acoustic", tint(WOOL, 0.22), 0.98)
mat("TheaterCeiling", (0.015, 0.015, 0.015), 0.95)
mat("Masking", (0.004, 0.004, 0.004), 1.0)
mat("Screen", (0.78, 0.78, 0.78), 0.9)
mat("Recliner", tint(LEATHER, 0.22), 0.45)
mat("SeatBase", (0.02, 0.02, 0.02), 0.5)
mat("Emit_Sconce", AMBER, 0.5, emit=AMBER, strength=10.0)
mat("Emit_Step", AMBER, 0.5, emit=AMBER, strength=10.0)
mat("Emit_Projector", (0.5, 0.5, 0.5), 0.5, emit=(0.8, 0.85, 1.0), strength=1.5)
mat("Brass", (0.75, 0.55, 0.3), 0.35, 1.0)
mat("CollBoard", (0.85, 0.85, 0.84), 0.9)
mat("BasinTile", (0.55, 0.56, 0.55), 0.6)
mat("Baseboard", (0.80, 0.80, 0.78), 0.45)
mat("Bronze", (0.20, 0.115, 0.055), 0.36, 1.0)
mat("Stitch", (0.55, 0.45, 0.32), 0.7)

# ------------------------------------------------------------------ mesh building
class MB:
    """Collects polygons (in Blender coords) with their material and texture coordinates."""
    def __init__(s): s.v = []; s.f = []
    def poly(s, pts, uvs, m):
        b = len(s.v); s.v.extend(pts); s.f.append((tuple(range(b, b + len(pts))), uvs, m))
    def obj(s, name, group, coll=None):
        me = bpy.data.meshes.new(name); bm = bmesh.new()
        vs = [bm.verts.new(p) for p in s.v]; uvl = bm.loops.layers.uv.new("UVMap")
        names = []
        for idx, uvs, m in s.f:
            if m not in names: names.append(m)
            try: f = bm.faces.new([vs[i] for i in idx])
            except ValueError: continue
            f.material_index = names.index(m)
            for lp, uv in zip(f.loops, uvs): lp[uvl].uv = uv
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.to_mesh(me); bm.free()
        for n in names: me.materials.append(MATS[n])
        o = bpy.data.objects.new(name, me); (coll or SC.collection).objects.link(o)
        o["group"] = group
        return o

def proj_uv(pts, n, tile, mode):
    ax = max(range(3), key=lambda i: abs(n[i]))
    out = []
    for p in pts:
        if ax == 1: u, v = (p[2], p[0]) if mode == "rot" else (p[0], -p[2])
        elif ax == 0: u, v = (-p[2] * (1 if n[0] > 0 else -1), p[1])
        else: u, v = (p[0] * (1 if n[2] > 0 else -1), p[1])
        out.append((u / tile, v / tile))
    return out

def face(mb, pts, n, m, tile=2.0, mode=None, uvs=None):
    a, b, c = (Vector(p) for p in pts[:3])
    if (b - a).cross(c - a).dot(Vector(n)) < 0: pts = pts[::-1]; uvs = uvs[::-1] if uvs else None
    mb.poly([V(*p) for p in pts], uvs or proj_uv(pts, n, tile, mode), m)

def box(mb, x0, x1, y0, y1, z0, z1, m, tile=1.0, skip=(), front=None):
    """An axis-aligned box. front=(side, material) gives one face its own material and a 0..1 texture."""
    F = {
        "+x": ([(x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0)], (1, 0, 0)),
        "-x": ([(x0, y0, z1), (x0, y0, z0), (x0, y1, z0), (x0, y1, z1)], (-1, 0, 0)),
        "+y": ([(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], (0, 1, 0)),
        "-y": ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
        "+z": ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
        "-z": ([(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)], (0, 0, -1)),
    }
    for k, (pts, n) in F.items():
        if k in skip: continue
        if front and front[0] == k:
            face(mb, pts, n, front[1], uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
        else:
            face(mb, pts, n, m, tile)

def wall(mb, axis, const, a0, a1, y0, y1, n, m, holes=(), tile=2.0):
    """A flat wall facing n, from a0 to a1 along x (axis 'x') or z, with doorways cut: holes = [(o0, o1, top)]."""
    def P(u, y): return (u, y, const) if axis == "x" else (const, y, u)
    cur = a0
    for o0, o1, top in sorted(holes):
        if o0 > cur: face(mb, [P(cur, y0), P(o0, y0), P(o0, y1), P(cur, y1)], n, m, tile)
        if top < y1: face(mb, [P(o0, max(top, y0)), P(o1, max(top, y0)), P(o1, y1), P(o0, y1)], n, m, tile)
        cur = o1
    if cur < a1: face(mb, [P(cur, y0), P(a1, y0), P(a1, y1), P(cur, y1)], n, m, tile)

def baseboard(mb, axis, c, a0, a1, n, holes, y0=0.0, hgt=0.10, t=0.014):
    """a crisp painted skirting board along a wall, broken at its doorways"""
    segs = []; cur = a0
    for o0, o1, top in sorted(holes):
        if o0 > cur: segs.append((cur, o0))
        cur = max(cur, o1)
    if cur < a1: segs.append((cur, a1))
    for s0, s1 in segs:
        if axis == "x":
            za, zb = sorted((c, c + n[2] * t)); box(mb, s0, s1, y0, y0 + hgt, za, zb, "Baseboard", 0.5)
        else:
            xa, xb = sorted((c, c + n[0] * t)); box(mb, xa, xb, y0, y0 + hgt, s0, s1, "Baseboard", 0.5)

def gallery_wall(mb, axis, c, a0, a1, n, holes, h, m="Plaster", y0=0.0):
    """a gallery wall: plaster, a skirting board, and a thin dark reveal where it meets the ceiling"""
    wall(mb, axis, c, a0, a1, y0, h - 0.022, n, m, holes)
    wall(mb, axis, c, a0, a1, h - 0.022, h, n, "ShadowGap", holes)
    baseboard(mb, axis, c, a0, a1, n, holes, y0)

def room_walls(mb, x0, x1, z0, z1, h, m, holes, gap=True, y0=0.0):
    """Four inward-facing walls; gallery rooms get skirting boards and a ceiling reveal."""
    sides = [("x", z0, x0, x1, (0, 0, 1), "N"), ("x", z1, x0, x1, (0, 0, -1), "S"),
             ("z", x0, z0, z1, (1, 0, 0), "W"), ("z", x1, z0, z1, (-1, 0, 0), "E")]
    for axis, c, a0, a1, n, key in sides:
        hs = holes.get(key, [])
        if gap:
            gallery_wall(mb, axis, c, a0, a1, n, hs, h, m, y0)
        else:
            wall(mb, axis, c, a0, a1, y0, h, n, m, hs)

def reveal(mb, axis, c0, c1, o0, o1, top, m="Plaster", floor_m="OakFloor", casing=True, y0=0.0):
    """The sides, top and floor of a doorway through a wall from c0 to c1 (the wall's two faces)."""
    if axis == "z":      # the wall runs along z at x = c0..c1, the opening spans z o0..o1
        face(mb, [(c0, y0, o0), (c1, y0, o0), (c1, top, o0), (c0, top, o0)], (0, 0, 1), m)
        face(mb, [(c0, y0, o1), (c1, y0, o1), (c1, top, o1), (c0, top, o1)], (0, 0, -1), m)
        face(mb, [(c0, top, o0), (c1, top, o0), (c1, top, o1), (c0, top, o1)], (0, -1, 0), m)
        face(mb, [(c0, y0, o0), (c1, y0, o0), (c1, y0, o1), (c0, y0, o1)], (0, 1, 0), floor_m, 1.7, "rot")
        if casing:
            for x, d in ((min(c0, c1), -1), (max(c0, c1), 1)):
                box(mb, x + (d * 0.022 if d > 0 else -0.022) if False else min(x, x + d*0.022), max(x, x + d*0.022), y0, top + 0.09, o0 - 0.09, o0, "Oak")
                box(mb, min(x, x + d*0.022), max(x, x + d*0.022), y0, top + 0.09, o1, o1 + 0.09, "Oak")
                box(mb, min(x, x + d*0.022), max(x, x + d*0.022), top, top + 0.09, o0, o1, "Oak")
    else:                # the wall runs along x at z = c0..c1, the opening spans x o0..o1
        face(mb, [(o0, y0, c0), (o0, y0, c1), (o0, top, c1), (o0, top, c0)], (1, 0, 0), m)
        face(mb, [(o1, y0, c0), (o1, y0, c1), (o1, top, c1), (o1, top, c0)], (-1, 0, 0), m)
        face(mb, [(o0, top, c0), (o1, top, c0), (o1, top, c1), (o0, top, c1)], (0, -1, 0), m)
        face(mb, [(o0, y0, c0), (o1, y0, c0), (o1, y0, c1), (o0, y0, c1)], (0, 1, 0), floor_m, 1.7, "rot")

def cylinder(mb, p0, p1, r, m, seg=16, cap=True):
    """A cylinder between two points (site coords)."""
    a, b = Vector(p0), Vector(p1); ax = (b - a).normalized()
    t = Vector((1, 0, 0)) if abs(ax.x) < 0.9 else Vector((0, 1, 0))
    u = ax.cross(t).normalized(); w = ax.cross(u)
    ring = lambda c: [c + (u * math.cos(2*math.pi*i/seg) + w * math.sin(2*math.pi*i/seg)) * r for i in range(seg)]
    ra, rb = ring(a), ring(b)
    for i in range(seg):
        j = (i + 1) % seg
        pts = [tuple(ra[i]), tuple(ra[j]), tuple(rb[j]), tuple(rb[i])]
        n = ((ra[i] + ra[j]) / 2 - a).normalized()
        face(mb, pts, tuple(n), m, 0.2)
    if cap:
        face(mb, [tuple(p) for p in rb], tuple(ax), m, 0.2)
        face(mb, [tuple(p) for p in ra], tuple(-ax), m, 0.2)

def tube_path(mb, pts, r, m, closed=True, seg=8):
    n = len(pts)
    for i in range(n if closed else n - 1):
        cylinder(mb, pts[i], pts[(i + 1) % n], r, m, seg, cap=False)

def rounded_rect(x0, x1, z0, z1, r, y, k=8):
    out = []
    for cx, cz, a0 in ((x1 - r, z1 - r, 0), (x0 + r, z1 - r, 90), (x0 + r, z0 + r, 180), (x1 - r, z0 + r, 270)):
        for i in range(k + 1):
            a = math.radians(a0 + 90 * i / k); out.append((cx + r * math.cos(a), y, cz + r * math.sin(a)))
    return out

def bevel(o, w=0.012, seg=2):
    md = o.modifiers.new("bevel", 'BEVEL'); md.width = w; md.segments = seg; md.limit_method = 'ANGLE'
    md.harden_normals = False
    return o

# ------------------------------------------------------------------ lights
LIGHTS = {}     # pass name -> [light objects]
def light(kind, pos, aim=None, energy=100, color=WARM, size=0.05, cone=40, blend=0.35, sx=None, sy=None, pas="hall", name="L"):
    ld = bpy.data.lights.new(name, kind); ld.energy = energy; ld.color = color
    if kind == 'SPOT': ld.spot_size = math.radians(cone); ld.spot_blend = blend; ld.shadow_soft_size = size
    elif kind == 'POINT': ld.shadow_soft_size = size
    elif kind == 'AREA': ld.shape = 'RECTANGLE'; ld.size = sx; ld.size_y = sy
    o = bpy.data.objects.new(name, ld); SC.collection.objects.link(o); o.location = V(*pos)
    if aim is not None:
        d = (V(*aim) - V(*pos)).normalized()
        o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    LIGHTS.setdefault(pas, []).append(o); o["pass"] = pas
    return o

def track_head(mb, p, d):
    """a gallery track spotlight: adapter on the track, stem, yoke pins, a finned body, a bezel and a glowing lens"""
    T = lambda v: tuple(v)
    up = Vector((0, 1, 0)); side = d.cross(up); side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
    cylinder(mb, (p.x, L.TRACK_Y - 0.04, p.z), (p.x, L.TRACK_Y, p.z), 0.022, "BlackMetal", 12)
    cylinder(mb, (p.x, p.y + 0.045, p.z), (p.x, L.TRACK_Y - 0.04, p.z), 0.007, "BlackMetal", 6)
    for e in (-1, 1):   # the yoke: two arms down from the stem to pins either side of the body
        q = p + side * e * 0.047
        cylinder(mb, (p.x, p.y + 0.045, p.z), T(q + up * 0.045), 0.005, "BlackMetal", 6, cap=False)
        cylinder(mb, T(q + up * 0.045), T(q), 0.005, "BlackMetal", 6)
        cylinder(mb, T(q), T(q - side * e * 0.007), 0.009, "BlackMetal", 10)
    cylinder(mb, T(p - d * 0.09), T(p - d * 0.065), 0.030, "BlackMetal", 14)          # rear cap
    for k in range(4):                                                                  # cooling fins
        c = p - d * (0.058 - k * 0.012); cylinder(mb, T(c), T(c + d * 0.005), 0.044, "BlackMetal", 16)
    cylinder(mb, T(p - d * 0.065), T(p + d * 0.09), 0.039, "BlackMetal", 16)            # body
    cylinder(mb, T(p + d * 0.09), T(p + d * 0.115), 0.044, "BlackMetal", 16, cap=False) # bezel
    cylinder(mb, T(p + d * 0.104), T(p + d * 0.108), 0.0395, "BlackMetal", 16)
    cylinder(mb, T(p + d * 0.108), T(p + d * 0.1085), 0.031, "Emit_Downlight", 16)     # the lens

# ================================================================== the main hall
H = L.HALL; T = L.WALL_T
def build_hall():
    mb = MB()
    x0, x1, z0, z1, h = H["x0"], H["x1"], H["z0"], H["z1"], H["h"]
    face(mb, [(x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1)], (0, 1, 0), "OakFloor", 1.7, "rot")
    # ceiling, with the skylight's well
    S = L.SKYLIGHT; sx0, sx1, sz0, sz1, sd = S["x0"], S["x1"], S["z0"], S["z1"], S["depth"]
    for a in ([(x0, z0), (x1, z0), (x1, sz0), (x0, sz0)], [(x0, sz1), (x1, sz1), (x1, z1), (x0, z1)],
              [(x0, sz0), (sx0, sz0), (sx0, sz1), (x0, sz1)], [(sx1, sz0), (x1, sz0), (x1, sz1), (sx1, sz1)]):
        face(mb, [(p[0], h, p[1]) for p in a], (0, -1, 0), "Ceiling")
    room_walls(mb, sx0, sx1, sz0, sz1, h + sd, "Ceiling", {}, gap=False, y0=h)
    face(mb, [(sx0, h + sd, sz0), (sx1, h + sd, sz0), (sx1, h + sd, sz1), (sx0, h + sd, sz1)], (0, -1, 0), "Skylight",
         uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    # the skylight's mullions: a grid of black bars under the glass
    for i in range(1, 4):
        u = sx0 + (sx1 - sx0) * i / 4
        box(mb, u - 0.03, u + 0.03, h + sd - 0.1, h + sd - 0.005, sz0, sz1, "BlackMetal")
        box(mb, sx0, sx1, h + sd - 0.1, h + sd - 0.005, u - 0.03, u + 0.03, "BlackMetal")
    E, TG, CD, VD = L.ENTRANCE, L.THEATER_GAP, L.COLL_DOOR, L.VISIT_DOOR
    NK = L.NOOK
    holes = {"S": [(E["x0"], E["x1"], E["h"])], "E": [(TG["z0"], TG["z1"], TG["h"]), (NK["z0"], NK["z1"], NK["h"])],
             "W": [(CD["z0"], CD["z1"], CD["h"]), (VD["z0"], VD["z1"], VD["h"])]}
    room_walls(mb, x0, x1, z0, z1, h, "Plaster", holes)
    reveal(mb, "x", z1, z1 + T, E["x0"], E["x1"], E["h"], casing=False)
    reveal(mb, "z", x0 - T, x0, CD["z0"], CD["z1"], CD["h"])
    reveal(mb, "z", x0 - T, x0, VD["z0"], VD["z1"], VD["h"])
    # the jukebox nook: plaster walls with their skirting, a lower ceiling, the oak floor running in
    face(mb, [(NK["x0"], 0, NK["z0"]), (NK["x1"], 0, NK["z0"]), (NK["x1"], 0, NK["z1"]), (NK["x0"], 0, NK["z1"])], (0, 1, 0), "OakFloor", 1.7, "rot")
    face(mb, [(NK["x0"], NK["h"], NK["z1"]), (NK["x1"], NK["h"], NK["z1"]), (NK["x1"], NK["h"], NK["z0"]), (NK["x0"], NK["h"], NK["z0"])], (0, -1, 0), "Ceiling")
    gallery_wall(mb, "z", NK["x1"], NK["z0"], NK["z1"], (-1, 0, 0), [], NK["h"])
    gallery_wall(mb, "x", NK["z0"], NK["x0"], NK["x1"], (0, 0, 1), [], NK["h"])
    gallery_wall(mb, "x", NK["z1"], NK["x0"], NK["x1"], (0, 0, -1), [], NK["h"])
    LR = L.LEAN_RAIL   # a brass lean rail on two brackets along the north side
    cylinder(mb, (LR["x0"], LR["y"], LR["z"] + 0.075), (LR["x1"], LR["y"], LR["z"] + 0.075), 0.019, "Brass", 14)
    for xx in (LR["x0"] + 0.12, LR["x1"] - 0.12):
        cylinder(mb, (xx, LR["y"], LR["z"]), (xx, LR["y"], LR["z"] + 0.075), 0.009, "Brass", 8)
    # linear air slots in the ceiling, near the long walls
    for z in (z0 + 1.2, z1 - 1.2):
        for xa in (-11.0, -3.0, 5.0):
            box(mb, xa, xa + 6.0, h - 0.004, h, z - 0.03, z + 0.03, "ShadowGap", skip=("+y",))
    # the curved black track: a loop round the room, a ring round the skylight, on stems from the ceiling
    TL, TR = L.TRACK_LOOP, L.TRACK_RING
    loop = rounded_rect(TL["x0"], TL["x1"], TL["z0"], TL["z1"], TL["r"], TL["y"])
    tube_path(mb, loop, 0.018, "BlackMetal")
    ring = [(TR["r"] * math.cos(2*math.pi*i/48), TR["y"], TR["r"] * math.sin(2*math.pi*i/48)) for i in range(48)]
    tube_path(mb, ring, 0.018, "BlackMetal")
    for p in loop[::4] + ring[::8]:
        cylinder(mb, p, (p[0], h, p[2]), 0.005, "BlackMetal", 6, cap=False)
    for s in L.track_spots():
        p, a = Vector(s["pos"]), Vector(s["aim"]); d = (a - p).normalized()
        if s.get("recessed"):   # a small round downlight let into the nook's ceiling
            cylinder(mb, (p.x, p.y - 0.006, p.z), (p.x, p.y + 0.02, p.z), 0.055, "BlackMetal", 20)
            cylinder(mb, (p.x, p.y - 0.008, p.z), (p.x, p.y - 0.006, p.z), 0.034, "Emit_Downlight", 16)
            light('SPOT', (p.x, p.y - 0.03, p.z), s["aim"], energy={"nook": 70, "print": 34}[s["kind"]],
                  cone=s["cone"], blend=0.6, size=0.03, name="Spot_" + s["kind"])
            continue
        track_head(mb, p, d)
        light('SPOT', tuple(p + d * 0.125), s["aim"], energy={"art": 190, "wash": 150, "bench": 120, "fountain": 90}[s["kind"]],
              cone=s["cone"], blend=0.45, size=0.04, name="Spot_" + s["kind"])
    # a soft wash from the nook's ceiling, so its walls aren't lit by bounce alone
    NKL = L.NOOK
    light('AREA', ((NKL["x0"] + NKL["x1"]) / 2 + 0.1, NKL["h"] - 0.03, (NKL["z0"] + NKL["z1"]) / 2), ((NKL["x0"] + NKL["x1"]) / 2 + 0.1, 0, (NKL["z0"] + NKL["z1"]) / 2),
          energy=55, color=WARM, sx=NKL["x1"] - NKL["x0"] - 0.3, sy=NKL["z1"] - NKL["z0"] - 0.4, name="NookWash")
    # the jukebox itself is only a shadow-caster in the bake (the site draws the real one)
    jb = os.path.join(WORK, "jukebox", "jukebox.glb")
    if os.path.exists(jb):
        before = set(SC.objects)
        bpy.ops.import_scene.gltf(filepath=jb)
        J = L.JUKEBOX
        for o in set(SC.objects) - before:
            if o.type != 'MESH': continue
            o.parent = None; o.data.materials.clear(); o.data.materials.append(MATS["Baseboard"])
            o.location = V(J["x"], 0, J["z"]); o.rotation_mode = "XYZ"; o.rotation_euler = (0, 0, J["yaw"]); o["group"] = "shadow"
    else:
        log("no work/jukebox/jukebox.glb: run build_jukebox.py first (the nook bakes without its shadow)")
    # the theater sign, lit from inside, over the way to the theater
    box(mb, x1 - 0.12, x1, 3.85, 4.5, -1.7, 1.7, "BlackMetal", front=("-x", "SignTheater"))
    light('AREA', (x1 - 0.3, 4.17, 0), (x1 - 3, 3.0, 0), energy=60, color=WARM, sx=3.4, sy=0.6, name="SignGlow")
    # glass doors: a black frame, two leaves; the glass itself is its own object
    gb = MB()
    zc = z1 + T * 0.5
    box(mb, E["x0"], E["x1"], E["h"] - 0.08, E["h"], zc - 0.05, zc + 0.05, "BlackMetal")
    for xa in (E["x0"], -0.03, E["x1"] - 0.06):
        box(mb, xa if xa != -0.03 else -0.03, (xa + 0.06) if xa != -0.03 else 0.03, 0, E["h"] - 0.08, zc - 0.05, zc + 0.05, "BlackMetal")
    box(mb, E["x0"], E["x1"], 0, 0.12, zc - 0.05, zc + 0.05, "BlackMetal")
    for side in (-1, 1):   # push bars
        xa, xb = (E["x0"] + 0.25, -0.25) if side < 0 else (0.25, E["x1"] - 0.25)
        cylinder(mb, (xa, 1.05, zc - 0.11), (xb, 1.05, zc - 0.11), 0.018, "BrushedMetal", 10)
        for xx in (xa, xb): cylinder(mb, (xx, 1.05, zc - 0.11), (xx, 1.05, zc - 0.04), 0.012, "BrushedMetal", 8)
    face(gb, [(E["x0"], 0.12, zc), (E["x1"], 0.12, zc), (E["x1"], E["h"] - 0.08, zc), (E["x0"], E["h"] - 0.08, zc)], (0, 0, -1), "Glass")
    glass = gb.obj("Glass", "glass")
    # outside: paving, and bright daylight
    face(mb, [(x0, -0.02, z1 + T), (x1, -0.02, z1 + T), (x1, -0.02, z1 + 14), (x0, -0.02, z1 + 14)], (0, 1, 0), "Paving", 1.0)
    sk = MB(); face(sk, [(-30, -2, z1 + 16), (30, -2, z1 + 16), (30, 20, z1 + 16), (-30, 20, z1 + 16)], (0, 0, -1), "Emit_Sky",
                    uvs=[(0, 0), (1, 0), (1, 1), (0, 1)]); sk.obj("Sky", "sky")
    light('AREA', (0, 2.0, z1 + 2.5), (0, 1.0, z1 - 4), energy=900, color=DAY, sx=4.4, sy=3.0, name="Daylight")
    # exit sign over the doors
    box(mb, -0.2, 0.2, 3.28, 3.46, z1 - 0.06, z1, "BlackMetal", front=("-z", "Emit_Exit"))
    # skylight daylight
    light('AREA', (0, h + sd - 0.02, 0), (0, 0, 0), energy=5200, color=DAY, sx=sx1 - sx0, sy=sz1 - sz0, name="SkyArea")
    hall = mb.obj("Hall", "hall")
    # benches: oak ends and rail, a dark leather cushion
    B = L.BENCH
    for i, b in enumerate(L.BENCHES):
        bb = MB(); hl, hd = B["len"] / 2, B["depth"] / 2
        box(bb, -hl, hl, B["seat"] - 0.055, B["seat"], -hd, hd, "BenchOak")                     # a thick oiled oak top
        for e in (-1, 1):                                                                         # slab legs
            box(bb, e * (hl - 0.17) - 0.035, e * (hl - 0.17) + 0.035, 0, B["seat"] - 0.055, -hd + 0.05, hd - 0.05, "BenchOak")
        box(bb, -hl + 0.2, hl - 0.2, 0.15, 0.21, -0.025, 0.025, "BenchOak")                      # stretcher
        o = bevel(bb.obj("Bench%d" % i, "hall"), 0.016, 4)
        o.location = V(b["x"], 0, b["z"])
        o.rotation_euler = (0, 0, b["yaw"])
    return hall

# ================================================================== the fountain (from build_fountain.py)
def build_fountain():
    path = os.path.join(WORK, "fountain.blend")
    with bpy.data.libraries.load(path) as (src, dst):
        dst.objects = [n for n in src.objects if n in ("FountainStone", "FountainBasin", "Ducks", "DuckPlinth")]
    objs = []
    for o in dst.objects:
        SC.collection.objects.link(o); o["group"] = "fountain"; o.data = o.data.copy(); o.data.materials.clear(); objs.append(o)
    tex = os.path.join(WORK, "tex")
    for o in objs:
        if o.name == "FountainStone": o.data.materials.append(textured("FountainStone", os.path.join(tex, "fountain_color_2048.png"), rough=0.7))
        elif o.name == "Ducks": o.data.materials.append(textured("Ducks", os.path.join(tex, "ducks_color_2048.png"), rough=0.6))
        elif o.name == "DuckPlinth": o.data.materials.append(MATS["Bronze"])
        else: o.data.materials.append(MATS["BasinTile"])
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.cube_project(cube_size=1.0); bpy.ops.object.mode_set(mode='OBJECT')
    return objs

# ================================================================== foyer and theater
F = L.FOYER; TH = L.TH
def build_foyer():
    mb = MB(); x0, x1, z0, z1, h = H["x1"], F["x1"], F["z0"], F["z1"], F["h"]
    face(mb, [(x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1)], (0, 1, 0), "Carpet", 1.2)
    face(mb, [(x0, h, z0), (x1, h, z0), (x1, h, z1), (x0, h, z1)], (0, -1, 0), "FoyerCeiling")
    D = L.TH_DOOR
    room_walls(mb, x0, x1, z0, z1, h, "WallPanel", {"E": [(D["z0"], D["z1"], D["h"])], "W": [(z0, z1, h)]}, gap=False)
    reveal(mb, "z", x1, x1 + T, D["z0"], D["z1"], D["h"], m="WallPanel", floor_m="Carpet", casing=False)
    # the "Now showing" light box on the north wall, and a marquee over the theater door
    box(mb, 19.6, 20.6, 0.85, 2.3, z0, z0 + 0.09, "BlackMetal", front=("+z", "Lightbox"))
    box(mb, 21.4, 22.4, 0.85, 2.3, z1 - 0.09, z1, "BlackMetal", front=("-z", "Lightbox"))
    box(mb, x1 - 0.1, x1, 3.0, 3.45, -1.45, 1.45, "BlackMetal", front=("-x", "Marquee"))
    # a brass rail along each side, at hand height
    for z in (z0 + 0.06, z1 - 0.06):
        cylinder(mb, (x0 + 0.6, 0.95, z), (x1 - 0.4, 0.95, z), 0.022, "Brass", 12)
    for i, x in enumerate((17.8, 20.0, 22.2)):
        for z in (-1.4, 1.4):
            cylinder(mb, (x, h - 0.004, z), (x, h - 0.002, z), 0.09, "Emit_Downlight", 16)
            light('SPOT', (x, h - 0.03, z), (x, 0, z), energy=110, cone=80, blend=0.6, size=0.05, name="FoyerDown")
    light('AREA', (20.1, 1.6, z0 + 0.3), (20.1, 1.0, 0), energy=25, color=(1, 0.97, 0.92), sx=1.0, sy=1.45, name="LightboxGlow")
    light('AREA', (21.9, 1.6, z1 - 0.3), (21.9, 1.0, 0), energy=25, color=(1, 0.97, 0.92), sx=1.0, sy=1.45, name="LightboxGlow")
    return mb.obj("Foyer", "hall")

def recliner_mesh():
    """One dark leather recliner, facing +x, its seat centred on the origin."""
    mb = MB()
    box(mb, -0.48, 0.36, 0.0, 0.10, -0.46, 0.46, "SeatBase")
    box(mb, -0.36, 0.26, 0.10, 0.46, -0.32, 0.32, "Recliner")              # seat
    box(mb, 0.26, 0.34, 0.12, 0.44, -0.30, 0.30, "Recliner")               # the leg rest, folded
    for side in (-1, 1):                                                     # arms
        za, zb = sorted((side * 0.33, side * 0.47))
        box(mb, -0.50, 0.30, 0.10, 0.62, za, zb, "Recliner")
        cylinder(mb, (0.18, 0.60, side * 0.40), (0.18, 0.625, side * 0.40), 0.042, "SeatBase", 12)
    # stitched seams in a lighter thread: along the seat's front, down its sides, along each arm
    seam = lambda a, b: cylinder(mb, a, b, 0.0028, "Stitch", 5, cap=False)
    seam((0.215, 0.463, -0.28), (0.215, 0.463, 0.28)); seam((-0.05, 0.463, -0.28), (-0.05, 0.463, 0.28))
    for z in (-0.285, 0.285): seam((-0.31, 0.463, z), (0.21, 0.463, z))
    for side in (-1, 1): seam((-0.45, 0.623, side * 0.40), (0.25, 0.623, side * 0.40))
    me_back = MB()
    box(me_back, -0.16, 0.06, 0.0, 0.78, -0.32, 0.32, "Recliner")          # the back, leaning
    box(me_back, -0.10, 0.10, 0.52, 0.78, -0.26, 0.26, "Recliner")         # head cushion
    cylinder(me_back, (0.103, 0.55, -0.22), (0.103, 0.55, 0.22), 0.0028, "Stitch", 5, cap=False)
    cylinder(me_back, (0.063, 0.25, -0.28), (0.063, 0.25, 0.28), 0.0028, "Stitch", 5, cap=False)
    return mb, me_back

def build_theater():
    mb = MB(); x0, x1, z0, z1, top = TH["x0"], TH["x1"], TH["z0"], TH["z1"], TH["ceil"]
    lo = L.FRONT_Y
    # floors: the walk behind the rows, a step down for every row, flat in front of the screen
    face(mb, [(x0, 0, z0), (L.ROW_X0, 0, z0), (L.ROW_X0, 0, z1), (x0, 0, z1)], (0, 1, 0), "Carpet", 1.2)
    prev = 0.0
    for r in range(L.ROWS):
        xa = L.ROW_X0 + r * L.ROW_D; xb = xa + L.ROW_D; y = L.row_floor(r)
        face(mb, [(xa, y, z0), (xb, y, z0), (xb, y, z1), (xa, y, z1)], (0, 1, 0), "Carpet", 1.2)
        face(mb, [(xa, y, z0), (xa, y, z1), (xa, prev, z1), (xa, prev, z0)], (1, 0, 0), "Carpet", 1.2)
        # a half step in each aisle, so the aisles are stairs
        for za, zb in ((z0, z0 + L.SIDE_AISLE), (-L.CENTER_AISLE, L.CENTER_AISLE), (z1 - L.SIDE_AISLE, z1)):
            box(mb, xa, xa + L.ROW_D / 2, y, y + L.ROW_RISE / 2, za, zb, "Carpet", 1.2, skip=("-y", "-x"))
            box(mb, xa + L.ROW_D/2 - 0.012, xa + L.ROW_D/2, y + L.ROW_RISE/2 - 0.03, y + L.ROW_RISE/2 - 0.015, za + 0.05, zb - 0.05, "Emit_Step", skip=("-y",))
        prev = y
    fx = L.ROW_X0 + L.ROWS * L.ROW_D
    face(mb, [(fx, lo, z0), (x1, lo, z0), (x1, lo, z1), (fx, lo, z1)], (0, 1, 0), "Carpet", 1.2)
    face(mb, [(x0, top, z0), (x1, top, z0), (x1, top, z1), (x0, top, z1)], (0, -1, 0), "TheaterCeiling")
    D = L.TH_DOOR
    # walls: dark wood all round, the screen wall black
    wall(mb, "x", z0, x0, x1, lo, top, (0, 0, 1), "WallPanel")
    wall(mb, "x", z1, x0, x1, lo, top, (0, 0, -1), "WallPanel")
    wall(mb, "z", x0, z0, z1, 0, top, (1, 0, 0), "WallPanel", [(D["z0"], D["z1"], D["h"])])
    wall(mb, "z", x1, z0, z1, lo, top, (-1, 0, 0), "Masking")
    # the wood panelling is in boards 1.2 m wide, with a dark joint between each
    for zz, nn in ((z0, 1), (z1, -1)):
        x = x0 + 1.2
        while x < x1 - 0.3:
            za, zb = sorted((zz, zz + nn * 0.003)); box(mb, x - 0.004, x + 0.004, lo, 2.2, za, zb, "ShadowGap", skip=("-y",)); x += 1.2
    # acoustic panels high on the side walls, sconces between them
    for side in (-1, 1):
        zc = side * (z1 - 0.045); za, zb = sorted((side * z1, zc))
        for xa in (25.2, 28.8, 32.4, 36.0):
            box(mb, xa, xa + 2.9, 2.2, 4.5, za, zb, "Acoustic", 0.5)
        box(mb, x0 + 0.4, x1 - 1.0, 1.05, 1.1, za - 0.0, zb, "Brass")    # a thin brass line along the wall
    for s in L.th_sconces():
        z = s["z"]; n = s["nz"]
        box(mb, s["x"] - 0.09, s["x"] + 0.09, s["y"] - 0.3, s["y"] + 0.3, min(z, z + n*0.1), max(z, z + n*0.1), "Brass")
        box(mb, s["x"] - 0.06, s["x"] + 0.06, s["y"] - 0.31, s["y"] + 0.31, min(z + n*0.1, z + n*0.105), max(z + n*0.1, z + n*0.105), "Emit_Sconce")
        light('SPOT', (s["x"], s["y"] + 0.33, z + n * 0.12), (s["x"], s["y"] + 3, z + n * 0.3), energy=90, color=AMBER, cone=80, blend=0.8, size=0.04, pas="house", name="SconceUp")
        light('SPOT', (s["x"], s["y"] - 0.33, z + n * 0.12), (s["x"], s["y"] - 3, z + n * 0.3), energy=70, color=AMBER, cone=80, blend=0.8, size=0.04, pas="house", name="SconceDown")
    # downlights in the ceiling
    for x in (26.0, 29.5, 33.0, 36.5):
        for z in (-4.5, 0.0, 4.5):
            cylinder(mb, (x, top - 0.004, z), (x, top - 0.002, z), 0.08, "Emit_Downlight", 16)
            light('SPOT', (x, top - 0.03, z), (x, lo, z), energy=190, cone=75, blend=0.6, size=0.05, pas="house", name="HouseDown")
    # step lights in the aisles
    for s in L.th_step_lights():
        light('POINT', (s["x"] + L.ROW_D/2 + 0.04, s["y"] + L.ROW_RISE/2 - 0.02, s["z"]), energy=1.6, color=AMBER, size=0.02, pas="step", name="Step")
    # the screen in its black masking, and the projection window high in the back wall
    S = L.SCREEN; sz0, sz1 = -S["w"]/2, S["w"]/2; sy0, sy1 = S["y0"], S["y0"] + S["h"]
    box(mb, S["x"] - 0.04, x1, sy1, sy1 + 0.5, sz0 - 0.5, sz1 + 0.5, "Masking")
    box(mb, S["x"] - 0.04, x1, sy0 - 0.4, sy0, sz0 - 0.5, sz1 + 0.5, "Masking")
    box(mb, S["x"] - 0.04, x1, sy0, sy1, sz0 - 0.5, sz0, "Masking")
    box(mb, S["x"] - 0.04, x1, sy0, sy1, sz1, sz1 + 0.5, "Masking")
    box(mb, x0, x0 + 0.02, 3.7, 4.0, -0.35, 0.35, "Emit_Projector")
    # exit signs: over the door inside, and by the screen at the front corners
    box(mb, x0, x0 + 0.06, 3.1, 3.28, -0.2, 0.2, "BlackMetal", front=("+x", "Emit_Exit"))
    for z in (z0, z1):
        n = 1 if z == z0 else -1
        box(mb, x1 - 1.6, x1 - 1.2, lo + 2.6, lo + 2.78, min(z, z + n*0.06), max(z, z + n*0.06), "BlackMetal",
            front=("+z" if n > 0 else "-z", "Emit_Exit"))
    light('AREA', (S["x"] - 0.05, sy0 + S["h"]/2, 0), (S["x"] - 5, sy0 + S["h"]/2, 0), energy=700, color=(1, 1, 1), sx=S["w"], sy=S["h"], pas="screen", name="ScreenLight")
    room = mb.obj("Theater", "theater")
    sb = MB(); face(sb, [(S["x"], sy0, sz1), (S["x"], sy0, sz0), (S["x"], sy1, sz0), (S["x"], sy1, sz1)], (-1, 0, 0), "Screen",
                    uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    sb.obj("Screen", "screen")
    # the recliners
    seat_mb, back_mb = recliner_mesh()
    proto = bevel(seat_mb.obj("ReclinerProto", "proto"), 0.03, 3); back = bevel(back_mb.obj("ReclinerBack", "proto"), 0.035, 3)
    back.rotation_euler = (0, math.radians(-14), 0); back.location = V(-0.44, 0.42, 0)
    for o in (proto, back):
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier="bevel"); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.select_all(action='DESELECT'); proto.select_set(True); back.select_set(True); bpy.context.view_layer.objects.active = proto
    bpy.ops.object.join()
    seats = []
    for s in L.seats():
        o = proto.copy(); o.data = proto.data.copy(); SC.collection.objects.link(o); o["group"] = "theater"
        o.location = V(s["x"], s["y"], s["z"]); seats.append(o)
    bpy.data.objects.remove(proto)
    log("theater: recliners", len(seats), "tris each", sum(len(p.vertices) - 2 for p in seats[0].data.polygons))
    return room

# ================================================================== the Collectors room and the visitor hall
def build_collectors():
    mb = MB(); C = L.COLL; x0, x1, z0, z1, h = C["x0"], C["x1"], C["z0"], C["z1"], C["h"]
    face(mb, [(x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1)], (0, 1, 0), "OakFloor", 1.7, "rot")
    face(mb, [(x0, h, z0), (x1, h, z0), (x1, h, z1), (x0, h, z1)], (0, -1, 0), "Ceiling")
    CD = L.COLL_DOOR
    room_walls(mb, x0, x1, z0, z1, h, "Plaster", {"E": [(CD["z0"], CD["z1"], CD["h"])]})
    W = L.COLL_WALL
    box(mb, x0, x0 + 0.04, W["y"] - W["h"]/2, W["y"] + W["h"]/2, W["z"] - W["w"]/2, W["z"] + W["w"]/2, "CollBoard", front=("+x", "CollBoard"))
    tube_path(mb, [(x0 + 2.2, h - 0.45, z0 + 0.8), (x0 + 2.2, h - 0.45, z1 - 0.8)], 0.018, "BlackMetal", closed=False)
    for z in (W["z"] - 1.5, W["z"], W["z"] + 1.5):
        p = (x0 + 2.2, h - 0.55, z); cylinder(mb, p, (p[0] - 0.15, p[1] - 0.08, z), 0.048, "BlackMetal", 14)
        light('SPOT', (x0 + 2.05, h - 0.64, z), (x0, W["y"], z), energy=120, cone=48, blend=0.5, size=0.04, name="CollSpot")
    light('AREA', (x0 + 3.5, h - 0.02, (z0 + z1)/2), (x0 + 3.5, 0, (z0 + z1)/2), energy=250, color=WARM, sx=3.0, sy=3.0, name="CollFill")
    return mb.obj("Collectors", "hall")

VI = L.VISIT
def visit_segment(kind, xa, xb, idx=0):
    """One piece of the visitor hall: 'entry' (by the doorway), 'module' (a pair of photos), 'end' (the far wall)."""
    mb = MB(); z0, z1, h = VI["z0"], VI["z1"], VI["h"]
    face(mb, [(xb, 0, z0), (xa, 0, z0), (xa, 0, z1), (xb, 0, z1)], (0, 1, 0), "OakFloor", 1.7, "rot")
    face(mb, [(xb, h, z0), (xa, h, z0), (xa, h, z1), (xb, h, z1)], (0, -1, 0), "Ceiling")
    for z, n in ((z0, (0, 0, 1)), (z1, (0, 0, -1))):
        gallery_wall(mb, "x", z, xb, xa, n, [], h)
    zc = (z0 + z1) / 2
    light('AREA', ((xa + xb) / 2, h - 0.02, zc), ((xa + xb) / 2, 0, zc), energy=60 * abs(xa - xb), color=WARM, sx=abs(xa - xb) * 0.8, sy=3.0, pas="visit", name="VisitFill")
    tube_path(mb, [(xa, h - 0.4, zc), (xb, h - 0.4, zc)], 0.018, "BlackMetal", closed=False)
    if kind == "entry":
        VD = L.VISIT_DOOR
        gallery_wall(mb, "z", xa, z0, z1, (-1, 0, 0), [(VD["z0"], VD["z1"], VD["h"])], h)
    if kind == "end":
        gallery_wall(mb, "z", xb, z0, z1, (1, 0, 0), [], h)
        light('SPOT', (xb + 1.8, h - 0.5, zc), (xb, 1.9, zc), energy=90, cone=60, blend=0.6, size=0.04, pas="visit", name="VisitEnd")
    if kind == "module":
        xm = (xa + xb) / 2
        for z, d in ((z0, 1), (z1, -1)):
            p = (xm, h - 0.5, zc + d * -0.0)
            aim = (xm, L.ART_Y, z)
            pp = (xm, h - 0.5, zc - d * 0.25 * -1)
            cylinder(mb, (xm, h - 0.42, zc), (xm, h - 0.55, zc + (z - zc) * 0.06), 0.045, "BlackMetal", 14)
            light('SPOT', (xm, h - 0.6, zc + (z - zc) * 0.08), aim, energy=110, cone=40, blend=0.45, size=0.04, pas="visit", name="VisitSpot")
    return mb.obj("Visit_%s_%d" % (kind, idx), "visit" if idx == 2 or kind != "module" else "visit_ctx")

def build_visit():
    x = VI["x0"]; segs = [visit_segment("entry", x, x - VI["entry"])]; x -= VI["entry"]
    for i in range(5):
        segs.append(visit_segment("module", x, x - VI["module"], i)); x -= VI["module"]
    segs.append(visit_segment("end", x, x - 0.6))
    return segs

# ================================================================== build it all
def build():
    build_hall(); build_fountain(); build_foyer(); build_theater(); build_collectors(); build_visit()
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in SC.objects if o.type == 'MESH')
    log("built", len([o for o in SC.objects if o.type == 'MESH']), "meshes,", tris, "triangles,", len([o for o in SC.objects if o.type == 'LIGHT']), "lights")

def set_passes(on):
    """Only the lights of these passes light the scene (and only their glowing materials glow)."""
    for p, objs in LIGHTS.items():
        for o in objs: o.hide_render = p not in on
    glow = {"Emit_Sconce": "house", "Emit_Downlight": None, "Emit_Step": "step"}
    th_down = "house"
    for name, pas in glow.items():
        m = MATS[name]; p = m.node_tree.nodes["Principled BSDF"]
        p.inputs["Emission Strength"].default_value = 12.0 if (pas is None or pas in on) else 0.0

# ------------------------------------------------------------------ preview photos
VIEWS = {   # name: (x, eye y, z, look at x, y, z, lens mm)
    "entrance": (0.0, 1.62, 9.6, 0.0, 1.5, -6.0, 24),
    "fountain": (2.2, 1.35, 4.0, 0.0, 1.45, 0.0, 35),
    "ducks": (0.5, 1.75, 2.6, 0.0, 1.55, 0.0, 50),
    "track": (-10.5, 3.9, 9.0, -12.0, 4.9, 10.2, 35),
    "bench": (-4.3, 1.45, 1.5, -5.9, 0.4, 0.0, 35),
    "recliner": (30.2, 0.9, -2.2, 31.5, 0.0, -0.6, 35),
    "south": (0.0, 1.62, -5.5, 0.0, 1.6, 11.0, 24),
    "north": (0.0, 1.62, 4.0, 0.0, 2.0, -11.0, 24),
    "east": (-6.0, 1.62, 3.0, 16.0, 2.0, 0.0, 24),
    "foyer": (14.0, 1.62, 1.5, 24.0, 1.6, -0.3, 24),
    "theater": (25.0, 1.62, 3.2, 40.0, 0.5, -1.0, 20),
    "theater_rows": (38.0, -0.6, 6.4, 25.0, 0.2, -2.0, 20),
    "collectors": (-17.5, 1.62, -5.0, -23.4, 1.7, -6.4, 24),
    "visit": (-17.0, 1.62, 6.0, -40.0, 1.6, 6.0, 24),
    "nook": (12.2, 1.62, 2.2, 17.4, 1.0, 4.9, 28),
    "nook_far": (2.6, 1.62, -0.8, 17.0, 1.2, 4.8, 30),
    "nook_top": (16.3, 3.05, 4.75, 16.31, 0.0, 4.751, 12),
    "nook_front": (14.0, 1.5, 4.75, 17.5, 1.0, 4.75, 30),
}
def camera(name):
    v = VIEWS[name]
    cd = bpy.data.cameras.new(name); cd.lens = v[6]; cd.sensor_width = 36; cd.clip_start = 0.05
    o = bpy.data.objects.new("Cam_" + name, cd); SC.collection.objects.link(o)
    o.location = V(v[0], v[1], v[2]); d = (V(v[3], v[4], v[5]) - o.location).normalized()
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); return o

def preview(names):
    d = os.path.join(OUT, "preview"); os.makedirs(d, exist_ok=True)
    SC.render.resolution_x = 1280; SC.render.resolution_y = 720; SC.render.resolution_percentage = 100
    SC.cycles.samples = 96; SC.cycles.use_denoising = True
    SC.render.image_settings.file_format = 'JPEG'; SC.render.image_settings.quality = 88
    for n in names or list(VIEWS):
        dim = n.endswith("_dim"); base = n[:-4] if dim else n
        set_passes({"hall", "visit", "step", "screen"} if dim else {"hall", "visit", "house", "step"})
        SC.camera = camera(base); SC.render.filepath = os.path.join(d, n + ".jpg")
        bpy.ops.render.render(write_still=True); log("preview", n)

# ------------------------------------------------------------------ lightmaps
GROUPS = {   # group: (lightmap size, samples, passes)
    "hall": (4096, 768, [("lm", {"hall", "visit"})]),
    "fountain": (2048, 512, [("lm", {"hall"})]),
    "visit": (1024, 512, [("lm", {"hall", "visit"})]),
    "theater": (2048, 512, [("house", {"house"}), ("step", {"step"}), ("screen", {"screen"})]),
}

def join_group(g):
    objs = [o for o in SC.objects if o.type == 'MESH' and o.get("group") == g]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
        for md in list(o.modifiers):
            bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = g; o["group"] = g
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o

def lightmap_uv(o, size):
    me = o.data
    if "LM" not in me.uv_layers: me.uv_layers.new(name="LM")
    me.uv_layers.active = me.uv_layers["LM"]
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin=6.0 / size)
    bpy.ops.object.mode_set(mode='OBJECT')

def bake_group(g):
    size, samples, passes = GROUPS[g]
    o = join_group(g); lightmap_uv(o, size)
    SC.cycles.samples = samples; SC.render.bake.margin = 12; SC.render.bake.margin_type = 'EXTEND'
    SC.render.bake.use_selected_to_active = False
    bk = SC.render.bake; bk.use_pass_direct = True; bk.use_pass_indirect = True; bk.use_pass_color = False
    results = {}
    for pname, on in passes:
        set_passes(on)
        img = bpy.data.images.new("%s_%s" % (g, pname), size, size, alpha=True, float_buffer=True)
        img.colorspace_settings.name = 'Non-Color'
        for slot in o.material_slots:
            nt = slot.material.node_tree
            n = nt.nodes.get("LM_BAKE") or nt.nodes.new("ShaderNodeTexImage"); n.name = "LM_BAKE"
            n.image = img; nt.nodes.active = n
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        t = time.time()
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, use_clear=True, margin=12)
        log("baked", g, pname, size, "in %.0fs" % (time.time() - t))
        a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(size, size, 4)
        results[pname] = denoise(a[..., :3], size)
        bpy.data.images.remove(img)
    o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    return o, results

def denoise(rgb, size):
    """Open Image Denoise, through the compositor, on a baked lightmap (rows bottom-up, as Blender keeps them)."""
    t = time.time()
    img = bpy.data.images.new("dn_in", size, size, alpha=True, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    a = np.ones((size, size, 4), np.float32); a[..., :3] = rgb; img.pixels.foreach_set(a.ravel())
    ng = bpy.data.node_groups.get("LMDenoise")
    if not ng:
        ng = bpy.data.node_groups.new("LMDenoise", "CompositorNodeTree")
        ng.interface.new_socket("Image", in_out='OUTPUT', socket_type='NodeSocketColor')
        ni = ng.nodes.new("CompositorNodeImage"); ni.name = "in"; dn = ng.nodes.new("CompositorNodeDenoise"); dn.name = "dn"
        try: dn.inputs["HDR"].default_value = True
        except Exception: pass
        out = ng.nodes.new("NodeGroupOutput")
        ng.links.new(ni.outputs[0], dn.inputs[0]); ng.links.new(dn.outputs[0], out.inputs[0])
    ng.nodes["in"].image = img
    keep = (SC.render.engine, SC.camera, SC.render.resolution_x, SC.render.resolution_y, SC.render.image_settings.file_format, SC.render.filepath)
    SC.compositing_node_group = ng
    cam = SC.objects.get("DenoiseCam") or bpy.data.objects.new("DenoiseCam", bpy.data.cameras.new("DenoiseCam"))
    if cam.name not in SC.collection.objects: SC.collection.objects.link(cam)
    SC.camera = cam; SC.render.engine = 'BLENDER_WORKBENCH'
    SC.render.resolution_x = SC.render.resolution_y = size; SC.render.resolution_percentage = 100
    SC.render.image_settings.file_format = 'OPEN_EXR'; SC.render.filepath = os.path.join(OUT, "_denoise.exr")
    view = (SC.view_settings.view_transform, SC.view_settings.exposure)
    SC.view_settings.view_transform = 'Standard'; SC.view_settings.exposure = 0.0
    bpy.ops.render.render(write_still=True)
    SC.view_settings.view_transform, SC.view_settings.exposure = view
    SC.render.engine, SC.camera, SC.render.resolution_x, SC.render.resolution_y, SC.render.image_settings.file_format, SC.render.filepath = keep
    SC.compositing_node_group = None
    r = bpy.data.images.load(os.path.join(OUT, "_denoise.exr")); b = np.empty(size * size * 4, np.float32); r.pixels.foreach_get(b)
    bpy.data.images.remove(r); bpy.data.images.remove(img)
    log("denoised %d in %.0fs" % (size, time.time() - t))
    return b.reshape(size, size, 4)[..., :3].copy()

def save_lightmap(name, rgb, manifest, pct=99.97):
    """8-bit sRGB PNG of value / max, at full size and halves: the site multiplies back by max."""
    lum = rgb.max(-1); m = float(np.percentile(lum[lum > 1e-5], pct)) if (lum > 1e-5).any() else 1.0
    v = np.clip(rgb / m, 0, 1)
    size = rgb.shape[0]; sizes = []
    while size >= 512:
        img = bpy.data.images.new("%s_%d" % (name, size), size, size, alpha=False)
        img.colorspace_settings.name = 'Non-Color'          # written as is: the sRGB curve is applied here
        a = np.ones((size, size, 4), np.float32)
        a[..., :3] = np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)
        img.pixels.foreach_set(a.ravel())
        img.filepath_raw = os.path.join(OUT, "lm_%s_%d.png" % (name, size)); img.file_format = 'PNG'; img.save()
        bpy.data.images.remove(img); sizes.append(size)
        if size <= 1024: break
        v = v.reshape(size // 2, 2, size // 2, 2, 3).mean((1, 3)); size //= 2
    manifest[name] = dict(max=round(m, 5), sizes=sizes)
    log("lightmap", name, "max", round(m, 4), sizes)

def export(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    for o in objs:   # the bake's image nodes stay in Blender
        for s in o.material_slots:
            n = s.material.node_tree.nodes.get("LM_BAKE")
            if n: n.image = None
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format='GLB', use_selection=True,
                              export_texcoords=True, export_normals=True, export_materials='EXPORT', export_image_format='NONE',
                              export_apply=True, export_yup=True, export_extras=True, export_cameras=False, export_lights=False)
    log("exported", name)

build()
if MODE == "preview":
    preview(ARGS[1:])
elif MODE == "blend":
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "world.blend"))
elif MODE == "bake":
    want = ARGS[1:] or ["fountain", "visit", "theater", "hall"]
    for o in [o for o in SC.objects if o.get("group") in ("proto",)]: bpy.data.objects.remove(o)
    mf_path = os.path.join(OUT, "lightmaps.json")
    manifest = json.load(open(mf_path)) if os.path.exists(mf_path) else {}
    for g in want:
        o, res = bake_group(g)
        if g == "theater":
            save_lightmap("theater_house", res["house"], manifest)
            lum = lambda x: x @ np.array([0.2126, 0.7152, 0.0722], np.float32)
            aux = np.stack([lum(res["step"]), lum(res["screen"]), np.zeros(res["step"].shape[:2], np.float32)], -1)
            # each channel on its own scale, so the dim step lights keep their detail
            mx = [float(np.percentile(c[c > 1e-6], 99.97)) for c in (aux[..., 0], aux[..., 1])]
            aux[..., 0] /= mx[0]; aux[..., 1] /= mx[1]
            aux = np.clip(aux, 0, 1)
            save_lightmap("theater_aux", aux, manifest, pct=100)
            manifest["theater_aux"]["channels"] = dict(step=round(mx[0], 5), screen=round(mx[1], 5))
        else:
            save_lightmap(g, res["lm"], manifest)
        json.dump(manifest, open(mf_path, "w"), indent=1)
        extra = {"hall": ["Glass", "Sky"], "theater": ["Screen"]}.get(g, [])
        export([o] + [SC.objects[n] for n in extra], g)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "world_baked.blend"))
log("done")
