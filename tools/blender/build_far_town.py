"""遠景の町（プレイ範囲の外に置く、遠くの建物の箱）を Blender で作り、glTF(GLB) と配置の JSON を書き出す。
2 階建て以上の建物には窓の帯（暗い横長の帯）を付け、屋根は切妻・寄棟・陸屋根（パラペット）から選ぶ。
中くらいの距離には背の高い建物を混ぜる。

実行: blender -b --factory-startup --python tools/blender/build_far_town.py -- <出力フォルダ>
座標はゲームと同じ（x 横、y 高さ、z 奥行き）。Blender 内では Blender の X = x、Blender の Y = -z、Blender の Z = y に置く。
書き出し後、glTF で y 上・z 奥行きに戻る。

配置の決まり：
- すべての箱は、プレイ範囲（|x| <= 60 かつ |z| <= 30）の外にあり、さらに余白を取る。
  東西の帯は |x| >= 72、南北の帯は |z| >= 36。
- 屋根の軒の出（0.3 m）と窓の帯の出（0.06 m）を含めても、プレイ範囲に入らないことを書き出し前に確かめる。
- 店（street_layout.json）、家（street_houses.json）、路地（street_alleys.json）、車道とは重ならない。
  これらは |x| <= 67 かつ |z| <= 28 の内側にしか無いため、帯の外に置けば重ならない。
- 乱数はシードを固定する（再実行で同じ町になる）。

出力: far_town.glb（箱の本体、屋根、窓の帯、段）、far_town.json（箱の一覧。x0, z0, w, d は床の範囲、h は壁の高さ。床は y = 0。段の箱だけ y0（下端の高さ）を持ち、h は上端）。
高さの決め方：原点から 60 m 以上の箱は、目の高さ（1.6 m）から約 14 度上の高さ（規則の最低の階数）を下回らない。その上に、低め・中くらい・高い（段あり）の散らばりを付ける。
"""
import bpy, bmesh, json, math, os, random, sys

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = next((a for a in ARGS if not a.startswith('--')), '.')
TEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'tex')
random.seed(20260101)

bpy.ops.wm.read_factory_settings(use_empty=True)

PLAY_X, PLAY_Z = 60.0, 30.0     # プレイ範囲の半分の大きさ（|x| <= 60, |z| <= 30）
OVERHANG = 0.3                  # 屋根の軒の出
BAND_OUT = 0.06                 # 窓の帯を壁から出す量
FLOOR_H = 3.2                   # 1 階の高さ
EYE_H = 1.6                     # 通りの目の高さ
SKY_D0 = 60.0                   # これより原点から遠い箱は、下の傾きの高さまで上げる
SKY_SLOPE = 0.25                # 目の高さから見た遠景の屋根の傾き（約 14 度）
SETBACK_IN = 1.5                # 段（セットバック）を体の壁から内側に引っ込める量

# 遠景の色（くすんだクリーム、灰、茶、淡い緑。彩度を抑える）
PALETTE = [
    (0.84, 0.80, 0.70),   # クリーム
    (0.78, 0.74, 0.64),   # 薄いクリーム
    (0.66, 0.64, 0.61),   # 灰
    (0.56, 0.54, 0.52),   # 濃い灰
    (0.58, 0.46, 0.36),   # 茶
    (0.48, 0.38, 0.30),   # 濃い茶
    (0.66, 0.71, 0.61),   # 淡い緑
    (0.58, 0.64, 0.55),   # くすんだ緑
]
ROOF_COLORS = [(0.30, 0.28, 0.27), (0.36, 0.26, 0.20), (0.40, 0.38, 0.36)]
WINDOW_COLOR = (0.24, 0.24, 0.25)   # 窓の帯（暗い）
PARAPET_COLOR = (0.62, 0.61, 0.59)

_IMAGES = {}


def load_image(name):
    if name not in _IMAGES:
        _IMAGES[name] = bpy.data.images.load(os.path.join(TEX, name))
    return _IMAGES[name]


_MATS = {}


def solid_mat(key, color, rough=0.9):
    if key not in _MATS:
        m = bpy.data.materials.new(key)
        m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*color, 1)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = 0.0
        _MATS[key] = m
    return _MATS[key]


