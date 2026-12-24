"""Ortak Blender araçları: ışık, izometrik kamera, malzeme ve yuvarlatılmış parçalar. Bütün modeller bu projede özgün olarak kurulur."""
import bpy, math, os
from mathutils import Vector
S = 110  # piksel / metre (yüksek kalite)

def reset(samples=24):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; c = sc.cycles
    c.device = 'CPU'; c.samples = samples; c.use_denoising = True; c.max_bounces = 4; c.use_adaptive_sampling = True
    sc.render.use_persistent_data = True; sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background'] if 'Background' in w.node_tree.nodes else w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs[0].default_value = (0.80, 0.88, 1.0, 1); bg.inputs[1].default_value = 0.62
    # Işık kameranın düşey düzleminde: aynalanan karelerde yön bozulmaz.
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 2.7; sun.angle = 0.5; sun.color = (1, 0.95, 0.87)
    so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so); so.rotation_euler = (math.radians(32), 0, math.radians(135))
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    return sc

def frame(sc, cx, cy, cz, w, h, scale=1.0):
    """(cx,cy,cz) noktası karenin ortasına gelir; w,h piksel."""
    co = sc.camera; d = Vector((1, 1, math.tan(math.radians(30)) * math.sqrt(2))).normalized()
    co.location = Vector((cx, cy, cz)) + d * 40; co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); co.data.clip_end = 100
    sc.render.resolution_x = round(w * scale); sc.render.resolution_y = round(h * scale); sc.render.resolution_percentage = 100
    co.data.ortho_scale = max(w, h) / S

_m = {}
def lin(h):
    h = h.lstrip('#'); v = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in v) + (1,)
def mat(color, rough=.55, metal=0, emit=0, alpha=1):
    k = (color, rough, metal, emit, alpha)
    if k in _m: return _m[k]
    m = bpy.data.materials.new(str(k)); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = lin(color); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = lin(color); b.inputs['Emission Strength'].default_value = emit
    if alpha < 1: b.inputs['Alpha'].default_value = alpha
    _m[k] = m; return m
def clear_mats(): _m.clear()

def _fin(o, m, parent):
    o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    if parent: o.parent = parent
    return o
def box(x, y, z, sx, sy, sz, m, r=.03, parent=None, rot=(0, 0, 0), seg=3):
    """Merkezi (x,y,z) olan yuvarlatılmış kutu."""
    import bmesh
    me = bpy.data.meshes.new('b'); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    r = min(r, sx * .49, sy * .49, sz * .49)
    if r > 0: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, profile=.5, affect='EDGES')
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('b', me); bpy.context.scene.collection.objects.link(o); o.location = (x, y, z); o.rotation_euler = rot
    return _fin(o, m, parent)
def ball(x, y, z, sx, sy, sz, m, parent=None, rot=(0, 0, 0), sub=3):
    import bmesh
    me = bpy.data.meshes.new('s'); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=.5); bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('s', me); bpy.context.scene.collection.objects.link(o); o.location = (x, y, z); o.rotation_euler = rot
    return _fin(o, m, parent)
def cyl(x, y, z, r1, r2, h, m, parent=None, rot=(0, 0, 0), bev=.015, seg=28):
    import bmesh
    me = bpy.data.meshes.new('c'); bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=max(r2, 1e-4), depth=h)
    if bev: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-5], offset=min(bev, h * .4, max(r1, r2) * .4), segments=2, profile=.5, affect='EDGES')
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('c', me); bpy.context.scene.collection.objects.link(o); o.location = (x, y, z); o.rotation_euler = rot
    return _fin(o, m, parent)
def joint(x, y, z, parent=None):
    o = bpy.data.objects.new('j', None); bpy.context.scene.collection.objects.link(o); o.location = (x, y, z); o.parent = parent; return o
def catcher(size=30):
    me = bpy.data.meshes.new('g'); a = size / 2; me.from_pydata([(-a, -a, 0), (a, -a, 0), (a, a, 0), (-a, a, 0)], [], [(0, 1, 2, 3)])
    o = bpy.data.objects.new('g', me); bpy.context.scene.collection.objects.link(o); o.is_shadow_catcher = True; return o
def drop(o):
    for c in list(o.children): drop(c)
    bpy.data.objects.remove(o, do_unlink=True)
def shot(path):
    sc = bpy.context.scene; sc.render.filepath = path; bpy.ops.render.render(write_still=True)
