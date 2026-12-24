"""歩道の小物（自転車・ゴミ箱・A 型看板・のぼり）を Blender で作り、GLB と当たり判定 JSON を書き出す。

実行: blender -b --factory-startup --python tools/blender/build_sidewalk.py -- <出力フォルダ>
座標はゲームと同じ（x 横、y 高さ、z 奥行き）。Blender 内では Blender の X = x、Y = -z、Z = y。

看板の文字と、のぼりの色・文字は JS 側で貼る。Blender 側は面の名前（aboard_N_a, aboard_N_b, nobori_N）だけ付ける。
看板の裏側（板の内側）の面は aboard_N_a_back のように別名にし、JS の文字貼りの対象にしない。
"""
import bpy, json, math, os, sys
from mathutils import Vector, Matrix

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
    """JS 座標の2点を結ぶ円柱。両端は点で接する（端同士を重ねて繋ぐ）。"""
    a = Vector(bl(*p0)); b = Vector(bl(*p1))
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=r, depth=d.length, location=(a + b) / 2)
    o = bpy.context.object
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    o.data.materials.append(m)
    return o


def ball(p, r, m):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=12, ring_count=6, location=bl(*p))
    o = bpy.context.object
    o.data.materials.append(m)
    return o


def face_plane(center, dn, n, w, h, m, name):
    """中心 center、上方向 dn（Blender 座標の単位ベクトル）、外向き法線 n の平面。
    平面のローカル +Z が n を向くので、n の側から見ると文字は上向きに、左から右へ読める。"""
    ax = dn.cross(n)
    rot = Matrix((ax, dn, n)).transposed().to_quaternion()
    bpy.ops.mesh.primitive_plane_add(size=1, location=center)
    o = bpy.context.object
    o.scale = (w, h, 1)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = rot
    o.data.materials.append(m)
    o.name = name
    return o


TYRE = mat('tyre', (0.11, 0.11, 0.11), 0.9)
STEEL = mat('steel', (0.66, 0.68, 0.7), 0.35, 0.6)
SADDLE = mat('saddle', (0.08, 0.08, 0.08), 0.6)
RUBBER = mat('rubber', (0.05, 0.05, 0.05), 0.95)
BIN_GREEN = mat('bin_green', hex_rgb('#2f6f4f'), 0.6)
BIN_BLUE = mat('bin_blue', hex_rgb('#2b5f8a'), 0.6)
BIN_LID = mat('bin_lid', (0.07, 0.07, 0.07), 0.7)
WOOD = mat('wood', (0.54, 0.42, 0.28), 0.9)
FRAME = {k: mat('bike_' + k, hex_rgb(v), 0.45, 0.25) for k, v in
         {'blue': '#2b5f8a', 'red': '#b8422e', 'black': '#2a2a2a'}.items()}

# 実物の寸法（シティサイクル）: 車輪直径 0.66m、ホイールベース 1.0m、ハンドル高 1.0m、後ろに荷台（リアキャリア）
WHEEL_R = 0.33
BAR_Y = 1.0                 # ハンドルの中央の高さ（地面から）
HUB_Y = WHEEL_R             # 車輪の中心の高さ（地面から）。中心の高さ = 半径 なので、タイヤの下端が y=0 に触れる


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