def plaster_mat():
    """漆喰の壁（テクスチャ 1 枚）。UV は箱ごとに下の uv_box で入れる。"""
    key = 'plaster'
    if key not in _MATS:
        m = bpy.data.materials.new(key)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        b.inputs['Roughness'].default_value = 0.9
        b.inputs['Metallic'].default_value = 0.0
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = load_image('plaster.png')
        nt.links.new(tex.outputs['Color'], b.inputs['Base Color'])
        _MATS[key] = m
    return _MATS[key]


def bl(p):
    """ゲームの座標 (x, z, y) を Blender の座標 (x, -z, y) に直す。"""
    return (p[0], -p[1], p[2])


def build(name, verts, faces, material):
    """ゲームの座標の頂点と面から、1 つのメッシュを作る。"""
    me = bpy.data.meshes.new(name)
    me.from_pydata([bl(v) for v in verts], [], faces)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])   # 外向きの法線にそろえる
    bm.to_mesh(me); bm.free()
    me.materials.append(material)
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def uv_box(obj, tile=3.0):
    """箱の UV を、面の向きごとに投影して入れる（1 枚の絵を約 tile m ごとに繰り返す）。"""
    me = obj.data
    me.uv_layers.new(name='UVMap')
    bm = bmesh.new(); bm.from_mesh(me)
    lay = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        for lp in f.loops:
            p = lp.vert.co
            if abs(n.x) >= abs(n.y) and abs(n.x) >= abs(n.z):
                u, v = p.y, p.z
            elif abs(n.z) >= abs(n.y):
                u, v = p.x, p.y
            else:
                u, v = p.x, p.z
            lp[lay].uv = (u / tile, v / tile)
    bm.to_mesh(me); bm.free()


def merge(*parts):
    """(頂点, 面) の組を続けて 1 つにまとめる。"""
    verts, faces = [], []
    for v, f in parts:
        off = len(verts)
        verts += v
        faces += [tuple(i + off for i in face) for face in f]
    return verts, faces


def box_pts(x0, x1, y0, y1, z0, z1):
    """ゲームの座標で直方体の頂点と面。寸法は min/max の全長で渡す。"""
    xa, xb = sorted([x0, x1]); ya, yb = sorted([y0, y1]); za, zb = sorted([z0, z1])
    verts = [(xa, za, ya), (xb, za, ya), (xb, zb, ya), (xa, zb, ya),
             (xa, za, yb), (xb, za, yb), (xb, zb, yb), (xa, zb, yb)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return verts, faces


def gable_pts(xa, xb, za, zb, y, rh):
    """切妻屋根（三角柱）。長い方向に棟を通す。床の面（y）から rh 高く。軒を出す。"""
    o = OVERHANG
    xa, xb, za, zb = xa - o, xb + o, za - o, zb + o
    if xb - xa >= zb - za:
        zc = (za + zb) / 2
        tri = [(za, y), (zc, y + rh), (zb, y)]          # (z, y)
        verts = [(xa, z, yy) for z, yy in tri] + [(xb, z, yy) for z, yy in tri]
    else:
        xc = (xa + xb) / 2
        tri = [(xa, y), (xc, y + rh), (xb, y)]          # (x, y)
        verts = [(x, za, yy) for x, yy in tri] + [(x, zb, yy) for x, yy in tri]
    faces = [(0, 1, 2), (5, 4, 3)]                      # 両端の三角
    for i in range(3):                                  # 辺ごとの面
        j = (i + 1) % 3
        faces.append((i, j, 3 + j, 3 + i))
    return verts, faces


def hip_pts(xa, xb, za, zb, y, rh):
    """寄棟屋根。短い辺の幅の半分の所から棟が出る。短すぎる箱は方形屋根（ピラミッド）にする。"""
    o = OVERHANG
    xa, xb, za, zb = xa - o, xb + o, za - o, zb + o
    if xb - xa >= zb - za:
        p0, p1, q0, q1, swap = xa, xb, za, zb, False
    else:
        p0, p1, q0, q1, swap = za, zb, xa, xb, True
    S = q1 - q0
    L = p1 - p0
    qc = (q0 + q1) / 2
    pc = (p0 + p1) / 2
    if L - S < 0.2:
        pv = [(p0, q0, y), (p1, q0, y), (p1, q1, y), (p0, q1, y), (pc, qc, y + rh)]
        faces = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)]
    else:
        hd = S / 2
        pv = [(p0, q0, y), (p1, q0, y), (p1, q1, y), (p0, q1, y),
              (p0 + hd, qc, y + rh), (p1 - hd, qc, y + rh)]
        faces = [(0, 1, 5, 4), (1, 2, 5), (2, 3, 4, 5), (3, 0, 4)]
    verts = [((q, p, yy) if swap else (p, q, yy)) for p, q, yy in pv]
    return verts, faces


