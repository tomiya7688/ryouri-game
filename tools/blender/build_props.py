"""街路樹と店先の箱・植木鉢を Blender で作り、GLB と当たり判定の JSON を書き出す。

実行: blender -b --factory-startup --python tools/blender/build_props.py -- <出力フォルダ>
座標はゲームと同じ（x 横、y 高さ、z 奥行き）。Blender では Y = -z、Z = y に置く。
"""
import bpy, bmesh, json, math, os, random, sys
from mathutils import Matrix, Vector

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


# 葉の色（濃い緑 → 黄緑の 5 段）。1 本の木には 3 段を選んで使い、単色に見せない
TREE_TONES = [mat(f'tree_tone_{i}', c, 0.85) for i, c in enumerate(
    [(0.12, 0.30, 0.14), (0.19, 0.41, 0.18), (0.28, 0.51, 0.21), (0.42, 0.61, 0.25), (0.54, 0.67, 0.28)])]
GRATE_IRON = mat('tree_grate', (0.22, 0.23, 0.25), 0.5)


def tube(path, radii, sides, material, noise=0.0):
    """ゲーム座標の折れ線に沿って、半径を変えながら管を作る（幹・枝）。各リングの頂点は少しずつ揺らし、樹皮の凸凹にする。"""
    bm = bmesh.new()
    pts = [Vector(bl(*p)) for p in path]
    rings = []
    for i, a in enumerate(pts):
        if i == 0:
            t = pts[1] - a
        elif i == len(pts) - 1:
            t = a - pts[i - 1]
        else:
            t = pts[i + 1] - pts[i - 1]
        t.normalize()
        # 基準の向きを固定する（幹のように上向きの管で、リングがねじれないように）
        ref = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
        u = t.cross(ref).normalized()
        v = t.cross(u).normalized()
        ring = []
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            r = radii[i] * (1 + random.uniform(-noise, noise))
            ring.append(bm.verts.new(a + (u * math.cos(ang) + v * math.sin(ang)) * r))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(sides):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new('tube')
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new('tube', me)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    shade_smooth(obj)
    return obj


