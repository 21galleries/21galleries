"""The fountain and the duck sculpture on it.

    blender -b -P src/models/build_fountain.py

The fountain is modelled here, to the same size and shape as before (the water, the jets and the walking limits are all set
from work/fountain.json): a hexagonal basin of pale limestone blocks with crisp bevelled coping stones, a tapering pedestal
faced with small stone tiles, a stone cap and a bronze plinth. Its colour, roughness, normal and contact shadow are baked into
one texture set. Stone: Poly Haven "plaster_grey_04" (CC0), tinted to a warm limestone; joints, tiles, grout and the water
stains are made here.

The ducks keep the shape of the scan "Wooden Ducks from Croatia" by Schuetze2000 (CC BY 4.0, see CREDITS.md), smoothed, with
the stray scan pieces dropped and the two ducks set a little apart, but they are painted here from scratch: turquoise paint over
carved wood with worn edges, a little wooden hat and brown boots on one; oiled carved wood with turquoise boots and red polka
dots on the other. Which part is paint, boot or hat is read from the scan's own colours; the rest is procedural, baked from the
smoothed scan onto a decimated copy with 16+ px of padding round every UV island.

Writes work/fountain.blend (used by build_world.py), work/fountain.json and work/tex/{fountain,ducks}_{color,normal,rough}_*.png.
"""
import bpy, bmesh, math, os, json, time, random
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "source"); WORK = os.path.join(HERE, "work")
TEX = os.path.join(WORK, "tex"); PH = os.path.join(WORK, "polyhaven")
os.makedirs(TEX, exist_ok=True)
T0 = time.time()
def log(*a): print("[fountain %4.0fs]" % (time.time() - T0), *a, flush=True)

OFF = 30.0                                   # one flat face of the hexagon points at the entrance
T30 = math.tan(math.radians(30))
OUT_AP, IN_AP, RIM, WATER, FLOOR = 1.918, 1.582, 0.504, 0.28, 0.084
PED_W, PED_T, PED_TOP = 0.70, 0.287, 0.987   # pedestal apothem at the water and at its top
CAP_Z = PED_TOP - 0.04                       # the stone cap sits on the pedestal's tiles
PLINTH_H, PLINTH_AP = 0.07, 0.322
DUCK_H = 0.96                                # metres, boots to hat
BAKE = 4096; SIZES = (2048, 1024)
def ped_ap(z): return PED_W + (PED_T - PED_W) * (z - WATER) / (PED_TOP - WATER)

# ------------------------------------------------------------------ scene
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene; SC.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'OPTIX'
    SC.cycles.device = 'GPU'
except Exception as e:
    log("GPU not available, baking on the CPU:", e)
SC.cycles.samples = 16
SC.render.bake.margin = 32; SC.render.bake.margin_type = 'EXTEND'
world = bpy.data.worlds.new("W"); SC.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)

# ------------------------------------------------------------------ shader graphs
class G:
    """a small builder for shader node graphs: numbers or sockets go in, sockets come out"""
    def __init__(s, name):
        s.mat = bpy.data.materials.new(name); s.mat.use_nodes = True
        s.nt = s.mat.node_tree; s.nt.nodes.clear()
    def node(s, kind, **props):
        n = s.nt.nodes.new(kind)
        for k, v in props.items(): setattr(n, k, v)
        return n
    def put(s, sock, v):
        if isinstance(v, bpy.types.NodeSocket): s.nt.links.new(v, sock)
        else: sock.default_value = v
    def math(s, op, a, b=0.0, c=0.0, clamp=False):
        n = s.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, x in enumerate((a, b, c)): s.put(n.inputs[i], x)
        return n.outputs[0]
    def add(s, a, b): return s.math('ADD', a, b)
    def mul(s, a, b): return s.math('MULTIPLY', a, b)
    def mad(s, a, b, c): return s.math('MULTIPLY_ADD', a, b, c)
    def clamp(s, a): return s.math('ADD', a, 0.0, clamp=True)
    def smooth(s, e0, e1, x):
        t = s.math('DIVIDE', s.math('SUBTRACT', x, e0), e1 - e0, clamp=True)
        return s.mul(s.mul(t, t), s.math('SUBTRACT', 3.0, s.mul(t, 2.0)))
    def lerpf(s, a, b, f): return s.add(a, s.mul(s.math('SUBTRACT', b, a), f))
    def vm(s, op, a, b=(0, 0, 0), scale=None):
        n = s.node("ShaderNodeVectorMath", operation=op)
        s.put(n.inputs[0], a); s.put(n.inputs[1], b)
        if scale is not None: s.put(n.inputs[3], scale)
        return n.outputs[1] if op in ('LENGTH', 'DOT_PRODUCT', 'DISTANCE') else n.outputs[0]
    def scale(s, v, k): return s.vm('SCALE', v, scale=k)
    def vmul(s, a, b): return s.vm('MULTIPLY', a, b)
    def lerp(s, a, b, f): return s.vm('ADD', a, s.scale(s.vm('SUBTRACT', b, a), f))
    def xyz(s, v):
        n = s.node("ShaderNodeSeparateXYZ"); s.put(n.inputs[0], v); return n.outputs
    def noise(s, v, scl, detail=2.0, rough=0.5):
        n = s.node("ShaderNodeTexNoise"); s.put(n.inputs["Vector"], v); n.inputs["Scale"].default_value = scl
        n.inputs["Detail"].default_value = detail; n.inputs["Roughness"].default_value = rough
        return n.outputs["Fac"]
    def voronoi(s, v, scl, feature='F1', rand=1.0):
        n = s.node("ShaderNodeTexVoronoi", feature=feature); s.put(n.inputs["Vector"], v)
        n.inputs["Scale"].default_value = scl; n.inputs["Randomness"].default_value = rand
        return n.outputs["Distance"]
    def obj(s): return s.node("ShaderNodeTexCoord").outputs["Object"]
    def uv(s, name):
        n = s.node("ShaderNodeUVMap"); n.uv_map = name; return n.outputs["UV"]
    def attr(s, name):
        n = s.node("ShaderNodeAttribute"); n.attribute_name = name; n.attribute_type = 'GEOMETRY'; return n.outputs
    def image(s, path, v, box=False, data=False):
        n = s.node("ShaderNodeTexImage"); n.image = bpy.data.images.load(path, check_existing=True)
        if data: n.image.colorspace_settings.name = 'Non-Color'
        if box: n.projection = 'BOX'; n.projection_blend = 0.25
        s.put(n.inputs["Vector"], v); return n.outputs["Color"]
    def lum(s, c): return s.vm('DOT_PRODUCT', c, (0.2126, 0.7152, 0.0722))
    def output(s, color, rough, height=None, strength=0.3, dist=0.002, metal=0.0):
        p = s.node("ShaderNodeBsdfPrincipled")
        s.put(p.inputs["Base Color"], color); s.put(p.inputs["Roughness"], rough); p.inputs["Metallic"].default_value = metal
        if height is not None:
            b = s.node("ShaderNodeBump"); b.inputs["Strength"].default_value = strength; b.inputs["Distance"].default_value = dist
            s.put(b.inputs["Height"], height); s.put(p.inputs["Normal"], b.outputs["Normal"])
        o = s.node("ShaderNodeOutputMaterial"); s.put(o.inputs["Surface"], p.outputs[0])
        return s.mat

