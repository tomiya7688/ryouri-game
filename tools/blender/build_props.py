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


# 葉の色（濃い緑 → 黄緑の 5 段）。1 本の木には 3 段を選んで、房の頂点色にする
LEAF_COLS = [(0.12, 0.30, 0.14), (0.19, 0.41, 0.18), (0.28, 0.51, 0.21), (0.42, 0.61, 0.25), (0.54, 0.67, 0.28)]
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


LEAF_RNG = random.Random(1307)                    # 葉カード専用の乱数（幹・枝・植え込みの乱数列を変えない）
LEAF_CARD = bpy.data.materials.new('leaf_card')
LEAF_CARD.use_nodes = True
_nt = LEAF_CARD.node_tree
_bsdf = _nt.nodes['Principled BSDF']
_bsdf.inputs['Roughness'].default_value = 0.85
_vc = _nt.nodes.new('ShaderNodeVertexColor')      # 葉カードの頂点色を使う
_vc.layer_name = 'leaf_col'
_nt.links.new(_vc.outputs['Color'], _bsdf.inputs['Base Color'])
CARD_COUNTS = []                                  # 木ごとの葉カードの枚数（報告用）


def leaf_card_cluster(cards, center, spread, n, tones):
    """葉のカード（幅 2〜3 cm の平たい四角）を、中心の周りの球の中に n 枚ばらまく。
    向きは散らし、下の葉ほど暗い色にする。カードのすき間から枝が見える。"""
    dark, mid, light = tones
    for _ in range(n):
        while True:
            p = Vector((LEAF_RNG.uniform(-1, 1), LEAF_RNG.uniform(-1, 1), LEAF_RNG.uniform(-1, 1)))
            if p.length <= 1:
                break
        x = center[0] + p.x * spread
        y = max(center[1] + p.y * spread * 0.6, 2.62)   # 葉の下端が歩道から 2.6 m を割らないように
        z = center[2] + p.z * spread
        w = LEAF_RNG.uniform(0.025, 0.034)   # 前より約 13% 大きく（密に見せる）
        h = w * LEAF_RNG.uniform(0.75, 1.0)
        rot = (Matrix.Rotation(LEAF_RNG.uniform(0, 2 * math.pi), 4, 'Y')
               @ Matrix.Rotation(LEAF_RNG.uniform(-1.1, 1.1), 4, 'X')
               @ Matrix.Rotation(LEAF_RNG.uniform(-0.5, 0.5), 4, 'Z'))
        c = Vector(bl(x, y, z))
        corners = [rot @ Vector(q) + c for q in ((-w / 2, 0, -h / 2), (w / 2, 0, -h / 2),
                                                 (w / 2, 0, h / 2), (-w / 2, 0, h / 2))]
        if p.y < -0.3:
            base = dark
        elif p.y < 0.2:
            base = LEAF_RNG.choice((dark, mid))
        else:
            base = LEAF_RNG.choice((mid, light))
        j = LEAF_RNG.uniform(-0.03, 0.03)
        cards.append((corners, tuple(min(1.0, max(0.0, v + j)) for v in base)))


def leaf_canopy(cards):
    """葉カードを 1 つのメッシュにまとめる（1 枚 = 四角 1 面、頂点色は各カードの色）。"""
    bm = bmesh.new()
    cols = []
    for corners, col in cards:
        bm.faces.new([bm.verts.new(p) for p in corners])
        cols.append(col)
    me = bpy.data.meshes.new('canopy')
    bm.to_mesh(me); bm.free()
    ca = me.color_attributes.new('leaf_col', 'FLOAT_COLOR', 'CORNER')
    for poly in me.polygons:
        for li in poly.loop_indices:
            ca.data[li].color = (*cols[poly.index], 1.0)
    me.materials.append(LEAF_CARD)
    obj = bpy.data.objects.new('canopy', me)
    bpy.context.collection.objects.link(obj)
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


def root_flare(x, z):
    """幹の根元の根張り（見た目だけ）。下が広く、上へ短く絞れて幹に溶け込む平たいすそ。
    乱数を使わない（LEAF_RNG も幹の乱数列も変えない）。断面は少し波打たせて、丸い筒に見せない。"""
    # (高さ, 半径) の列。下端は地面の蓋（格子の下）。上へ行くほど縁のこぶを減らし、
    # 上端（0.36 m）は幹の表面の内側に入れて、継ぎ目を蓋の縁ではなく幹に溶ける線にする
    prof = [(0.0, 0.44), (0.06, 0.42), (0.12, 0.36), (0.2, 0.29), (0.3, 0.235), (0.36, 0.2)]
    sides = 16
    top_h = prof[-1][0]
    bm = bmesh.new()
    rings = []
    for h, r in prof:
        ring = []
        lobe = 0.1 * (1 - h / top_h)                        # こぶの大きさ（上ほど 0 に近づく）
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            rr = r * (1 + lobe * math.cos(3 * ang))         # 3 か所のこぶ（根の筋）
            ring.append(bm.verts.new(Vector(bl(x + math.cos(ang) * rr, h, z + math.sin(ang) * rr))))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(sides):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new('root_flare')
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new('root_flare', me)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(BARK)
    shade_smooth(obj)
    return obj


