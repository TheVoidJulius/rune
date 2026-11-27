"""
Procedural cricket stadium for the ticketing app.

Run inside Blender (Scripting tab -> Run, or via the MCP add-on).
Builds the venue into the "Stadium" scene, then writes:
  web/public/models/stadium.glb          - venue geometry (no seats)
  web/public/models/stadium-layout.json  - every seat position, in three.js coords

Seats are NOT modelled as meshes: the web app draws them with instancing,
so 35k+ seats stay at 60fps and each one maps to a database row.
"""
import bpy, bmesh, math, json, os
import numpy as np

ROOT = os.environ.get("TICKETING_ROOT", r"C:\Users\pawan\TICKETING")
OUT_DIR = os.path.join(ROOT, "web", "public", "models")
OUT_GLB = os.path.join(OUT_DIR, "stadium.glb")
OUT_JSON = os.path.join(OUT_DIR, "stadium-layout.json")
OUT_BLEND = os.path.join(ROOT, "blender", "stadium.blend")

# ---------------------------------------------------------------- dimensions (metres)
FIELD_A, FIELD_B = 74.0, 66.0   # half-axes of the grass oval edge at the stand wall's base ring (d=0)
BOUNDARY_D = -4.0               # boundary rope offset from that ring
SEGMENTS = 288
SECTORS = 16
SEAT_PITCH = 0.55
AISLE = 1.4
SIGHTSCREEN_SECTORS = {0, 8}    # lower-tier blocks behind the bowler's arm: no seats

TIERS = [
    dict(code="L", name="Lower Tier", d0=6.0, base=0.0, front=1.6, rows=22, tread=0.82, riser=0.40, back_bottom=0.0),
    dict(code="U", name="Upper Tier", d0=21.0, base=11.6, front=1.2, rows=20, tread=0.82, riser=0.56, back_bottom=11.6),
]
ROOF = dict(d_in=28.0, d_out=41.0, h_in=31.5, h_out=29.5, thick=0.6)

STAND_OF_SECTOR = {}
for k in (15, 0, 1): STAND_OF_SECTOR[k] = "Lakeview End"
for k in (2, 3, 4, 5, 6): STAND_OF_SECTOR[k] = "North Stand"
for k in (7, 8, 9): STAND_OF_SECTOR[k] = "Pavilion End"
for k in (10, 11, 12, 13, 14): STAND_OF_SECTOR[k] = "South Stand"


def category(tier_code, k):
    side_on = k in (3, 4, 5, 11, 12, 13)
    corner = k in (2, 6, 10, 14)
    if tier_code == "L":
        return "Premium" if side_on else "Gold" if corner else "Silver"
    return "Gold" if side_on else "Silver" if corner else "Bronze"


# ---------------------------------------------------------------- scene setup
scn = bpy.data.scenes.get("Stadium") or bpy.data.scenes.new("Stadium")
bpy.context.window.scene = scn
scn.unit_settings.system = "METRIC"