def srgb_mean_lum(path):
    img = bpy.data.images.load(path, check_existing=True); n = img.size[0] * img.size[1]
    a = np.empty(n * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(-1, 4)[::5, :3]
    a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)           # the file's values are sRGB; the shader sees linear
    return float((a @ np.array([0.2126, 0.7152, 0.0722], np.float32)).mean())

LIME = os.path.join(PH, "plaster_grey_04_Diffuse_2k.jpg"); LIME_R = os.path.join(PH, "plaster_grey_04_Rough_2k.jpg")
LIME_MEAN = srgb_mean_lum(LIME)
log("limestone texture mean luminance", round(LIME_MEAN, 3))

def stone_base(g, tint=(0.66, 0.60, 0.50)):
    """pale warm limestone, box-mapped; each block a touch different; darker and smoother under the water,
    with a soft tide line just above it"""
    p = g.obj(); a = g.attr("var"); w = g.attr("wet")
    tex = g.image(LIME, g.scale(p, 0.55), box=True)
    l = g.lum(tex); detail = g.math('POWER', g.math('DIVIDE', l, LIME_MEAN), 0.8)
    detail = g.math('MINIMUM', g.math('MAXIMUM', detail, 0.6), 1.4)
    var = g.mad(a["Fac"], 0.16, 0.92)
    # a little grime low down, where feet and mops have been
    var = g.mul(var, g.mad(g.smooth(0.0, 0.12, g.xyz(p)["Z"]), 0.12, 0.88))
    col = g.scale(g.scale(tint, detail), var)
    z = g.add(g.xyz(p)["Z"], g.mul(g.math('SUBTRACT', g.noise(p, 30.0, 3.0), 0.5), 0.012))
    wet = a_wet = w["Fac"]
    below = g.mul(g.math('SUBTRACT', 1.0, g.smooth(WATER - 0.012, WATER + 0.004, z)), a_wet)
    tide = g.mul(g.mul(g.smooth(WATER - 0.004, WATER + 0.006, z), g.math('SUBTRACT', 1.0, g.smooth(WATER + 0.012, WATER + 0.055, z))), a_wet)
    col = g.lerp(col, g.vmul(col, (0.74, 0.77, 0.73)), below)
    col = g.lerp(col, g.vmul(col, (0.70, 0.68, 0.63)), g.mul(tide, 0.75))
    rtex = g.lum(g.image(LIME_R, g.scale(p, 0.55), box=True, data=True))
    rough = g.lerpf(g.mad(rtex, 0.25, 0.62), 0.32, below)
    rough = g.lerpf(rough, 0.5, g.mul(tide, 0.6))
    return col, rough, l, below

def mat_stone():
    g = G("Stone"); col, rough, l, _ = stone_base(g)
    return g.output(col, rough, l, strength=0.35, dist=0.0025)

