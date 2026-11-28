"""
Harbour Park: procedural football stadium in parkland, for the ticketing app.

Run inside Blender (Scripting tab, or via the MCP add-on). Builds the "Football"
scene and writes:
  web/public/models/football.glb          structure only (no seats, no trees)
  web/public/models/football-layout.json  every seat + skybox chair, three.js coords
  web/public/models/football-trees.json   park tree positions, three.js coords
  blender/football.blend

Reference: enclosed rounded-rectangle bowl, continuous lower tier, glass VIP
skyboxes under the lip of a steep upper tier, red seats, blue tier fascias,
white aisle stairs, white roof ring open over the pitch, white cladding, set in
green parkland with tree clusters and curving paths.
Coordinates: Blender metres, Z up, pitch long axis on X.
"""
import bpy, bmesh, math, json, os
import numpy as np
from mathutils import Vector

ROOT = os.environ.get("TICKETING_ROOT", r"C:\Users\pawan\TICKETING")
OUT_DIR = os.path.join(ROOT, "web", "public", "models")
OUT_GLB = os.path.join(OUT_DIR, "football.glb")
OUT_JSON = os.path.join(OUT_DIR, "football-layout.json")
OUT_TREES = os.path.join(OUT_DIR, "football-trees.json")
OUT_BLEND = os.path.join(ROOT, "blender", "football.blend")
VENUE = "Harbour Park"

# ---------------------------------------------------------------- plan shape
A0, B0 = 62.0, 44.0       # half-axes of the bowl's front edge (pitch 105 x 68 plus run-off)
EXP = 2 / 4.2             # superellipse exponent: rounded rectangle
SEGMENTS = 480
SECTORS = 24
SEAT_PITCH = 0.5
AISLE = 1.3

TIERS = [
    # parapet: wall height behind the last row (the lower one stays under the skybox floor so it doesn't block the boxes' view)
    dict(code="1", name="Lower Tier", d0=0.0, base=0.0, front=1.3, rows=24, tread=0.80, riser=0.36, back_bottom=0.0, parapet=0.45),
    dict(code="2", name="Upper Tier", d0=22.5, base=15.0, front=1.2, rows=26, tread=0.85, riser=0.56, back_bottom=15.0, parapet=1.1),
]
SKYBOX = dict(front=20.2, back=25.6, floor=10.2, ceil=13.7, per_side=10, rows=2, per_row=4)
ROOF = dict(d_in=31.0, d_out=48.0, h_in=37.0, h_out=34.0, thick=0.5)
FACADE_D = 45.6

STANDS = ["East Stand", "North-East Corner", "North Stand", "North-West Corner",
          "West Stand", "South-West Corner", "South Stand", "South-East Corner"]


def shape(d, t):
    c, s = math.cos(t), math.sin(t)
    return (A0 + d) * math.copysign(abs(c) ** EXP, c), (B0 + d) * math.copysign(abs(s) ** EXP, s)


