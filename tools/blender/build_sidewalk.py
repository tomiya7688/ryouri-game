"""歩道の小物（自転車・ゴミ箱・A 型看板・のぼり）を Blender で作り、GLB と当たり判定 JSON を書き出す。

実行: blender -b --factory-startup --python tools/blender/build_sidewalk.py -- <出力フォルダ>
座標はゲームと同じ（x 横、y 高さ、z 奥行き）。Blender 内では Blender の X = x、Y = -z、Z = y。

看板の文字と、のぼりの色・文字は JS 側で貼る。Blender 側は面の名前（aboard_N, nobori_N）だけ付ける。
"""
import bpy, json, math, os, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '.'
bpy.ops.wm.read_factory_settings(use_empty=True)


def bl(x, y, z):
    return (x, -z, y)


def mat(name, color, rough=0.9, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1.0)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def cube(x0, x1, y0, y1, z0, z1, m, name=None):
    """JS 座標の直方体（各軸の最小と最大）。"""
    cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
    bpy.ops.mesh.primitive_cube_add(size=1, location=bl(cx, cy, cz))
    o = bpy.context.object
    o.scale = (x1 - x0, z1 - z0, y1 - y0)   # Blender の Y が奥行き（-z）、Z が高さ
    o.data.materials.append(m)
    if name:
        o.name = name
    return o


def tube(p0, p1, r, m):
    """JS 座標の2点を結ぶ円柱。"""
    a = Vector(bl(*p0)); b = Vector(bl(*p1))
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=r, depth=d.length, location=(a + b) / 2)
    o = bpy.context.object
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    o.data.materials.append(m)
    return o


TYRE = mat('tyre', (0.11, 0.11, 0.11), 0.9)
STEEL = mat('steel', (0.6, 0.62, 0.65), 0.4, 0.5)
SEAT = mat('seat', (0.13, 0.13, 0.13), 0.7)
BIN_GREEN = mat('bin_green', hex_rgb('#2f6f4f'), 0.6)
BIN_BLUE = mat('bin_blue', hex_rgb('#2b5f8a'), 0.6)
WOOD = mat('wood', (0.54, 0.42, 0.28), 0.9)
FRAME = {k: mat('bike_' + k, hex_rgb(v), 0.5, 0.2) for k, v in
         {'blue': '#2b5f8a', 'red': '#b8422e', 'black': '#3d3d3d'}.items()}


def bicycle(x, z, frame_mat):
    # 車輪：JS の XY 平面（x と y で広がる）→ Blender の XZ 平面
    for dx in (-0.5, 0.5):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.31, minor_radius=0.025,
                                         major_segments=16, minor_segments=6,
                                         location=bl(x + dx, 0.33, z))
        bpy.context.object.rotation_euler = (math.radians(90), 0, 0)
        bpy.context.object.data.materials.append(TYRE)
    tube((x - 0.05, 0.6, z), (x + 0.2, 0.6, z), 0.025, frame_mat)
    tube((x + 0.15, 0.62, z), (x + 0.45, 0.82, z), 0.025, frame_mat)   # ハンドル側
    tube((x, 0.42, z), (x - 0.36, 0.85, z), 0.025, frame_mat)          # 座席へ
    tube((x - 0.05, 0.6, z), (x - 0.36, 0.85, z), 0.02, frame_mat)
    tube((x, 0.42, z), (x + 0.45, 0.82, z), 0.02, frame_mat)
    cube(x - 0.46, x - 0.26, 0.83, 0.88, z - 0.06, z + 0.06, SEAT)


def bin_can(x, z, m):
    cube(x - 0.25, x + 0.25, 0.0, 0.8, z - 0.25, z + 0.25, m)


def aboard(idx, x, z):
    # 2 枚の板を A 型に開く。面は JS 側で文字を貼る（名前 aboard_N）
    for s in (-1, 1):
        bpy.ops.mesh.primitive_cube_add(size=1, location=bl(x, 0.42, z))
        o = bpy.context.object
        o.scale = (0.5, 0.03, 0.85)
        o.rotation_euler = (s * 0.22, 0, 0)
        o.data.materials.append(WOOD)
        o.name = f'aboard_{idx}' if s > 0 else f'aboard_{idx}_back'


def nobori(idx, x, z, pole_color):
    tube((x, 0, z), (x, 3.6, z), 0.03, STEEL)
    bpy.ops.mesh.primitive_plane_add(size=1, location=bl(x + 0.4, 2.6, z))
    o = bpy.context.object
    o.rotation_euler = (math.radians(90), 0, 0)
    o.scale = (0.7, 1.9, 1)   # 平面の高さはローカル Y。回転後に Blender の Z（高さ）になる
    o.name = f'nobori_{idx}'
    o.data.materials.append(mat(f'nobori_base_{idx}', pole_color, 0.7))


BICYCLES = [(-19, 0.6, 'blue'), (1.5, 1.2, 'red'), (15, 0.4, 'black')]
BINS = [(0.5, -3.4, BIN_GREEN), (-4, -3.4, BIN_BLUE)]
ABOARDS = [(-5, 2.5), (13, 3.8)]
NOBORI = [(-20, -1.6), (8, -1.2), (19, -1.4)]

for x, z, k in BICYCLES:
    bicycle(x, z, FRAME[k])
for x, z, m in BINS:
    bin_can(x, z, m)
for i, (x, z) in enumerate(ABOARDS):
    aboard(i, x, z)
for i, (x, z) in enumerate(NOBORI):
    nobori(i, x, z, (0.5, 0.5, 0.5))

os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'street_sidewalk.glb'), export_format='GLB', use_selection=False)

colliders = []
for x, z, _ in BINS:
    colliders.append({'minX': x - 0.25, 'maxX': x + 0.25, 'minZ': z - 0.25, 'maxZ': z + 0.25})
for x, z in ABOARDS:
    colliders.append({'minX': x - 0.3, 'maxX': x + 0.3, 'minZ': z - 0.15, 'maxZ': z + 0.15})
with open(os.path.join(OUT, 'street_sidewalk.json'), 'w', encoding='utf-8') as f:
    json.dump({'colliders': colliders, 'aboards': ABOARDS, 'nobori': NOBORI}, f, ensure_ascii=False, indent=1)
print('exported sidewalk:', len(BICYCLES), 'bicycles', len(BINS), 'bins', len(ABOARDS), 'aboards', len(NOBORI), 'nobori')