def bicycle(x, z, frame_mat, basket=False):
    rear = (x - 0.5, HUB_Y, z)
    front = (x + 0.5, HUB_Y, z)
    bb = (x - 0.05, HUB_Y + 0.02, z)          # ボトムブラケット（ペダル軸の中心）
    seat_top = (x - 0.18, 0.9, z)             # シートチューブの上端
    head_bot = (x + 0.4, 0.84, z)             # ヘッドチューブの下
    head_top = (x + 0.42, 0.96, z)            # ヘッドチューブの上
    bar = (x + 0.36, BAR_Y, z)                # ハンドルの中央（ステムの先）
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
    tube(head_top, bar, 0.016, STEEL)                       # ステム
    # ハンドル：ステムの先に横棒。棒の両端にグリップを、棒の端から後ろへ伸ばす
    tube((bar[0], BAR_Y, z - 0.27), (bar[0], BAR_Y, z + 0.27), 0.013, STEEL)
    for sz in (-1, 1):
        tube((bar[0], BAR_Y, z + sz * 0.27), (x + 0.22, BAR_Y, z + sz * 0.27), 0.02, RUBBER)
    # リアキャリア（荷台）：後輪の上（高さ 0.72m）の枠。後ろの端は後輪の軸の上、前の端はシートの下へ支えを渡す
    rk_y = 0.72
    for sz in (-1, 1):
        tube((x - 0.74, rk_y, z + sz * 0.12), (x - 0.28, rk_y, z + sz * 0.12), 0.012, STEEL)
        tube((x - 0.28, rk_y, z + sz * 0.12), (x - 0.18, 0.9, z), 0.01, STEEL)
        tube((x - 0.74, rk_y, z + sz * 0.12), (x - 0.5, 0.66, z), 0.01, STEEL)
    for xx in (x - 0.74, x - 0.28):
        tube((xx, rk_y, z - 0.12), (xx, rk_y, z + 0.12), 0.012, STEEL)
    for k in range(1, 4):
        xx = x - 0.74 + 0.46 * k / 4
        tube((xx, rk_y, z - 0.12), (xx, rk_y, z + 0.12), 0.006, STEEL)
    # サドルとシートポスト
    tube(seat_top, (x - 0.22, 0.98, z), 0.014, STEEL)
    cube(x - 0.36, x - 0.1, 0.97, 1.01, z - 0.07, z + 0.07, SADDLE)
    # クランクとペダル（左右）。ペダルの軸はクランクの先端に接する
    for sz in (-1, 1):
        cz = z + sz * 0.17
        tube(bb, (bb[0], bb[1], cz), 0.012, STEEL)
        cube(bb[0] - 0.05, bb[0] + 0.05, bb[1] - 0.012, bb[1] + 0.012, cz - 0.04, cz + 0.04, RUBBER)
    ball(bb, 0.03, STEEL)
    if basket:
        # 前カゴ：ハンドルの前、前輪の上。ワイヤーの箱
        x0, x1 = x + 0.5, x + 0.74
        y0, y1 = 0.7, 0.92
        w = 0.17
        z0, z1 = z - w, z + w
        pb = [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)]
        pt = [(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)]
        for i in range(4):
            tube(pb[i], pb[(i + 1) % 4], 0.004, STEEL)
            tube(pt[i], pt[(i + 1) % 4], 0.004, STEEL)
            tube(pb[i], pt[i], 0.004, STEEL)
        for k in (1, 2, 3):
            xx = x0 + (x1 - x0) * k / 4
            tube((xx, y0, z0), (xx, y0, z1), 0.003, STEEL)
        # カゴの取り付け：後ろの下角をフォークの上へ、後ろの上角をハンドルの棒へ
        tube(pb[0], head_bot, 0.005, STEEL)
        tube(pb[3], head_bot, 0.005, STEEL)
        tube(pt[0], (bar[0], BAR_Y, z - 0.27), 0.005, STEEL)
        tube(pt[3], (bar[0], BAR_Y, z + 0.27), 0.005, STEEL)


def bin_can(x, z, m):
    """日本の街のゴミ箱（幅 0.6m、高さ 0.9m）：本体（幅 0.58m、高さ 0 - 0.78m）、
    本体より少し大きい暗い色のフタ（0.78 - 0.9m）、フタの手前の上に投入口のフラップ（傾いた暗い板）。"""
    cube(x - 0.29, x + 0.29, 0.0, 0.78, z - 0.25, z + 0.25, m)
    cube(x - 0.3, x + 0.3, 0.78, 0.9, z - 0.27, z + 0.27, BIN_LID)
    # フラップ：フタの手前の縁から斜めに下がる板（投入口の蓋）。手前の面の外へ少し出す
    flap = cube(x - 0.2, x + 0.2, 0.8, 0.86, z - 0.28, z - 0.27, BIN_LID)
    flap.rotation_mode = 'XYZ'
    flap.rotation_euler = (math.radians(-20), 0, 0)


