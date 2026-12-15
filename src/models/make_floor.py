"""The gallery floor: wide oak planks, laid out here as one seamless 3.4 m tile (the floor repeats it every 3.4 m).

    blender -b -P make_floor.py

Each plank is cut from one of two Poly Haven veneer scans (oak_veneer_01, white_oak_veneer; CC0), at its own place in the scan,
flipped at random and given its own tone, so neighbouring boards differ the way real ones do. Every joint is a small bevel
in the normal map, a little darker in the colour and rougher. Writes work/tex/floor_{color,normal,rough}_*.png.
"""
import bpy, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); PH = os.path.join(HERE, "work", "polyhaven"); TEX = os.path.join(HERE, "work", "tex")
os.makedirs(TEX, exist_ok=True)
N = 2048; COLS = 16; PW = N // COLS              # 16 planks across 3.4 m: 0.21 m wide
rng = np.random.default_rng(2112)

def load(name, data):
    img = bpy.data.images.load(os.path.join(PH, name))
    if data: img.colorspace_settings.name = 'Non-Color'
    w, h = img.size; a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a); bpy.data.images.remove(img)
    a = a.reshape(h, w, 4)[..., :3]
    return a.reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3))      # 2048 -> 1024: the scan's 1 m becomes 1.7 m of floor
def lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)

SRC = []
for nm in ("oak_veneer_01", "white_oak_veneer"):
    col = lin(load(nm + "_Diffuse_2k.jpg", False)); nor = load(nm + "_nor_gl_2k.jpg", True); rou = load(nm + "_Rough_2k.jpg", True)[..., 0]
    l = col.mean(-1)
    if np.abs(np.diff(l, axis=0)).mean() > np.abs(np.diff(l, axis=1)).mean():   # grain must run along the rows' length (vertical)
        col = col.transpose(1, 0, 2); nor = nor.transpose(1, 0, 2)[..., [1, 0, 2]]; rou = rou.T
    col = col / col.reshape(-1, 3).mean(0)                                         # each scan's own colour cancelled: tone is set below
    SRC.append((col, nor, rou))

target = lin(np.array([0.70, 0.555, 0.40]))                                       # natural oak, oiled
col = np.zeros((N, N, 3), np.float32); nor = np.zeros((N, N, 3), np.float32); rou = np.zeros((N, N), np.float32)
dist = np.full((N, N), 99.0, np.float32)                                          # pixels to the nearest joint
yy = np.arange(N)
for c in range(COLS):
    x0 = c * PW; y = int(rng.integers(0, N)); left = N
    while left > 0:
        L = left if left <= 1000 else left // 2 if left < 1350 else int(rng.integers(600, 1000))
        s = SRC[rng.integers(0, 2)]; sx = int(rng.integers(0, 1024 - PW)); sy = int(rng.integers(0, 1024 - L + 1))
        cc = s[0][sy:sy + L, sx:sx + PW].copy(); nn = s[1][sy:sy + L, sx:sx + PW].copy(); rr = s[2][sy:sy + L, sx:sx + PW].copy()
        if rng.random() < 0.5: cc = cc[::-1]; nn = nn[::-1].copy(); nn[..., 1] = 1 - nn[..., 1]; rr = rr[::-1]
        if rng.random() < 0.5: cc = cc[:, ::-1]; nn = nn[:, ::-1].copy(); nn[..., 0] = 1 - nn[..., 0]; rr = rr[:, ::-1]
        k = np.exp(rng.normal(0, 0.10)); warm = rng.normal(0, 1)
        tone = target * k * np.array([1.0, 1 - 0.03 * warm, 1 - 0.07 * warm])
        rows = (y + np.arange(L)) % N
        col[rows, x0:x0 + PW] = cc * tone; nor[rows, x0:x0 + PW] = nn; rou[rows, x0:x0 + PW] = rr
        xs = np.arange(PW); dx = np.minimum(xs + 0.5, PW - 0.5 - xs)[None, :]
        ys = np.arange(L); dy = np.minimum(ys + 0.5, L - 0.5 - ys)[:, None]
        dist[rows, x0:x0 + PW] = np.minimum(dx, dy)
        y = (y + L) % N; left -= L

# joints: a 6 mm bevel (4 px) either side, a hairline gap, darker and rougher
B = 4.0
h = np.clip(dist / B, 0, 1); h = 1 - (1 - h) ** 2
gy, gx = np.gradient(h)
bev = np.stack([-gx * 1.6, -gy * 1.6], -1)
n = nor * 2 - 1; n[..., :2] += bev; n /= np.linalg.norm(n, axis=-1, keepdims=True)
nor = n * 0.5 + 0.5
shade = 0.45 + 0.55 * np.clip(dist / 1.2, 0, 1) ** 0.6
col *= (0.82 + 0.18 * h)[..., None] * shade[..., None]
rou = 0.36 + 0.28 * (rou - rou.mean()) / (rou.std() + 1e-6) * 0.5 + 0.12 * (1 - h)
rou = np.clip(rou + 0.3 * (dist < 1.2), 0.2, 0.95)
print("floor mean colour (linear)", col.reshape(-1, 3).mean(0).round(3), "roughness", round(float(rou.mean()), 3))

def save(a, name):
    img = bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=False); img.colorspace_settings.name = 'Non-Color'
    rgba = np.ones(a.shape[:2] + (4,), np.float32); rgba[..., :3] = a if a.ndim == 3 else a[..., None]
    img.pixels.foreach_set(rgba.ravel()); img.filepath_raw = os.path.join(TEX, name); img.file_format = 'PNG'; img.save()
def half(a): return a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, *a.shape[2:]).mean((1, 3))
save(srgb(col), "floor_color_2048.png"); save(srgb(half(col)), "floor_color_1024.png")
save(nor, "floor_normal_2048.png"); save(half(nor), "floor_normal_1024.png")
save(half(rou), "floor_rough_1024.png")
print("wrote floor textures")
