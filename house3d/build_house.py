# Blender (headless) script: 110 Evergreen Ave, Lynbrook, modeled from the street photo for a realistic three.js view.
# Brick 1st floor, navy shingle 2nd floor with tan shutters, brown pent roof between floors, low hip roof with gutters,
# recessed windows (boolean-cut), wood door up a concrete stoop with a black rail, hedges and shrubs, walk, driveway,
# white vinyl fence, street, and two simplified neighbor houses for context.
# Every mesh gets UVs in meters (world box mapping) so the viewer can tile real-scale textures; glass, doors and
# shutters get 0..1 per-face UVs so a single picture fits each one.
# Run: blender -b --factory-startup -P build_house.py -- out.glb
# Tappable parts by name prefix: Basement*, Floor1*, Floor2*, Roof*, Stoop*. Yard*, Nbr* are scenery.
import bpy, bmesh, sys, math, random
from mathutils import Vector, noise

random.seed(110)
out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'house.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def mat(name, hexcol, rough=0.85, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    h = hexcol.lstrip('#'); rgb = tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    lin = tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb)
    b.inputs['Base Color'].default_value = (*lin, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m

# Colors are multiplied with the viewer's textures, so textured materials stay near white.
M = {
  'brick': mat('Brick', '#FFFFFF', 0.9), 'navy': mat('Shingle_Navy', '#FFFFFF', 0.85), 'found': mat('Foundation', '#FFFFFF', 0.95),
  'trim': mat('Trim', '#F4F2EC', 0.45), 'cream': mat('Fascia', '#E8DEC4', 0.6), 'shutter': mat('Shutter', '#FFFFFF', 0.7),
  'roof': mat('Roof', '#FFFFFF', 0.9), 'glass': mat('Glass', '#FFFFFF', 0.08), 'door': mat('Door', '#FFFFFF', 0.5),
  'step': mat('Concrete', '#FFFFFF', 0.95), 'rail': mat('Rail', '#161616', 0.45, 0.6), 'lamp': mat('Lamp', '#F4E7C4', 0.3),
  'brass': mat('Brass', '#B08D57', 0.35, 0.9), 'hedge': mat('Hedge', '#FFFFFF', 0.95), 'lawn': mat('Lawn', '#FFFFFF', 1.0),
  'walk': mat('Walk', '#FFFFFF', 0.95), 'drive': mat('Asphalt', '#FFFFFF', 0.95), 'fence': mat('Vinyl_Fence', '#F2F2EE', 0.45),
  'gutter': mat('Gutter', '#EDE7D8', 0.4, 0.3), 'mailbox': mat('Mailbox', '#1E1E1E', 0.4, 0.5), 'bark': mat('Bark', '#FFFFFF', 1.0),
  'leaf': mat('Leaves', '#FFFFFF', 0.9), 'vinyl': mat('Vinyl', '#FFFFFF', 0.55), 'roofg': mat('Roof_Gray', '#FFFFFF', 0.9),
  'nbrick': mat('Brick', '#FFFFFF', 0.9), 'road': mat('Asphalt', '#FFFFFF', 0.95), 'ac': mat('Metal', '#C9CBCB', 0.5, 0.6),
}
FIT = {'Glass', 'Door', 'Shutter'}

def box(name, size, loc, material=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if material: o.data.materials.append(material)
    return o

def bushy(name, r, loc, material, sz=1.0, rough=0.22, sub=2):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=loc)
    o = bpy.context.active_object; o.name = name
    seed = Vector((random.random() * 50, random.random() * 50, random.random() * 50))
    for v in o.data.vertices:
        n = v.co.normalized()
        d = noise.noise(v.co * (2.2 / r) + seed) * rough + noise.noise(v.co * (6 / r) + seed) * rough * 0.35
        v.co = v.co + n * d * r
        v.co.z *= sz
    o.data.materials.append(material)
    return o

def hedge_box(name, size, loc, material):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=5, use_grid_fill=True)
    seed = Vector((random.random() * 50, random.random() * 50, 0))
    for v in bm.verts:
        if v.co.z < -size[2] / 2 + 0.01: continue
        v.co += v.normal * (noise.noise(v.co * 3 + seed) * 0.09 + 0.04)
    bm.to_mesh(o.data); bm.free()
    o.data.materials.append(material)
    return o