def aboard(idx, x, z):
    """A 型看板（z は看板の中心の奥行き。脚の足元は z ± 0.42）。2 枚の看板（脚で支える）が上（頂点）で開き、足元で床に立つ。
    看板の外側の面は aboard_N_a / aboard_N_b（JS 側で文字を貼る）。
    内側の面は aboard_N_a_back / aboard_N_b_back（木の地色）。
    脚は看板の後ろの 2 本の丸棒で、看板の下端から下は脚だけが見える。"""
    top = Vector(bl(x, 0.88, z))
    PANEL_BOTTOM = 0.12                       # 看板の下端の高さ（それより下は脚だけ）
    t_pan = (0.88 - PANEL_BOTTOM) / 0.88      # 頂点から下端までの割合
    for sgn, tag in ((1, 'a'), (-1, 'b')):
        foot = Vector(bl(x, 0.0, z + sgn * 0.42))
        d = top - foot
        dn = d.normalized()
        rot = Vector((0, 1, 0)).rotation_difference(dn)
        normal = rot @ Vector((0, 0, 1))      # 外向き（この脚の看板の表側）
        if sgn < 0:
            normal = -normal
        # 脚：看板の後ろ（中心線上）に 2 本。頂点から足元まで
        for xo in (-0.26, 0.26):
            tube((x + xo, 0.88, z), (x + xo, 0.01, z + sgn * 0.42), 0.02, WOOD)   # 足先は傾いた断面が床に沈まないよう 1 cm 上
        # 看板の板（厚さ 0.02、中心線から外へ 0.03）
        Lp = d.length * t_pan
        center = top + (foot - top) * (t_pan / 2) + normal * 0.03
        bpy.ops.mesh.primitive_cube_add(size=1, location=center)
        o = bpy.context.object
        o.scale = (0.6, Lp, 0.02)
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = rot
        o.data.materials.append(WOOD)
        o.name = f'aboard_{idx}_panel_{tag}'
        # 文字の面（外側の面から 1 mm 外）と、裏の面（内側の面から 1 mm 内）
        tw, th = 0.54, 0.54 * 184 / 128       # 文字テクスチャの縦横比（128 x 184）に合わせる
        face_plane(center + normal * 0.011, dn, normal, tw, th, WOOD, f'aboard_{idx}_{tag}')
        face_plane(center - normal * 0.011, dn, -normal, tw, th, WOOD, f'aboard_{idx}_{tag}_back')
    # 足元の床の横棒（2 脚の足をつなぐ）
    for xo in (-0.26, 0.26):
        tube((x + xo, 0.04, z - 0.42), (x + xo, 0.04, z + 0.42), 0.015, WOOD)


def nobori(idx, x, z, pole_color):
    tube((x, 0, z), (x, 3.6, z), 0.03, STEEL)
    bpy.ops.mesh.primitive_plane_add(size=1, location=bl(x + 0.4, 2.6, z))
    o = bpy.context.object
    o.rotation_euler = (math.radians(90), 0, 0)
    o.scale = (0.7, 1.9, 1)   # 平面の高さはローカル Y。回転後に Blender の Z（高さ）になる
    o.name = f'nobori_{idx}'
    o.data.materials.append(mat(f'nobori_base_{idx}', pole_color, 0.7))


# 北側の歩道：建物の面 z -4.5、縁石 z -1.5。建物側に 1.2 m 以上あける（物の奥側の端を z -3.25 より手前にする）。
# ゴミ箱は z -3.25..-2.75（中心 -3.0）、A 型看板は z -3.25..-2.35（中心 -2.8）。
# 自転車（x 1.5）は、ゴミ箱（x 0.25..0.75）の位置に後輪が重ならないよう、奥行きを z -2.5 へ出す。
# 自転車（x -19、x 15）は、建物側の空きが 1.2 m 以上になるよう縁石側（z -3.0 の中心、建物側の端 z -3.29、縁石側の端 z -2.71）へ出す。
# x -19 の自転車は、のぼりの柱（x -20）と後輪（x -19.83）の間に x 方向の余裕があるので、奥行きだけを動かす。
# 縁石側の端（z -2.71）は、x -19 の植え込み（z -2.1）から 0.6 m 以上あく。x 15 は A 型看板（x 13、幅 x 12.7..13.3）と x 方向に重ならない。
BICYCLES = [(-19, -3.0, 'blue', False), (1.5, -2.5, 'red', True), (15, -3.0, 'black', False)]
BINS = [(0.5, -3.0, BIN_GREEN), (-4, -3.0, BIN_BLUE)]
ABOARDS = [(-5, -2.8), (13, -2.8)]
NOBORI = [(-20, -3.2), (8, -3.2), (19, -3.2)]

