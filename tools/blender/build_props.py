"""街路樹と店先の箱・植木鉢を Blender で作り、GLB と当たり判定の JSON を書き出す。

実行: blender -b --factory-startup --python tools/blender/build_props.py -- <出力フォルダ>
座標はゲームと同じ（x 横、y 高さ、z 奥行き）。Blender では Y = -z、Z = y に置く。
"""
import bpy, bmesh, json, math, os, random, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '.'
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)


def bl(x, y, z):
    """ゲームの座標を Blender の座標にする。"""
    return (x, -z, y)


def mat(name, color, rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    return m


BARK = mat('bark', (0.33, 0.24, 0.17), 1.0)
POT = mat('pot', (0.6, 0.32, 0.18), 0.9)
SOIL = mat('soil', (0.22, 0.15, 0.09), 1.0)
TUFT = mat('tuft', (0.5, 0.72, 0.28), 0.95)
LEAF_SHADOW = mat('leaf_shadow', (0.08, 0.16, 0.08), 1.0)
CRATE = [mat('crate_a', (0.9, 0.62, 0.23)), mat('crate_b', (0.44, 0.68, 0.29)), mat('crate_c', (0.95, 0.95, 0.93)), mat('crate_d', (0.85, 0.42, 0.23))]
CRATE_INNER = mat('crate_inner', (0.12, 0.1, 0.08), 1.0)
# 木ごとに 3〜4 色を選ぶ。黄緑・濃い緑・オリーブを混ぜて単色に見えないようにする
LEAF_PAL = [mat('leaf_mid', (0.31, 0.56, 0.23)), mat('leaf_light', (0.42, 0.66, 0.3)),
            mat('leaf_yellow', (0.6, 0.72, 0.26)), mat('leaf_dark', (0.16, 0.37, 0.17)),
            mat('leaf_olive', (0.36, 0.52, 0.2))]
CABBAGE = mat('cabbage', (0.45, 0.66, 0.3), 0.9)
DAIKON = mat('daikon', (0.95, 0.95, 0.92), 0.8)
CARROT = mat('carrot', (0.95, 0.45, 0.1), 0.8)
TOMATO = mat('tomato', (0.8, 0.12, 0.08), 0.5)


def shade_smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True


def box(center, size, material):
    """ゲーム座標の中心と全長（幅、高さ、奥行き）で直方体を作る。"""
    cx, cy, cz = center
    w, h, d = size
    bpy.ops.mesh.primitive_cube_add(size=1, location=bl(cx, cy, cz))
    o = bpy.context.active_object
    o.scale = (w, d, h)
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(material)
    return o


def lumpy_sphere(center, radius, material):
    """頂点をゆがめた球。葉の塊に見えるように、少しずつ位置を散らす。"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=radius, location=bl(*center))
    obj = bpy.context.active_object
    bm = bmesh.new(); bm.from_mesh(obj.data)
    for v in bm.verts:
        v.co += Vector((random.uniform(-0.18, 0.18), random.uniform(-0.18, 0.18), random.uniform(-0.18, 0.18))) * radius
    bm.to_mesh(obj.data); bm.free()
    obj.data.materials.append(material)
    shade_smooth(obj)
    return obj


TREE_LEAF_DARK = [mat(f'tl_dark_{i}', c, 0.85) for i, c in enumerate(
    [(0.14, 0.33, 0.16), (0.18, 0.40, 0.18), (0.22, 0.42, 0.20), (0.11, 0.27, 0.14)])]
TREE_LEAF_YG = [mat(f'tl_yg_{i}', c, 0.85) for i, c in enumerate(
    [(0.55, 0.70, 0.25), (0.62, 0.72, 0.30), (0.48, 0.64, 0.22)])]
BARK_DARK = mat('bark_dark', (0.18, 0.13, 0.09), 1.0)
GRATE_IRON = mat('tree_grate', (0.22, 0.23, 0.25), 0.5)


def stick(p0, p1, r0, r1, material):
    """ゲーム座標の2点を結ぶ細い円錐（枝、根）。p0 側が太い（r0）。"""
    a = Vector(bl(*p0)); b = Vector(bl(*p1))
    d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=r0, radius2=r1, depth=d.length, location=(a + b) / 2)
    o = bpy.context.active_object
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    o.data.materials.append(material)
    return o


def leaf_cluster(center, radius, material):
    """ふぞろいな葉の塊：縦横の比を変え、頂点を大きくゆがめる（球そのものに見えないように）。"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=radius, location=bl(*center))
    obj = bpy.context.active_object
    sx, sy, sz = random.uniform(0.8, 1.25), random.uniform(0.7, 1.0), random.uniform(0.8, 1.25)
    bm = bmesh.new(); bm.from_mesh(obj.data)
    for v in bm.verts:
        jitter = Vector((random.uniform(-0.28, 0.28), random.uniform(-0.28, 0.28), random.uniform(-0.28, 0.28)))
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz)) + jitter * radius
    bm.to_mesh(obj.data); bm.free()
    obj.data.materials.append(material)
    shade_smooth(obj)
    return obj