def tree(x, z):
    """街路樹（ケヤキ風）：根元が張り出し（根張り）、上へ細くなる幹。幹の上部から 5 本の太い枝、
    その枝からさらに小枝が出る。樹冠は小さな葉のカード（平たい四角）の房で、3 段の緑の頂点色を
    使う。房と房の間はすき間にして、枝が透けて見えるようにする。根元には鉄の蓋。
    木の高さは約 5 m、樹冠の下端は歩道から 2.5 m 以上。"""
    # 幹：根元の張り出し（根張り）から、上へ細くなる。途中で少し曲げて、まっすぐ見えないようにする
    tube([(x, 0.0, z), (x + 0.01, 0.3, z), (x + 0.0, 0.9, z + 0.01), (x - 0.03, 1.7, z + 0.02),
          (x - 0.01, 2.4, z), (x + 0.04, 2.9, z - 0.02)],
         [0.36, 0.24, 0.19, 0.15, 0.12, 0.09], 12, BARK, noise=0.08)
    root_flare(x, z)
    tree_grate(x, z)
    tones = sorted(random.sample(LEAF_COLS, 3), key=LEAF_COLS.index)   # この木の葉の 3 段（濃い・中・黄緑）
    cards = []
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
    # 葉の房：枝の先ごとに、主枝は 4 房、小枝は 3 房。房は小さいカードの集まりで、房同士の間はすき間
    for i, tip in enumerate(tips):
        is_main = i < 5
        for _ in range(4 if is_main else 3):
            c = (tip[0] + random.uniform(-0.18, 0.18), tip[1] + 0.06 + random.uniform(-0.06, 0.12),
                 tip[2] + random.uniform(-0.18, 0.18))
            leaf_card_cluster(cards, c, 0.2 if is_main else 0.15, 53 if is_main else 30, tones)
    for p1, p2, _a in mids:                 # 太い枝の途中にも、房を付ける
        for _ in range(2):
            c = (p2[0] + random.uniform(-0.15, 0.15), p2[1] + 0.2 + random.uniform(-0.05, 0.1),
                 p2[2] + random.uniform(-0.15, 0.15))
            leaf_card_cluster(cards, c, 0.22, 30, tones)
    for _ in range(6):                      # 樹冠の内側：まばらに（枝が透けて見えるように）
        leaf_card_cluster(cards, (x + random.uniform(-0.6, 0.6), 3.4 + random.uniform(-0.2, 0.2),
                                  z + random.uniform(-0.6, 0.6)), 0.3, 45, tones)
    canopy = leaf_canopy(cards)
    CARD_COUNTS.append(len(cards))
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
# 南の街路樹の根元の z。南の歩道は縁石の天端 z 6.0 から建物の壁 z 9.0 まで。
# 以前は z 7.8（当たり判定 8.15..8.65）で、壁側に 0.35 m しか残らなかった。鉄の蓋（外寸 0.9 m）の縁は z 6.55..7.45 になり、
# 壁側に 1.55 m、縁石側に 0.55 m の歩く幅が残る（歩く幅は壁側で 1.2 m 以上）。
TREE_Z = 7.0
TREE_GRATE = 0.9                                  # 鉄の蓋の外寸（当たり判定も同じ大きさにして、見た目と一致させる）
PLANTERS = [(-9, -3.0), (10, -3.0), (17, -3.0), (-21, -3.0)]
CRATES = [(-13, -3.8), (6, -3.8), (21, -3.8)]

for x in TREE_XS:
    tree(x, TREE_Z)
for x, z in PLANTERS:
    planter(x, z)
for idx, (x, z) in enumerate(CRATES):
    crate_stack(x, z, veg=(idx % 2 == 0))   # 3 つのうち 2 つに野菜を乗せる

# 葉の高さの確認（ゲームの y = Blender の Z）。樹冠の下端は 2.5 m 以上、木の高さは 4〜6 m
leaf_mats = {LEAF_CARD.name}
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
    h = TREE_GRATE / 2                            # 根元の鉄の蓋と同じ footprint
    colliders.append({'minX': x - h, 'maxX': x + h, 'minZ': TREE_Z - h, 'maxZ': TREE_Z + h})
for x, z in PLANTERS:
    colliders.append({'minX': x - 0.22, 'maxX': x + 0.22, 'minZ': z - 0.22, 'maxZ': z + 0.22})
for x, z in CRATES:
    colliders.append({'minX': x - 0.3, 'maxX': x + 0.92, 'minZ': z - 0.22, 'maxZ': z + 0.22})
with open(os.path.join(OUT, 'street_props.json'), 'w', encoding='utf-8') as f:
    json.dump({'colliders': colliders}, f, ensure_ascii=False, indent=1)
print('exported props:', len(TREE_XS), 'trees', len(PLANTERS), 'planters', len(CRATES), 'crate stacks')
print('crown: %d trees, avg %.1f leaf cards, avg %.1f crown triangles' % (len(CARD_COUNTS), sum(CARD_COUNTS) / len(CARD_COUNTS), 2 * sum(CARD_COUNTS) / len(CARD_COUNTS)))
