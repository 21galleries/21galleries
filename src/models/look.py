"""Render a .glb from several angles (Workbench, textured) to check it: blender -b -P look.py -- in.glb outprefix"""
import bpy, sys, math, mathutils
a = sys.argv[sys.argv.index('--') + 1:]
src, out = a[0], a[1]
views = a[2] if len(a) > 2 else "front,side,top,persp"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
mn = mathutils.Vector((1e9,)*3); mx = -mn
for o in obs:
    for c in o.bound_box:
        w = o.matrix_world @ mathutils.Vector(c); mn = mathutils.Vector(map(min, mn, w)); mx = mathutils.Vector(map(max, mx, w))
ctr = (mn + mx) / 2; size = (mx - mn).length
print("BBOX", tuple(round(v, 3) for v in mn), tuple(round(v, 3) for v in mx), "tris", sum(len(o.data.polygons) for o in obs))
sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
sc.render.resolution_x = sc.render.resolution_y = 900
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = size * float(a[3]) if len(a) > 3 else size * 0.8
dirs = {"front": (0, -1, 0.0001), "side": (1, 0, 0.0001), "top": (0, 0.0001, 1), "persp": (0.8, -1, 0.7), "back": (0, 1, 0.0001), "low": (0.7, -1, 0.25), "under": (0.3, -0.4, -1)}
for v in views.split(","):
    d = mathutils.Vector(dirs[v]).normalized()
    cam.location = ctr + d * size * 2
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f"{out}_{v}.png"; bpy.ops.render.render(write_still=True)
