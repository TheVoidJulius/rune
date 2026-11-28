"""
Photoreal 360-degree seat views for Harbour Park (football), rendered with Cycles.

Run AFTER build_football.py, inside Blender or headless:
  blender -b blender/football.blend --python-expr "LIGHTING='day'; exec(open(r'blender/render_football_views.py').read())"

Globals you can set before exec():
  LIGHTING   "day" (golden-hour sun, default) or "night" (roof-ring floodlights)
  BLOCKS     list of section ids to render (e.g. ["107", "SB06"]); None = all
  RES        (width, height), default (4096, 2048)
  SAMPLES    default 128
  SKIP_DONE  skip sections that already have a panorama (default True)

Writes web/public/views/harbour-park/<lighting>/<SECTION>.jpg and index.json
(saved after every section, so a cut-off run resumes where it stopped).
The stadium is shown empty, like real seat-view photography; taken seats
are navy, free seats red, as in the web app.
"""
import bpy, bmesh, math, json, os, random, time
from mathutils import Vector

ROOT = os.environ.get("TICKETING_ROOT", r"C:\Users\pawan\TICKETING")
LIGHTING = globals().get("LIGHTING", "day")
LAYOUT = os.path.join(ROOT, "web", "public", "models", "football-layout.json")
OUT_DIR = os.path.join(ROOT, "web", "public", "views", "harbour-park", LIGHTING)
BLOCKS = globals().get("BLOCKS", None)
RES = globals().get("RES", (4096, 2048))
SAMPLES = globals().get("SAMPLES", 128)
SKIP_DONE = globals().get("SKIP_DONE", True)
TAKEN_SHARE = 0.22
A0, B0, EXP = 62.0, 44.0, 2 / 4.2  # plan shape from build_football.py