def mat_tiles(name, width, height, mortar, tint, grout, offset):
    g = G(name); col, rough, l, below = stone_base(g, tint)
    b = g.node("ShaderNodeTexBrick", offset=offset, offset_frequency=2, squash=1.0, squash_frequency=2)
    g.put(b.inputs["Vector"], g.uv("Tiles")); b.inputs["Scale"].default_value = 1.0
    b.inputs["Brick Width"].default_value = width; b.inputs["Row Height"].default_value = height
    b.inputs["Mortar Size"].default_value = mortar; b.inputs["Mortar Smooth"].default_value = 0.35
    b.inputs["Color1"].default_value = (1, 1, 1, 1); b.inputs["Color2"].default_value = (0.86, 0.86, 0.86, 1)
    b.inputs["Mortar"].default_value = (0, 0, 0, 1); b.inputs["Bias"].default_value = 0.0
    fac = b.outputs["Fac"]                                     # 1 in the grout
    tile_var = g.lum(b.outputs["Color"])
    tcol = g.scale(col, g.math('DIVIDE', g.math('MAXIMUM', tile_var, 0.8), 0.93))
    gcol = g.lerp(grout, g.vmul(grout, (0.7, 0.72, 0.7)), below)
    col = g.lerp(tcol, gcol, fac)
    rough = g.lerpf(rough, g.lerpf(0.9, 0.45, below), fac)
    height = g.add(g.mul(g.math('SUBTRACT', 1.0, fac), 1.0), g.mul(l, 0.12))
    return g.output(col, rough, height, strength=0.55, dist=0.0015)

def mat_bronze():
    g = G("Bronze"); p = g.obj()
    n = g.noise(p, 18.0, 4.0)
    col = g.lerp((0.20, 0.115, 0.055), (0.13, 0.085, 0.05), n)
    return g.output(col, g.mad(n, 0.15, 0.36), g.noise(p, 120.0, 2.0), strength=0.05, dist=0.001, metal=1.0)

MAT = {"Stone": mat_stone(),
       "Tile": mat_tiles("Tile", 0.098, 0.098, 0.0035, (0.71, 0.66, 0.57), (0.27, 0.26, 0.245), 0.0),
       "Slab": mat_tiles("Slab", 0.47, 0.31, 0.005, (0.62, 0.58, 0.50), (0.25, 0.245, 0.23), 0.5),
       "Bronze": mat_bronze()}

# ------------------------------------------------------------------ fountain geometry
def n_(i):
    a = math.radians(OFF + 60 * i); return Vector((math.cos(a), math.sin(a)))
def t_(i):
    a = math.radians(OFF + 60 * i); return Vector((-math.sin(a), math.cos(a)))
def P2(i, a, s): return n_(i) * a + t_(i) * s

def inset(poly, d):
    """move each edge of a counter-clockwise polygon in by its own distance"""
    k = len(poly); lines = []
    for j in range(k):
        p, q = poly[j], poly[(j + 1) % k]; e = (q - p).normalized(); nin = Vector((-e.y, e.x))
        lines.append((p + nin * d[j], e))
    out = []
    for j in range(k):
        (p1, e1), (p2, e2) = lines[j - 1], lines[j]
        den = e1.x * e2.y - e1.y * e2.x
        t = ((p2.x - p1.x) * e2.y - (p2.y - p1.y) * e2.x) / den
        out.append(p1 + e1 * t)
    return out

PIECES = []
def piece(name, bm, mat, var=0.5, wet=0.0, tiles=None, bevel=0.0, seg=3, smooth_angle=35):
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bevel, offset_type='OFFSET', segments=seg, profile=0.5,
                        affect='EDGES', clamp_overlap=True)
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    uvt = bm.loops.layers.uv.new("Tiles")
    for f in bm.faces:
        for lp in f.loops:
            lp[uvt].uv = tiles(lp.vert.co, f.normal) if tiles else (0.0, 0.0)
    bm.to_mesh(me); bm.free()
    me.materials.append(MAT[mat])
    for an, v in (("var", var), ("wet", wet)):
        at = me.attributes.new(an, 'FLOAT', 'FACE'); at.data.foreach_set("value", [v] * len(me.polygons))
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(smooth_angle))
    o = bpy.data.objects.new(name, me); SC.collection.objects.link(o); PIECES.append(o)
    return o

def block(name, i, a_in, a_out, s0, s1, z0, z1, mat="Stone", gap=0.004, bevel=0.006, seg=3, wet=0.0):
    """one stone of the hexagonal wall on side i, from s0 to s1 along it (None = mitred into the corner)"""
    sa_in = -a_in * T30 if s0 is None else s0; sa_out = -a_out * T30 if s0 is None else s0
    sb_in = a_in * T30 if s1 is None else s1; sb_out = a_out * T30 if s1 is None else s1
    poly = [P2(i, a_in, sa_in), P2(i, a_out, sa_out), P2(i, a_out, sb_out), P2(i, a_in, sb_in)]
    area = sum(poly[j].x * poly[(j + 1) % 4].y - poly[(j + 1) % 4].x * poly[j].y for j in range(4))
    d = [gap / 2, 0.0, gap / 2, 0.0]
    if area < 0: poly = poly[::-1]; d = [d[2], d[1], d[0], d[3]]
    poly = inset(poly, d)
    bm = bmesh.new()
    bot = [bm.verts.new((p.x, p.y, z0 + gap / 2)) for p in poly]; top = [bm.verts.new((p.x, p.y, z1 - gap / 2)) for p in poly]
    bm.faces.new(bot[::-1]); bm.faces.new(top)
    for j in range(4): bm.faces.new([bot[j], bot[(j + 1) % 4], top[(j + 1) % 4], top[j]])
    bm.normal_update()
    return piece(name, bm, mat, var=random.random(), wet=wet, bevel=bevel, seg=seg)