def canopy_blob(center, radius, material, subdiv=3):
    """葉の塊 1 個。球を基に、ゆるやかなこぶ（低い周波数の凹凹）と細かい揺らぎを入れ、横に長く平たくする。
    下側は押しつぶして、塊が垂れすぎないようにする。"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=1.0, location=bl(*center))
    obj = bpy.context.active_object
    sx, sy, sz = random.uniform(0.9, 1.3), random.uniform(0.55, 0.75), random.uniform(0.9, 1.3)
    # こぶの位置と大きさを塊ごとに変える（同じ形の塊が並ばないように）
    lobes = [(Vector((random.uniform(-1, 1), random.uniform(-0.5, 0.5), random.uniform(-1, 1))).normalized(),
              random.uniform(0.1, 0.26)) for _ in range(4)]
    bm = bmesh.new(); bm.from_mesh(obj.data)
    for v in bm.verts:
        n = v.co.normalized()
        bump = max(amp * max(0.0, n.dot(d)) ** 2 for d, amp in lobes)   # こぶ：向きが近い頂点ほど外へ出る（足し合わせると棘になるので最大値）
        f = 1.0 + bump + random.uniform(-0.1, 0.1)                   # 葉の縁の細かい揺らぎ（ぎざぎざに見せる）
        p = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz)) * f
        if p.y < 0:
            p.y *= 0.6
        v.co = p * radius
    bm.to_mesh(obj.data); bm.free()
    obj.data.materials.append(material)
    shade_smooth(obj)
    return obj


def join_objects(objs, name):
    """同じ木の葉の塊を 1 つのメッシュにまとめる（描画の回数を減らす）。"""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    return obj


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
    """街路樹（ケヤキ風）：根元が太く上で細い幹、幹から広がる 5 本の枝、枝の先の葉の塊（大小・濃淡を混ぜる）、
    葉の奥の影、根元の鉄の蓋。木の高さは約 5 m、樹冠の下端は歩道から 2.5 m 以上。"""
    # 幹：根元が太く、上へ向かって細くなる。少し曲げて自然な揺らぎを出す
    tube([(x, 0.0, z), (x + 0.01, 0.9, z), (x - 0.02, 1.9, z + 0.01), (x + 0.03, 2.7, z), (x + 0.05, 3.1, z - 0.02)],
         [0.3, 0.2, 0.15, 0.11, 0.08], 14, BARK, noise=0.07)
    tree_grate(x, z)
    tones = random.sample(TREE_TONES, 3)    # この木の葉の 3 段（濃い・中・黄緑）
    parts = []
    # 枝：幹の上部から 5 本、太さを残して見えるようにする
    tips, mids = [], []
    for k in range(5):
        a = (k / 5) * 2 * math.pi + random.uniform(-0.35, 0.35)
        reach = random.uniform(0.8, 1.2)
        base_y = random.uniform(2.4, 2.8)
        tip_y = random.uniform(3.4, 3.8)
        hx, hz = math.cos(a) * reach, math.sin(a) * reach * 0.8
        mid = (x + hx * 0.5, (base_y + tip_y) / 2 + 0.08, z + hz * 0.5)
        tip = (x + hx, tip_y, z + hz)
        tube([(x, base_y, z), mid, tip], [0.09, 0.05, 0.025], 8, BARK, noise=0.1)
        tips.append(tip)
        mids.append(mid)
    # 葉の塊：枝の先（大小）、枝の途中、樹冠の楕円の中（ばらつかせて厚みを出す）
    for tip in tips:
        parts.append(canopy_blob((tip[0], tip[1] + 0.1, tip[2]), random.uniform(0.38, 0.55), random.choice(tones)))
        for _ in range(2):
            off = (random.uniform(-0.3, 0.3), random.uniform(-0.05, 0.2), random.uniform(-0.3, 0.3))
            parts.append(canopy_blob((tip[0] + off[0], tip[1] + off[1], tip[2] + off[2]), random.uniform(0.2, 0.34), random.choice(tones)))
    for mid in mids:
        parts.append(canopy_blob((mid[0], mid[1] + 0.3, mid[2]), random.uniform(0.3, 0.42), random.choice(tones)))
    cx, cy, cz = x, 3.3, z                  # 樹冠の楕円（横 1.2 m、高さ 0.8 m）の中を埋める
    for _ in range(30):
        while True:
            p = Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-1, 1)))
            if p.length <= 1:
                break
        px, py, pz = cx + p.x * 1.2, cy + p.y * 0.8, cz + p.z * 1.1
        if py < 3.16:                       # 樹冠の下端は歩道から 2.5 m 以上（塊の下端が 2.5 m を割らないように）
            py = 3.16
        parts.append(canopy_blob((px, py, pz), random.uniform(0.2, 0.4), random.choice(tones), subdiv=2))   # 内側は粗くて十分
    for _ in range(3):                      # 葉のすき間から見える暗い影（樹冠の内側）
        parts.append(canopy_blob((x + random.uniform(-0.4, 0.4), 3.2, z + random.uniform(-0.4, 0.4)),
                                 random.uniform(0.26, 0.36), LEAF_SHADOW, subdiv=2))
    join_objects(parts, 'canopy')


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


def tilted_piece(center, scale, euler, material):
    """中心の周りに縮めて傾けた小さい葉。原点（0,0,0）で回すと遠くへ飛んでしまうので、頂点を直接置く。"""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.5)
    rot = Matrix.Rotation(euler[2], 4, 'Z') @ Matrix.Rotation(euler[1], 4, 'Y') @ Matrix.Rotation(euler[0], 4, 'X')
    c = Vector(center)
    for v in bm.verts:
        v.co = rot @ Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) + c
    me = bpy.data.meshes.new('tuft_leaf')
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new('tuft_leaf', me)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    shade_smooth(obj)
    return obj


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
        # 外向きに、少し上へ傾ける（葉の中心で回す。以前は原点で回して、葉が 5 m ほど上に飛んでいた）
        tilted_piece(bl(gx, 0.33 + random.uniform(0, 0.04), gz), (0.2, 0.05, 0.1), (0, -0.5, -a), TUFT)


TREE_XS = [-11.5, -4.0, 3.5, 11.0, 18.5]
PLANTERS = [(-9, -3.0), (10, -3.0), (17, -3.0), (-21, -3.0)]
CRATES = [(-13, -3.8), (6, -3.8), (21, -3.8)]

for x in TREE_XS:
    tree(x, 7.8)
for x, z in PLANTERS:
    planter(x, z)
for idx, (x, z) in enumerate(CRATES):
    crate_stack(x, z, veg=(idx % 2 == 0))   # 3 つのうち 2 つに野菜を乗せる

# 葉の高さの確認（ゲームの y = Blender の Z）。樹冠の下端は 2.5 m 以上、木の高さは 4〜6 m
leaf_mats = {m.name for m in TREE_TONES + [LEAF_SHADOW]}
leaf_ys = [(o.matrix_world @ v.co).z for o in bpy.data.objects if o.type == 'MESH'
           and any(m is not None and m.name in leaf_mats for m in o.data.materials)
           for v in o.data.vertices]
top_ys = [(o.matrix_world @ v.co).z for o in bpy.data.objects if o.type == 'MESH'
          and o.name.startswith('tube') for v in o.data.vertices]
print('canopy y: min %.2f max %.2f | trunk+branch y max %.2f' % (min(leaf_ys), max(leaf_ys), max(top_ys)))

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
