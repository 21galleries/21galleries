"""The gallery world's floor plan, in one place.

Blender (build_world.py) builds from it, and the site reads the same numbers from
media/gallery/layout.json: where the art hangs, the benches, the theater seats,
what you can walk on, the map. Run it on its own to rewrite layout.json:

    python layout.py            (or Blender's python)

Coordinates are the site's: metres, x to the east, y up, z to the south.
The fountain stands at the origin; the glass doors are in the south wall.
"""
import json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "world", "layout.json")

# ---------------------------------------------------------------- main hall
HALL = dict(x0=-16.0, x1=16.0, z0=-11.0, z1=11.0, h=5.5)
WALL_T = 0.3                    # wall thickness
EYE = 1.62                      # standing eye height
ART_Y = 1.55                    # centre of a hung piece
TRACK_Y = 4.95                  # the black track, hung 0.55 m under the ceiling

ENTRANCE = dict(x0=-2.2, x1=2.2, h=3.0)                   # glass doors, south wall
THEATER_GAP = dict(z0=-3.0, z1=3.0, h=3.6)                # east wall, into the foyer
COLL_DOOR = dict(z0=-7.4, z1=-5.0, h=3.0)                 # west wall, into the Collectors room
VISIT_DOOR = dict(z0=4.6, z1=7.4, h=3.0)                  # west wall, into the visitor hall
# the jukebox nook: an alcove in the east wall, between the way to the theater and the south-east photo
NOOK = dict(x0=16.0, x1=17.5, z0=3.3, z1=6.2, h=3.2)
JUKEBOX = dict(x=17.21, z=5.28, yaw=-math.pi/2, w=0.918, d=0.552, h=1.5)   # its back to the alcove's back wall, facing the hall
COVER_PRINT = dict(x=17.5, z=4.02, y=1.5, nx=-1, nz=0, size=0.62)          # the soundtrack's cover, framed, on the back wall
LEAN_RAIL = dict(z=3.3, x0=16.25, x1=17.3, y=1.02)                          # a brass lean rail along the alcove's north side

SKYLIGHT = dict(x0=-3.0, x1=3.0, z0=-3.0, z1=3.0, depth=0.9)

def _slot(x, z, nx, nz, kind, maxw, maxh):
    return dict(x=x, z=z, nx=nx, nz=nz, kind=kind, maxw=maxw, maxh=maxh, y=ART_Y)

# Photos, in the order WORKS lists them. n = the way the wall faces.
PHOTO_SLOTS = [
    _slot(-13.5, 11.0, 0, -1, "photo", 1.9, 1.5), _slot(-9.4, 11.0, 0, -1, "photo", 1.9, 1.5),
    _slot(-5.4, 11.0, 0, -1, "photo", 1.7, 1.5), _slot(5.4, 11.0, 0, -1, "photo", 1.7, 1.5),
    _slot(9.4, 11.0, 0, -1, "photo", 1.9, 1.5), _slot(13.5, 11.0, 0, -1, "photo", 1.9, 1.5),
    _slot(16.0, -7.4, -1, 0, "photo", 2.0, 1.5), _slot(16.0, 7.4, -1, 0, "photo", 2.0, 1.5),
    _slot(-16.0, -0.5, 1, 0, "photo", 2.0, 1.5),
]
# Films, left to right along the north wall, either side of the gallery's name
FILM_SLOTS = [
    _slot(x, -11.0, 0, 1, "film", 2.6, 1.5) for x in (-13.0, -8.8, -4.6, 4.6, 8.8, 13.0)
]
for s in FILM_SLOTS: s["y"] = 1.75
NAME_SIGN = dict(x=0.0, y=2.75, z=-11.0, w=5.2, h=0.62)   # "21 GALLERIES" in black vinyl letters

# Benches round the fountain, each facing a wall: the scrapbook lies on the seat
BENCH = dict(len=2.1, depth=0.56, seat=0.46)
BENCHES = [
    dict(x=0.0, z=-4.7, yaw=0.0), dict(x=5.9, z=0.0, yaw=math.pi/2),
    dict(x=0.0, z=4.7, yaw=math.pi), dict(x=-5.9, z=0.0, yaw=-math.pi/2),
]
# yaw is the way you look when you sit there, as the site counts it: 0 = north (-z), pi/2 = east (+x)