def course(tag, a_in, a_out, z0, z1, splits, **kw):
    """a ring of stones: splits are where the joints fall along each side, as fractions of it"""
    for i in range(6):
        L = 2 * a_out * T30; cuts = [None] + [-L / 2 + f * L for f in splits] + [None]
        for j in range(len(cuts) - 1):
            block("%s_%d_%d" % (tag, i, j), i, a_in, a_out, cuts[j], cuts[j + 1], z0, z1, **kw)

random.seed(21)
COPE_Z = RIM - 0.09
# outer wall: a footing course that steps out a little, two courses of ashlar, then the coping
course("foot", 1.80, OUT_AP + 0.027, 0.0, 0.075, [0.5])
course("wallA", 1.76, OUT_AP, 0.075, 0.245, [1 / 3, 2 / 3])
course("wallB", 1.76, OUT_AP, 0.245, COPE_Z, [1 / 6, 0.5, 5 / 6])
# inner face of the basin wall, down to the floor
course("innerA", IN_AP, 1.76, FLOOR - 0.02, 0.24, [0.25, 0.75], wet=1.0)
course("innerB", IN_AP, 1.76, 0.24, COPE_Z, [0.5], wet=1.0)
# coping stones, overhanging both faces a little, with rounded arrises
course("cope", IN_AP - 0.025, OUT_AP + 0.032, COPE_Z, RIM, [0.5], bevel=0.012, seg=4, gap=0.005)

# basin floor: limestone slabs
bm = bmesh.new()
R = (IN_AP + 0.01) / math.cos(math.radians(30))
bm.faces.new([bm.verts.new((R * math.cos(math.radians(OFF + 30 + 60 * i)), R * math.sin(math.radians(OFF + 30 + 60 * i)), FLOOR)) for i in range(6)])
bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=3, use_grid_fill=True)
piece("floor", bm, "Slab", wet=1.0, tiles=lambda co, n: (co.x, co.y))

# the pedestal: six tiled faces leaning in, with a stone bead on each corner
z0, z1 = FLOOR - 0.02, CAP_Z
tilt = math.atan2(ped_ap(z0) - ped_ap(z1), z1 - z0)
bm = bmesh.new()
for i in range(6):
    q = []
    for z in (z0, z1):
        a = ped_ap(z); q.append((a, z))
    vs = [bm.verts.new((*P2(i, q[0][0], -q[0][0] * T30), z0)), bm.verts.new((*P2(i, q[0][0], q[0][0] * T30), z0)),
          bm.verts.new((*P2(i, q[1][0], q[1][0] * T30), z1)), bm.verts.new((*P2(i, q[1][0], -q[1][0] * T30), z1))]
    f = bm.faces.new(vs); f.normal_update()
    if f.normal.dot(Vector((*n_(i), 0))) < 0: f.normal_flip()
    bmesh.ops.subdivide_edges(bm, edges=list(f.edges), cuts=2, use_grid_fill=True)
def ped_uv(co, n):
    a = math.degrees(math.atan2(n.y, n.x)); i = round((a - OFF) / 60) % 6
    return (Vector((co.x, co.y)).dot(t_(i)) + 0.049, (co.z - z0) / math.cos(tilt) - 0.006)
piece("pedestal", bm, "Tile", wet=1.0, tiles=ped_uv, smooth_angle=20)
for i in range(6):
    a0, a1 = ped_ap(z0) / math.cos(math.radians(30)), ped_ap(z1) / math.cos(math.radians(30))
    ang = math.radians(OFF + 30 + 60 * i); d = Vector((math.cos(ang), math.sin(ang)))
    p0 = Vector((*(d * a0), z0)); p1 = Vector((*(d * a1), z1)); ax = p1 - p0
    bm = bmesh.new()
    mtx = Matrix.Translation((p0 + p1) / 2) @ ax.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.014, radius2=0.014, depth=ax.length, matrix=mtx)
    piece("bead_%d" % i, bm, "Stone", var=random.random(), wet=1.0, smooth_angle=60)
# the cap on the pedestal
bm = bmesh.new(); capR = (PED_T + 0.058) / math.cos(math.radians(30))
vs = [[bm.verts.new((capR * math.cos(math.radians(OFF + 30 + 60 * i)), capR * math.sin(math.radians(OFF + 30 + 60 * i)), z)) for i in range(6)] for z in (CAP_Z, PED_TOP)]
bm.faces.new(vs[0][::-1]); bm.faces.new(vs[1])
for i in range(6): bm.faces.new([vs[0][i], vs[0][(i + 1) % 6], vs[1][(i + 1) % 6], vs[1][i]])
bm.normal_update(); piece("cap", bm, "Stone", var=0.4, bevel=0.009, seg=3)

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name
    return o

stone = join(PIECES, "FountainStone"); PIECES.clear()
log("fountain stone tris", sum(len(p.vertices) - 2 for p in stone.data.polygons))

