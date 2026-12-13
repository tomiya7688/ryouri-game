"""歩道の小物（自転車・ゴミ箱・A 型看板・のぼり）を Blender で作り、GLB と当たり判定 JSON を書き出す。

実行: blender -b --factory-startup --python tools/blender/build_sidewalk.py -- <出力フォルダ>
座標はゲームと同じ（x 横、y 高さ、z 奥行き）。Blender 内では Blender の X = x、Y = -z、Z = y。

看板の文字と、のぼりの色・文字は JS 側で貼る。Blender 側は面の名前（aboard_N, nobori_N）だけ付ける。
"""
import bpy, json, math, os, sys
from mathutils import Vector, Quaternion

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


def slab(p0, p1, width, thick, m, name=None):
    """JS 座標の2点を結ぶ薄い板。幅は JS の x 方向、厚みは板の法線方向。"""
    a = Vector(bl(*p0)); b = Vector(bl(*p1))
    d = b - a
    bpy.ops.mesh.primitive_cube_add(size=1, location=(a + b) / 2)
    o = bpy.context.object
    o.scale = (width, d.length, thick)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 1, 0)).rotation_difference(d.normalized())
    o.data.materials.append(m)
    if name:
        o.name = name
    return o


def ball(p, r, m):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=12, ring_count=6, location=bl(*p))
    o = bpy.context.object
    o.data.materials.append(m)
    return o


TYRE = mat('tyre', (0.11, 0.11, 0.11), 0.9)
STEEL = mat('steel', (0.66, 0.68, 0.7), 0.35, 0.6)
SADDLE = mat('saddle', (0.08, 0.08, 0.08), 0.6)
RUBBER = mat('rubber', (0.05, 0.05, 0.05), 0.95)
BIN_GREEN = mat('bin_green', hex_rgb('#2f6f4f'), 0.6)
BIN_BLUE = mat('bin_blue', hex_rgb('#2b5f8a'), 0.6)
WOOD = mat('wood', (0.54, 0.42, 0.28), 0.9)
FRAME = {k: mat('bike_' + k, hex_rgb(v), 0.45, 0.25) for k, v in
         {'blue': '#2b5f8a', 'red': '#b8422e', 'black': '#2a2a2a'}.items()}

# 実物の寸法（シティサイクルの目安）: 車輪直径 0.66m、ホイールベース 1.0m、サドル高 0.85m、ハンドル高 1.05m
WHEEL_R = 0.33
HUB_Y = 0.36                 # 車輪の中心の高さ（地面から、タイヤ外径 0.66 m の半分に近い）


def wheel(cx, cy, cz):
    """車輪：タイヤ、リム、ハブ、スポーク。JS の XY 平面に立つ。"""
    bpy.ops.mesh.primitive_torus_add(major_radius=WHEEL_R - 0.03, minor_radius=0.03,
                                     major_segments=28, minor_segments=8,
                                     location=bl(cx, cy, cz))
    t = bpy.context.object
    t.rotation_euler = (math.radians(90), 0, 0)
    t.data.materials.append(TYRE)
    bpy.ops.mesh.primitive_torus_add(major_radius=WHEEL_R - 0.06, minor_radius=0.008,
                                     major_segments=28, minor_segments=4,
                                     location=bl(cx, cy, cz))
    r = bpy.context.object
    r.rotation_euler = (math.radians(90), 0, 0)
    r.data.materials.append(STEEL)
    for i in range(16):
        ang = 2 * math.pi * i / 16
        rim = (cx + (WHEEL_R - 0.06) * math.cos(ang), cy + (WHEEL_R - 0.06) * math.sin(ang), cz)
        tube((cx, cy, cz), rim, 0.0025, STEEL)   # スポーク
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.03, depth=0.07, location=bl(cx, cy, cz))
    bpy.context.object.rotation_euler = (math.radians(90), 0, 0)
    bpy.context.object.data.materials.append(STEEL)