# ---------------------------------------------------------------- fountain (numbers from build_fountain.py)
FOUNTAIN = dict(x=0.0, z=0.0, apothem=1.918, inner=1.582, rim=0.504, water=0.28,
                pedestal_top=0.987, plinth_top=1.057, duck_top=2.017, hex_offset_deg=30.0)

# ---------------------------------------------------------------- theater foyer and theater
FOYER = dict(x0=16.0 + WALL_T, x1=24.0, z0=-3.0, z1=3.0, h=3.6)
TH = dict(x0=24.0 + WALL_T, x1=40.6, z0=-7.5, z1=7.5, ceil=5.0)
TH_DOOR = dict(z0=-1.5, z1=1.5, h=2.9)                    # in the theater's back wall
CROSS_AISLE = 2.0                                         # flat walk behind the back row
ROW_D, ROW_RISE, ROWS = 1.45, 0.45, 5
ROW_X0 = TH["x0"] + CROSS_AISLE
FRONT_Y = -ROW_RISE * ROWS                                # floor in front of the rows
CENTER_AISLE = 0.9                                        # half-width of the middle aisle
SIDE_AISLE = 0.8
SEAT_W = 0.96
SEATS_PER_SIDE = 6
SCREEN = dict(x=40.3, zc=0.0, w=12.6, h=5.25, y0=FRONT_Y + 0.9)   # 2.4:1, bottom 0.9 m above the front floor
SEAT_EYE = 1.12                                           # eye height when sitting in a recliner

def row_floor(i): return -ROW_RISE * (i + 1)

def seats():
    out = []
    for r in range(ROWS):
        x0 = ROW_X0 + r * ROW_D
        for side in (-1, 1):
            for k in range(SEATS_PER_SIDE):
                z = side * (CENTER_AISLE + SEAT_W * (k + 0.5))
                out.append(dict(row=r, x=round(x0 + 0.62, 3), z=round(z, 3), y=row_floor(r), yaw=-math.pi/2))
    return out