def trunk(x, z):
    """幹：8 角の円錐を少しゆがめて樹皮の凸凹を出し、根元を広げ、暗い樹皮の筋を入れる。"""
    bpy.ops.mesh.primitive_cone_add(vertices=9, radius1=0.2, radius2=0.11, depth=2.6, location=bl(x, 1.3, z))
    t = bpy.context.active_object
    bm = bmesh.new(); bm.from_mesh(t.data)
    for v in bm.verts:
        v.co += Vector((random.uniform(-0.02, 0.02), random.uniform(-0.02, 0.02), random.uniform(-0.02, 0.02)))
    bm.to_mesh(t.data); bm.free()
    t.data.materials.append(BARK)
    shade_smooth(t)
    # 根元の広がり（根張り）と、地面をつかむ 3 本の根
    bpy.ops.mesh.primitive_cone_add(vertices=9, radius1=0.32, radius2=0.2, depth=0.42, location=bl(x, 0.21, z))
    bpy.context.active_object.data.materials.append(BARK)
    for k in range(3):
        a = random.uniform(0, 2 * math.pi) + k * 2.1
        stick((x + 0.18 * math.cos(a), 0.12, z + 0.18 * math.sin(a)),
              (x + 0.5 * math.cos(a), 0.02, z + 0.5 * math.sin(a)), 0.075, 0.02, BARK)
    # 樹皮の暗い筋（幹の表面に少し出っ張る細い板）
    for k in range(4):
        a = random.uniform(0, 2 * math.pi)
        box((x + 0.17 * math.cos(a), 1.0 + k * 0.35, z + 0.17 * math.sin(a)), (0.035, 0.5, 0.035), BARK_DARK)


def tree_grate(x, z):
    """植え込みの鉄の蓋（歩道の木の根元）。外寸 0.9 m 四方、真ん中の穴に幹が通る。"""
    s, t, h, cy = 0.9, 0.07, 0.07, 0.055
    box((x, cy, z - (s - t) / 2), (s, h, t), GRATE_IRON)
    box((x, cy, z + (s - t) / 2), (s, h, t), GRATE_IRON)
    box((x - (s - t) / 2, cy, z), (t, h, s), GRATE_IRON)
    box((x + (s - t) / 2, cy, z), (t, h, s), GRATE_IRON)
    for off in (-0.3, 0.3):                 # すのこの桟
        box((x + off, cy, z), (0.04, h, s - t), GRATE_IRON)
        box((x, cy, z + off), (s - t, h, 0.04), GRATE_IRON)


def tree(x, z):
    """街路樹：幹（根張り・樹皮）、幹から出る枝、ふぞろいな葉の塊 3〜5 個（大きさと色がそれぞれ違う）、
    葉の下の影、根元の鉄の蓋。位置と乱数の順番は、幹を作る所から変わらない。"""
    trunk(x, z)
    stick((x, 2.2, z), (x + 0.05, 3.0, z - 0.04), 0.06, 0.03, BARK)        # 幹の先の分かれ
    for _ in range(random.choice([3, 4, 5])):
        r = random.uniform(0.38, 0.95)
        ang = random.uniform(0, 2 * math.pi)
        dist = random.uniform(0.0, 0.7)
        c = (x + math.cos(ang) * dist, random.uniform(3.0, 3.9), z + math.sin(ang) * dist)
        # 黄緑が多い木と、濃い緑だけの木がある（1 本の中でも塊ごとに色を変える）
        pool = TREE_LEAF_YG if random.random() < 0.35 else TREE_LEAF_DARK
        if random.random() < 0.25:
            pool = TREE_LEAF_DARK + TREE_LEAF_YG
        stick((x + random.uniform(-0.05, 0.05), 2.3, z), (c[0], c[1] - 0.2, c[2]), 0.035, 0.02, BARK)   # 枝
        leaf_cluster(c, r, random.choice(pool))
    for _ in range(3):                      # 葉のすき間から見える暗い影
        lumpy_sphere((x + random.uniform(-0.4, 0.4), 3.2 + random.uniform(0, 0.2), z + random.uniform(-0.4, 0.4)),
                     0.4, LEAF_SHADOW)
    tree_grate(x, z)


def crate_frame(cx, cy, cz, body):
    """プラスチックの青果箱 1 個。すき間のある横板、角の柱、少し引っ込んだ縁、暗い底。"""
    W, H, D = 0.6, 0.42, 0.3
    box((cx, cy - H / 2 + 0.02, cz), (W - 0.04, 0.03, D - 0.04), CRATE_INNER)   # 底（すき間から見える）
    for sx in (-1, 1):
        for sz in (-1, 1):                  # 四隅の柱
            box((cx + sx * (W / 2 - 0.02), cy, cz + sz * (D / 2 - 0.02)), (0.04, H, 0.04), body)
    for k in range(4):                      # 横板 4 本（前後と左右）
        y = cy - H / 2 + 0.04 + k * 0.085 + 0.0225
        for sz in (-1, 1):
            box((cx, y, cz + sz * (D / 2 - 0.0125)), (W - 0.08, 0.045, 0.025), body)
        for sx in (-1, 1):
            box((cx + sx * (W / 2 - 0.0125), y, cz), (0.025, 0.045, D - 0.08), body)
    for sz in (-1, 1):                      # 縁（外側より少し内側に引っ込める）
        box((cx, cy + H / 2 - 0.025, cz + sz * (D / 2 - 0.035)), (W - 0.02, 0.05, 0.03), body)
    for sx in (-1, 1):
        box((cx + sx * (W / 2 - 0.035), cy + H / 2 - 0.025, cz), (0.03, 0.05, D - 0.02), body)