# the bronze plinth the ducks stand on
bm = bmesh.new(); pr = PLINTH_AP / math.cos(math.radians(30))
vs = [[bm.verts.new((pr * math.cos(math.radians(OFF + 30 + 60 * i)), pr * math.sin(math.radians(OFF + 30 + 60 * i)), z)) for i in range(6)] for z in (PED_TOP, PED_TOP + PLINTH_H)]
bm.faces.new(vs[0][::-1]); bm.faces.new(vs[1])
for i in range(6): bm.faces.new([vs[0][i], vs[0][(i + 1) % 6], vs[1][(i + 1) % 6], vs[1][i]])
bm.normal_update()
plinth = piece("DuckPlinth", bm, "Bronze", bevel=0.007, seg=3); PIECES.clear()
plinth.data.uv_layers.remove(plinth.data.uv_layers["Tiles"])

# ------------------------------------------------------------------ baking helpers
def atlas_uv(o, margin):
    me = o.data
    for n in [u.name for u in me.uv_layers if u.name != "Tiles"]: me.uv_layers.remove(me.uv_layers[n])
    uvl = me.uv_layers.new(name="UVMap"); me.uv_layers.active = uvl
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')
    # move UVMap to the front so the export's first texture coordinates are the atlas
    return uvl

def new_img(name, size, data):
    img = bpy.data.images.new(name, size, size, alpha=True, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color' if data else 'Linear Rec.709'
    img.pixels.foreach_set(np.zeros(size * size * 4, np.float32))
    return img

def bake(kind, target, sources, size, data, extrusion=0.0, ray=0.0, samples=16):
    """bake one pass onto target's UVMap. sources: objects to bake from (selected to active), or None for target itself"""
    img = new_img("%s_%s" % (target.name, kind), size, data)
    for slot in target.material_slots:
        nt = slot.material.node_tree
        n = nt.nodes.get("BAKE") or nt.nodes.new("ShaderNodeTexImage"); n.name = "BAKE"; n.image = img; nt.nodes.active = n
        uvn = nt.nodes.get("BAKE_UV") or nt.nodes.new("ShaderNodeUVMap"); uvn.name = "BAKE_UV"; uvn.uv_map = "UVMap"
        nt.links.new(uvn.outputs[0], n.inputs[0])
    target.data.uv_layers.active = target.data.uv_layers["UVMap"]
    bpy.ops.object.select_all(action='DESELECT')
    for s in sources or []: s.select_set(True)
    target.select_set(True); bpy.context.view_layer.objects.active = target
    bk = SC.render.bake; bk.use_selected_to_active = bool(sources)
    bk.cage_extrusion = extrusion; bk.max_ray_distance = ray; bk.margin = 32; bk.margin_type = 'EXTEND'
    SC.cycles.samples = samples
    t = time.time()
    if kind == "color":
        bk.use_pass_direct = False; bk.use_pass_indirect = False; bk.use_pass_color = True
        bpy.ops.object.bake(type='DIFFUSE')
    elif kind == "normal":
        bk.normal_space = 'TANGENT'; bpy.ops.object.bake(type='NORMAL')
    else:
        bpy.ops.object.bake(type=kind.upper())
    a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(size, size, 4)
    bpy.data.images.remove(img)
    log("baked", target.name, kind, size, "in %.0fs" % (time.time() - t))
    return a

def box_blur(a, r):
    for _ in range(2):
        for ax in (0, 1):
            c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(a.ndim)], mode='edge'), axis=ax)
            a = (np.take(c, range(2 * r + 1, c.shape[ax]), axis=ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)
    return a

def downsize(arr, n):
    h = arr.shape[0]; f = h // n
    return arr.reshape(n, f, n, f, -1).mean(axis=(1, 3))

def fill_empty(arr, mask, rounds=40):
    """spread the edge colours of the islands out over the empty space, so no mip level ever reaches a background texel"""
    a = arr.copy(); m = mask.astype(np.float32)
    for _ in range(rounds):
        s = box_blur(a * m[..., None], 3); w = box_blur(m, 3)
        grow = (w > 1e-3) & (m < 0.5)
        if not grow.any(): break
        a[grow] = s[grow] / w[grow][..., None]; m[grow] = 1
    if (m < 0.5).any(): a[m < 0.5] = a[m > 0.5].mean(0)
    return a

def to_srgb(v): v = np.clip(v, 0, 1); return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)

def save_png(arr, path):
    """arr: rows bottom-up, values already in the file's encoding"""
    h, w = arr.shape[:2]
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=False); img.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((h, w, 4), np.float32); rgba[..., :3] = arr[..., :3] if arr.ndim == 3 else arr[..., None]
    img.pixels.foreach_set(rgba.ravel()); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)

def shrink(arr, mask, n):
    """average down to n x n, counting only baked texels"""
    m = mask.astype(np.float32)[..., None]
    a = downsize(arr * m, n); w = downsize(m, n)
    return a / np.maximum(w, 1e-6), w[..., 0] > 0.25