def stand_of(x, y, d):
    phi = math.degrees(math.atan2(y / (B0 + d), x / (A0 + d))) % 360
    return STANDS[int(((phi + 22.5) % 360) // 45)]


def category(tier_code, stand):
    side = stand in ("North Stand", "South Stand")
    corner = "Corner" in stand
    if tier_code == "1":
        return "Premium" if side else "Gold" if corner else "Silver"
    return "Gold" if side else "Silver" if corner else "Bronze"


# ---------------------------------------------------------------- scene + helpers
scn = bpy.data.scenes.get("Football") or bpy.data.scenes.new("Football")
if bpy.context.window:
    bpy.context.window.scene = scn
scn.unit_settings.system = "METRIC"


def get_col(name):
    col = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if col.name not in scn.collection.children:
        scn.collection.children.link(col)
    for ob in list(col.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    return col


COL = get_col("COL_Football_Stadium")
PARK = get_col("COL_Park_Instances")
PREVIEW = get_col("COL_Preview")
for blocks in (bpy.data.meshes, bpy.data.cameras, bpy.data.lights, bpy.data.node_groups):
    for b in list(blocks):
        if b.users == 0:
            blocks.remove(b)


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def mat(name, hexcol, rough=0.8, metal=0.0, emit=None, emit_str=0.0, alpha=1.0, transmission=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    p = m.node_tree.nodes.get("Principled BSDF")
    c = srgb(hexcol)
    p.inputs["Base Color"].default_value = (*c, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    p.inputs["Emission Color"].default_value = (*(srgb(emit) if emit else (0, 0, 0)), 1)
    p.inputs["Emission Strength"].default_value = emit_str
    p.inputs["Alpha"].default_value = alpha
    p.inputs["Transmission Weight"].default_value = transmission
    if alpha < 1:
        m.surface_render_method = "BLENDED"
    m.use_backface_culling = False
    m.diffuse_color = (*c, alpha)
    return m


M = dict(
    park=mat("MAT_Park_Grass", "#8fbf3e", 0.95),
    path=mat("MAT_Path", "#a7adb0", 0.9),
    plaza=mat("MAT_Plaza", "#c9c6bd", 0.85),
    runoff=mat("MAT_Turf_Runoff", "#3f8a2e", 0.95),
    turf_a=mat("MAT_Turf_Light", "#4d9a34", 0.92),
    turf_b=mat("MAT_Turf_Dark", "#3f852b", 0.92),
    line=mat("MAT_Pitch_Line", "#f3f3ee", 0.6),
    concrete=mat("MAT_Concrete", "#9da1a6", 0.85),
    concrete_dark=mat("MAT_Concrete_Dark", "#6f747b", 0.9),
    aisle=mat("MAT_Aisle_Steps", "#e9e7e1", 0.75),
    fascia=mat("MAT_Fascia_Blue", "#1f43b8", 0.45),
    boards=mat("MAT_LED_Boards", "#0b1020", 0.4, 0, "#2e6bff", 1.2),
    cladding=mat("MAT_Cladding_White", "#f1efe9", 0.35),
    roof=mat("MAT_Roof_Membrane", "#f4f3ef", 0.5, 0, None, 0, alpha=0.82, transmission=0.35),
    steel=mat("MAT_Steel", "#c9cdd2", 0.35, 0.9),
    glass=mat("MAT_Skybox_Glass", "#93a7b5", 0.03, 0, None, 0, alpha=0.28, transmission=0.9),
    wood=mat("MAT_Skybox_Wood", "#7a4b2a", 0.55),
    wall=mat("MAT_Skybox_Wall", "#d9c7a8", 0.8),
    leather=mat("MAT_Leather_Black", "#141414", 0.42),
    lamp=mat("MAT_Lamp", "#fff7e6", 0.3, 0, "#fff3d6", 10.0),
    screen=mat("MAT_Big_Screen", "#05070d", 0.3, 0, "#1d4ed8", 2.0),
    net=mat("MAT_Goal_Net", "#f2f2f2", 0.8, 0, None, 0, alpha=0.35),
)


def mesh_obj(name, verts, faces, mats, mat_idx=None, col=None, recalc=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    for m in mats:
        me.materials.append(m)
    if mat_idx is not None:
        me.polygons.foreach_set("material_index", mat_idx)
    ob = bpy.data.objects.new(name, me)
    (col or COL).objects.link(ob)
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    return ob


def revolve(name, profile, material, closed=True, t0=0.0, t1=2 * math.pi, segs=SEGMENTS):
    full = abs((t1 - t0) - 2 * math.pi) < 1e-6
    P = len(profile)
    n_ring = segs if full else segs + 1
    verts, faces = [], []
    for s in range(n_ring):
        t = t0 + (t1 - t0) * s / segs
        for d, h in profile:
            x, y = shape(d, t)
            verts.append((x, y, h))
    for s in range(segs if full else segs):
        s2 = (s + 1) % n_ring
        for i in range(P if closed else P - 1):
            i2 = (i + 1) % P
            faces.append((s * P + i, s2 * P + i, s2 * P + i2, s * P + i2))
    return mesh_obj(name, verts, faces, [material], recalc=closed)


class Batch:
    """Accumulates many small parts into one mesh (one object per material group)."""

    def __init__(self):
        self.v, self.f, self.mi = [], [], []

    def box(self, center, size, rot_z=0.0, mi=0):
        cx, cy, cz = center
        sx, sy, sz = (v / 2 for v in size)
        c, s = math.cos(rot_z), math.sin(rot_z)
        b = len(self.v)
        for z in (-sz, sz):
            for y in (-sy, sy):
                for x in (-sx, sx):
                    self.v.append((cx + x * c - y * s, cy + x * s + y * c, cz + z))
        for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            self.f.append(tuple(b + i for i in f))
            self.mi.append(mi)

    def quad(self, pts, mi=0):
        b = len(self.v)
        self.v += pts
        self.f.append(tuple(range(b, b + len(pts))))
        self.mi.append(mi)

    def cyl(self, x, y, z0, z1, r, mi=0, n=10):
        b = len(self.v)
        for z in (z0, z1):
            for i in range(n):
                a = 2 * math.pi * i / n
                self.v.append((x + r * math.cos(a), y + r * math.sin(a), z))
        for i in range(n):
            self.f.append((b + i, b + (i + 1) % n, b + n + (i + 1) % n, b + n + i))
            self.mi.append(mi)
        self.f.append(tuple(range(b + n, b + 2 * n)))
        self.mi.append(mi)

    def build(self, name, mats, col=None, recalc=False):
        return mesh_obj(name, self.v, self.f, mats, self.mi, col, recalc)


# ---------------------------------------------------------------- ground, park paths
rng = np.random.default_rng(11)
G = 1100.0
mesh_obj("Park_Ground", [(-G, -G, -0.1), (G, -G, -0.1), (G, G, -0.1), (-G, G, -0.1)], [(0, 1, 2, 3)], [M["park"]], recalc=False)
revolve("Plaza", [(FACADE_D, -0.04), (78.0, -0.04)], M["plaza"], closed=False)

paths = []  # polylines in XY, used to keep trees off them
pb = Batch()
for k in range(11):
    a = 2 * math.pi * (k + rng.uniform(-0.25, 0.25)) / 11
    x, y = shape(78.0, a)
    heading = a + rng.uniform(-0.6, 0.6)
    pts = [(x, y)]
    for _ in range(140):
        heading += rng.normal(0, 0.07)
        # gently curl back toward a lazy orbit so paths wander like park walks
        r = math.hypot(x, y)
        if r > 650:
            heading += 0.08 * math.copysign(1, math.sin(math.atan2(y, x) - heading))
        x += 6 * math.cos(heading)
        y += 6 * math.sin(heading)
        if abs(x) > G - 20 or abs(y) > G - 20:
            break
        if math.hypot(x / (A0 + 70), y / (B0 + 70)) < 1.0:
            break
        pts.append((x, y))
    paths.append(pts)
    w = 2.2 if k % 3 else 3.6
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        dx, dy = x1 - x0, y1 - y0
        ln = math.hypot(dx, dy) or 1
        nx, ny = -dy / ln * w, dx / ln * w
        pb.quad([(x0 - nx, y0 - ny, -0.03), (x1 - nx, y1 - ny, -0.03), (x1 + nx, y1 + ny, -0.03), (x0 + nx, y0 + ny, -0.03)])
pb.build("Park_Paths", [M["path"]])

# ---------------------------------------------------------------- pitch
mesh_obj("Turf_Runoff", [(*shape(-0.2, 2 * math.pi * i / 240), 0.0) for i in range(240)], [tuple(range(240))], [M["runoff"]], recalc=False)
tb = Batch()
n_str = 20
for i in range(n_str):
    x0 = -52.5 + 105 * i / n_str
    x1 = -52.5 + 105 * (i + 1) / n_str
    tb.quad([(x0, -34, 0.01), (x1, -34, 0.01), (x1, 34, 0.01), (x0, 34, 0.01)], i % 2)
tb.build("Pitch_Stripes", [M["turf_a"], M["turf_b"]])

lb = Batch()
LW = 0.06


def seg(x0, y0, x1, y1):
    dx, dy = x1 - x0, y1 - y0
    ln = math.hypot(dx, dy)
    nx, ny = -dy / ln * LW, dx / ln * LW
    lb.quad([(x0 - nx, y0 - ny, 0.02), (x1 - nx, y1 - ny, 0.02), (x1 + nx, y1 + ny, 0.02), (x0 + nx, y0 + ny, 0.02)])


def arc(cx, cy, r, a0, a1, n=48):
    pts = [(cx + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]
    for p, q in zip(pts, pts[1:]):
        seg(*p, *q)


for (a, b), (c, d) in [((-52.5, -34), (52.5, -34)), ((52.5, -34), (52.5, 34)), ((52.5, 34), (-52.5, 34)), ((-52.5, 34), (-52.5, -34)), ((0, -34), (0, 34))]:
    seg(a, b, c, d)
arc(0, 0, 9.15, 0, 2 * math.pi, 64)
for sx in (-1, 1):
    gx = 52.5 * sx
    for depth, half in ((16.5, 20.16), (5.5, 9.16)):
        seg(gx, -half, gx - sx * depth, -half)
        seg(gx - sx * depth, -half, gx - sx * depth, half)
        seg(gx - sx * depth, half, gx, half)
    spot = gx - sx * 11
    arc(spot, 0, 0.15, 0, 2 * math.pi, 12)
    a_lim = math.acos(5.5 / 9.15)
    arc(spot, 0, 9.15, (math.pi if sx > 0 else 0) - a_lim, (math.pi if sx > 0 else 0) + a_lim, 24)
    for sy in (-1, 1):
        a0 = math.atan2(-sy, -sx)
        arc(gx, 34 * sy, 1.0, a0 - math.pi / 4, a0 + math.pi / 4, 8)
arc(0, 0, 0.15, 0, 2 * math.pi, 12)
lb.build("Pitch_Lines", [M["line"]])

# goals
gb = Batch()
for sx in (-1, 1):
    gx = 52.5 * sx
    for y in (-3.66, 3.66):
        gb.cyl(gx, y, 0, 2.44, 0.06, 0)
    gb.box((gx, 0, 2.44), (0.12, 7.44, 0.12), 0, 0)
    gb.quad([(gx, -3.66, 2.44), (gx + 2 * sx, -3.66, 1.6), (gx + 2 * sx, 3.66, 1.6), (gx, 3.66, 2.44)], 1)
    gb.quad([(gx + 2 * sx, -3.66, 1.6), (gx + 2 * sx, -3.66, 0), (gx + 2 * sx, 3.66, 0), (gx + 2 * sx, 3.66, 1.6)], 1)
    for y in (-3.66, 3.66):
        gb.quad([(gx, y, 0), (gx + 2 * sx, y, 0), (gx + 2 * sx, y, 1.6), (gx, y, 2.44)], 1)
gb.build("Goals", [M["line"], M["net"]])

revolve("LED_Boards", [(-3.0, 0.0), (-3.0, 0.9), (-2.8, 0.9), (-2.8, 0.0)], M["boards"])


# ---------------------------------------------------------------- tiers
def tier_profile(T):
    d0, base, front, rows, tread, riser = T["d0"], T["base"], T["front"], T["rows"], T["tread"], T["riser"]
    h = lambda i: base + front + i * riser
    prof = [(d0, base), (d0, h(0))]
    for i in range(rows):
        prof.append((d0 + (i + 1) * tread, h(i)))
        if i < rows - 1:
            prof.append((d0 + (i + 1) * tread, h(i + 1)))
    d_end = d0 + rows * tread
    top = h(rows - 1)
    prof += [(d_end, top + T["parapet"]), (d_end + 0.3, top + T["parapet"]), (d_end + 0.3, T["back_bottom"])]
    return prof, d_end, top


tier_info = []
for T in TIERS:
    prof, d_end, top = tier_profile(T)
    revolve(f"Tier_{T['code']}", prof, M["concrete"])
    tier_info.append((d_end, top))

U = TIERS[1]
revolve("Fascia_Upper", [(U["d0"] - 0.05, U["base"] - 0.9), (U["d0"] - 0.05, U["base"] + U["front"]),
                         (U["d0"] - 0.3, U["base"] + U["front"]), (U["d0"] - 0.3, U["base"] - 0.9)], M["fascia"])
L_end, L_top = tier_info[0]
revolve("Lower_Back_Fascia", [(L_end + 0.3, L_top + 1.1), (L_end + 0.3, L_top + 1.35), (L_end - 0.2, L_top + 1.35), (L_end - 0.2, L_top + 1.1)], M["fascia"])
# skybox level slab and ceiling run all the way round (it is a concourse behind the ends)
S = SKYBOX
revolve("Skybox_Floor", [(S["front"] - 0.6, S["floor"]), (S["back"], S["floor"]), (S["back"], S["floor"] - 0.5), (S["front"] - 0.6, S["floor"] - 0.5)], M["concrete_dark"])
revolve("Skybox_Ceiling", [(S["front"] - 0.4, S["ceil"]), (S["back"], S["ceil"]), (S["back"], U["base"] - 0.9), (S["front"] - 0.4, U["base"] - 0.9)], M["concrete_dark"])
revolve("Skybox_Back_Wall", [(S["back"], S["floor"]), (S["back"], S["ceil"]), (S["back"] + 0.3, S["ceil"]), (S["back"] + 0.3, S["floor"])], M["wall"])

U_end, U_top = tier_info[1]
revolve("Facade_Cladding", [(FACADE_D, 0.0), (FACADE_D + 1.6, 12.0), (FACADE_D + 1.4, 26.0), (FACADE_D + 0.4, U_top + 2.5),
                            (FACADE_D - 0.6, U_top + 2.5), (FACADE_D - 0.6, 0.0)], M["cladding"])
cb = Batch()
for i in range(144):  # vertical cladding ribs
    t = 2 * math.pi * i / 144
    for (d0, z0), (d1, z1) in zip([(FACADE_D + 0.05, 0.0), (FACADE_D + 1.65, 12.0), (FACADE_D + 1.45, 26.0)],
                                  [(FACADE_D + 1.65, 12.0), (FACADE_D + 1.45, 26.0), (FACADE_D + 0.45, U_top + 2.5)]):
        x0, y0 = shape(d0 + 0.12, t)
        x1, y1 = shape(d1 + 0.12, t)
        tx, ty = shape(d0 + 0.12, t + 0.002)
        ln = math.hypot(tx - x0, ty - y0) or 1
        ox, oy = (tx - x0) / ln * 0.12, (ty - y0) / ln * 0.12
        cb.quad([(x0 - ox, y0 - oy, z0), (x0 + ox, y0 + oy, z0), (x1 + ox, y1 + oy, z1), (x1 - ox, y1 - oy, z1)])
cb.build("Facade_Ribs", [M["cladding"]])

# roof ring, radial trusses, inner ring beam, roof-edge floodlights
R = ROOF
revolve("Roof", [(R["d_in"], R["h_in"]), (R["d_out"], R["h_out"]), (R["d_out"], R["h_out"] + R["thick"]), (R["d_in"], R["h_in"] + R["thick"])], M["roof"])
revolve("Roof_Ring_Beam", [(R["d_in"] - 0.6, R["h_in"] - 1.2), (R["d_in"] + 0.4, R["h_in"] - 1.2), (R["d_in"] + 0.4, R["h_in"] + 0.6), (R["d_in"] - 0.6, R["h_in"] + 0.6)], M["steel"])
revolve("Roof_Lamps", [(R["d_in"] + 0.6, R["h_in"] - 1.25), (R["d_in"] + 1.4, R["h_in"] - 1.25), (R["d_in"] + 1.4, R["h_in"] - 1.0), (R["d_in"] + 0.6, R["h_in"] - 1.0)], M["lamp"])
rb = Batch()
for i in range(96):
    t = 2 * math.pi * (i + 0.5) / 96
    pts = [shape(d, t) for d in (R["d_in"], R["d_out"])]
    tx, ty = shape(R["d_in"], t + 0.003)
    ln = math.hypot(tx - pts[0][0], ty - pts[0][1]) or 1
    ox, oy = (tx - pts[0][0]) / ln * 0.25, (ty - pts[0][1]) / ln * 0.25
    (x0, y0), (x1, y1) = pts
    for dz in (-1.2, -0.05):
        rb.quad([(x0 - ox, y0 - oy, R["h_in"] + dz), (x1 - ox, y1 - oy, R["h_out"] + dz),
                 (x1 + ox, y1 + oy, R["h_out"] + dz), (x0 + ox, y0 + oy, R["h_in"] + dz)])
    rb.quad([(x0, y0, R["h_in"] - 1.2), (x1, y1, R["h_out"] - 1.2), (x1, y1, R["h_out"]), (x0, y0, R["h_in"])])
rb.build("Roof_Trusses", [M["steel"]])

# big screens hung under the roof at both ends
sb = Batch()
for sx in (-1, 1):
    x, _ = shape(R["d_in"] + 3, 0 if sx > 0 else math.pi)
    sb.box((x, 0, R["h_in"] - 6), (0.8, 24, 9), 0, 0)
    sb.box((x - 0.42 * sx, 0, R["h_in"] - 6), (0.05, 23, 8.2), 0, 1)
sb.build("Big_Screens", [M["steel"], M["screen"]])


# ---------------------------------------------------------------- seat layout (arc-length placement)
def row_label(i):
    s, i = "", i + 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


TT = np.linspace(0, 2 * math.pi, 16385)


_ARC = {}


def arc_table(d):
    key = round(d, 4)
    if key in _ARC:
        return _ARC[key]
    xs = np.array([shape(d, t)[0] for t in TT])
    ys = np.array([shape(d, t)[1] for t in TT])
    cum = np.concatenate([[0], np.cumsum(np.hypot(np.diff(xs), np.diff(ys)))])
    _ARC[key] = (xs, ys, cum)
    return _ARC[key]


def facing(d, t):
    """Inward normal of the plan curve at t, as three.js yaw (seat faces +Z)."""
    x0, y0 = shape(d, t - 1e-4)
    x1, y1 = shape(d, t + 1e-4)
    tx, ty = x1 - x0, y1 - y0
    ln = math.hypot(tx, ty)
    fx, fy = -ty / ln, tx / ln          # inward, Blender XY (curve runs counter-clockwise)
    return math.atan2(fx, -fy)          # three.js: x = x, z = -y


# sector boundaries: equal arc length at the middle of the lower tier, offset so a block is centred on each axis
_, _, cum_ref = arc_table(10.0)
total_ref = cum_ref[-1]
starts = (np.arange(SECTORS) - 0.5) * total_ref / SECTORS
BOUNDS_T = [float(np.interp(s % total_ref, cum_ref, TT)) - (2 * math.pi if s < 0 else 0) for s in starts]  # monotonic
BOUNDS_T.append(BOUNDS_T[0] + 2 * math.pi)

sections = []
total = 0
seat_px = []  # for the Cycles render scene: (x, y, z, rotZ, hex colour)
for T in TIERS:
    h0 = T["base"] + T["front"]
    for k in range(SECTORS):
        t_lo, t_hi = BOUNDS_T[k], BOUNDS_T[k + 1]
        t_mid = (t_lo + t_hi) / 2
        mx, my = shape(10.0, t_mid)
        stand = stand_of(mx, my, 10.0)
        cat = category(T["code"], stand)
        block = f"{T['code']}{k + 1:02d}"
        sec = dict(id=block, block=block, tier=T["name"], stand=stand, category=cat, rows=[], pos=[], yaw=[])
        for i in range(T["rows"]):
            d = T["d0"] + i * T["tread"] + 0.45 * T["tread"]
            hz = h0 + i * T["riser"]
            xs, ys, cum = arc_table(d)
            tt = TT
            lo, hi = t_lo % (2 * math.pi), t_hi % (2 * math.pi)
            s0 = float(np.interp(lo, tt, cum))
            s1 = float(np.interp(hi, tt, cum))
            if s1 <= s0:
                s1 += cum[-1]
            usable = (s1 - s0) - AISLE
            n = int(usable // SEAT_PITCH) + 1
            start = s0 + AISLE / 2 + (usable - (n - 1) * SEAT_PITCH) / 2
            for j in range(n):
                s_ = (start + j * SEAT_PITCH) % cum[-1]
                t = float(np.interp(s_, cum, tt))
                x, y = shape(d, t)
                yaw = facing(d, t)
                sec["pos"] += [round(x * 100), round(hz * 100), round(-y * 100)]
                sec["yaw"].append(round(yaw * 1000))
            sec["rows"].append([row_label(i), n])
        p = np.array(sec["pos"]).reshape(-1, 3) / 100
        sec["count"] = len(sec["yaw"])
        sec["center"] = [round(float(v), 2) for v in p.mean(axis=0)]
        total += sec["count"]
        sections.append(sec)

    # aisle stairs between blocks
    prof, d_end, _ = tier_profile(T)
    steps = prof[1:-3]
    d_mid = (T["d0"] + d_end) / 2
    ab = Batch()
    for k in range(SECTORS):
        tb_ = BOUNDS_T[k]
        x0, y0 = shape(d_mid, tb_)
        x1, y1 = shape(d_mid, tb_ + 0.01)
        dt = (AISLE * 0.85) / (math.hypot(x1 - x0, y1 - y0) / 0.01)
        P = len(steps)
        base = len(ab.v)
        for s_ in range(3):
            t = tb_ - dt / 2 + dt * s_ / 2
            for d, h in steps:
                x, y = shape(d, t)
                ab.v.append((x, y, h + 0.03))
        for s_ in range(2):
            for i in range(P - 1):
                ab.f.append((base + s_ * P + i, base + (s_ + 1) * P + i, base + (s_ + 1) * P + i + 1, base + s_ * P + i + 1))
                ab.mi.append(0)
    ab.build(f"Aisles_{T['code']}", [M["aisle"]])

# ---------------------------------------------------------------- VIP skyboxes (north and south sides)
glass_b, frame_b, int_b, chair_b = Batch(), Batch(), Batch(), Batch()
sky_sections = []
for side, (ta, tb2), stand in (("N", (math.radians(62), math.radians(118)), "North Stand"),
                               ("S", (math.radians(242), math.radians(298)), "South Stand")):
    xs, ys, cum = arc_table(S["front"])
    s0, s1 = float(np.interp(ta, TT, cum)), float(np.interp(tb2, TT, cum))
    width = (s1 - s0) / S["per_side"]
    for b in range(S["per_side"]):
        idx = len(sky_sections) + 1
        box_id = f"SB{idx:02d}"
        ts = [float(np.interp(s0 + width * (b + f), cum, TT)) for f in (0.0, 0.5, 1.0)]
        corners = {f: [shape(d, ts[f]) for d in (S["front"], S["back"])] for f in (0, 2)}
        (fx0, fy0), (bx0, by0) = corners[0]
        (fx1, fy1), (bx1, by1) = corners[2]
        z0, z1 = S["floor"], S["ceil"]
        glass_b.quad([(fx0, fy0, z0), (fx1, fy1, z0), (fx1, fy1, z1), (fx0, fy0, z1)])
        # mullions + partition wall + floor/ceiling interior
        frame_b.box(((fx0 + fx1) / 2, (fy0 + fy1) / 2, z0 + 1.05), (math.hypot(fx1 - fx0, fy1 - fy0), 0.08, 0.06),
                    math.atan2(fy1 - fy0, fx1 - fx0))
        for (fx, fy) in ((fx0, fy0), (fx1, fy1)):
            frame_b.box((fx, fy, (z0 + z1) / 2), (0.12, 0.12, z1 - z0), 0)
        int_b.quad([(fx0, fy0, z0), (bx0, by0, z0), (bx0, by0, z1), (fx0, fy0, z1)], 1)
        int_b.quad([(fx0, fy0, z0 + 0.02), (fx1, fy1, z0 + 0.02), (bx1, by1, z0 + 0.02), (bx0, by0, z0 + 0.02)], 0)
        # 2 rows x 4 leather seats, back row on a step
        sec = dict(id=box_id, block=f"Skybox {idx}", tier="VIP Level", stand=stand, category="VIP", kind="skybox",
                   rows=[], pos=[], yaw=[])
        for r in range(S["rows"]):
            d = S["front"] + 1.2 + r * 1.5
            hz = S["floor"] + r * 0.35
            if r:
                riser = [shape(d - 0.6, ts[0]), shape(d - 0.6, ts[2]), shape(S["back"], ts[2]), shape(S["back"], ts[0])]
                int_b.quad([(x, y, hz + 0.02) for x, y in riser], 0)
            n = S["per_row"]
            for j in range(n):
                t = ts[0] + (ts[2] - ts[0]) * (j + 0.5) / n
                x, y = shape(d, t)
                yaw = facing(d, t)
                fwd = (math.sin(yaw), -math.cos(yaw))
                ang = math.atan2(fwd[1], fwd[0]) - math.pi / 2
                chair_b.box((x, y, hz + 0.25), (0.62, 0.6, 0.5), ang)
                chair_b.box((x - fwd[0] * 0.28, y - fwd[1] * 0.28, hz + 0.65), (0.62, 0.16, 0.85), ang)
                for side_off in (-0.33, 0.33):
                    ox, oy = math.cos(ang) * side_off, math.sin(ang) * side_off
                    chair_b.box((x + ox, y + oy, hz + 0.45), (0.1, 0.6, 0.55), ang)
                sec["pos"] += [round(x * 100), round(hz * 100), round(-y * 100)]
                sec["yaw"].append(round(yaw * 1000))
            sec["rows"].append([str(r + 1), n])
        p = np.array(sec["pos"]).reshape(-1, 3) / 100
        sec["count"] = len(sec["yaw"])
        sec["center"] = [round(float(v), 2) for v in p.mean(axis=0)]
        mx_, my_ = shape(S["front"], ts[1])
        sec["glass"] = [round(mx_, 2), round((z0 + z1) / 2, 2), round(-my_, 2)]
        total += sec["count"]
        sky_sections.append(sec)
glass_b.build("Skybox_Glass", [M["glass"]])
frame_b.build("Skybox_Frames", [M["steel"]])
int_b.build("Skybox_Interiors", [M["wood"], M["wall"]])
chairs = chair_b.build("Skybox_Chairs", [M["leather"]])
cbev = chairs.modifiers.new("Upholstery", "BEVEL")  # soft upholstered edges instead of hard boxes
cbev.width = 0.045
cbev.segments = 1  # web export: a chamfer keeps the GLB small; render_football_views.py raises this
chairs.modifiers.new("WN", "WEIGHTED_NORMAL")
sections += sky_sections

# ---------------------------------------------------------------- park trees (positions only; instanced at runtime)


def near_path(x, y, margin):
    for pts in paths:
        arr = np.array(pts)
        if np.min(np.hypot(arr[:, 0] - x, arr[:, 1] - y)) < margin:
            return True
    return False


trees = []
centers = 0
while centers < 120:
    r = rng.uniform(95, 760)
    a = rng.uniform(0, 2 * math.pi)
    cx, cy = r * math.cos(a) * 1.15, r * math.sin(a)
    if abs(cx) > G - 40 or abs(cy) > G - 40:
        continue
    centers += 1
    for _ in range(int(rng.uniform(14, 40))):
        x, y = cx + rng.normal(0, 18), cy + rng.normal(0, 18)
        if math.hypot(x / (A0 + 82), y / (B0 + 82)) < 1.0 or near_path(x, y, 7):
            continue
        h = float(rng.uniform(8, 17))
        trees.append([round(x, 1), round(-y, 1), round(h, 1), round(float(rng.uniform(0, 6.28)), 2)])  # three.js x, z

# tree prototype + geometry-nodes scatter for previews and Cycles
tree_col = bpy.data.collections.get("COL_Tree_Proto") or bpy.data.collections.new("COL_Tree_Proto")
for ob in list(tree_col.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
tp = Batch()
tp.cyl(0, 0, 0, 0.42, 0.22, 0, 7)
bm = bmesh.new()
for (ox, oy, oz, rr) in ((0, 0, 0.62, 0.3), (0.16, 0.08, 0.5, 0.22), (-0.14, -0.1, 0.52, 0.22), (0.02, -0.15, 0.78, 0.18)):
    ico = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=rr)
    bmesh.ops.translate(bm, vec=(ox, oy, oz), verts=ico["verts"])
canopy = bpy.data.meshes.new("Tree_Canopy_Proto")
bm.to_mesh(canopy)
bm.free()
for poly in canopy.polygons:
    poly.use_smooth = True
canopy.materials.append(mat("MAT_Tree_Leaves", "#2c5a22", 0.85))
trunk = tp.build("Tree_Trunk_Proto", [mat("MAT_Tree_Trunk", "#4a3626", 0.9)], col=tree_col)
canopy_ob = bpy.data.objects.new("Tree_Canopy_Proto", canopy)
tree_col.objects.link(canopy_ob)

pts_me = bpy.data.meshes.new("Tree_Points")
pts_me.from_pydata([(x, -z, 0) for x, z, h, r in trees], [], [])
sc = pts_me.attributes.new("tree_scale", "FLOAT", "POINT")
sc.data.foreach_set("value", [h for _, _, h, _ in trees])
rz = pts_me.attributes.new("tree_rot", "FLOAT", "POINT")
rz.data.foreach_set("value", [r for _, _, _, r in trees])
pts_ob = bpy.data.objects.new("Park_Trees", pts_me)
PARK.objects.link(pts_ob)
ng = bpy.data.node_groups.new("GN_Tree_Scatter", "GeometryNodeTree")
ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
N_, L_ = ng.nodes, ng.links
gi, go = N_.new("NodeGroupInput"), N_.new("NodeGroupOutput")
ci = N_.new("GeometryNodeCollectionInfo")
ci.inputs["Collection"].default_value = tree_col
ci.inputs["Separate Children"].default_value = False
ci.transform_space = "ORIGINAL"
s_attr = N_.new("GeometryNodeInputNamedAttribute")
s_attr.data_type = "FLOAT"
s_attr.inputs["Name"].default_value = "tree_scale"
r_attr = N_.new("GeometryNodeInputNamedAttribute")
r_attr.data_type = "FLOAT"
r_attr.inputs["Name"].default_value = "tree_rot"
rot = N_.new("ShaderNodeCombineXYZ")
L_.new(r_attr.outputs["Attribute"], rot.inputs["Z"])
iop = N_.new("GeometryNodeInstanceOnPoints")
L_.new(gi.outputs["Geometry"], iop.inputs["Points"])
L_.new(ci.outputs["Instances"], iop.inputs["Instance"])
L_.new(rot.outputs["Vector"], iop.inputs["Rotation"])
L_.new(s_attr.outputs["Attribute"], iop.inputs["Scale"])
L_.new(iop.outputs["Instances"], go.inputs["Geometry"])
pts_ob.modifiers.new("Scatter", "NODES").node_group = ng

# ---------------------------------------------------------------- golden-hour preview light
sun_d = bpy.data.lights.new("LGT_Key_Sun", "SUN")
sun_d.energy = 4.5
sun_d.angle = math.radians(0.6)
sun_d.color = (1.0, 0.86, 0.68)
sun = bpy.data.objects.new("LGT_Key_Sun", sun_d)
SUN_ELEV, SUN_AZ = math.radians(28), math.radians(205)  # late-afternoon sun from the south-west: roof shadow covers about half the pitch
sun.rotation_euler = (math.pi / 2 - SUN_ELEV, 0, SUN_AZ + math.pi / 2)
PREVIEW.objects.link(sun)
if scn.world is None or scn.world.name != "WRLD_GoldenHour":
    scn.world = bpy.data.worlds.get("WRLD_GoldenHour") or bpy.data.worlds.new("WRLD_GoldenHour")
w = scn.world
try:
    w.use_nodes = True
except Exception:
    pass
wn, wl = w.node_tree.nodes, w.node_tree.links
for n in list(wn):
    if n.bl_idname not in ("ShaderNodeOutputWorld",):
        wn.remove(n)
bg = wn.new("ShaderNodeBackground")
sky = wn.new("ShaderNodeTexSky")
for st in ("MULTIPLE_SCATTERING", "NISHITA"):
    try:
        sky.sky_type = st
        break
    except TypeError:
        continue
sky.sun_elevation = SUN_ELEV
sky.sun_rotation = SUN_AZ
wl.new(sky.outputs["Color"], bg.inputs["Color"])
bg.inputs["Strength"].default_value = 0.35
wl.new(bg.outputs["Background"], wn.get("World Output").inputs["Surface"])

cam_d = bpy.data.cameras.new("CAM_Aerial")
cam_d.lens = 30
cam = bpy.data.objects.new("CAM_Aerial", cam_d)
cam.location = (0, -1, 520)
cam.rotation_euler = (0, 0, 0)
PREVIEW.objects.link(cam)
scn.camera = cam
scn.render.engine = "BLENDER_EEVEE"
scn.render.resolution_x, scn.render.resolution_y = 1600, 900
scn.view_settings.view_transform = "AgX"

# ---------------------------------------------------------------- export
bpy.context.view_layer.update() if bpy.context.window else None
_to_sun = sun.matrix_world.to_3x3() @ Vector((0, 0, 1))  # unit vector pointing at the sun
SUN_DIR = [round(_to_sun.x, 4), round(_to_sun.z, 4), round(-_to_sun.y, 4)]  # three.js coords
layout = dict(
    venue=VENUE,
    units="metres; pos in centimetres, yaw in milliradians; three.js Y-up coords",
    field=dict(kind="football", pitch=[105, 68], a=A0, b=B0),
    sun=dict(elevation=round(math.degrees(SUN_ELEV), 1), azimuth=round(math.degrees(SUN_AZ), 1), dir=SUN_DIR),
    stands=STANDS,
    totalSeats=total,
    sections=sections,
)
os.makedirs(OUT_DIR, exist_ok=True)
with open(OUT_JSON, "w") as f:
    json.dump(layout, f, separators=(",", ":"))
with open(OUT_TREES, "w") as f:
    json.dump(dict(units="x, z, height (m), rotation (rad); three.js coords", trees=trees), f, separators=(",", ":"))

vl = bpy.context.view_layer if bpy.context.window else scn.view_layers[0]
vl.active_layer_collection = vl.layer_collection.children[COL.name]
with bpy.context.temp_override(scene=scn, view_layer=vl):
    bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format="GLB", use_active_collection=True, use_active_scene=True,
                              export_cameras=False, export_lights=False, export_apply=True, export_yup=True)

per_cat = {}
for s_ in sections:
    per_cat[s_["category"]] = per_cat.get(s_["category"], 0) + s_["count"]
result = dict(total_seats=total, sections=len(sections), skyboxes=len(sky_sections), trees=len(trees), per_category=per_cat,
              glb_kb=round(os.path.getsize(OUT_GLB) / 1024), json_kb=round(os.path.getsize(OUT_JSON) / 1024))