def join(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join(); j = bpy.context.active_object; j.name = name
    return j

def cut(target, cutters):
    for c in cutters:
        m = target.modifiers.new('cut', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = c; m.solver = 'EXACT'
        bpy.context.view_layer.objects.active = target
        bpy.ops.object.modifier_apply(modifier=m.name)
        bpy.data.objects.remove(c, do_unlink=True)

# X = width along the street, Y = depth, Z = up. Front faces -Y.
W, D = 8.2, 10.0
FY = -D / 2
B1 = 0.9
F1 = (B1, B1 + 2.8)
F2 = (F1[1], F1[1] + 2.7)
ROOF_H = 2.1
REC = 0.11   # window recess depth

found = box('Basement', (W, D, B1), (0, 0, B1 / 2), M['found'])
f1 = box('Floor1', (W, D, F1[1] - F1[0]), (0, 0, sum(F1) / 2), M['brick'])
f2 = box('Floor2', (W, D, F2[1] - F2[0]), (0, 0, sum(F2) / 2), M['navy'])

def window(x, y, z, w, h, face, cutters, shutters=False, mull=1, sill=True):
    """Recessed window: a hole cut into the wall, glass at the back of the recess, white frame, mullions, sill."""
    parts = []
    if face in ('front', 'back'):
        s = -1 if face == 'front' else 1            # outward direction along Y
        cutters.append(box('cut', (w, REC * 2, h), (x, y, z)))
        gy = y - s * REC
        parts.append(box('g', (w, 0.03, h), (x, gy, z), M['glass']))
        fw = 0.09
        for dx in (-1, 1):
            parts.append(box('fr', (fw, REC + 0.04, h + 2 * fw), (x + dx * (w / 2 + fw / 2 - 0.02), y + s * 0.0 - s * REC / 2 + s * 0.02, z), M['trim']))
        for dz in (-1, 1):
            parts.append(box('fr', (w + 2 * fw, REC + 0.04, fw), (x, y - s * REC / 2 + s * 0.02, z + dz * (h / 2 + fw / 2 - 0.02)), M['trim']))
        parts.append(box('rail', (w, 0.05, 0.05), (x, gy + s * 0.03, z + 0.04), M['trim']))   # meeting rail (double-hung)
        for i in range(1, mull + 1):
            parts.append(box('m', (0.045, 0.04, h), (x - w / 2 + i * w / (mull + 1), gy + s * 0.03, z), M['trim']))
        if sill:
            parts.append(box('sill', (w + 0.32, 0.12, 0.06), (x, y + s * 0.05, z - h / 2 - 0.08), M['trim']))
        if shutters:
            for sx in (-1, 1):
                parts.append(box('sh', (0.4, 0.04, h + 0.14), (x + sx * (w / 2 + 0.33), y + s * 0.03, z), M['shutter']))
    else:
        s = -1 if face == 'left' else 1
        cutters.append(box('cut', (REC * 2, w, h), (x, y, z)))
        gx = x - s * REC
        parts.append(box('g', (0.03, w, h), (gx, y, z), M['glass']))
        fw = 0.09
        for dy in (-1, 1):
            parts.append(box('fr', (REC + 0.04, fw, h + 2 * fw), (x - s * REC / 2 + s * 0.02, y + dy * (w / 2 + fw / 2 - 0.02), z), M['trim']))
        for dz in (-1, 1):
            parts.append(box('fr', (REC + 0.04, w + 2 * fw, fw), (x - s * REC / 2 + s * 0.02, y, z + dz * (h / 2 + fw / 2 - 0.02)), M['trim']))
        parts.append(box('rail', (0.05, w, 0.05), (gx + s * 0.03, y, z + 0.04), M['trim']))
        parts.append(box('sill', (0.12, w + 0.3, 0.06), (x + s * 0.05, y, z - h / 2 - 0.08), M['trim']))
    return parts

# ---- 2nd floor windows ----
z2 = sum(F2) / 2 + 0.12
c2, w2 = [], []
for x in (-1.95, 1.95):
    w2 += window(x, FY, z2, 1.5, 1.2, 'front', c2, shutters=True)
    w2 += window(x, D / 2, z2, 1.1, 1.15, 'back', c2, mull=0)
for y in (-2.5, 2.3):
    w2 += window(-W / 2, y, z2, 0.95, 1.15, 'left', c2)
    w2 += window(W / 2, y, z2, 0.95, 1.15, 'right', c2)
cut(f2, c2); join('Floor2_Windows', w2)

# ---- 1st floor: wide triple window (left), door (center-right), small window (right) ----
z1 = sum(F1) / 2 + 0.12
DX = 0.95
c1, w1 = [], []
w1 += window(-1.75, FY, z1, 2.55, 1.4, 'front', c1, mull=2)
w1 += window(2.75, FY, z1 + 0.12, 1.0, 1.15, 'front', c1, mull=0)
for y in (-2.5, 0.4, 3.0):
    w1 += window(-W / 2, y, z1, 0.95, 1.2, 'left', c1)
for y in (-2.5, 3.6):
    w1 += window(W / 2, y, z1, 0.95, 1.2, 'right', c1)
w1 += window(-1.5, D / 2, z1, 1.2, 1.2, 'back', c1)
# door opening
c1.append(box('cut', (1.0, REC * 2, 2.12), (DX, FY, B1 + 1.06)))
c1.append(box('cut', (1.0, REC * 2, 2.08), (W / 2, 1.9, B1 + 1.04)) if False else box('cut', (REC * 2, 0.95, 2.08), (W / 2, 1.9, B1 + 1.04)))
# soldier-course brick lintels over the front openings
lint = [box('lt', (2.55 + 0.3, 0.03, 0.12), (-1.75, FY - 0.015, z1 + 0.7 + 0.15), M['brick']),
        box('lt', (1.0 + 0.3, 0.03, 0.12), (2.75, FY - 0.015, z1 + 0.12 + 0.58 + 0.15), M['brick'])]
cut(f1, c1); join('Floor1_Windows', w1)
join('Floor1_Lintels', lint)

door_parts = [box('d', (0.92, 0.05, 2.08), (DX, FY + REC - 0.02, B1 + 1.04), M['door']),
              box('jl', (0.08, REC + 0.04, 2.16), (DX - 0.5, FY + REC / 2 - 0.02, B1 + 1.08), M['trim']),
              box('jr', (0.08, REC + 0.04, 2.16), (DX + 0.5, FY + REC / 2 - 0.02, B1 + 1.08), M['trim']),
              box('jt', (1.08, REC + 0.04, 0.08), (DX, FY + REC / 2 - 0.02, B1 + 2.14), M['trim']),
              box('knob', (0.06, 0.06, 0.06), (DX + 0.34, FY + REC - 0.06, B1 + 1.0), M['brass']),
              box('lamp', (0.16, 0.12, 0.28), (DX - 0.78, FY - 0.07, B1 + 1.75), M['lamp']),
              box('lampcap', (0.2, 0.15, 0.04), (DX - 0.78, FY - 0.08, B1 + 1.91), M['mailbox']),
              box('mail', (0.36, 0.1, 0.3), (DX + 0.82, FY - 0.06, B1 + 1.45), M['mailbox']),
              box('num', (0.22, 0.02, 0.12), (DX + 0.82, FY - 0.01, B1 + 1.75), M['brass'])]
join('Floor1_Door', door_parts)

# pent roof between floors across the front, cream fascia under it
pz = F1[1]; po = 0.75
pbm = bmesh.new()
pv = [pbm.verts.new(p) for p in [(-W / 2 - 0.15, FY, pz + 0.38), (W / 2 + 0.15, FY, pz + 0.38), (W / 2 + 0.15, FY - po, pz - 0.04), (-W / 2 - 0.15, FY - po, pz - 0.04)]]
pbm.faces.new(pv)
me = bpy.data.meshes.new('Roof_Pent'); pbm.to_mesh(me); pbm.free()
pent = bpy.data.objects.new('Roof_Pent', me); scene.collection.objects.link(pent); me.materials.append(M['roof'])
mod = pent.modifiers.new('solid', 'SOLIDIFY'); mod.thickness = 0.06; mod.offset = 1
bpy.context.view_layer.objects.active = pent; pent.select_set(True); bpy.ops.object.modifier_apply(modifier='solid')
join('Floor1_Fascia', [box('fa', (W + 0.3, 0.05, 0.22), (0, FY - po, pz - 0.14), M['cream']),
                       box('so', (W + 0.3, po, 0.03), (0, FY - po / 2, pz - 0.24), M['cream']),
                       box('se', (0.05, po, 0.3), (-W / 2 - 0.15, FY - po / 2, pz - 0.1), M['cream']),
                       box('se', (0.05, po, 0.3), (W / 2 + 0.15, FY - po / 2, pz - 0.1), M['cream']),
                       box('band', (W + 0.04, D + 0.04, 0.1), (0, 0, pz), M['cream'])])

# hip roof
bm = bmesh.new()
ov = 0.45; z0 = F2[1]; z1r = z0 + ROOF_H; hw = W / 2 + ov; hd = D / 2 + ov
v = [bm.verts.new(p) for p in [(-hw, -hd, z0), (hw, -hd, z0), (hw, hd, z0), (-hw, hd, z0), (0, -hd + hw, z1r), (0, hd - hw, z1r)]]
for f in [(0, 1, 4), (1, 2, 5, 4), (2, 3, 5), (3, 0, 4, 5), (0, 3, 2, 1)]:
    bm.faces.new([v[i] for i in f])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me = bpy.data.meshes.new('Roof'); bm.to_mesh(me); bm.free()
roof = bpy.data.objects.new('Roof', me); scene.collection.objects.link(roof); me.materials.append(M['roof'])
mod = roof.modifiers.new('solid', 'SOLIDIFY'); mod.thickness = 0.1
bpy.context.view_layer.objects.active = roof; roof.select_set(True); bpy.ops.object.modifier_apply(modifier='solid')
# ridge + hip caps (slightly raised strips)
caps = [box('ridge', (0.22, (hd - hw) * 2 + 0.1, 0.06), (0, 0, z1r + 0.03), M['roof'])]
for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
    a = Vector((sx * hw, sy * hd, z0 + 0.1)); b = Vector((0, sy * (hd - hw), z1r + 0.1)); d = (b - a).normalized()
    side = d.cross(Vector((0, 0, 1))).normalized() * 0.11; upv = side.cross(d).normalized() * 0.05
    if upv.z < 0: upv = -upv
    cb = bmesh.new()
    vs = [cb.verts.new(p) for p in (a - side, a + side, b + side, b - side, a - side + upv, a + side + upv, b + side + upv, b - side + upv)]
    for f in ((0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)):
        cb.faces.new([vs[i] for i in f])
    bmesh.ops.recalc_face_normals(cb, faces=cb.faces)
    cm = bpy.data.meshes.new('hip'); cb.to_mesh(cm); cb.free(); cm.materials.append(M['roof'])
    co = bpy.data.objects.new('hip', cm); scene.collection.objects.link(co); caps.append(co)
join('Roof_Caps', caps)
# fascia + soffit + gutters on all four eaves, downspouts at the corners
g = [box('rf', (W + 2 * ov, 0.04, 0.2), (0, -hd, z0 - 0.08), M['cream']), box('rb', (W + 2 * ov, 0.04, 0.2), (0, hd, z0 - 0.08), M['cream']),
     box('rl', (0.04, D + 2 * ov, 0.2), (-hw, 0, z0 - 0.08), M['cream']), box('rr', (0.04, D + 2 * ov, 0.2), (hw, 0, z0 - 0.08), M['cream']),
     box('sof', (W + 2 * ov, D + 2 * ov, 0.03), (0, 0, z0 - 0.18), M['cream'])]
g += [box('gf', (W + 2 * ov + 0.1, 0.13, 0.12), (0, -hd - 0.07, z0 - 0.08), M['gutter']), box('gb', (W + 2 * ov + 0.1, 0.13, 0.12), (0, hd + 0.07, z0 - 0.08), M['gutter']),
      box('gl', (0.13, D + 2 * ov, 0.12), (-hw - 0.07, 0, z0 - 0.08), M['gutter']), box('gr', (0.13, D + 2 * ov, 0.12), (hw + 0.07, 0, z0 - 0.08), M['gutter'])]
for sx in (-1, 1):
    g.append(box('ds', (0.08, 0.06, z0 - 0.1), (sx * (W / 2 + 0.06), FY + 0.06, (z0 - 0.1) / 2), M['gutter']))
    g.append(box('dsb', (0.08, 0.06, 0.4), (sx * (W / 2 + 0.06), FY - 0.06, z0 - 0.2), M['gutter']))
    g.append(box('ds', (0.08, 0.06, z0 - 0.1), (sx * (W / 2 + 0.06), D / 2 - 0.06, (z0 - 0.1) / 2), M['gutter']))
join('Roof_Gutters', g)

join('Basement_Windows', [box('bw', (0.04, 0.8, 0.3), (x, y, 0.55), M['glass']) for x in (-W / 2 - 0.02, W / 2 + 0.02) for y in (-2.0, 2.4)] +
     [box('bwf', (0.03, 0.9, 0.4), (x * 1.0, y, 0.55), M['trim']) for x in (-W / 2 - 0.01, W / 2 + 0.01) for y in (-2.0, 2.4)])

# front stoop: landing + 4 steps, black rail on the right
NS, RISE, RUN, land_d = 5, B1 / 5, 0.3, 1.0
st = [box('land', (1.7, land_d, B1), (DX, FY - land_d / 2, B1 / 2), M['step']),
      box('nose', (1.74, 0.06, 0.04), (DX, FY - land_d - 0.0, B1 - 0.02), M['step'])]
for i in range(1, NS):
    h = B1 - i * RISE
    st.append(box('s', (1.7, RUN, h), (DX, FY - land_d - (i - 0.5) * RUN, h / 2), M['step']))
yb = FY - land_d - (NS - 1) * RUN
for rx in (DX + 0.78,):
    for yy, zz in ((FY - 0.08, B1), (FY - land_d + 0.04, B1), (yb + 0.08, RISE)):
        st.append(box('post', (0.045, 0.045, 0.92), (rx, yy, zz + 0.46), M['rail']))
    st.append(box('top', (0.05, land_d, 0.04), (rx, FY - land_d / 2, B1 + 0.92), M['rail']))
    dy, dz = (FY - land_d) - yb, B1 - RISE
    r = box('slope', (0.05, math.hypot(dy, dz), 0.04), (rx, ((FY - land_d) + yb) / 2, (B1 + RISE) / 2 + 0.92), M['rail'])
    r.rotation_euler = (math.atan2(dz, dy), 0, 0)
    bpy.context.view_layer.objects.active = r; bpy.ops.object.select_all(action='DESELECT'); r.select_set(True)
    bpy.ops.object.transform_apply(rotation=True); st.append(r)
    for k in range(1, 8):  # balusters along the landing
        st.append(box('bal', (0.02, 0.02, 0.9), (rx, FY - 0.08 - k * (land_d - 0.12) / 8, B1 + 0.46), M['rail']))
join('Stoop', st)

# side entrance for the 2nd floor tenant, off the driveway
join('Floor2_Door', [box('d', (0.05, 0.9, 2.04), (W / 2 - REC + 0.02, 1.9, B1 + 1.02), M['door']),
                     box('jt', (REC + 0.04, 1.06, 0.08), (W / 2 - REC / 2 + 0.02, 1.9, B1 + 2.1), M['trim'])] +
                    [box('s', (0.6, 1.3, B1 - i * 0.3), (W / 2 + 0.3 + i * 0.3, 1.9, (B1 - i * 0.3) / 2), M['step']) for i in range(3)] +
                    [box('lamp', (0.12, 0.14, 0.24), (W / 2 + 0.07, 2.55, B1 + 1.8), M['lamp'])])

# ---- yard ----
YF = FY - 8.0
DRX = W / 2 + 1.9
yard = [box('lawn', (DRX - 1.5 + 7.0, FY - YF, 0.06), ((-7.0 + DRX - 1.5) / 2, (FY + YF) / 2, 0.03), M['lawn']),
        box('lawnside', (2.6, D + 3, 0.06), (-W / 2 - 1.3, 1.5, 0.03), M['lawn']),
        box('lawnback', (DRX - 1.5 + 7.0, 6, 0.06), ((-7.0 + DRX - 1.5) / 2, D / 2 + 3, 0.03), M['lawn'])]
yard.append(box('walk', (1.2, yb - YF, 0.085), (DX, (YF + yb) / 2, 0.042), M['walk']))
yard.append(box('sidewalk', (40, 1.5, 0.09), (0, YF - 0.75, 0.045), M['walk']))
yard.append(box('strip', (40, 1.6, 0.06), (0, YF - 2.3, 0.03), M['lawn']))
yard.append(box('curb', (40, 0.2, 0.16), (0, YF - 3.2, 0.08), M['step']))
yard.append(box('road', (40, 8, 0.05), (0, YF - 7.3, 0.0), M['road']))
yard.append(box('drive', (3.0, D + 10.5, 0.07), (DRX, (YF + D / 2 + 2.5) / 2, 0.035), M['drive']))
yard.append(box('apron', (3.6, 3.1, 0.07), (DRX, YF - 2.0, 0.035), M['drive']))
yard.append(box('edge', (0.14, FY - YF + 0.5, 0.12), (DRX - 1.57, (FY + YF) / 2, 0.06), M['step']))
# white vinyl privacy fence along the right of the driveway, with a gate at the back
FX = DRX + 1.7
for y in [FY + 1.0 + i * 1.83 for i in range(9)]:
    yard.append(box('fp', (0.13, 0.13, 1.85), (FX, y, 0.92), M['fence']))
    yard.append(box('fcap', (0.17, 0.17, 0.06), (FX, y, 1.87), M['fence']))
yard.append(box('fence', (0.05, 1.83 * 8, 1.55), (FX, FY + 1.0 + 1.83 * 4, 0.85), M['fence']))
yard.append(box('frail', (0.09, 1.83 * 8, 0.09), (FX, FY + 1.0 + 1.83 * 4, 1.66), M['fence']))
yard.append(box('gate', (FX - W / 2 - 0.1, 0.05, 1.5), ((W / 2 + FX) / 2, D / 2 + 0.7, 0.8), M['fence']))
# hedges and shrubs as in the photo
yard.append(hedge_box('hedge', (2.5, 0.85, 0.75), (-1.55, FY - 0.65, 0.42), M['hedge']))
yard.append(hedge_box('hedge2', (0.9, 0.7, 0.5), (-3.55, FY - 0.55, 0.3), M['hedge']))
yard.append(bushy('shrub', 0.85, (-W / 2 - 0.45, FY - 0.3, 1.05), M['hedge'], 1.55))
yard.append(bushy('shrub_r', 0.5, (2.55, FY - 0.55, 0.55), M['hedge'], 1.3))
yard.append(bushy('shrub_r2', 0.4, (3.35, FY - 0.45, 0.42), M['hedge'], 1.1))
yard.append(bushy('shrub_side', 0.6, (-W / 2 - 0.8, 1.5, 0.55), M['hedge'], 1.0))
join('Yard', yard)

def tree(name, x, y, h, r):
    parts = [bushy('trunk', 0.2, (x, y, h * 0.3), M['bark'], 1.0, 0.05, 2)]
    t = parts[0]; t.scale = (1, 1, h * 0.3 / 0.2); bpy.ops.object.transform_apply(scale=True)
    for i in range(6):
        a = i / 6 * math.tau
        parts.append(bushy('c', r * random.uniform(0.55, 0.75), (x + math.cos(a) * r * 0.55, y + math.sin(a) * r * 0.55, h * 0.62 + random.uniform(-0.3, 0.5)), M['leaf'], 0.85, 0.28))
    parts.append(bushy('c', r * 0.8, (x, y, h * 0.8), M['leaf'], 0.85, 0.28))
    return join(name, parts)
tree('Yard_Tree1', FX + 2.6, FY - 1.5, 5.2, 2.0)
tree('Yard_Tree2', -W / 2 - 5.5, D / 2 + 3.5, 6.5, 2.6)

# ---- neighbor houses: left out (the owner asked for the house alone); neighbor() kept for reference ----
def neighbor(name, cx, w, d, h1, h2, brick_front=False):
    p = [box('w', (w, d, h1 + h2), (cx, 0.5, (h1 + h2) / 2 + 0.6), M['vinyl']),
         box('f', (w, d, 0.6), (cx, 0.5, 0.3), M['found'])]
    if brick_front:
        p.append(box('b', (w + 0.04, 0.05, h1), (cx, -d / 2 + 0.5 - 0.02, h1 / 2 + 0.6), M['nbrick']))
    for zz in (0.6 + h1 / 2 + 0.1, 0.6 + h1 + h2 / 2 + 0.1):
        for xx in (-w / 4, w / 4):
            p.append(box('g', (1.1, 0.05, 1.25), (cx + xx, -d / 2 + 0.5 - 0.05, zz), M['glass']))
            p.append(box('t', (1.26, 0.03, 1.41), (cx + xx, -d / 2 + 0.5 - 0.035, zz), M['trim']))
        for yy in (-d / 4, d / 4):
            for sx in (-1, 1):
                p.append(box('g', (0.05, 1.0, 1.2), (cx + sx * (w / 2 + 0.03), yy + 0.5, zz), M['glass']))
                p.append(box('t', (0.03, 1.16, 1.36), (cx + sx * (w / 2 + 0.02), yy + 0.5, zz), M['trim']))
    zt = 0.6 + h1 + h2
    rb = bmesh.new(); o2 = 0.35
    vv = [rb.verts.new(q) for q in [(cx - w / 2 - o2, -d / 2 + 0.5 - o2, zt), (cx + w / 2 + o2, -d / 2 + 0.5 - o2, zt), (cx + w / 2 + o2, d / 2 + 0.5 + o2, zt),
                                     (cx - w / 2 - o2, d / 2 + 0.5 + o2, zt), (cx, -d / 2 + 0.5 - o2, zt + 2.2), (cx, d / 2 + 0.5 + o2, zt + 2.2)]]
    for f in [(0, 1, 4), (1, 2, 5, 4), (2, 3, 5), (3, 0, 4, 5), (0, 3, 2, 1)]:
        rb.faces.new([vv[i] for i in f])
    bmesh.ops.recalc_face_normals(rb, faces=rb.faces)
    me = bpy.data.meshes.new(name + 'R'); rb.to_mesh(me); rb.free()
    ro = bpy.data.objects.new(name + 'R', me); scene.collection.objects.link(ro); me.materials.append(M['roofg'])
    p.append(ro)
    return join(name, p)
# neighbor('NbrL', -W / 2 - 3.4 - 4.2, 8.4, 11, 2.8, 2.7, brick_front=True)
# neighbor('NbrR', FX + 1.6 + 4.3, 8.6, 11, 2.8, 2.7)

# ---- UVs: meters on every surface (u along the surface horizontally, v up/along slope); 0..1 per face for FIT materials ----
Z = Vector((0, 0, 1))
for o in [o for o in scene.objects if o.type == 'MESH']:
    while len(o.data.uv_layers) > 1: o.data.uv_layers.remove(o.data.uv_layers[-1])
    bm = bmesh.new(); bm.from_mesh(o.data)
    uvl = bm.loops.layers.uv.verify()
    mw = o.matrix_world; rot = mw.to_3x3()
    names = [s.material.name if s.material else '' for s in o.material_slots]
    for f in bm.faces:
        n = (rot @ f.normal).normalized()
        u = Z.cross(n)
        if u.length < 1e-3: u = Vector((1, 0, 0))
        u.normalize(); vdir = n.cross(u).normalized()
        uvs = []
        for lp in f.loops:
            p = mw @ lp.vert.co
            uvs.append((p.dot(u), p.dot(vdir)))
        mname = names[f.material_index] if f.material_index < len(names) else ''
        if mname.split('.')[0] in FIT:
            us = [a for a, _ in uvs]; vs = [b for _, b in uvs]
            du = (max(us) - min(us)) or 1; dv = (max(vs) - min(vs)) or 1
            uvs = [((a - min(us)) / du, (b - min(vs)) / dv) for a, b in uvs]
        for lp, uv in zip(f.loops, uvs):
            lp[uvl].uv = uv
    bm.to_mesh(o.data); bm.free()
    for poly in o.data.polygons:
        mn = names[poly.material_index].split('.')[0] if poly.material_index < len(names) else ''
        poly.use_smooth = mn in ('Hedge', 'Leaves', 'Bark')

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, export_materials='EXPORT',
                          export_normals=True, export_texcoords=True, export_cameras=False, export_lights=False)
print('EXPORTED', out, len([o for o in scene.objects]))