def write_set(prefix, col, rough, nrm, ao=None, ao_k=0.5):
    """the baked passes (already padded 32 px at 4096 by the bake) -> 2048, then the padding is grown right across the
    empty space, so no mip level ever mixes in a background texel; colour is written sRGB, normal and roughness linear"""
    mask = col[..., 3] > 0.5
    c = col[..., :3]
    if ao is not None: c = c * (1 - ao_k + ao_k * ao[..., :1])
    for name, a, enc, sizes in (("color", c, to_srgb, SIZES), ("normal", nrm[..., :3], None, SIZES), ("rough", rough[..., :1], None, (1024,))):
        a2, m2 = shrink(a, mask, SIZES[0])
        filled = fill_empty(a2, m2)
        for n in sizes:
            d = downsize(filled, n)
            if enc: d = enc(d)
            save_png(d if d.shape[-1] == 3 else np.repeat(d, 3, -1), os.path.join(TEX, "%s_%s_%d.png" % (prefix, name, n)))
    log("wrote", prefix, "textures; islands cover %.0f%% of the atlas" % (100 * mask.mean()))

# ------------------------------------------------------------------ bake the fountain
atlas_uv(stone, 24.0 / 2048)
world.light_settings.distance = 0.12           # contact shadow in the joints, under the coping and round the pedestal foot
f_ao = bake("ao", stone, None, BAKE, True, samples=96)
f_col = bake("color", stone, None, BAKE, False, samples=8)
f_rough = bake("roughness", stone, None, BAKE, True, samples=8)
f_nrm = bake("normal", stone, None, BAKE, True, samples=8)
write_set("fountain", f_col, f_rough, f_nrm, f_ao, 0.55)
# the site's material: one texture set, no procedural nodes
stone.data.materials.clear(); stone.data.materials.append(bpy.data.materials.new("FountainStone"))
stone.data.uv_layers.remove(stone.data.uv_layers["Tiles"])
for an in ("var", "wet"): stone.data.attributes.remove(stone.data.attributes[an])
plinth.data.materials.clear(); plinth.data.materials.append(bpy.data.materials.new("Bronze"))

# ------------------------------------------------------------------ the ducks: shape
def import_glb(path, name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path, merge_vertices=True)
    o = [x for x in bpy.data.objects if x not in before and x.type == 'MESH'][0]; o.name = name
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True); o.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for x in [x for x in bpy.data.objects if x not in before and x != o]: bpy.data.objects.remove(x)
    return o

def drop_small_islands(o, keep_faces=300):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); seen = set(); kill = []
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
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data); bm.free(); o.data.update()
    return len(kill)

dh = import_glb(os.path.join(SRC, "Wooden_Ducks_from_Croatia_.glb"), "DucksScan")
log("ducks: dropped", drop_small_islands(dh), "faces of stray scan pieces")
me = dh.data; nv = len(me.vertices)
co = np.empty(nv * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)

# what each vertex is, from the scan's colours (averaged over the vertex's corners, then smoothed over the surface)
img = [i for i in bpy.data.images if i.size[0] > 2048][0]; img.scale(2048, 2048); W = 2048
pix = np.empty(W * W * 4, np.float32); img.pixels.foreach_get(pix); pix = pix.reshape(W, W, 4)[..., :3]
nl = len(me.loops)
uv = np.empty(nl * 2, np.float32); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
lv = np.empty(nl, np.int32); me.loops.foreach_get("vertex_index", lv)
lc = pix[np.clip((uv[:, 1] % 1) * W, 0, W - 1).astype(int), np.clip((uv[:, 0] % 1) * W, 0, W - 1).astype(int)]
col = np.zeros((nv, 3)); cnt = np.zeros(nv); np.add.at(col, lv, lc); np.add.at(cnt, lv, 1); col /= np.maximum(cnt, 1)[:, None]
ed = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get("vertices", ed); ed = ed.reshape(-1, 2)
deg = np.bincount(ed.ravel(), minlength=nv).astype(np.float32)
def smooth_vals(v, it):
    v = v.astype(np.float32)
    for _ in range(it):
        acc = np.zeros_like(v); np.add.at(acc, ed[:, 0], v[ed[:, 1]]); np.add.at(acc, ed[:, 1], v[ed[:, 0]])
        v = 0.5 * v + 0.5 * acc / np.maximum(deg, 1)[:, None] if v.ndim == 2 else 0.5 * v + 0.5 * acc / np.maximum(deg, 1)
    return v
turq = smooth_vals(((col[:, 1] + col[:, 2]) / 2 - col[:, 0]) / (col.max(1) + 1e-3), 4)
x, z = co[:, 0], co[:, 2]
nat = x > 0.03                                         # the natural-wood duck (the other one is painted turquoise)
# in the scan the two ducks' boots sink into each other, so each boot's hidden inner side picked up the other boot's colour:
# within 9.5 cm of the base and 5.5 cm of the other duck (where that happened), go by where a vertex is, not its colour
k0 = DUCK_H / (z.max() - z.min()); low = (z - z.min()) * k0 < 0.095; near = np.zeros(nv, bool)
for a, b in ((nat & low, ~nat & low), (~nat & low, nat & low)):
    ia, pb = np.where(a)[0], co[b][::4]
    for c in range(0, len(ia), 2048):
        dd = ((co[ia[c:c + 2048], None, :] - pb[None]) ** 2).sum(2).min(1)
        near[ia[c:c + 2048]] = dd * k0 * k0 < 0.055 ** 2