def vegetables(x, z):
    """箱の上の野菜（上端は高さ 0.67）。"""
    top = 0.67
    lumpy_sphere((x + 0.3, top + 0.1, z - 0.02), 0.11, CABBAGE)
    lumpy_sphere((x + 0.12, top + 0.045, z + 0.07), 0.045, TOMATO)
    lumpy_sphere((x + 0.22, top + 0.045, z + 0.09), 0.045, TOMATO)
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.04, radius2=0.012, depth=0.42,
                                    location=bl(x + 0.75, top + 0.045, z + 0.07), rotation=(0, math.pi / 2, 0))
    bpy.context.active_object.data.materials.append(DAIKON)
    for cx, cz in ((0.6, -0.1), (1.02, -0.09)):    # にんじん 2 本
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.04, radius2=0.005, depth=0.22,
                                        location=bl(x + cx, top + 0.04, z + cz), rotation=(0, math.pi / 2, 0))
        bpy.context.active_object.data.materials.append(CARROT)


def crate_stack(x, z, veg):
    for i in range(2):
        for j in range(2):
            body = random.choice(CRATE)
            crate_frame(x + i * 0.62 + 0.3, 0.15 + j * 0.31, z, body)
    if veg:
        vegetables(x, z)


def planter(x, z):
    """植木鉢：上がすぼまったテラコッタ、縁の帯、少しもり上がった土、葉のかたまり、外へ出た葉。"""
    bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=0.24, radius2=0.18, depth=0.3, location=bl(x, 0.15, z))
    bpy.context.active_object.data.materials.append(POT)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.235, minor_radius=0.022, major_segments=16, minor_segments=6,
                                     location=bl(x, 0.3, z))
    bpy.context.active_object.data.materials.append(POT)
    # 土：わずかにドーム状（平たい球を上半分だけ見せる）
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=6, radius=0.19, location=bl(x, 0.28, z))
    soil = bpy.context.active_object
    soil.scale = (1, 1, 0.2)
    bpy.ops.object.transform_apply(scale=True)
    soil.data.materials.append(SOIL)
    shade_smooth(soil)
    for _ in range(7):
        ox, oz = random.uniform(-0.13, 0.13), random.uniform(-0.13, 0.13)
        lumpy_sphere((x + ox, 0.5 + random.uniform(0, 0.2), z + oz), random.uniform(0.13, 0.22), random.choice(LEAF_PAL))
    for _ in range(5):                      # 土の縁から外へ出た小さい葉
        a = random.uniform(0, 2 * math.pi)
        gx, gz = x + math.cos(a) * 0.2, z + math.sin(a) * 0.2
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.5, location=bl(gx, 0.33 + random.uniform(0, 0.04), gz))
        leaf = bpy.context.active_object
        leaf.scale = (0.2, 0.05, 0.1)
        bpy.ops.object.transform_apply(scale=True)
        leaf.data.materials.append(TUFT)
        leaf.rotation_euler = (0, -0.5, -a)  # 外向きに、少し上へ傾ける


TREE_XS = [-11.5, -4.0, 3.5, 11.0, 18.5]
PLANTERS = [(-9, -3.0), (10, -3.0), (17, -3.0), (-21, -3.0)]
CRATES = [(-13, -3.8), (6, -3.8), (21, -3.8)]

for x in TREE_XS:
    tree(x, 7.8)
for x, z in PLANTERS:
    planter(x, z)
for idx, (x, z) in enumerate(CRATES):
    crate_stack(x, z, veg=(idx % 2 == 0))   # 3 つのうち 2 つに野菜を乗せる

os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'street_props.glb'), export_format='GLB', use_selection=False)

# 当たり判定（ゲームの座標）
colliders = []
for x in TREE_XS:
    colliders.append({'minX': x - 0.25, 'maxX': x + 0.25, 'minZ': 8.15, 'maxZ': 8.65})
for x, z in PLANTERS:
    colliders.append({'minX': x - 0.22, 'maxX': x + 0.22, 'minZ': z - 0.22, 'maxZ': z + 0.22})
for x, z in CRATES:
    colliders.append({'minX': x - 0.3, 'maxX': x + 0.92, 'minZ': z - 0.22, 'maxZ': z + 0.22})
with open(os.path.join(OUT, 'street_props.json'), 'w', encoding='utf-8') as f:
    json.dump({'colliders': colliders}, f, ensure_ascii=False, indent=1)
print('exported props:', len(TREE_XS), 'trees', len(PLANTERS), 'planters', len(CRATES), 'crate stacks')
