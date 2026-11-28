"""
Photoreal 360-degree "view from your seat" panoramas, rendered with Cycles.

Run AFTER build_stadium.py, inside Blender. It:
  1. copies the "Stadium" scene into "StadiumRender" (so web export materials stay simple),
  2. upgrades materials to procedural PBR (grass, pitch, concrete, plastic seats),
  3. adds real seat geometry for all 40k seats and a seated crowd (instanced via geometry nodes),
  4. lights the bowl with floodlight spotlights under a twilight sky,
  5. renders an equirectangular panorama from the middle seat of each block into
     web/public/views/<BLOCK_ID>.jpg, plus web/public/views/index.json.

Set BLOCKS to a list of block ids (e.g. ["L05"]) to render only some; None renders all.
"""
import bpy, bmesh, math, json, os, random
import numpy as np

ROOT = os.environ.get("TICKETING_ROOT", r"C:\Users\pawan\TICKETING")
LAYOUT = os.path.join(ROOT, "web", "public", "models", "stadium-layout.json")
LIGHTING = globals().get("LIGHTING", "night")  # "night" (floodlights) or "day" (golden-hour sun)
OUT_DIR = os.path.join(ROOT, "web", "public", "views", *(["day"] if LIGHTING == "day" else []))
BLOCKS = globals().get("BLOCKS", None)
RES = globals().get("RES", (4096, 2048))
SAMPLES = globals().get("SAMPLES", 128)
SKIP_DONE = globals().get("SKIP_DONE", True)  # skip blocks that already have a panorama
CROWD_FILL = 0.62

CATEGORY_COLOR = {"Premium": "#a78bfa", "Gold": "#fbbf24", "Silver": "#38bdf8", "Bronze": "#34d399"}
SHIRTS = ["#1d2b53", "#7a1f2b", "#e8e6e1", "#2f3542", "#0f4c5c", "#c2410c", "#1e40af", "#3f3f46", "#14532d", "#f2c94c", "#5b2a86", "#111827"]
PANTS = ["#1f2937", "#111827", "#3b3f4a", "#2b3a55", "#4b3b2a"]
SKIN = ["#8d5524", "#c68642", "#e0ac69", "#f1c27d", "#ffdbac", "#5c3a21"]