def bicycle(x, z, frame_mat):
    rear = (x - 0.5, HUB_Y, z)
    front = (x + 0.5, HUB_Y, z)
    bb = (x - 0.05, HUB_Y + 0.02, z)          # ペダル軸
    seat_top = (x - 0.18, 0.9, z)             # シートチューブの上端
    head_bot = (x + 0.4, 0.84, z)             # ヘッドチューブの下
    head_top = (x + 0.42, 1.0, z)             # ヘッドチューブの上
    stem = (x + 0.36, 1.08, z)                # ステム（ハンドル軸）
    wheel(*rear)
    wheel(*front)
    # フレーム（ダイヤモンド型）
    tube(bb, seat_top, 0.022, frame_mat)                    # シートチューブ
    tube(seat_top, head_top, 0.02, frame_mat)               # トップチューブ
    tube(bb, head_bot, 0.024, frame_mat)                    # ダウンチューブ
    tube(head_bot, head_top, 0.026, frame_mat)              # ヘッドチューブ
    tube(bb, rear, 0.014, frame_mat)                        # チェーンステー
    tube(seat_top, rear, 0.012, frame_mat)                  # シートステー
    tube(head_bot, front, 0.013, STEEL)                     # フロントフォーク
    tube(head_top, stem, 0.016, STEEL)                      # ステム
    # ハンドル：ステムの先に横棒、両端にグリップ
    hb = (x + 0.36, 1.1, z)
    tube(stem, hb, 0.01, STEEL)
    tube((x + 0.33, 1.1, z - 0.27), (x + 0.33, 1.1, z + 0.27), 0.013, STEEL)
    tube((x + 0.33, 1.1, z - 0.27), (x + 0.2, 1.1, z - 0.27), 0.02, RUBBER)   # グリップ
    tube((x + 0.33, 1.1, z + 0.27), (x + 0.2, 1.1, z + 0.27), 0.02, RUBBER)
    # サドルとシートポスト
    tube(seat_top, (x - 0.22, 0.98, z), 0.014, STEEL)
    slab((x - 0.36, 0.99, z), (x - 0.1, 0.99, z), 0.14, 0.05, SADDLE)
    # クランクとペダル（左右）
    for sz in (-1, 1):
        crank_end = (bb[0] + 0.0, bb[1], z + sz * 0.1)
        tube(bb, crank_end, 0.012, STEEL)
        pedal = (bb[0], bb[1] - 0.0, z + sz * 0.13)
        slab((bb[0] - 0.05, bb[1] - 0.01, pedal[2]), (bb[0] + 0.05, bb[1] - 0.01, pedal[2]), 0.09, 0.02, RUBBER)
    ball(bb, 0.03, STEEL)


def bin_can(x, z, m):
    cube(x - 0.25, x + 0.25, 0.0, 0.8, z - 0.25, z + 0.25, m)


def aboard(idx, x, z):
    """A 型看板。2 枚の板が上で開き、足元（前後）で床に立つ。
    板は木の薄い箱。文字の面は板の両側に薄い平面を置き、JS 側で文字を貼る（名前 aboard_N_a / aboard_N_b）。
    平面は下から上へ向くように置く（文字が上向きに読める）。"""
    W, L, T = 0.6, 0.92, 0.025
    top = Vector(bl(x, 0.88, 0.0))
    for sgn, tag in ((1, 'a'), (-1, 'b')):
        foot = Vector(bl(x, 0.0, sgn * 0.42))
        d = top - foot
        center = (top + foot) / 2
        rot = Vector((0, 1, 0)).rotation_difference(d.normalized())
        # 木の板
        bpy.ops.mesh.primitive_cube_add(size=1, location=center)
        o = bpy.context.object
        o.scale = (W, L, T)
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = rot
        o.data.materials.append(WOOD)
        o.name = f'aboard_{idx}_wood_{tag}'
        # 文字の面（板の外側に 1 mm 離す）
        normal = rot @ Vector((0, 0, 1))
        if sgn < 0:
            normal = -normal
        face_center = center + normal * (T / 2 + 0.001)
        bpy.ops.mesh.primitive_plane_add(size=1, location=face_center)
        f = bpy.context.object
        f.scale = (W - 0.04, L - 0.06, 1)
        # 平面の上方向（ローカル Y）を、足元から頂点へ向ける
        f.rotation_mode = 'QUATERNION'
        f.rotation_quaternion = Vector((0, 1, 0)).rotation_difference((top - foot).normalized())
        if sgn < 0:
            # 反対側は、法線を外へ向けるため X 軸まわりに半回転
            f.rotation_quaternion = f.rotation_quaternion @ Quaternion((1, 0, 0), math.pi)
        f.data.materials.append(WOOD)
        f.name = f'aboard_{idx}_{tag}'
    # 開きを止める横棒（高さ 0.3m の位置で両方の板をつなぐ）
    zb = 0.42 * (1 - 0.3 / 0.88)
    tube((x - 0.3, 0.3, -zb), (x + 0.3, 0.3, -zb), 0.012, WOOD)
    tube((x - 0.3, 0.3, zb), (x + 0.3, 0.3, zb), 0.012, WOOD)


def nobori(idx, x, z, pole_color):
    tube((x, 0, z), (x, 3.6, z), 0.03, STEEL)
    bpy.ops.mesh.primitive_plane_add(size=1, location=bl(x + 0.4, 2.6, z))
    o = bpy.context.object
    o.rotation_euler = (math.radians(90), 0, 0)
    o.scale = (0.7, 1.9, 1)   # 平面の高さはローカル Y。回転後に Blender の Z（高さ）になる
    o.name = f'nobori_{idx}'
    o.data.materials.append(mat(f'nobori_base_{idx}', pole_color, 0.7))


BICYCLES = [(-19, -3.4, 'blue'), (1.5, -3.1, 'red'), (15, -3.6, 'black')]
BINS = [(0.5, -3.7, BIN_GREEN), (-4, -3.7, BIN_BLUE)]
ABOARDS = [(-5, -2.8), (13, -2.8)]
NOBORI = [(-20, -3.2), (8, -3.2), (19, -3.2)]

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