def parapet_pts(x0, x1, z0, z1, y, rh):
    """陸屋根の立ち上がり（パラペット）。ごく低い箱 4 枚を屋上の縁に乗せる。"""
    t = 0.25
    return merge(
        box_pts(x0, x1, y, y + rh, z0, z0 + t),
        box_pts(x0, x1, y, y + rh, z1 - t, z1),
        box_pts(x0, x0 + t, y, y + rh, z0, z1),
        box_pts(x1 - t, x1, y, y + rh, z0, z1),
    )


def band_pts(x0, x1, z0, z1, y0, y1):
    """窓の帯。4 面の外側に薄い箱を付ける（角は空ける）。"""
    o, m = BAND_OUT, 0.5
    return merge(
        box_pts(x0 + m, x1 - m, y0, y1, z0 - o, z0),
        box_pts(x0 + m, x1 - m, y0, y1, z1, z1 + o),
        box_pts(x0 - o, x0, y0, y1, z0 + m, z1 - m),
        box_pts(x1, x1 + o, y0, y1, z0 + m, z1 - m),
    )


def overlaps_play_area_margin(x0, z0, w, d):
    """東西の帯（|x| >= 72）か、南北の帯（|z| >= 36）の中にあるか。"""
    x1, z1 = x0 + w, z0 + d
    east = x0 >= 72.0
    west = x1 <= -72.0
    north = z0 >= 36.0
    south = z1 <= -36.0
    return east or west or north or south


# 置く場所：グリッドの各マスに 1 棟（一部は空けて、町の切れ目を作る）
PITCH = 11.0
blocks = []


# 配置（place）の乱数は元のシードと同じ順に引く。見た目の乱数（style）は別の種を使い、
# 置く場所と棟数を変えないようにする。
style = random.Random(20260102)


def cell_block(cx, cz):
    if random.random() < 0.15:
        return None
    w = random.uniform(5.0, 8.0)
    d = random.uniform(6.0, 9.0)
    x0 = cx + random.uniform(0.0, PITCH - w - 1.5)
    z0 = cz + random.uniform(0.0, PITCH - d - 1.5)
    floors = random.choice([2, 2, 3, 3, 3, 4, 4, 5, 6])
    h = floors * FLOOR_H + random.uniform(0.0, 0.6)
    roof = random.choice(['gable', 'gable', 'flat'])
    color_i = random.randrange(6)
    plaster = random.random() < 0.25
    # ここから見た目の決め方（style の乱数）。配置の乱数は引かない。
    # 原点から遠い箱（SKY_D0 以上）は、通りの目の高さから遠くの屋根が見える最低の高さ（規則）を守る。
    # その上で、低め・中くらい・高い（段を引っ込めた上の階を含む）に分けて高さを散らす。
    D = math.hypot(x0 + w / 2, z0 + d / 2)
    sb = 0                                      # 上に乗せる段（セットバック）の階数。0 は無し
    if D >= SKY_D0:
        need = EYE_H + SKY_SLOPE * D
        base = int(math.ceil(need / FLOOR_H))   # 規則が決める最低の階数（base * FLOOR_H >= need）
        r = style.random()
        if r < 0.45:                            # 低め：最低の高さのまま
            floors = base
        elif r < 0.75:                          # 中くらい：最低の 1〜2 階上
            floors = base + style.choice([1, 2])
        elif style.random() < 0.6:              # 高い（段）：体は最低の高さ、上に 2〜4 階の段
            floors = base
            sb = style.choice([2, 3, 4])
            roof = 'flat'                       # 段が体の上に乗るので、体は陸屋根にする
        else:                                   # 高い：最低の 3〜5 階上（少数）
            floors = base + style.choice([3, 4, 5])
        h = floors * FLOOR_H + style.uniform(0.0, 0.6)
    if roof == 'gable' and style.random() < 0.45:
        roof = 'hip'
    if style.random() < 0.3:
        color_i = style.choice([6, 7])          # 淡い緑
    return dict(x0=round(x0, 3), z0=round(z0, 3), w=round(w, 3), d=round(d, 3),
                h=round(h, 3), floors=floors, sb=sb, roof=roof, color=color_i, plaster=plaster)