def lin(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


# ---------------------------------------------------------------- 1. render scene
src = bpy.data.scenes["Stadium"]
old = bpy.data.scenes.get("StadiumRender")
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
scn.name = "StadiumRender"
if win:
    win.scene = scn
for ob in list(scn.objects):  # preview helpers are not needed here
    if ob.type in {"CAMERA", "LIGHT"}:
        bpy.data.objects.remove(ob, do_unlink=True)
RCOL = bpy.data.collections.new("RenderExtras")
scn.collection.children.link(RCOL)


# ---------------------------------------------------------------- 2. materials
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
        n = m.name.split(".")[0]
        if n.startswith("Grass_"):
            _, _, p0 = nodes_of(m)
            bc = p0.inputs["Base Color"].default_value
            turf = "#3f8a2e" if "Light" in m.name else "#33762a"  # real mown turf greens
            p0.inputs["Base Color"].default_value = (*lin(turf), 1)
            p = add_noise_color(m, 0.08, 6, 0.82, 1.08, bump=0.35, bump_scale=60.0)
            p.inputs["Roughness"].default_value = 0.9
            p.inputs["Specular IOR Level"].default_value = 0.25
        elif n == "Pitch":
            add_noise_color(m, 0.9, 8, 0.7, 1.15, bump=0.4, bump_scale=25.0)
        elif n in ("Concrete", "Concrete_Dark", "Aisle_Steps", "Plaza", "Road", "Facade"):
            p = add_noise_color(m, 0.35, 8, 0.6, 1.08, bump=0.3, bump_scale=12.0)
            bcc = p.inputs["Base Color"]
            if n in ("Concrete", "Aisle_Steps"):
                links_ = m.node_tree.links
                for l_ in list(links_):
                    if l_.to_socket == bcc:
                        l_.from_node.inputs[6].default_value = (*lin("#8e9298"), 1)
            p.inputs["Roughness"].default_value = 0.88
        elif n == "Roof_Membrane":
            nodes, links, p = nodes_of(m)
            p.inputs["Alpha"].default_value = 1.0
            p.inputs["Base Color"].default_value = (*lin("#b4bac3"), 1)
            p.inputs["Metallic"].default_value = 0.6
            p.inputs["Roughness"].default_value = 0.4
            try:
                p.inputs["Transmission Weight"].default_value = 0.0
            except KeyError:
                pass
        elif n in ("LED_Boards", "LED_Fascia"):
            _, _, p = nodes_of(m)
            p.inputs["Emission Strength"].default_value = 0.22
        elif n == "Tree_Leaves":
            add_noise_color(m, 1.5, 6, 0.6, 1.2, bump=0.5)


# ---------------------------------------------------------------- 3. seats + crowd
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
    left = [bm.verts.new((-0.22, y, z)) for y, z in prof]
    right = [bm.verts.new((0.22, y, z)) for y, z in prof]
    n = len(prof)
    bm.faces.new(left[::-1])
    bm.faces.new(right)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((left[i], left[j], right[j], right[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # pedestal
    post = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.05, 0.05, 0.4), verts=post["verts"])
    bmesh.ops.translate(bm, vec=(0, -0.06, 0.2), verts=post["verts"])
    me = bpy.data.meshes.new("SeatShell")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("SeatShell", me)
    RCOL.objects.link(ob)
    bev = ob.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.012
    bev.segments = 2
    bev.limit_method = "ANGLE"
    ob.modifiers.new("WN", "WEIGHTED_NORMAL")
    m = bpy.data.materials.new("SeatPlastic")
    nodes, links, p = nodes_of(m)
    a = nodes.new("ShaderNodeAttribute")
    a.attribute_type = "INSTANCER"
    a.attribute_name = "col"
    links.new(a.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = 0.32
    try:
        p.inputs["Coat Weight"].default_value = 0.15
    except KeyError:
        pass
    me.materials.append(m)
    ob.hide_render = True
    ob.hide_viewport = True
    return ob


def person_mesh():
    """Seated fan: shirt / pants / skin slots, coloured per instance."""
    bm = bmesh.new()

    def blob(center, scale, segs=10, rings=8, mat=0):
        r = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
        bmesh.ops.scale(bm, vec=scale, verts=r["verts"])
        bmesh.ops.translate(bm, vec=center, verts=r["verts"])
        for f in {f for v in r["verts"] for f in v.link_faces}:
            f.material_index = mat

    blob((0, -0.06, 0.76), (0.18, 0.12, 0.26), 12, 10, 0)    # torso
    blob((0.21, 0.0, 0.66), (0.055, 0.12, 0.16), 8, 6, 0)    # arms
    blob((-0.21, 0.0, 0.66), (0.055, 0.12, 0.16), 8, 6, 0)
    blob((0.09, 0.14, 0.5), (0.075, 0.22, 0.07), 8, 6, 1)    # thighs
    blob((-0.09, 0.14, 0.5), (0.075, 0.22, 0.07), 8, 6, 1)
    blob((0.09, 0.32, 0.25), (0.06, 0.06, 0.22), 8, 6, 1)    # shins
    blob((-0.09, 0.32, 0.25), (0.06, 0.06, 0.22), 8, 6, 1)
    blob((0, -0.03, 1.12), (0.095, 0.105, 0.12), 12, 10, 2)  # head
    blob((0.2, 0.17, 0.56), (0.045, 0.05, 0.04), 6, 4, 2)    # hands
    blob((-0.2, 0.17, 0.56), (0.045, 0.05, 0.04), 6, 4, 2)
    me = bpy.data.meshes.new("Fan")
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    ob = bpy.data.objects.new("Fan", me)
    RCOL.objects.link(ob)
    for name, rough in (("shirt", 0.85), ("pants", 0.8), ("skin", 0.5)):
        m = bpy.data.materials.new(f"Fan_{name}")
        nodes, links, p = nodes_of(m)
        a = nodes.new("ShaderNodeAttribute")
        a.attribute_type = "INSTANCER"
        a.attribute_name = name
        links.new(a.outputs["Color"], p.inputs["Base Color"])
        p.inputs["Roughness"].default_value = rough
        if name == "skin":
            try:
                p.inputs["Subsurface Weight"].default_value = 0.15
            except KeyError:
                pass
        me.materials.append(m)
    ob.hide_render = True
    ob.hide_viewport = True
    return ob


EYE = bpy.data.objects.new("ViewEye", None)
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
    ng = bpy.data.node_groups.new(f"{name}_GN", "GeometryNodeTree")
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
    mod = ob.modifiers.new("Instance", "NODES")
    mod.node_group = ng
    return ob


seat_obj = seat_mesh()
fan_obj = person_mesh()
rng = random.Random(42)
pts, rots, cols = [], [], []
fpts, frots, fshirt, fpants, fskin = [], [], [], [], []
blocks = []
for sec in layout["sections"]:
    _cl = lin(CATEGORY_COLOR[sec["category"]])
    _g = sum(_cl) / 3
    c = tuple((v * 0.7 + _g * 0.3) * 0.42 for v in _cl)  # sun-faded plastic, not UI pastel
    pos, yaw = sec["pos"], sec["yaw"]
    rows = sec["rows"]
    k = 0
    mid_row = len(rows) // 2
    view_idx = None
    for ri, (label, n) in enumerate(rows):
        for j in range(n):
            x, y, z = to_blender(*pos[k * 3:k * 3 + 3])
            rz = rot_z(yaw[k])
            pts.append((x, y, z))
            rots.append(rz)
            f = 0.86 + rng.random() * 0.2
            cols.extend((c[0] * f, c[1] * f, c[2] * f, 1.0))
            if ri == mid_row and j == n // 2:
                view_idx = (x, y, z, rz, label, j + 1)
            elif rng.random() < CROWD_FILL:
                jx = (rng.random() - 0.5) * 0.05
                fpts.append((x + jx, y, z))
                frots.append(rz + (rng.random() - 0.5) * 0.45)
                fshirt.extend((*lin(rng.choice(SHIRTS)), 1))
                fpants.extend((*lin(rng.choice(PANTS)), 1))
                fskin.extend((*lin(rng.choice(SKIN)), 1))
            k += 1
    blocks.append((sec, view_idx))

CROWD_CLEAR = 30.0  # seat-view photos are taken in an empty bowl; keep only the distant crowd
seats_ob = instancer("Seats", pts, rots, {"col": cols}, seat_obj, 0.3)  # drops the camera's own seat
crowd_ob = instancer("Crowd", fpts, frots, {"shirt": fshirt, "pants": fpants, "skin": fskin}, fan_obj, CROWD_CLEAR)

# ---------------------------------------------------------------- 4. lighting + world
# same late-afternoon sun as the web app's day lighting (venue.ts sunDir, three.js coords)
SUN3 = (-0.8002, 0.4695, 0.3731)
_to_sun = __import__("mathutils").Vector((SUN3[0], -SUN3[2], SUN3[1])).normalized()
for i, deg in enumerate((35, 90, 145, 215, 270, 325) if LIGHTING == "night" else ()):
    t = math.radians(deg)
    x, y = 124 * math.cos(t), 116 * math.sin(t)
    ld = bpy.data.lights.new(f"Flood_{i}", "SPOT")
    ld.energy = 3.0e5
    ld.color = (1.0, 0.95, 0.86)
    ld.spot_size = math.radians(78)
    ld.spot_blend = 0.5
    ld.shadow_soft_size = 7.0
    lo = bpy.data.objects.new(f"Flood_{i}", ld)
    lo.location = (x * 0.97, y * 0.97, 57.5)
    target = np.array((x * 0.12, y * 0.12, 0.0))
    d = target - np.array(lo.location)
    lo.rotation_euler = __import__("mathutils").Vector(d).to_track_quat("-Z", "Y").to_euler()
    RCOL.objects.link(lo)

# stand lighting: downlights under the roof edge and under the upper-tier soffit
def light_ring(prefix, d, h, n, power, size, tilt):
    for i in range(n):
        t = 2 * math.pi * (i + 0.5) / n
        x, y = (74 + d) * math.cos(t), (66 + d) * math.sin(t)
        ld = bpy.data.lights.new(f"{prefix}_{i:02d}", "AREA")
        ld.shape = "RECTANGLE"
        ld.size, ld.size_y = size, 1.0
        ld.energy = power
        ld.color = (1.0, 0.93, 0.82)
        lo = bpy.data.objects.new(f"{prefix}_{i:02d}", ld)
        lo.location = (x, y, h)
        out = math.atan2(y / (66 + d) ** 2, x / (74 + d) ** 2)  # outward normal of the oval
        lo.rotation_euler = (0, tilt, out)  # point down, tipped toward the seats
        RCOL.objects.link(lo)


if LIGHTING == "night":
    light_ring("RoofLight", 29.0, 30.6, 56, 3400, 5.0, math.radians(35))
    light_ring("SoffitLight", 21.5, 11.2, 48, 600, 3.0, math.radians(40))
else:
    sd = bpy.data.lights.new("LGT_Key_Sun", "SUN")
    sd.energy, sd.angle, sd.color = 4.6, math.radians(0.55), (1.0, 0.74, 0.48)
    so = bpy.data.objects.new("LGT_Key_Sun", sd)
    so.rotation_euler = (-_to_sun).to_track_quat("-Z", "Y").to_euler()
    RCOL.objects.link(so)

world = bpy.data.worlds.new("TwilightWorld")
scn.world = world
try:
    world.use_nodes = True
except Exception:
    pass
wn, wl = world.node_tree.nodes, world.node_tree.links
bg = wn.get("Background")
try:
    sky = wn.new("ShaderNodeTexSky")
    for st in ("MULTIPLE_SCATTERING", "NISHITA"):
        try:
            sky.sky_type = st
            break
        except TypeError:
            continue
    sky.sun_elevation = math.asin(_to_sun.z) if LIGHTING == "day" else math.radians(-2.5)
    sky.sun_rotation = math.atan2(_to_sun.x, _to_sun.y) if LIGHTING == "day" else math.radians(200)
    if LIGHTING == "day":
        sky.sun_disc = False
    sky.altitude = 200
    wl.new(sky.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.35
except Exception:
    bg.inputs["Color"].default_value = (0.012, 0.02, 0.045, 1)
    bg.inputs["Strength"].default_value = 1.0
# a little starlight so the sky is not pitch black (night only)
if LIGHTING == "day":
    bg.inputs["Strength"].default_value = 0.32
add = wn.new("ShaderNodeAddShader")
emi = wn.new("ShaderNodeBackground")
emi.inputs["Color"].default_value = (0.01, 0.018, 0.04, 1)
emi.inputs["Strength"].default_value = 0.0 if LIGHTING == "day" else 1.0
wl.new(bg.outputs["Background"], add.inputs[0])
wl.new(emi.outputs["Background"], add.inputs[1])
wl.new(add.outputs["Shader"], wn.get("World Output").inputs["Surface"])

# ---------------------------------------------------------------- 5. render settings
scn.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
device = "CPU"
for backend in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
    try:
        prefs.compute_device_type = backend
        prefs.get_devices()
        gpus = [d for d in prefs.devices if d.type == backend]
        if gpus:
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
scn.cycles.max_bounces = 6
scn.cycles.caustics_reflective = False
scn.cycles.caustics_refractive = False
scn.view_settings.view_transform = "AgX"
try:
    scn.view_settings.look = "AgX - Punchy"
except TypeError:
    pass
scn.view_settings.exposure = -0.15 if LIGHTING == "day" else -0.2
scn.render.resolution_x, scn.render.resolution_y = RES
scn.render.resolution_percentage = 100
scn.render.image_settings.file_format = "JPEG"
scn.render.image_settings.quality = 88

cam_data = bpy.data.cameras.new("PanoCam")
cam_data.type = "PANO"
try:
    cam_data.panorama_type = "EQUIRECTANGULAR"
except AttributeError:
    cam_data.cycles.panorama_type = "EQUIRECTANGULAR"
cam = bpy.data.objects.new("PanoCam", cam_data)
RCOL.objects.link(cam)
scn.camera = cam

# ---------------------------------------------------------------- render each block
os.makedirs(OUT_DIR, exist_ok=True)
index_path = os.path.join(OUT_DIR, "index.json")
index = json.load(open(index_path)) if os.path.exists(index_path) else {}
rendered = []
for sec, v in blocks:
    if v is None or (BLOCKS and sec["id"] not in BLOCKS):
        continue
    if SKIP_DONE and sec["id"] in index and os.path.exists(os.path.join(OUT_DIR, f"{sec['id']}.jpg")):
        continue
    x, y, z, rz, row, num = v
    eye = (x, y, z + 1.15)
    yaw_to_center = math.atan2(-y, -x)  # look at the middle of the ground
    cam.location = eye
    EYE.location = (x, y, z)
    cam.rotation_euler = (math.radians(90), 0, yaw_to_center - math.pi / 2)
    scn.render.filepath = os.path.join(OUT_DIR, f"{sec['id']}.jpg")
    bpy.ops.render.render(write_still=True, scene=scn.name)
    # three.js coords of the eye and the heading at the panorama's centre column
    index[sec["id"]] = {"row": row, "seat": num, "eye": [round(x, 2), round(z + 1.15, 2), round(-y, 2)], "heading": [round(-x, 3), 0, round(y, 3)], "v": int(__import__("time").time())}
    rendered.append(sec["id"])
    json.dump(index, open(index_path, "w"), indent=1)  # save per block so a cut-off run keeps its work
    print(f"[seat-views] done {sec['id']} ({len(rendered)})", flush=True)
json.dump(index, open(index_path, "w"), indent=1)
result = {"rendered": rendered, "device": device, "seats": len(pts), "fans": len(fpts)}