def lin(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def shape(d, t):
    c, s = math.cos(t), math.sin(t)
    return (A0 + d) * math.copysign(abs(c) ** EXP, c), (B0 + d) * math.copysign(abs(s) ** EXP, s)


# ---------------------------------------------------------------- 1. render scene (copy, so the GLB export stays simple)
src = bpy.data.scenes["Football"]
old = bpy.data.scenes.get("FootballRender")
if old:
    for ob in list(old.objects):
        if ob.users_scene == (old,):
            bpy.data.objects.remove(ob, do_unlink=True)
    for col in list(old.collection.children_recursive):
        if not any(s != old and col.name in s.collection.children_recursive for s in bpy.data.scenes):
            bpy.data.collections.remove(col)
    bpy.data.scenes.remove(old)
win = bpy.context.window  # None when run with `blender -b`
if win:
    win.scene = src
before = set(bpy.data.scenes.keys())
with bpy.context.temp_override(scene=src):
    bpy.ops.scene.new(type="FULL_COPY")
scn = bpy.data.scenes[(set(bpy.data.scenes.keys()) - before).pop()]
scn.name = "FootballRender"
if win:
    win.scene = scn
for ob in list(scn.objects):
    if ob.type in {"CAMERA", "LIGHT"}:
        bpy.data.objects.remove(ob, do_unlink=True)
RCOL = bpy.data.collections.new("COL_Render_Extras")
scn.collection.children.link(RCOL)


# ---------------------------------------------------------------- 2. materials (procedural PBR)
def nodes_of(m):
    try:
        m.use_nodes = True
    except Exception:
        pass
    return m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes.get("Principled BSDF")


def add_noise_color(m, scale, detail, lo, hi, bump=0.0, bump_scale=None, coord="Object"):
    nodes, links, p = nodes_of(m)
    tc = nodes.new("ShaderNodeTexCoord")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = detail
    noise.inputs["Roughness"].default_value = 0.6
    links.new(tc.outputs[coord], noise.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[0].color = (lo, lo, lo, 1)
    ramp.color_ramp.elements[1].color = (hi, hi, hi, 1)
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    base = p.inputs["Base Color"].default_value[:]
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    mix.inputs[6].default_value = base
    links.new(ramp.outputs["Color"], mix.inputs[7])
    links.new(mix.outputs[2], p.inputs["Base Color"])
    if bump:
        n2 = nodes.new("ShaderNodeTexNoise")
        n2.inputs["Scale"].default_value = bump_scale or scale * 8
        n2.inputs["Detail"].default_value = 10
        links.new(tc.outputs[coord], n2.inputs["Vector"])
        b = nodes.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = bump
        b.inputs["Distance"].default_value = 0.02
        links.new(n2.outputs["Fac"], b.inputs["Height"])
        links.new(b.outputs["Normal"], p.inputs["Normal"])
    return p


done = set()
for ob in scn.objects:
    for slot in getattr(ob, "material_slots", []):
        m = slot.material
        if not m or m.name in done:
            continue
        done.add(m.name)
        n = m.name.split(".")[0].replace("MAT_", "")
        if n.startswith("Turf"):
            p = add_noise_color(m, 0.08, 6, 0.82, 1.1, bump=0.35, bump_scale=60.0)
            p.inputs["Roughness"].default_value = 0.9
            p.inputs["Specular IOR Level"].default_value = 0.25
        elif n == "Park_Grass":
            p = add_noise_color(m, 0.012, 6, 0.7, 1.12, bump=0.2, bump_scale=8.0)
            p.inputs["Specular IOR Level"].default_value = 0.2
        elif n in ("Concrete", "Concrete_Dark", "Aisle_Steps", "Plaza", "Path"):
            p = add_noise_color(m, 0.35, 8, 0.62, 1.06, bump=0.3, bump_scale=12.0)
            p.inputs["Roughness"].default_value = 0.88
        elif n == "Cladding_White":
            p = add_noise_color(m, 0.25, 4, 0.9, 1.02, bump=0.08, bump_scale=6.0)
            p.inputs["Roughness"].default_value = 0.35
        elif n == "Roof_Membrane":
            _, _, p = nodes_of(m)
            p.inputs["Alpha"].default_value = 1.0
            p.inputs["Transmission Weight"].default_value = 0.45  # PTFE membrane glows when the sun is behind it
            p.inputs["Roughness"].default_value = 0.55
        elif n == "Skybox_Glass":
            _, _, p = nodes_of(m)
            p.inputs["Alpha"].default_value = 1.0
            p.inputs["Transmission Weight"].default_value = 1.0
            p.inputs["Roughness"].default_value = 0.02
            p.inputs["IOR"].default_value = 1.45
            m.surface_render_method = "DITHERED"
        elif n == "Leather_Black":
            p = add_noise_color(m, 40.0, 4, 0.85, 1.1, bump=0.15, bump_scale=180.0)
            p.inputs["Roughness"].default_value = 0.35
            p.inputs["Coat Weight"].default_value = 0.2
        elif n == "Skybox_Wood":
            add_noise_color(m, 3.0, 8, 0.75, 1.15, bump=0.05)
        elif n == "LED_Boards":
            _, _, p = nodes_of(m)
            p.inputs["Emission Strength"].default_value = 0.6 if LIGHTING == "night" else 1.5
        elif n == "Lamp":
            _, _, p = nodes_of(m)
            p.inputs["Emission Strength"].default_value = 30.0 if LIGHTING == "night" else 0.0


for ob in scn.objects:  # full upholstery roundness for close-up renders
    if ob.name.startswith("Skybox_Chairs") and "Upholstery" in ob.modifiers:
        ob.modifiers["Upholstery"].segments = 4
        ob.modifiers["Upholstery"].width = 0.05

# ---------------------------------------------------------------- 3. seats (real geometry, instanced)
layout = json.load(open(LAYOUT))


def to_blender(x, y, z):
    return (x / 100, -z / 100, y / 100)


def rot_z(yaw_mrad):
    yaw = yaw_mrad / 1000
    fx, fy = math.sin(yaw), -math.cos(yaw)  # facing direction in Blender XY
    return math.atan2(fy, fx) - math.pi / 2  # seat mesh faces +Y


def seat_mesh():
    """Moulded plastic seat: profile in YZ (forward = +Y), extruded along X, bevelled."""
    prof = [(0.2, 0.395), (0.205, 0.44), (0.1, 0.458), (0.0, 0.462), (-0.14, 0.45), (-0.2, 0.5), (-0.225, 0.6),
            (-0.25, 0.84), (-0.215, 0.85), (-0.195, 0.61), (-0.175, 0.51), (-0.12, 0.415), (0.02, 0.422)]
    bm = bmesh.new()
    left = [bm.verts.new((-0.21, y, z)) for y, z in prof]
    right = [bm.verts.new((0.21, y, z)) for y, z in prof]
    n = len(prof)
    bm.faces.new(left[::-1])
    bm.faces.new(right)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((left[i], left[j], right[j], right[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    post = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.035, radius2=0.03, depth=0.4)
    bmesh.ops.translate(bm, vec=(0, -0.06, 0.2), verts=post["verts"])
    me = bpy.data.meshes.new("SM_Seat")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("SM_Seat", me)
    RCOL.objects.link(ob)
    bev = ob.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.012
    bev.segments = 2
    bev.limit_method = "ANGLE"
    ob.modifiers.new("WN", "WEIGHTED_NORMAL")
    m = bpy.data.materials.new("MAT_Seat_Plastic")
    nodes, links, p = nodes_of(m)
    a = nodes.new("ShaderNodeAttribute")
    a.attribute_type = "INSTANCER"
    a.attribute_name = "col"
    links.new(a.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = 0.3
    p.inputs["Coat Weight"].default_value = 0.2
    me.materials.append(m)
    ob.hide_render = True
    ob.hide_viewport = True
    return ob


EYE = bpy.data.objects.new("EMPTY_ViewEye", None)
RCOL.objects.link(EYE)


def instancer(name, points, rots, attrs, inst_obj, clear_radius):
    me = bpy.data.meshes.new(name)
    me.from_pydata(points, [], [])
    a = me.attributes.new("rot_z", "FLOAT", "POINT")
    a.data.foreach_set("value", rots)
    for an, vals in attrs.items():
        ca = me.attributes.new(an, "FLOAT_COLOR", "POINT")
        ca.data.foreach_set("color", vals)
    ob = bpy.data.objects.new(name, me)
    RCOL.objects.link(ob)
    ng = bpy.data.node_groups.new(f"GN_{name}", "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    N, L = ng.nodes, ng.links
    gi, go = N.new("NodeGroupInput"), N.new("NodeGroupOutput")
    eye_info = N.new("GeometryNodeObjectInfo")
    eye_info.inputs["Object"].default_value = EYE
    radius = N.new("ShaderNodeValue")
    radius.outputs[0].default_value = clear_radius
    posn = N.new("GeometryNodeInputPosition")
    dist = N.new("ShaderNodeVectorMath")
    dist.operation = "DISTANCE"
    L.new(posn.outputs["Position"], dist.inputs[0])
    L.new(eye_info.outputs["Location"], dist.inputs[1])
    less = N.new("FunctionNodeCompare")
    less.data_type = "FLOAT"
    less.operation = "LESS_THAN"
    L.new(dist.outputs["Value"], less.inputs[0])
    L.new(radius.outputs[0], less.inputs[1])
    dele = N.new("GeometryNodeDeleteGeometry")
    dele.domain = "POINT"
    L.new(gi.outputs["Geometry"], dele.inputs["Geometry"])
    L.new(less.outputs["Result"], dele.inputs["Selection"])
    info = N.new("GeometryNodeObjectInfo")
    info.inputs["Object"].default_value = inst_obj
    info.transform_space = "ORIGINAL"
    rot = N.new("GeometryNodeInputNamedAttribute")
    rot.data_type = "FLOAT"
    rot.inputs["Name"].default_value = "rot_z"
    comb = N.new("ShaderNodeCombineXYZ")
    L.new(rot.outputs["Attribute"], comb.inputs["Z"])
    iop = N.new("GeometryNodeInstanceOnPoints")
    L.new(dele.outputs["Geometry"], iop.inputs["Points"])
    L.new(info.outputs["Geometry"], iop.inputs["Instance"])
    L.new(comb.outputs["Vector"], iop.inputs["Rotation"])
    L.new(iop.outputs["Instances"], go.inputs["Geometry"])
    ob.modifiers.new("Instance", "NODES").node_group = ng
    return ob


seat_obj = seat_mesh()
rng = random.Random(7)
RED, NAVY = lin("#c8261c"), lin("#243a7a")
pts, rots, cols = [], [], []
views = []
for sec in layout["sections"]:
    pos, yaw, rows = sec["pos"], sec["yaw"], sec["rows"]
    skybox = sec.get("kind") == "skybox"
    view_row = 0 if skybox else len(rows) // 2
    k = 0
    view = None
    for ri, (label, n) in enumerate(rows):
        for j in range(n):
            x, y, z = to_blender(*pos[k * 3:k * 3 + 3])
            rz = rot_z(yaw[k])
            if ri == view_row and j == n // 2:
                view = (x, y, z, label, j + 1)
            if not skybox:  # skybox chairs are leather, already in the model
                pts.append((x, y, z))
                rots.append(rz)
                base = NAVY if rng.random() < TAKEN_SHARE else RED
                f = 0.88 + rng.random() * 0.16
                cols.extend((base[0] * f, base[1] * f, base[2] * f, 1.0))
            k += 1
    views.append((sec, view))
seats_ob = instancer("Seats", pts, rots, {"col": cols}, seat_obj, 0.3)  # drops the camera's own seat


# ---------------------------------------------------------------- 4. lighting + world
def add_light(name, kind, loc, target=None, rot=None, **props):
    ld = bpy.data.lights.new(name, kind)
    for k_, v_ in props.items():
        setattr(ld, k_, v_)
    lo = bpy.data.objects.new(name, ld)
    lo.location = loc
    if target is not None:
        lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    elif rot is not None:
        lo.rotation_euler = rot
    RCOL.objects.link(lo)
    return lo


world = bpy.data.worlds.new(f"WRLD_{LIGHTING}")
scn.world = world
try:
    world.use_nodes = True
except Exception:
    pass
wn, wl = world.node_tree.nodes, world.node_tree.links
bg = wn.get("Background")
sky = wn.new("ShaderNodeTexSky")
for st in ("MULTIPLE_SCATTERING", "NISHITA"):
    try:
        sky.sky_type = st
        break
    except TypeError:
        continue
wl.new(sky.outputs["Color"], bg.inputs["Color"])

sun3 = layout["sun"]["dir"]  # unit vector toward the sun, three.js coords
to_sun = Vector((sun3[0], -sun3[2], sun3[1])).normalized()  # Blender coords
elev = math.asin(to_sun.z)

if LIGHTING == "day":
    # golden hour: one warm hard sun, sky matched to it
    add_light("LGT_Key_Sun", "SUN", (0, 0, 100), target=tuple(-to_sun * 100 + Vector((0, 0, 100))),
              energy=4.6, angle=math.radians(0.55), color=(1.0, 0.74, 0.48))
    sky.sun_elevation = elev
    sky.sun_rotation = math.atan2(to_sun.x, to_sun.y)  # Nishita: angle around Z measured from +Y
    sky.sun_disc = False  # the sun lamp provides the light; avoids a second, misplaced disc
    bg.inputs["Strength"].default_value = 0.32
    exposure = -0.15
else:
    # night: floodlights on the roof ring's inner edge aimed at the pitch, downlights for the stands
    sky.sun_elevation = math.radians(-3)
    sky.sun_rotation = math.atan2(to_sun.x, to_sun.y)
    bg.inputs["Strength"].default_value = 0.25
    for i in range(28):
        t = 2 * math.pi * (i + 0.5) / 28
        x, y = shape(31.5, t)
        add_light(f"LGT_Flood_{i:02d}", "SPOT", (x, y, 35.6), target=(x * 0.15, y * 0.15, 0),
                  energy=7.0e4, spot_size=math.radians(62), spot_blend=0.55, shadow_soft_size=2.5, color=(1.0, 0.96, 0.9))
    for i in range(64):
        t = 2 * math.pi * (i + 0.5) / 64
        x, y = shape(33.0, t)
        add_light(f"LGT_Stand_{i:02d}", "AREA", (x, y, 33.5), target=(x * 0.82, y * 0.82, 14),
                  energy=2600, shape="RECTANGLE", size=4.0, size_y=1.0, color=(1.0, 0.92, 0.8))
    exposure = -0.1

# warm ceiling light inside every skybox (lit in both looks, like occupied hospitality)
for sec, _ in views:
    if sec.get("kind") != "skybox":
        continue
    gx, gy, gz = to_blender(*[v * 100 for v in sec["glass"]])
    inward = Vector((-gx, -gy, 0)).normalized()
    add_light(f"LGT_Skybox_{sec['id']}", "AREA", (gx - inward.x * 2.6, gy - inward.y * 2.6, 13.4), rot=(0, 0, 0),
              energy=950, shape="RECTANGLE", size=5.0, size_y=2.0, color=(1.0, 0.82, 0.6))

# ---------------------------------------------------------------- 5. render settings
scn.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
device = "CPU"
for backend in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
    try:
        prefs.compute_device_type = backend
        prefs.get_devices()
        if [d for d in prefs.devices if d.type == backend]:
            for d in prefs.devices:
                d.use = d.type == backend
            device = "GPU"
            break
    except TypeError:
        continue
scn.cycles.device = device
scn.cycles.samples = SAMPLES
scn.cycles.use_adaptive_sampling = True
scn.cycles.adaptive_threshold = 0.02
scn.cycles.use_denoising = True
scn.cycles.max_bounces = 8
scn.cycles.transmission_bounces = 8
scn.cycles.caustics_reflective = False
scn.cycles.caustics_refractive = False
scn.view_settings.view_transform = "AgX"
try:
    scn.view_settings.look = "AgX - Punchy"
except TypeError:
    pass
scn.view_settings.exposure = exposure
scn.render.resolution_x, scn.render.resolution_y = RES
scn.render.resolution_percentage = 100
scn.render.image_settings.file_format = "JPEG"
scn.render.image_settings.quality = 88

cam_data = bpy.data.cameras.new("CAM_Pano")
cam_data.type = "PANO"
try:
    cam_data.panorama_type = "EQUIRECTANGULAR"
except AttributeError:
    cam_data.cycles.panorama_type = "EQUIRECTANGULAR"
cam = bpy.data.objects.new("CAM_Pano", cam_data)
RCOL.objects.link(cam)
scn.camera = cam

# ---------------------------------------------------------------- render each section
os.makedirs(OUT_DIR, exist_ok=True)
index_path = os.path.join(OUT_DIR, "index.json")
index = json.load(open(index_path)) if os.path.exists(index_path) else {}
rendered = []
for sec, v in views:
    sid = sec["id"]
    if v is None or (BLOCKS and sid not in BLOCKS):
        continue
    if SKIP_DONE and sid in index and os.path.exists(os.path.join(OUT_DIR, f"{sid}.jpg")):
        continue
    x, y, z, row, num = v
    skybox = sec.get("kind") == "skybox"
    eye_h = 1.22 if skybox else 1.15
    ahead = 0.3 if skybox else 0.0  # sit on the front of the armchair, not inside its back
    nx, ny = -x / math.hypot(x, y), -y / math.hypot(x, y)
    x, y = x + nx * ahead, y + ny * ahead
    cam.location = (x, y, z + eye_h)
    EYE.location = (x, y, z)
    yaw_to_center = math.atan2(-y, -x)  # centre column looks at the middle of the pitch
    cam.rotation_euler = (math.radians(90), 0, yaw_to_center - math.pi / 2)
    scn.render.filepath = os.path.join(OUT_DIR, f"{sid}.jpg")
    t0 = time.time()
    bpy.ops.render.render(write_still=True, scene=scn.name)
    index[sid] = {"row": row, "seat": num, "eye": [round(x, 2), round(z + eye_h, 2), round(-y, 2)],
                  "heading": [round(-x, 3), 0, round(y, 3)], "v": int(time.time())}
    rendered.append(sid)
    json.dump(index, open(index_path, "w"), indent=1)
    print(f"[football-views:{LIGHTING}] {sid} in {time.time() - t0:.0f}s ({len(rendered)})", flush=True)
json.dump(index, open(index_path, "w"), indent=1)
result = {"rendered": rendered, "device": device, "lighting": LIGHTING, "seats": len(pts)}