def game_bounds(objs):
    """オブジェクト群のゲーム座標の最小と最大（x, y, z）。Blender の (X, Y, Z) = (x, -z, y) から換算する。"""
    bpy.context.view_layer.update()          # 新しく作った物の matrix_world を最新にする
    pts = [o.matrix_world @ Vector(c) for o in objs if o.type == 'MESH' for c in o.bound_box]
    gx = [p.x for p in pts]; gy = [p.z for p in pts]; gz = [-p.y for p in pts]
    return (min(gx), min(gy), min(gz)), (max(gx), max(gy), max(gz))


for x, z, k, basket in BICYCLES:
    before = set(bpy.data.objects)
    bicycle(x, z, FRAME[k], basket)
    new = [o for o in bpy.data.objects if o not in before]
    lo, hi = game_bounds(new)
    print(f'bicycle x={x} z={z} {k}: min=({lo[0]:.4f}, {lo[1]:.4f}, {lo[2]:.4f}) max=({hi[0]:.4f}, {hi[1]:.4f}, {hi[2]:.4f})')
for x, z, m in BINS:
    before = set(bpy.data.objects)
    bin_can(x, z, m)
    lo, hi = game_bounds([o for o in bpy.data.objects if o not in before])
    print(f'bin x={x} z={z}: min=({lo[0]:.3f}, {lo[1]:.3f}, {lo[2]:.3f}) max=({hi[0]:.3f}, {hi[1]:.3f}, {hi[2]:.3f})')
for i, (x, z) in enumerate(ABOARDS):
    before = set(bpy.data.objects)
    aboard(i, x, z)
    lo, hi = game_bounds([o for o in bpy.data.objects if o not in before])
    print(f'aboard {i} x={x} z={z}: min=({lo[0]:.3f}, {lo[1]:.3f}, {lo[2]:.3f}) max=({hi[0]:.3f}, {hi[1]:.3f}, {hi[2]:.3f})')
for i, (x, z) in enumerate(NOBORI):
    before = set(bpy.data.objects)
    nobori(i, x, z, (0.5, 0.5, 0.5))
    lo, hi = game_bounds([o for o in bpy.data.objects if o not in before])
    print(f'nobori {i} x={x} z={z}: min=({lo[0]:.3f}, {lo[1]:.3f}, {lo[2]:.3f}) max=({hi[0]:.3f}, {hi[1]:.3f}, {hi[2]:.3f})')

# ---- 植え込み（装飾のみ）。歩道の車道側の縁に置く低い箱（コンクリートか木）と、低木・花。----
# 当たり判定は付けない（JSON の colliders に入れない）。置く場所は src/city.js の街灯・電柱、src/world.js の給油の床、
# tools/blender/build_street.py の路地（ALLEYS）、src/streetdress.js の点字ブロック（南の縁石の内側 z 6.05〜6.35）から離す。
CONCRETE = mat('planter_concrete', (0.74, 0.73, 0.70), 0.9)
SOIL = mat('planter_soil', (0.22, 0.18, 0.14), 1.0)
LEAF_A = mat('shrub_leaf_a', hex_rgb('#3d6b3a'), 0.9)
LEAF_B = mat('shrub_leaf_b', hex_rgb('#55803f'), 0.9)
BLOOM = [mat('bloom_red', hex_rgb('#c0392b'), 0.8), mat('bloom_yellow', hex_rgb('#f1c40f'), 0.8),
         mat('bloom_pink', hex_rgb('#d27ca7'), 0.8)]