def add_strip(xs, zs):
    for cx in xs:
        for cz in zs:
            b = cell_block(cx, cz)
            if b:
                blocks.append(b)


# 東：x 72 から、z は -60 から 60
add_strip([72.0 + PITCH * i for i in range(5)], [-60.0 + PITCH * j for j in range(11)])
# 西：x -72 - 11 から -72 まで（x1 <= -72 になるように）
add_strip([-72.0 - PITCH * (i + 1) + 0.0 for i in range(5)], [-60.0 + PITCH * j for j in range(11)])
# 北：z 36 から、x は -72 から 72
add_strip([-72.0 + PITCH * i for i in range(13)], [36.0, 47.0])
# 南：z -36 - 11 から -36 まで
add_strip([-72.0 + PITCH * i for i in range(13)], [-36.0 - PITCH * (j + 1) for j in range(2)])

# 念のため、帯の外のものは捨てる（余白の確認）
blocks = [b for b in blocks if overlaps_play_area_margin(b['x0'], b['z0'], b['w'], b['d'])]

# スーパーの前の除外（decisions.md）：遊べる範囲（x −90〜−60、z 0〜30）と重なる箱を除く。
# 乱数を引いた後で捨てるので、他の箱の配置と見た目は変わらない。
ZONE_X0, ZONE_X1, ZONE_Z0, ZONE_Z1 = -90.0, -60.0, 0.0, 30.0


def overlaps_zone(b):
    """箱の床の範囲が除外の範囲と面で重なるか（辺が接するだけは重ならない）。"""
    x1, z1 = b['x0'] + b['w'], b['z0'] + b['d']
    return b['x0'] < ZONE_X1 and x1 > ZONE_X0 and b['z0'] < ZONE_Z1 and z1 > ZONE_Z0


n_before_zone = len(blocks)
blocks = [b for b in blocks if not overlaps_zone(b)]
print('zone filter: removed %d of %d blocks' % (n_before_zone - len(blocks), n_before_zone))

# 組み立て（色ごと、屋根ごと）
for i, b in enumerate(blocks):
    x0, z0, w, d, h = b['x0'], b['z0'], b['w'], b['d'], b['h']
    x1, z1 = x0 + w, z0 + d
    if b['plaster']:
        body = plaster_mat()
    else:
        body = solid_mat('wall_%d' % b['color'], PALETTE[b['color']])
    obj = build('far_block_%03d' % i, *box_pts(x0, x1, 0.0, h, z0, z1), body)
    if b['plaster']:
        uv_box(obj)

    rc = ROOF_COLORS[i % len(ROOF_COLORS)]
    if b['roof'] == 'gable':
        v, f = gable_pts(x0, x1, z0, z1, h, min(w, d) * 0.35)
        build('far_roof_%03d' % i, v, f, solid_mat('roof_%d' % (i % len(ROOF_COLORS)), rc, 0.8))
    elif b['roof'] == 'hip':
        v, f = hip_pts(x0, x1, z0, z1, h, min(w, d) * 0.3)
        build('far_hip_%03d' % i, v, f, solid_mat('roof_%d' % (i % len(ROOF_COLORS)), rc, 0.8))
    else:
        v, f = parapet_pts(x0, x1, z0, z1, h, 0.6)
        build('far_parapet_%03d' % i, v, f, solid_mat('parapet', PARAPET_COLOR))

    # 窓の帯：3 階以上の建物の、2 階から上の各階に 1 本ずつ（屋根の下には付けない）
    win = []
    if b['floors'] >= 3:
        bands = [(k * FLOOR_H + 1.0, k * FLOOR_H + 2.2) for k in range(1, b['floors'])
                 if k * FLOOR_H + 2.2 <= h - 0.2]
        win += [band_pts(x0, x1, z0, z1, y0, y1) for y0, y1 in bands]
    # 段（セットバック）：体の陸屋根の上に、一回り小さい箱を乗せ、その上にパラペットを付ける
    if b['sb']:
        sx0, sx1, sz0, sz1 = x0 + SETBACK_IN, x1 - SETBACK_IN, z0 + SETBACK_IN, z1 - SETBACK_IN
        sy1 = h + b['sb'] * FLOOR_H
        sobj = build('far_setback_%03d' % i, *box_pts(sx0, sx1, h, sy1, sz0, sz1), body)
        if b['plaster']:
            uv_box(sobj)
        build('far_setback_parapet_%03d' % i, *parapet_pts(sx0, sx1, sz0, sz1, sy1, 0.6),
              solid_mat('parapet', PARAPET_COLOR))
        for k in range(b['sb']):
            y0 = h + k * FLOOR_H + 1.0
            if y0 + 1.2 <= sy1 - 0.2:
                win.append(band_pts(sx0, sx1, sz0, sz1, y0, y0 + 1.2))
    if win:
        v, f = merge(*win)
        build('far_window_%03d' % i, v, f, solid_mat('window', WINDOW_COLOR, 0.7))

