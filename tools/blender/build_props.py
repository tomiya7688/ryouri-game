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


def leaf_mass(center, radius, top_mat, under_mat, subdiv=2):
    """葉の層 1 つ。横に長く、上は平ら、縁は切れ込み（ぎざぎざ）のある平たい塊。
    面の中心が下にある面は under_mat（暗い裏側）、上の面は top_mat にして、上下で色の段差を付ける。"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=1.0, location=bl(*center))
    obj = bpy.context.active_object
    sx, sz = random.uniform(0.95, 1.25), random.uniform(0.95, 1.25)
    sy = random.uniform(0.42, 0.52)                       # 平たくする
    k, kk = random.choice((4, 5, 6)), random.choice((9, 11))
    ph0, ph1 = random.uniform(0, 2 * math.pi), random.uniform(0, 2 * math.pi)
    bm = bmesh.new(); bm.from_mesh(obj.data)
    for v in bm.verts:
        n = v.co.normalized()
        th = math.atan2(n.z, n.x)
        rim = 1 - n.y * n.y                               # 縁（水平方向）ほど切れ込みを強く、上下の極はなめらかに
        # 切れ込み：正の山と、細かい波。-abs で V 字の切れ込みを作る
        notch = 0.22 * (math.sin(k * th + ph0) - 0.6) * 0.5 + 0.07 * math.sin(kk * th + ph1)
        f = 1.0 + rim * notch + random.uniform(-0.05, 0.05)
        yn = n.y * f
        if yn > 0.6:                                      # 上の面は平ら（高い所を押しつぶす）
            yn = 0.6 + (yn - 0.6) * 0.1
        yn = max(yn, -0.8)                                # 下の面も少し平ら
        y = yn * sy * radius
        v.co = Vector((n.x * sx * f * radius, y, n.z * sz * f * radius))
    bm.to_mesh(obj.data); bm.free()
    obj.data.materials.append(top_mat)
    obj.data.materials.append(under_mat)
    for poly in obj.data.polygons:
        cy = sum(obj.data.vertices[i].co.y for i in poly.vertices) / len(poly.vertices)
        poly.material_index = 1 if cy < -0.25 * radius * sy else 0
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


def layered_cluster(center, r, m, dark, light, subdiv=2):
    """葉の塊を 2 層に重ねる。下の層は暗い裏側、上の層は明るい上面で、層の段差が見えるようにする。"""
    x, y, z = center
    low = leaf_mass((x, y, z), r, m, LEAF_SHADOW, subdiv=subdiv)
    high = leaf_mass((x + random.uniform(-0.05, 0.05), y + 0.42 * r, z + random.uniform(-0.05, 0.05)),
                     r * random.uniform(0.6, 0.75), light, dark, subdiv=subdiv)
    return [low, high]


def leaf_cluster(center, spread, n, tones, big=0.0):
    """葉のかたまり 1 つ。大小の塊を n 個まとめ、下の塊ほど暗い色にする（樹冠の裏側が暗く見える）。
    tones は濃い→明るいの順に並んだ 3 色。big > 0 のときは最初の 1 個を大きくする。"""
    dark, mid, light = tones
    out = []
    for i in range(n):
        ox = random.uniform(-spread, spread)
        oz = random.uniform(-spread, spread)
        oy = random.uniform(-0.16, 0.14)
        r = random.uniform(0.16, 0.3)
        if i == 0 and big > 0:
            r = big
        if oy < -0.05:
            m = dark
        elif oy < 0.04:
            m = random.choice((dark, mid))
        else:
            m = random.choice((mid, light))
        cy = max(center[1] + oy, 2.5 + 0.9 * r)     # 塊の下端が歩道から 2.5 m を割らないように（低い小枝の葉を持ち上げる）
        out.extend(layered_cluster((center[0] + ox, cy, center[2] + oz), r, m, dark, light, subdiv=2))
    return out


def tree(x, z):
    """街路樹（ケヤキ風）：根元が張り出し（根張り）、上へ細くなる幹。幹の上部から 5 本の太い枝、
    その枝からさらに小枝が出る。葉は枝の先ごとに大小の塊のかたまりを置き、3 段の緑で
    下側を暗くする。根元には鉄の蓋。木の高さは約 5 m、樹冠の下端は歩道から 2.5 m 以上。"""
    # 幹：根元の張り出し（根張り）から、上へ細くなる。途中で少し曲げて、まっすぐ見えないようにする
    tube([(x, 0.0, z), (x + 0.01, 0.3, z), (x + 0.0, 0.9, z + 0.01), (x - 0.03, 1.7, z + 0.02),
          (x - 0.01, 2.4, z), (x + 0.04, 2.9, z - 0.02)],
         [0.36, 0.24, 0.19, 0.15, 0.12, 0.09], 12, BARK, noise=0.08)
    tree_grate(x, z)
    tones = sorted(random.sample(TREE_TONES, 3), key=TREE_TONES.index)   # この木の葉の 3 段（濃い・中・黄緑）
    parts = []
    tips, mids = [], []
    # 太い枝：幹の上部から 5 本。途中で折れ曲がらせ、先ほど高くする
    for k in range(5):
        a = (k / 5) * 2 * math.pi + random.uniform(-0.3, 0.3)
        reach = random.uniform(0.85, 1.25)
        base_y = random.uniform(2.1, 2.6)
        tip_y = random.uniform(3.5, 3.9)
        dx, dz = math.cos(a), math.sin(a) * 0.8
        p0 = (x + dx * 0.05, base_y, z + dz * 0.05)
        p1 = (x + dx * reach * 0.4, base_y + random.uniform(0.35, 0.5), z + dz * reach * 0.4)
        p2 = (x + dx * reach * 0.75, (base_y + tip_y) / 2 + 0.2, z + dz * reach * 0.75)
        tip = (x + dx * reach, tip_y, z + dz * reach)
        tube([p0, p1, p2, tip], [0.11, 0.07, 0.045, 0.025], 8, BARK, noise=0.1)
        tips.append(tip)
        mids.append((p1, p2, a))
    # 小枝：太い枝の途中から 1〜2 本ずつ。細く、外と上へ伸ばす
    for p1, p2, a in mids:
        for start in (p1, p2):
            for _ in range(random.choice((1, 2))):
                b = a + random.uniform(-0.9, 0.9)
                L = random.uniform(0.3, 0.55)
                twig_tip = (start[0] + math.cos(b) * L, start[1] + random.uniform(0.15, 0.35), start[2] + math.sin(b) * L * 0.8)
                twig_mid = ((start[0] + twig_tip[0]) / 2, (start[1] + twig_tip[1]) / 2 + 0.05, (start[2] + twig_tip[2]) / 2)
                tube([start, twig_mid, twig_tip], [0.035, 0.022, 0.012], 6, BARK, noise=0.12)
                tips.append(twig_tip)
    # 葉のかたまり：枝の先は大きめに（大小を混ぜる）、途中の枝には小さめに
    for i, tip in enumerate(tips):
        is_main = i < 5
        n = random.choice((3, 4)) if is_main else 2
        big = random.uniform(0.4, 0.55) if is_main else 0.0
        spread = 0.32 if is_main else 0.22
        parts += leaf_cluster((tip[0], tip[1] + 0.08, tip[2]), spread, n, tones, big=big)
    for p1, p2, _a in mids:                 # 太い枝の途中にも、少し葉を付ける
        parts += leaf_cluster((p2[0], p2[1] + 0.25, p2[2]), 0.25, 2, tones)
    # 樹冠の内側：楕円の中をばらまいて厚みを出す（上は明るく、下は暗い）
    cx, cy, cz = x, 3.45, z
    for _ in range(12):
        while True:
            p = Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-1, 1)))
            if p.length <= 1:
                break
        px, py, pz = cx + p.x * 1.1, cy + p.y * 0.5, cz + p.z * 0.95
        py = max(py, 3.0)                   # 樹冠の下端は歩道から 2.5 m 以上
        m = random.choice((tones[1], tones[2]))
        parts.append(leaf_mass((px, py, pz), random.uniform(0.22, 0.34), m, tones[0], subdiv=2))
    for _ in range(3):                      # 葉のすき間の暗い影（樹冠の下の内側）
        parts.append(leaf_mass((x + random.uniform(-0.4, 0.4), 3.05, z + random.uniform(-0.4, 0.4)),
                              random.uniform(0.22, 0.3), LEAF_SHADOW, LEAF_SHADOW, subdiv=2))
    canopy = join_objects(parts, 'canopy')
    # 最後の保証：葉の頂点が 2.55 m より下に出たら持ち上げる（塊の下端が歩道から 2.5 m を割らないように）
    m_w, m_inv = canopy.matrix_world.copy(), canopy.matrix_world.inverted()
    bm = bmesh.new(); bm.from_mesh(canopy.data)
    for v in bm.verts:
        w = m_w @ v.co
        if w.z < 2.55:
            v.co = m_inv @ Vector((w.x, w.y, 2.55))
    bm.to_mesh(canopy.data); bm.free()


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