PLANTER_TOP = 0.45      # 箱の上端の高さ（m）


def planter(name, x0, x1, z0, z1, box_m, flowers):
    """低い箱（JS 座標の x0..x1、z0..z1、高さ 0.45 m）。上に土を入れ、低木（3 株）か花（5 株）を植える。"""
    cube(x0, x1, 0, PLANTER_TOP, z0, z1, box_m, f'{name}_box')
    cube(x0 + 0.04, x1 - 0.04, PLANTER_TOP - 0.02, PLANTER_TOP + 0.02, z0 + 0.04, z1 - 0.04, SOIL, f'{name}_soil')
    w = x1 - x0
    zc = (z0 + z1) / 2
    if flowers:
        for i in range(5):
            fx = x0 + w * (i + 0.5) / 5
            ball((fx, PLANTER_TOP + 0.08, zc), 0.1, LEAF_B)                               # 葉の株
            ball((fx, PLANTER_TOP + 0.2, zc + (0.04 if i % 2 else -0.04)), 0.06, BLOOM[i % 3])  # 花
    else:
        for fx, r, m in [(x0 + w * 0.25, 0.26, LEAF_A), ((x0 + x1) / 2, 0.32, LEAF_B), (x0 + w * 0.78, 0.22, LEAF_A)]:
            ball((fx, PLANTER_TOP + r * 0.8, zc), r, m)                                  # 低木の玉


# 北の歩道（z -4.5..-1.5）の車道側の縁（z -2.1..-1.6）。南の歩道（z 6.0..9.0）の車道側の縁（z 6.55..7.05）。
# x は街灯（x -48,-36,-24,-12, 12,24,36,48）と電柱（北 x -50,-30,-10,10,30,50 は z -3.6、南 x -40,0,20,40 は z 7.4）から 1 m 以上、
# 路地の口（北 x 27.5〜29.3, 41.6〜44.0、南 x -50〜-48.4, -31.3〜-29.1, -18〜-15.8, 1.9〜4.2, 19.7〜22.1, 34.4〜36.2, 49.2〜51.1）から 1 m 以上、
# 店の入口の前（北 x -11〜11）と給油の床（南 x -27〜-17）から離す。
PLANTERS = [
    ('pl_n1', -44.0, -42.4, -2.1, -1.6, CONCRETE, False),
    ('pl_n2', -20.6, -19.0, -2.1, -1.6, WOOD, True),
    ('pl_n3', 31.2, 32.8, -2.1, -1.6, CONCRETE, False),
    ('pl_n4', 37.4, 39.0, -2.1, -1.6, WOOD, True),
    ('pl_s1', -46.0, -44.4, 6.55, 7.05, CONCRETE, False),
    ('pl_s2', -34.6, -33.0, 6.55, 7.05, WOOD, True),
    ('pl_s3', 5.4, 7.0, 6.55, 7.05, CONCRETE, False),
    ('pl_s4', 28.0, 29.6, 6.55, 7.05, WOOD, True),
]
for name, x0, x1, z0, z1, m, fl in PLANTERS:
    planter(name, x0, x1, z0, z1, m, fl)

os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'street_sidewalk.glb'), export_format='GLB', use_selection=False)

colliders = []
for x, z, _ in BINS:
    colliders.append({'minX': x - 0.25, 'maxX': x + 0.25, 'minZ': z - 0.25, 'maxZ': z + 0.25})
for x, z in ABOARDS:
    colliders.append({'minX': x - 0.3, 'maxX': x + 0.3, 'minZ': z - 0.45, 'maxZ': z + 0.45})   # 脚の足元まで含む
with open(os.path.join(OUT, 'street_sidewalk.json'), 'w', encoding='utf-8') as f:
    json.dump({'colliders': colliders, 'aboards': ABOARDS, 'nobori': NOBORI}, f, ensure_ascii=False, indent=1)
print('exported sidewalk:', len(BICYCLES), 'bicycles', len(BINS), 'bins', len(ABOARDS), 'aboards', len(NOBORI), 'nobori')