# 配置の確認：軒の出と窓の帯を含めても、プレイ範囲に入らないことを確かめる
viol = 0
min_gap = 1e9
for b in blocks:
    ex0, ex1 = b['x0'] - OVERHANG, b['x0'] + b['w'] + OVERHANG
    ez0, ez1 = b['z0'] - OVERHANG, b['z0'] + b['d'] + OVERHANG
    dx = max(ex0 - PLAY_X, -PLAY_X - ex1, 0.0)
    dz = max(ez0 - PLAY_Z, -PLAY_Z - ez1, 0.0)
    if dx == 0.0 and dz == 0.0:
        viol += 1
    min_gap = min(min_gap, math.hypot(dx, dz))
print('play-area overlap count:', viol, ' min gap to play area (with eaves): %.2f m' % min_gap)
if viol:
    raise RuntimeError('far block overlaps the play area')

bpy.ops.object.select_all(action='SELECT')
os.makedirs(OUT, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'far_town.glb'), export_format='GLB',
                          use_selection=False, export_yup=True, export_apply=True)

out_blocks = []
for b in blocks:
    out_blocks.append({'x0': b['x0'], 'z0': b['z0'], 'w': b['w'], 'd': b['d'], 'h': b['h']})
    if b['sb']:
        # 段は体の上に乗る（y0 は下端の高さ、h は上端の高さ）
        sx0, sz0 = b['x0'] + SETBACK_IN, b['z0'] + SETBACK_IN
        out_blocks.append({'x0': round(sx0, 3), 'z0': round(sz0, 3), 'w': round(b['w'] - 2 * SETBACK_IN, 3),
                           'd': round(b['d'] - 2 * SETBACK_IN, 3), 'h': round(b['h'] + b['sb'] * FLOOR_H, 3),
                           'y0': round(b['h'], 3)})
with open(os.path.join(OUT, 'far_town.json'), 'w', encoding='utf-8') as f:
    json.dump(out_blocks, f, ensure_ascii=False, indent=1)

# 高さの分布（階数の帯。段を含む全体の階数）
total = [b['floors'] + b['sb'] for b in blocks]
bands_n = {'1-3': 0, '4-6': 0, '7-9': 0, '10+': 0}
for t in total:
    key = '1-3' if t <= 3 else '4-6' if t <= 6 else '7-9' if t <= 9 else '10+'
    bands_n[key] += 1
tall = sum(1 for t in total if t >= 7)
print('height bands (floors):', bands_n, ' setbacks:', sum(1 for b in blocks if b['sb']))
print('exported', len(blocks), 'far blocks to', OUT, '(tall 7+ floors:', tall, ')')
# 境界の確認（ゲームの座標に直して、全体の範囲を出す）
allv = []
for o in bpy.data.objects:
    if o.type == 'MESH':
        allv += [o.matrix_world @ v.co for v in o.data.vertices]
gx = [v.x for v in allv]; gy = [v.z for v in allv]; gz = [-v.y for v in allv]
print('bounds x %.2f..%.2f  y %.2f..%.2f  z %.2f..%.2f' % (min(gx), max(gx), min(gy), max(gy), min(gz), max(gz)))
print('objects', len(bpy.data.objects), 'images', len(bpy.data.images))