def theater_floor(x, z=0.0):
    """Floor height in the theater: flat behind the rows, a step down for each row, flat in front."""
    if x < ROW_X0: return 0.0
    i = int((x - ROW_X0) // ROW_D)
    if i >= ROWS: return FRONT_Y
    return row_floor(i)

# ---------------------------------------------------------------- side rooms off the west wall
COLL = dict(x0=-23.4, x1=-16.0 - WALL_T, z0=-9.6, z1=-2.8, h=4.4)
COLL_WALL = dict(x=-23.4, z=-6.2, nx=1, nz=0, w=4.6, h=2.3, y=1.75)
VISIT = dict(x0=-16.0 - WALL_T, z0=2.6, z1=9.4, h=4.4, entry=2.0, module=3.4, min_len=16.0, max_photos=60)

def visit_length(n):
    pairs = max(4, math.ceil(n / 2))
    return max(VISIT["min_len"], VISIT["entry"] + (pairs - 1) * VISIT["module"] + VISIT["module"])

# ---------------------------------------------------------------- what you can walk on
def walk_rects():
    """Floor areas you can stand on (x0, z0, x1, z1); doorways join them."""
    H = HALL; r = 0.3
    return [
        dict(name="hall", x0=H["x0"], z0=H["z0"], x1=H["x1"], z1=H["z1"]),
        dict(name="theater_gap", x0=H["x1"] - 0.1, z0=THEATER_GAP["z0"] + r, x1=FOYER["x0"] + 0.1, z1=THEATER_GAP["z1"] - r),
        dict(name="foyer", x0=FOYER["x0"], z0=FOYER["z0"], x1=FOYER["x1"], z1=FOYER["z1"]),
        dict(name="th_door", x0=FOYER["x1"] - 0.1, z0=TH_DOOR["z0"] + r, x1=TH["x0"] + 0.1, z1=TH_DOOR["z1"] - r),
        dict(name="theater", x0=TH["x0"], z0=TH["z0"], x1=SCREEN["x"] - 0.6, z1=TH["z1"]),
        dict(name="coll_door", x0=COLL["x1"] - 0.1, z0=COLL_DOOR["z0"] + r, x1=H["x0"] + 0.1, z1=COLL_DOOR["z1"] - r),
        dict(name="collectors", x0=COLL["x0"], z0=COLL["z0"], x1=COLL["x1"], z1=COLL["z1"]),
        dict(name="visit_door", x0=VISIT["x0"] - 0.1, z0=VISIT_DOOR["z0"] + r, x1=H["x0"] + 0.1, z1=VISIT_DOOR["z1"] - r),
        dict(name="nook", x0=H["x1"] - 0.1, z0=NOOK["z0"], x1=NOOK["x1"], z1=NOOK["z1"]),
        # the visitor hall itself is added by the site, as long as its photos need
    ]

def blockers():
    """Things in the way, beyond the walls: the fountain, benches, seat rows."""
    out = [dict(type="hex", x=0.0, z=0.0, apothem=FOUNTAIN["apothem"] + 0.08, offset_deg=FOUNTAIN["hex_offset_deg"])]
    J = JUKEBOX
    out.append(dict(type="box", x0=J["x"] - J["d"]/2 - 0.04, z0=J["z"] - J["w"]/2 - 0.04, x1=NOOK["x1"], z1=J["z"] + J["w"]/2 + 0.04, jukebox=True))
    for b in BENCHES:
        along = abs(math.cos(b["yaw"])) > 0.5   # bench runs east-west when you face north or south
        hx, hz = (BENCH["len"]/2, BENCH["depth"]/2) if along else (BENCH["depth"]/2, BENCH["len"]/2)
        out.append(dict(type="box", x0=b["x"]-hx, z0=b["z"]-hz, x1=b["x"]+hx, z1=b["z"]+hz, low=True))
    for r in range(ROWS):
        x0 = ROW_X0 + r * ROW_D + 0.08
        for side in (-1, 1):
            za, zb = side * CENTER_AISLE, side * (CENTER_AISLE + SEAT_W * SEATS_PER_SIDE)
            out.append(dict(type="box", x0=x0, z0=min(za, zb), x1=x0 + 1.05, z1=max(za, zb), seats=True, row=r))
    return out

# ---------------------------------------------------------------- lights (baked; the theater's are mixed live)
def track_spots():
    """A spot on the track for every piece: 2.4 m out from the wall, aimed at the centre."""
    out = []
    for s in PHOTO_SLOTS:
        px, pz = s["x"] + s["nx"] * 2.4, s["z"] + s["nz"] * 2.4
        out.append(dict(pos=[px, TRACK_Y - 0.12, pz], aim=[s["x"] + s["nx"]*0.02, s["y"] - 0.05, s["z"] + s["nz"]*0.02], cone=34, kind="art"))
    # the name sign gets a soft wash, the doorways a light each
    out.append(dict(pos=[-1.8, TRACK_Y - 0.12, -8.6], aim=[-1.0, 2.6, -11.0], cone=46, kind="wash"))
    out.append(dict(pos=[1.8, TRACK_Y - 0.12, -8.6], aim=[1.0, 2.6, -11.0], cone=46, kind="wash"))
    out.append(dict(pos=[-13.6, TRACK_Y - 0.12, -6.2], aim=[-16.0, 2.0, -6.2], cone=50, kind="wash"))
    out.append(dict(pos=[-13.6, TRACK_Y - 0.12, 6.0], aim=[-16.0, 2.0, 6.0], cone=50, kind="wash"))
    out.append(dict(pos=[13.6, TRACK_Y - 0.12, 0.0], aim=[16.0, 4.1, 0.0], cone=40, kind="wash"))
    # the jukebox nook: a downlight over the jukebox, a smaller one on the cover print
    out.append(dict(pos=[16.62, NOOK["h"] - 0.02, JUKEBOX["z"]], aim=[JUKEBOX["x"], 0.85, JUKEBOX["z"]], cone=52, kind="nook", recessed=True))
    out.append(dict(pos=[16.55, NOOK["h"] - 0.02, COVER_PRINT["z"]], aim=[COVER_PRINT["x"], COVER_PRINT["y"], COVER_PRINT["z"]], cone=34, kind="print", recessed=True))
    # the circle round the skylight lights the benches and the fountain
    for b in BENCHES:
        a = math.atan2(b["z"], b["x"]); R = 4.4
        out.append(dict(pos=[R*math.cos(a + 0.35), TRACK_Y - 0.12, R*math.sin(a + 0.35)], aim=[b["x"], 0.4, b["z"]], cone=40, kind="bench"))
    for k in range(4):
        a = math.pi/4 + k*math.pi/2; R = 4.4
        out.append(dict(pos=[R*math.cos(a), TRACK_Y - 0.12, R*math.sin(a)], aim=[0.0, 1.4, 0.0], cone=30, kind="fountain"))
    return out

TRACK_LOOP = dict(x0=-13.6, x1=13.6, z0=-8.6, z1=8.6, r=3.0, y=TRACK_Y)   # rounded rectangle
TRACK_RING = dict(r=4.4, y=TRACK_Y)                                     # circle round the skylight

def th_sconces():
    out = []
    for side in (-1, 1):
        for x in (27.0, 30.6, 34.2, 37.8):
            out.append(dict(x=x, z=side * (TH["z1"] - 0.08), y=theater_floor(x) + 2.4, nz=-side))
    return out

def th_step_lights():
    out = []
    for r in range(ROWS):
        x = ROW_X0 + r * ROW_D
        for z in (-(TH["z1"] - SIDE_AISLE/2), TH["z1"] - SIDE_AISLE/2, -CENTER_AISLE/2 - 0.1, CENTER_AISLE/2 + 0.1):
            out.append(dict(x=round(x, 3), z=round(z, 3), y=row_floor(r) + ROW_RISE * 0.55))
    return out

# ---------------------------------------------------------------- spawn, the map
SPAWN = dict(x=0.0, z=9.4, yaw=0.0)          # just inside the glass doors, looking north at the fountain

def place_names():
    return [
        dict(name="Entrance", x=0.0, z=9.4), dict(name="Fountain", x=0.0, z=3.0, look=[0, 0]),
        dict(name="Films", x=0.0, z=-7.2), dict(name="Theater", x=31.0, z=0.0),
        dict(name="Collectors", x=-20.0, z=-6.2), dict(name="Visitor wall", x=-20.0, z=6.0),
        dict(name="Jukebox", x=15.2, z=4.75, look=[17.2, 5.0]),
    ]

def as_json():
    return dict(
        version=1, hall=HALL, wallT=WALL_T, eye=EYE, artY=ART_Y,
        entrance=ENTRANCE, theaterGap=THEATER_GAP, collDoor=COLL_DOOR, visitDoor=VISIT_DOOR, skylight=SKYLIGHT,
        nook=NOOK, jukebox=JUKEBOX, coverPrint=COVER_PRINT,
        photoSlots=PHOTO_SLOTS, filmSlots=FILM_SLOTS, nameSign=NAME_SIGN,
        bench=BENCH, benches=BENCHES, fountain=FOUNTAIN,
        foyer=FOYER, theater=dict(TH, door=TH_DOOR, crossAisle=CROSS_AISLE, rowD=ROW_D, rowRise=ROW_RISE, rows=ROWS,
                                  rowX0=ROW_X0, frontY=FRONT_Y, centerAisle=CENTER_AISLE, sideAisle=SIDE_AISLE,
                                  seatW=SEAT_W, seatEye=SEAT_EYE, screen=SCREEN),
        seats=seats(), collectors=COLL, collWall=COLL_WALL, visit=VISIT,
        walk=walk_rects(), blockers=blockers(), spots=track_spots(), sconces=th_sconces(), stepLights=th_step_lights(),
        trackLoop=TRACK_LOOP, trackRing=TRACK_RING, spawn=SPAWN, places=place_names(),
    )

if __name__ == "__main__":
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as f: json.dump(as_json(), f, indent=1)
    print("wrote", os.path.normpath(OUT))