def get_col(name):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
    if col.name not in scn.collection.children:
        scn.collection.children.link(col)
    for ob in list(col.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    return col


COL = get_col("StadiumModel")
PREVIEW = get_col("Preview")
for _blocks in (bpy.data.meshes, bpy.data.cameras, bpy.data.lights):
    for _b in list(_blocks):
        if _b.users == 0:
            _blocks.remove(_b)


def mat(name, color, rough=0.8, metal=0.0, emit=None, emit_str=0.0, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1)
        p.inputs["Emission Strength"].default_value = emit_str
    else:
        p.inputs["Emission Strength"].default_value = 0.0
    p.inputs["Alpha"].default_value = alpha
    if alpha < 1:
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            m.blend_method = "BLEND"
    m.use_backface_culling = False
    m.diffuse_color = (*color, alpha)
    return m


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


M = dict(
    grass_a=mat("Grass_Light", srgb("#4f8f3a"), 0.95),
    grass_b=mat("Grass_Dark", srgb("#437d31"), 0.95),
    pitch=mat("Pitch", srgb("#c8b27e"), 0.9),
    white=mat("Paint_White", srgb("#f4f4f0"), 0.6),
    rope=mat("Boundary_Rope", srgb("#f2c230"), 0.5),
    concrete=mat("Concrete", srgb("#b9bcc2"), 0.85),
    concrete_dark=mat("Concrete_Dark", srgb("#7d828b"), 0.9),
    facade=mat("Facade", srgb("#2d3446"), 0.5, 0.3),
    fascia=mat("LED_Fascia", srgb("#0b1020"), 0.4, 0, srgb("#3b82f6"), 2.0),
    boards=mat("LED_Boards", srgb("#0b1020"), 0.4, 0, srgb("#8b5cf6"), 2.5),
    roof=mat("Roof_Membrane", srgb("#c9ced6"), 0.55, 0.2, None, 0, alpha=0.8),
    steel=mat("Steel", srgb("#9aa3ad"), 0.35, 0.9),
    lamp=mat("Floodlight_Lamp", srgb("#fff6dd"), 0.2, 0, srgb("#fff3cf"), 12.0),
    sight=mat("Sightscreen", srgb("#151a24"), 0.7),
    screen=mat("Big_Screen", srgb("#050814"), 0.3, 0, srgb("#1d4ed8"), 3.0),
    ground=mat("Ground_Grass", srgb("#14241a"), 1.0),
    plaza=mat("Plaza", srgb("#3b4049"), 0.95),
    road=mat("Road", srgb("#1b1e24"), 0.9),
    aisle=mat("Aisle_Steps", srgb("#e3e5e9"), 0.8),
    trunk=mat("Tree_Trunk", srgb("#3b2a1e"), 1.0),
    leaves=mat("Tree_Leaves", srgb("#1f3d24"), 1.0),
    street=mat("Street_Lamp", srgb("#ffe2b0"), 0.3, 0, srgb("#ffd59a"), 6.0),
)


def finish(ob, recalc=True):
    COL.objects.link(ob)
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(ob.data)
        bm.free()
    return ob


def mesh_obj(name, verts, faces, mats, mat_idx=None, recalc=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    for m in mats:
        me.materials.append(m)
    if mat_idx is not None:
        me.polygons.foreach_set("material_index", mat_idx)
    return finish(bpy.data.objects.new(name, me), recalc)


def ell(d, t):
    return (FIELD_A + d) * math.cos(t), (FIELD_B + d) * math.sin(t)


def revolve(name, profile, material, segs=SEGMENTS, closed=True):
    P = len(profile)
    verts, faces = [], []
    for s in range(segs):
        t = 2 * math.pi * s / segs
        for d, h in profile:
            x, y = ell(d, t)
            verts.append((x, y, h))
    for s in range(segs):
        s2 = (s + 1) % segs
        for i in range(P if closed else P - 1):
            i2 = (i + 1) % P
            faces.append((s * P + i, s2 * P + i, s2 * P + i2, s * P + i2))
    return mesh_obj(name, verts, faces, [material], recalc=closed)


def box(name, center, size, material, rot_z=0.0, tilt_x=0.0):
    cx, cy, cz = center
    sx, sy, sz = (v / 2 for v in size)
    corners = [(x, y, z) for z in (-sz, sz) for y in (-sy, sy) for x in (-sx, sx)]
    verts = []
    for x, y, z in corners:
        # tilt about local X, then rotate about Z
        y, z = y * math.cos(tilt_x) - z * math.sin(tilt_x), y * math.sin(tilt_x) + z * math.cos(tilt_x)
        x, y = x * math.cos(rot_z) - y * math.sin(rot_z), x * math.sin(rot_z) + y * math.cos(rot_z)
        verts.append((cx + x, cy + y, cz + z))
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return mesh_obj(name, verts, faces, [material])


def cylinder(name, x, y, z0, z1, r, material, n=12):
    verts = []
    for z in (z0, z1):
        for i in range(n):
            a = 2 * math.pi * i / n
            verts.append((x + r * math.cos(a), y + r * math.sin(a), z))
    faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return mesh_obj(name, verts, faces, [material])


# ---------------------------------------------------------------- ground + field
mesh_obj("Ground", [(-1800, -1800, -0.08), (1800, -1800, -0.08), (1800, 1800, -0.08), (-1800, 1800, -0.08)],
         [(0, 1, 2, 3)], [M["ground"]], recalc=False)

# mowing stripes parallel to the pitch, clipped to the oval
GA, GB = FIELD_A + 6.2, FIELD_B + 6.2
stripe_w = 6.0
n_str = int(math.ceil(2 * GB / stripe_w))
verts, faces, idx = [], [], []
for s in range(n_str):
    y0 = -GB + s * stripe_w
    y1 = min(GB, y0 + stripe_w)
    ys = np.linspace(y0, y1, 9)
    right = [(GA * math.sqrt(max(0.0, 1 - (y / GB) ** 2)), y) for y in ys]
    left = [(-x, y) for x, y in reversed(right)]
    base = len(verts)
    for x, y in right + left:
        verts.append((x, y, 0.0))
    faces.append(tuple(range(base, len(verts))))
    idx.append(s % 2)
mesh_obj("Field", verts, faces, [M["grass_a"], M["grass_b"]], idx, recalc=False)

# pitch strip (22 yards x 10 ft) + creases
mesh_obj("Pitch", [(-11, -1.52, 0.02), (11, -1.52, 0.02), (11, 1.52, 0.02), (-11, 1.52, 0.02)],
         [(0, 1, 2, 3)], [M["pitch"]], recalc=False)
cverts, cfaces = [], []


def flat_quad(x0, y0, x1, y1, z=0.03):
    b = len(cverts)
    cverts.extend([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)])
    cfaces.append((b, b + 1, b + 2, b + 3))


for sx in (-1, 1):
    flat_quad(sx * 10.06 - 0.025, -1.32, sx * 10.06 + 0.025, 1.32)   # bowling crease
    flat_quad(sx * 8.84 - 0.025, -1.83, sx * 8.84 + 0.025, 1.83)     # popping crease
    for yy in (-1.32, 1.32):                                         # return creases
        flat_quad(sx * 8.84 - (0 if sx > 0 else 1.22), yy - 0.025, sx * 8.84 + (1.22 if sx > 0 else 0), yy + 0.025)
# 30-yard circle markers (two semicircles joined by straights)
R30 = 27.43
pts = []
for i in range(14):
    a = -math.pi / 2 + math.pi * i / 13
    pts.append((10.06 + R30 * math.cos(a), R30 * math.sin(a)))
    pts.append((-10.06 - R30 * math.cos(a), R30 * math.sin(a)))
for i in range(5):
    x = -10.06 + 20.12 * i / 4
    pts += [(x, R30), (x, -R30)]
for x, y in pts:
    flat_quad(x - 0.35, y - 0.35, x + 0.35, y + 0.35)
mesh_obj("Markings", cverts, cfaces, [M["white"]], recalc=False)

revolve("BoundaryRope", [(BOUNDARY_D - 0.18, 0.04), (BOUNDARY_D + 0.18, 0.04), (BOUNDARY_D + 0.18, 0.22), (BOUNDARY_D - 0.18, 0.22)], M["rope"])
revolve("LED_Boards", [(2.0, 0.0), (2.0, 0.95), (2.3, 0.95), (2.3, 0.0)], M["boards"])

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
    prof += [(d_end, top + 1.1), (d_end + 0.3, top + 1.1), (d_end + 0.3, T["back_bottom"])]
    return prof, d_end, top


tier_info = []
for T in TIERS:
    prof, d_end, top = tier_profile(T)
    revolve(f"Tier_{T['code']}", prof, M["concrete"])
    tier_info.append((d_end, top))

# fascia LED ribbon on the upper tier front
U = TIERS[1]
revolve("Fascia_Upper", [(U["d0"] - 0.05, U["base"]), (U["d0"] - 0.05, U["base"] + U["front"]),
                         (U["d0"] - 0.25, U["base"] + U["front"]), (U["d0"] - 0.25, U["base"])], M["fascia"])
# concourse slab between tiers + outer facade
L_end, L_top = tier_info[0]
U_end, U_top = tier_info[1]
revolve("Concourse", [(L_end + 0.3, L_top - 0.4), (U_end + 0.3, L_top - 0.4), (U_end + 0.3, L_top - 0.9), (L_end + 0.3, L_top - 0.9)], M["concrete_dark"])
revolve("Facade", [(U_end + 0.3, 0.0), (U_end + 0.3, U_top + 1.1), (U_end + 1.2, U_top + 1.1), (U_end + 1.2, 0.0)], M["facade"])

# roof canopy + columns
R = ROOF
revolve("Roof", [(R["d_in"], R["h_in"]), (R["d_out"], R["h_out"]), (R["d_out"], R["h_out"] + R["thick"]), (R["d_in"], R["h_in"] + R["thick"] * 0.4)], M["roof"])
revolve("Roof_Edge", [(R["d_in"] - 0.4, R["h_in"] - 0.3), (R["d_in"], R["h_in"] - 0.3), (R["d_in"], R["h_in"] + 0.5), (R["d_in"] - 0.4, R["h_in"] + 0.5)], M["steel"])
for i in range(32):
    t = 2 * math.pi * (i + 0.5) / 32
    x, y = ell(R["d_out"] - 0.5, t)
    cylinder(f"Roof_Column_{i:02d}", x, y, 0.0, R["h_out"] + 0.3, 0.45, M["steel"])

# sightscreens behind the bowler's arm at both ends
for k, t in ((0, 0.0), (8, math.pi)):
    x, y = ell(4.2, t)
    box(f"Sightscreen_{'E' if k == 0 else 'W'}", (x, y, 4.0), (0.5, 26.0, 8.0), M["sight"], rot_z=t)

# floodlight towers
for i, deg in enumerate((35, 90, 145, 215, 270, 325)):
    t = math.radians(deg)
    x, y = ell(50.0, t)
    cylinder(f"Flood_Mast_{i}", x, y, 0.0, 56.0, 0.9, M["steel"], 10)
    face_dir = math.atan2(-y, -x)
    hx, hy = x + math.cos(face_dir) * 1.5, y + math.sin(face_dir) * 1.5
    box(f"Flood_Frame_{i}", (hx, hy, 58.0), (1.2, 12.0, 7.0), M["steel"], rot_z=face_dir, tilt_x=0.0)
    box(f"Flood_Lamps_{i}", (hx + math.cos(face_dir) * 0.65, hy + math.sin(face_dir) * 0.65, 58.0), (0.1, 11.0, 6.2), M["lamp"], rot_z=face_dir)

# big screen above the Pavilion End roof
sx, sy = ell(R["d_out"] + 3.0, math.pi)
box("BigScreen_Frame", (sx, sy, 37.0), (1.4, 32.0, 13.0), M["steel"], rot_z=math.pi)
box("BigScreen", (sx + 0.75, sy, 37.0), (0.1, 30.4, 11.6), M["screen"], rot_z=math.pi)
for dy in (-12, 12):
    cylinder(f"BigScreen_Leg_{dy}", sx - 0.5, sy + dy, 0, 31, 0.6, M["steel"])

# ---------------------------------------------------------------- aisle stairs between blocks
def revolve_range(name, profile, material, t0, t1, segs=3, lift=0.0):
    P = len(profile)
    verts, faces = [], []
    for s in range(segs + 1):
        t = t0 + (t1 - t0) * s / segs
        for d, h in profile:
            x, y = ell(d, t)
            verts.append((x, y, h + lift))
    for s in range(segs):
        for i in range(P - 1):
            faces.append((s * P + i, (s + 1) * P + i, (s + 1) * P + i + 1, s * P + i + 1))
    return mesh_obj(name, verts, faces, [material], recalc=False)


for T in TIERS:
    prof, d_end, top = tier_profile(T)
    steps = prof[1:-3]
    d_mid = (T["d0"] + d_end) / 2
    dt = (AISLE * 0.8) / (FIELD_B + d_mid)
    for k in range(SECTORS):
        tb = -math.pi / SECTORS + 2 * math.pi / SECTORS * k  # block boundary
        revolve_range(f"Aisle_{T['code']}_{k:02d}", steps, M["aisle"], tb - dt / 2, tb + dt / 2, 2, 0.03)

# stumps
for sx in (-10.06, 10.06):
    for sy in (-0.114, 0.0, 0.114):
        cylinder(f"Stump_{'E' if sx > 0 else 'W'}_{sy:+.2f}", sx, sy, 0.0, 0.71, 0.019, M["white"], 6)

# ---------------------------------------------------------------- surroundings
FACADE_D = TIERS[1]["d0"] + TIERS[1]["rows"] * TIERS[1]["tread"] + 1.2
revolve("Plaza_Ring", [(FACADE_D, -0.03), (64.0, -0.03)], M["plaza"], closed=False)
revolve("Ring_Road", [(64.0, -0.02), (77.0, -0.02)], M["road"], closed=False)

rng = np.random.default_rng(7)


def add_prism(verts, faces, mats, x, y, z0, z1, r0, r1, n, mi):
    b = len(verts)
    for z, r in ((z0, r0), (z1, r1)):
        for i in range(n):
            a = 2 * math.pi * i / n
            verts.append((x + r * math.cos(a), y + r * math.sin(a), z))
    for i in range(n):
        faces.append((b + i, b + (i + 1) % n, b + n + (i + 1) % n, b + n + i))
        mats.append(mi)
    faces.append(tuple(range(b + n, b + 2 * n)))
    mats.append(mi)


# street lamps on the plaza
lv, lf, lm = [], [], []
for i in range(40):
    t = 2 * math.pi * (i + 0.5) / 40
    x, y = ell(61.0, t)
    add_prism(lv, lf, lm, x, y, 0, 9, 0.14, 0.1, 6, 0)
    add_prism(lv, lf, lm, x, y, 9, 9.5, 0.55, 0.35, 8, 1)
mesh_obj("Street_Lamps", lv, lf, [M["steel"], M["street"]], lm)

# trees around the ring road
tv, tf, tm = [], [], []
placed = 0
while placed < 220:
    t = rng.uniform(0, 2 * math.pi)
    d = rng.uniform(82, 150)
    x, y = ell(d, t)
    if abs(x) > 1700 or abs(y) > 1700:
        continue
    h = rng.uniform(7, 13)
    add_prism(tv, tf, tm, x, y, 0, h * 0.35, 0.3, 0.25, 5, 0)
    add_prism(tv, tf, tm, x, y, h * 0.25, h, h * 0.28, 0.05, 7, 1)
    placed += 1
mesh_obj("Trees", tv, tf, [M["trunk"], M["leaves"]], tm)

# city blocks with lit windows (texture generated here, packed into the .glb)
img = bpy.data.images.get("City_Windows")
if img is None:
    img = bpy.data.images.new("City_Windows", 128, 128)
px = np.zeros((128, 128, 4), dtype=np.float32)
px[..., :3] = (0.015, 0.02, 0.03)
px[..., 3] = 1
for cy in range(8):
    for cx in range(8):
        r = rng.random()
        col = (1.0, 0.78, 0.45) if r < 0.38 else (0.55, 0.75, 1.0) if r < 0.5 else (0.05, 0.06, 0.08)
        px[cy * 16 + 3: cy * 16 + 13, cx * 16 + 4: cx * 16 + 12, :3] = col
img.pixels.foreach_set(px.ravel())
img.update()
img.pack()

city = bpy.data.materials.get("City_Buildings") or bpy.data.materials.new("City_Buildings")
try:
    city.use_nodes = True
except Exception:
    pass
nt = city.node_tree
p = nt.nodes.get("Principled BSDF")
tex = nt.nodes.get("WindowTex") or nt.nodes.new("ShaderNodeTexImage")
tex.name = "WindowTex"
tex.image = img
tex.interpolation = "Closest"
nt.links.new(tex.outputs["Color"], p.inputs["Base Color"])
nt.links.new(tex.outputs["Color"], p.inputs["Emission Color"])
p.inputs["Emission Strength"].default_value = 0.9
p.inputs["Roughness"].default_value = 0.6
city.use_backface_culling = False

bv, bf, buv = [], [], []
for i in range(140):
    t = rng.uniform(0, 2 * math.pi)
    rad = rng.uniform(650, 1250)
    cx, cy = rad * math.cos(t), rad * math.sin(t)
    w, dpt, h = rng.uniform(22, 55), rng.uniform(22, 55), rng.uniform(20, 140)
    rot = t + rng.uniform(-0.3, 0.3)
    c, s = math.cos(rot), math.sin(rot)
    corners = []
    for lx, ly in ((-w / 2, -dpt / 2), (w / 2, -dpt / 2), (w / 2, dpt / 2), (-w / 2, dpt / 2)):
        corners.append((cx + lx * c - ly * s, cy + lx * s + ly * c))
    lens = [w, dpt, w, dpt]
    for f in range(4):
        (x0, y0), (x1, y1) = corners[f], corners[(f + 1) % 4]
        b = len(bv)
        bv += [(x0, y0, 0), (x1, y1, 0), (x1, y1, h), (x0, y0, h)]
        bf.append((b, b + 1, b + 2, b + 3))
        u, v = lens[f] / 24, h / 28
        buv.append([(0, 0), (u, 0), (u, v), (0, v)])
    b = len(bv)
    bv += [(x, y, h) for x, y in corners]
    bf.append((b, b + 1, b + 2, b + 3))
    buv.append([(0, 0)] * 4)
bobj = mesh_obj("City", bv, bf, [city], recalc=False)
uvl = bobj.data.uv_layers.new(name="UVMap")
for poly, uvs in zip(bobj.data.polygons, buv):
    for k, li in enumerate(poly.loop_indices):
        uvl.data[li].uv = uvs[k]

# ---------------------------------------------------------------- seat layout
def row_label(i):
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


half = math.pi / SECTORS
tt = np.linspace(-half, 2 * math.pi - half, 8193)
sections = []
total = 0
for T in TIERS:
    h0 = T["base"] + T["front"]
    for k in range(SECTORS):
        if T["code"] == "L" and k in SIGHTSCREEN_SECTORS:
            continue
        sec = dict(id=f"{T['code']}{k + 1:02d}", block=f"{T['code']}{k + 1}", tier=T["name"],
                   stand=STAND_OF_SECTOR[k], category=category(T["code"], k), rows=[], pos=[], yaw=[])
        t_lo, t_hi = -half + 2 * half * k, half + 2 * half * k
        for i in range(T["rows"]):
            d = T["d0"] + i * T["tread"] + 0.45 * T["tread"]
            hz = h0 + i * T["riser"]
            A, B = FIELD_A + d, FIELD_B + d
            xs, ys = A * np.cos(tt), B * np.sin(tt)
            cum = np.concatenate([[0], np.cumsum(np.hypot(np.diff(xs), np.diff(ys)))])
            s0, s1 = np.interp([t_lo, t_hi], tt, cum)
            usable = (s1 - s0) - AISLE
            n = int(usable // SEAT_PITCH) + 1
            start = s0 + AISLE / 2 + (usable - (n - 1) * SEAT_PITCH) / 2
            ss = start + SEAT_PITCH * np.arange(n)
            ts = np.interp(ss, cum, tt)
            for t in ts:
                x, y = A * math.cos(t), B * math.sin(t)
                nx, ny = B * math.cos(t), A * math.sin(t)
                ln = math.hypot(nx, ny)
                fx, fz = -nx / ln, ny / ln            # facing the field, in three.js (x, z)
                sec["pos"] += [round(x * 100), round(hz * 100), round(-y * 100)]
                sec["yaw"].append(round(math.atan2(fx, fz) * 1000))
            sec["rows"].append([row_label(i), n])
        cnt = len(sec["yaw"])
        p = np.array(sec["pos"]).reshape(-1, 3) / 100
        sec["count"] = cnt
        sec["center"] = [round(float(v), 2) for v in p.mean(axis=0)]
        total += cnt
        sections.append(sec)

layout = dict(
    venue="Riverside Oval",
    units="metres; pos in centimetres, yaw in milliradians; three.js Y-up coords",
    field=dict(a=FIELD_A + 6.2, b=FIELD_B + 6.2, boundary_a=FIELD_A + BOUNDARY_D, boundary_b=FIELD_B + BOUNDARY_D),
    totalSeats=total,
    sections=sections,
)

# ---------------------------------------------------------------- preview camera + light (not exported)
cam_data = bpy.data.cameras.new("PreviewCam")
cam_data.lens = 28
cam = bpy.data.objects.new("PreviewCam", cam_data)
PREVIEW.objects.link(cam)
cam.location = (150, -190, 120)
direction = -cam.location.normalized() if hasattr(cam.location, "normalized") else None
import mathutils
cam.rotation_euler = (mathutils.Vector((0, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scn.camera = cam
sun_data = bpy.data.lights.new("PreviewSun", "SUN")
sun_data.energy = 4.0
sun = bpy.data.objects.new("PreviewSun", sun_data)
sun.rotation_euler = (math.radians(50), 0, math.radians(35))
PREVIEW.objects.link(sun)
if scn.world is None:
    scn.world = bpy.data.worlds.new("StadiumWorld")
try:
    scn.world.use_nodes = True
except Exception:
    pass
bg = scn.world.node_tree.nodes.get("Background")
if bg:
    bg.inputs["Color"].default_value = (0.25, 0.32, 0.45, 1)
    bg.inputs["Strength"].default_value = 0.8
scn.render.engine = "BLENDER_EEVEE"
scn.render.resolution_x, scn.render.resolution_y = 1600, 900

# ---------------------------------------------------------------- export
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
with open(OUT_JSON, "w") as f:
    json.dump(layout, f, separators=(",", ":"))

vl = bpy.context.view_layer
vl.active_layer_collection = vl.layer_collection.children[COL.name]
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format="GLB", use_active_collection=True, use_active_scene=True,
                          export_cameras=False, export_lights=False, export_apply=True, export_yup=True)

result = dict(total_seats=total, sections=len(sections),
              glb_kb=round(os.path.getsize(OUT_GLB) / 1024), json_kb=round(os.path.getsize(OUT_JSON) / 1024),
              per_category={c: sum(s["count"] for s in sections if s["category"] == c) for c in ("Premium", "Gold", "Silver", "Bronze")})