paint = ~nat & (turq > 0.10) & ~(near & low)
boots = (~nat & ~paint & (z < 0.004)) | (nat & ((turq > 0.10) | (near & low)) & (z < 0.01))
hat = ~nat & ~paint & (z > 0.177)
mask = np.zeros((nv, 4), np.float32)
mask[:, 0] = smooth_vals(paint.astype(np.float32), 5); mask[:, 1] = smooth_vals(boots.astype(np.float32), 5)
mask[:, 2] = smooth_vals(hat.astype(np.float32), 5); mask[:, 3] = nat
at = me.color_attributes.new("Mask", 'FLOAT_COLOR', 'POINT'); at.data.foreach_set("color", mask.ravel())
log("ducks: paint %d, boots %d, hat %d of %d vertices" % (paint.sum(), boots.sum(), hat.sum(), nv))
bpy.data.images.remove(img)

# nudge the natural duck closer and a little behind, stand the pair on z = 0, scale to DUCK_H, smooth out the scan noise
co[nat, 0] -= 0.062; co[nat, 1] += 0.035
mn, mx = co.min(0), co.max(0); k = DUCK_H / (mx[2] - mn[2])
co = (co - np.array([(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, mn[2]])) * k
# and stand them apart, so their boots no longer cut into each other (about 1 cm between them): the natural duck 8 cm further
# back and 2 cm closer, the turquoise duck turned 10 degrees about its own centre and 8 cm forward
co[nat, 0] -= 0.02; co[nat, 1] += 0.08
c10, s10 = np.cos(np.radians(10)), np.sin(np.radians(10)); ct = co[~nat, :2].mean(0); r = co[~nat, :2] - ct
co[~nat, 0] = ct[0] + c10 * r[:, 0] + s10 * r[:, 1] + 0.02; co[~nat, 1] = ct[1] - s10 * r[:, 0] + c10 * r[:, 1] - 0.08
me.vertices.foreach_set("co", co.ravel()); me.update()
sm = dh.modifiers.new("smooth", 'SMOOTH'); sm.factor = 0.5; sm.iterations = 3
bpy.ops.object.select_all(action='DESELECT'); dh.select_set(True); bpy.context.view_layer.objects.active = dh
bpy.ops.object.modifier_apply(modifier="smooth")
me.shade_smooth()
for u in [u.name for u in me.uv_layers]: me.uv_layers.remove(me.uv_layers[u])
# how convex the surface is at each vertex (ridges, the beak, boot toes, the hat brim): where paint wears through
co2 = np.empty(nv * 3, np.float32); me.vertices.foreach_get("co", co2); co2 = co2.reshape(-1, 3)
nrm = np.empty(nv * 3, np.float32); me.vertices.foreach_get("normal", nrm); nrm = nrm.reshape(-1, 3)
acc = np.zeros_like(co2); np.add.at(acc, ed[:, 0], co2[ed[:, 1]]); np.add.at(acc, ed[:, 1], co2[ed[:, 0]])
lap = acc / np.maximum(deg, 1)[:, None] - co2
elen = np.linalg.norm(co2[ed[:, 0]] - co2[ed[:, 1]], axis=1).mean()
curv = smooth_vals(-(lap * nrm).sum(1) / elen, 3)
curv = np.clip(curv / np.percentile(np.abs(curv), 97), -1.5, 1.5)
ca = me.attributes.new("Curv", 'FLOAT', 'POINT'); ca.data.foreach_set("value", curv.astype(np.float32))
C_NAT = Vector((*co[nat].mean(0)[:2], 0)); C_TQ = Vector((*co[~nat].mean(0)[:2], 0))
log("ducks: scale %.3f, footprint %.3f x %.3f m" % (k, (mx[0] - mn[0]) * k, (mx[1] - mn[1]) * k))

# ------------------------------------------------------------------ the ducks: paint and wood
def mat_ducks():
    g = G("DuckPaint"); p = g.obj(); m = g.attr("Mask"); a = g.node("ShaderNodeSeparateColor"); g.put(a.inputs[0], m["Color"])
    paintM, bootM, hatM = (g.smooth(0.35, 0.65, a.outputs[i]) for i in range(3)); natM = m["Alpha"]
    # wood: growth rings round each duck's own upright axis (each was carved from a log), wavering, with fine fibres
    centre = g.lerp(tuple(C_TQ), tuple(C_NAT), natM)
    q = g.vm('SUBTRACT', p, centre); qx = g.xyz(q)
    r = g.math('SQRT', g.add(g.mul(qx["X"], qx["X"]), g.mul(qx["Y"], qx["Y"])))
    r = g.add(r, g.mul(g.math('SUBTRACT', g.noise(g.vmul(p, (2.5, 2.5, 0.35)), 1.0, 2.0), 0.5), 0.012))
    r = g.add(r, g.mul(g.math('SUBTRACT', g.noise(g.vmul(p, (14, 14, 1.5)), 1.0, 1.0), 0.5), 0.0016))
    ring = g.math('FRACT', g.math('DIVIDE', r, 0.011))
    late = g.math('POWER', ring, 3.0)
    fib = g.noise(g.vmul(p, (500, 500, 12)), 1.0, 1.0)
    big = g.noise(p, 3.0, 2.0)
    wood = g.lerp((0.38, 0.205, 0.09), (0.19, 0.09, 0.035), g.mul(late, 0.8))
    wood = g.scale(g.scale(wood, g.mad(fib, 0.18, 0.91)), g.mad(big, 0.16, 0.92))
    wrough = g.mad(late, 0.1, g.mad(fib, 0.08, 0.40))
    # knife work: shallow scooped facets
    facet = g.voronoi(p, 20.0, 'F1', 0.9)
    # turquoise paint, worn through to the wood on the sharpest edges
    curv = g.attr("Curv")["Fac"]
    wear = g.smooth(0.75, 1.05, g.add(curv, g.mul(g.math('SUBTRACT', g.noise(p, 40.0, 3.0), 0.5), 0.5)))
    stroke = g.noise(g.vmul(p, (70, 70, 9)), 1.0, 2.0)
    paint = g.scale((0.085, 0.37, 0.365), g.mad(stroke, 0.08, 0.96))
    painted = g.lerp(paint, wood, wear)
    prough = g.lerpf(0.5, wrough, wear)
    # boots: brown-stained wood on the turquoise duck; deep turquoise with red polka dots on the natural one
    dots = g.math('SUBTRACT', 1.0, g.smooth(0.24, 0.27, g.voronoi(p, 52.0, 'F1', 0.85)))
    tboot = g.lerp((0.03, 0.21, 0.27), (0.55, 0.035, 0.045), dots)
    tboot = g.lerp(g.scale(tboot, g.mad(stroke, 0.08, 0.96)), wood, g.mul(wear, 0.8))
    bboot = g.vmul(wood, (0.42, 0.36, 0.32))
    boot = g.lerp(bboot, tboot, natM)
    brough = g.lerpf(0.42, g.lerpf(0.48, wrough, wear), natM)
    hatc = g.vmul(wood, (0.72, 0.62, 0.56))
    colr = g.lerp(g.lerp(g.lerp(wood, painted, paintM), boot, bootM), hatc, hatM)
    rough = g.lerpf(g.lerpf(g.lerpf(wrough, prough, paintM), brough, bootM), wrough, hatM)
    # surface: carving facets everywhere, wood grain only where bare
    bare = g.math('SUBTRACT', 1.0, g.mul(g.add(paintM, g.mul(bootM, natM)), g.math('SUBTRACT', 1.0, wear)))
    height = g.add(g.mul(facet, 0.25), g.mul(g.add(g.mul(late, 0.3), g.mul(fib, 0.25)), g.clamp(bare)))
    return g.output(colr, rough, height, strength=0.18, dist=0.003)

dh.data.materials.clear(); dh.data.materials.append(mat_ducks())

# the copy the site gets: decimated, with one clean UV atlas and wide gaps between its islands
dl = dh.copy(); dl.data = dh.data.copy(); dl.name = "Ducks"; dl.data.name = "Ducks"; SC.collection.objects.link(dl)
dec = dl.modifiers.new("dec", 'DECIMATE'); dec.ratio = 30000 / len(dh.data.polygons)
bpy.ops.object.select_all(action='DESELECT'); dl.select_set(True); bpy.context.view_layer.objects.active = dl
bpy.ops.object.modifier_apply(modifier="dec")
for an in [c.name for c in dl.data.color_attributes]: dl.data.color_attributes.remove(dl.data.color_attributes[an])
dl.data.materials.clear(); dl.data.materials.append(bpy.data.materials.new("Ducks"))
dl.data.materials[0].use_nodes = True
atlas_uv(dl, 24.0 / 2048)
log("ducks low tris", sum(len(p.vertices) - 2 for p in dl.data.polygons))
d_col = bake("color", dl, [dh], BAKE, False, 0.01, 0.03, samples=8)
d_rough = bake("roughness", dl, [dh], BAKE, True, 0.01, 0.03, samples=8)
d_nrm = bake("normal", dl, [dh], BAKE, True, 0.01, 0.03, samples=8)
world.light_settings.distance = 0.06
d_ao = bake("ao", dl, [dh], BAKE, True, 0.01, 0.03, samples=128)      # from the dense scan: the decimated mesh would shade its own facets
miss = (d_col[..., 3] > 0.5) & (d_col[..., :3].sum(-1) < 1e-4)
log("ducks: texels the bake missed", int(miss.sum()))
write_set("ducks", d_col, d_rough, d_nrm, d_ao, 0.4)

# ------------------------------------------------------------------ save
dl.location = (0, 0, PED_TOP + PLINTH_H)
bpy.data.objects.remove(dh)
for img in list(bpy.data.images):
    if img.users == 0: bpy.data.images.remove(img)
json.dump({"scale": 1.4, "hexOffsetDeg": OFF, "outerApothem": OUT_AP, "innerApothem": IN_AP, "rimTop": RIM, "water": WATER,
           "basinFloor": FLOOR, "pedestalBase": PED_W, "pedestalTop": PED_TOP, "plinthTop": PED_TOP + PLINTH_H,
           "duckTop": PED_TOP + PLINTH_H + DUCK_H, "copingZ": COPE_Z},
          open(os.path.join(WORK, "fountain.json"), "w"), indent=1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "fountain.blend"))
log("saved fountain.blend")
