"""商店街の建物を Blender で作り、glTF(GLB) と当たり判定の JSON を書き出す。

実行: blender -b --python tools/blender/build_street.py -- <出力フォルダ>
座標はゲームと同じ（x 横、y 高さ、z 奥行き）。Blender 内では Blender の Y = -z、Z = y に置く。
書き出し後、glTF で y 上・z 奥行きに戻る。
"""
import bpy, bmesh, json, math, os, random, sys

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ONLY_SHOPHOUSE2 = '--only-shophouse2' in ARGS   # テスト用：2階建て店舗兼住宅 1 棟だけを書き出す
OUT = next((a for a in ARGS if not a.startswith('--')), '.')
TEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'tex')
random.seed(20260101)

bpy.ops.wm.read_factory_settings(use_empty=True)


_IMAGES = {}


def load_image(name):
    """画像は一度だけ読む。同じ画像を何度も読むと GLB に同じ絵が重複して入るため。"""
    if name not in _IMAGES:
        _IMAGES[name] = bpy.data.images.load(os.path.join(TEX, name))
    return _IMAGES[name]


def mat(name, color, rough=0.8, metal=0.0, image=None, scale=(1, 1)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if image:
        tex = m.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = load_image(image)
        mapping = m.node_tree.nodes.new('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = (scale[0], scale[1], 1)
        coord = m.node_tree.nodes.new('ShaderNodeTexCoord')
        m.node_tree.links.new(coord.outputs['UV'], mapping.inputs['Vector'])
        m.node_tree.links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
        m.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = (*color, 1)
    return m


def glass_mat():
    """ガラス：平らな薄い青緑の色（Base Color は GLB に書き出される）、Alpha 0.3 で奥が透ける、粗さ 0.05 で反射が見える。"""
    m = bpy.data.materials.new('glass')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.55, 0.66, 0.70, 1)
    b.inputs['Roughness'].default_value = 0.05
    b.inputs['Metallic'].default_value = 0.0
    b.inputs['IOR'].default_value = 1.45
    b.inputs['Alpha'].default_value = 0.3
    m.blend_method = 'BLEND'
    return m


def prism_x(x0, x1, profile, material, name='part'):
    """(z, y) の凸多角形を x 方向に押し出した板。傾いた庇の布、垂れ（valance）に使う。"""
    n = len(profile)
    verts = [(x, -z, y) for x in (x0, x1) for (z, y) in profile]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()
    me.materials.append(material)
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def slats(x0, x1, y0, y1, z, s, pitch, material, name):
    """面（z の位置、s は向き）に横すじ（薄い箱）を並べて、ローラーシャッターの板を表す。"""
    y = y0 + pitch
    while y < y1 - 0.02:
        box(x0, x1, y, y + 0.02, z, z + s * 0.015, material, name)
        y += pitch


MATS = {
    'glass': glass_mat(),
    'frame': mat('frame', (0.88, 0.86, 0.82), 0.6),
    'wood': mat('wood', (0.33, 0.24, 0.16), 0.85),
    'roof': mat('roof', (0.42, 0.44, 0.46), 0.8, image='shophouse_roof.png', scale=(1, 1)),   # 1 m = 1 枚（UV は m 単位）
    'metal': mat('metal', (0.55, 0.57, 0.6), 0.5, 0.6),
    'ac': mat('ac', (0.8, 0.82, 0.84), 0.6),
}
AWNING_COLORS = [(0.7, 0.14, 0.11), (0.12, 0.36, 0.55), (0.18, 0.49, 0.18), (0.55, 0.36, 0.1)]
SIGN_COLORS = [(0.7, 0.14, 0.11), (0.12, 0.36, 0.55), (0.18, 0.49, 0.18), (0.55, 0.36, 0.1), (0.23, 0.18, 0.42)]


def box(x0, x1, y0, y1, z0, z1, material, name='part'):
    """ゲームの座標（x, y 高さ, z）で直方体を作る。寸法は min/max の全長で渡す。
    演算子を使わず頂点から直接メッシュを作る（建物の数が多く、演算子だと遅いため）。"""
    xa, xb = sorted([x0, x1]); ya, yb = sorted([y0, y1]); za, zb = sorted([z0, z1])
    # Blender: X = x, Y = -z, Z = y
    verts = [(xa, -za, ya), (xb, -za, ya), (xb, -zb, ya), (xa, -zb, ya),
             (xa, -za, yb), (xb, -za, yb), (xb, -zb, yb), (xa, -zb, yb)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])   # 外向きの法線にそろえる
    bm.to_mesh(me); bm.free()
    me.materials.append(material)
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


# 壁の仕上げ（商店街で実際に多い色）：モルタル、タイル貼り、木造、青い鉄板、白いタイル
WALLS = [
    ('mortar', (0.82, 0.78, 0.68)),
    ('tile', (0.42, 0.40, 0.37)),
    ('wood', (0.40, 0.28, 0.19)),
    ('steel', (0.55, 0.62, 0.66)),
    ('white', (0.88, 0.87, 0.84)),
    ('ochre', (0.70, 0.55, 0.36)),
]
# 壁の画像：モルタル 1 枚と、その色違い 2 枚（GLB に画像は 3 枚まで）。壁の種類ごとに選ぶ。
WALL_TEX = {'mortar': 'shophouse_mortar.png', 'white': 'shophouse_mortar.png',
            'wood': 'shophouse_mortar_warm.png', 'ochre': 'shophouse_mortar_warm.png',
            'tile': 'shophouse_mortar_grey.png', 'steel': 'shophouse_mortar_grey.png'}
WALL_MATS = {}


def wall_mat(image):
    if image not in WALL_MATS:
        WALL_MATS[image] = mat('wall_' + image[:-4], (0.86, 0.82, 0.72), 0.9, image=image, scale=(1, 1))
    return WALL_MATS[image]


SHUTTER = [(0.25, 0.30, 0.33), (0.45, 0.20, 0.15), (0.20, 0.36, 0.25), (0.62, 0.58, 0.50)]


def cmat(key, color, rough=0.8, metal=0.0):
    """同じ材質は一度だけ作る（材質の数を抑える）。"""
    if key not in MATS:
        MATS[key] = mat(key, color, rough, metal)
    return MATS[key]


CURTAIN = [(0.85, 0.72, 0.52), (0.55, 0.72, 0.80), (0.78, 0.36, 0.34), (0.88, 0.88, 0.84)]
CLOTH = [(0.92, 0.92, 0.95), (0.60, 0.74, 0.90), (0.90, 0.52, 0.42), (0.55, 0.80, 0.55)]
GROUND = 3.1   # 1階の高さ。2階以上は 3.1 m ごと


def window(idx, wx0, wx1, y0, y1, zf, s):
    """2階以上の窓 1 つ。枠は壁面から出し、ガラスは 2 cm ほど奥に引っ込める。"""
    r = random.random()
    kind = 'alu' if r < 0.6 else ('closed' if r < 0.75 else ('open' if r < 0.85 else 'alu_curtain'))
    frame = cmat('alu', (0.62, 0.64, 0.67), 0.45, 0.5)
    # 枠（四辺）
    box(wx0 - 0.05, wx1 + 0.05, y1, y1 + 0.06, zf, zf + s * 0.05, frame, f'b{idx}_wframe')
    box(wx0 - 0.05, wx1 + 0.05, y0 - 0.06, y0, zf, zf + s * 0.05, frame, f'b{idx}_wframe')
    box(wx0 - 0.05, wx0, y0, y1, zf, zf + s * 0.05, frame, f'b{idx}_wframe')
    box(wx1, wx1 + 0.05, y0, y1, zf, zf + s * 0.05, frame, f'b{idx}_wframe')
    # 壁は中まで詰まった箱なので、ガラスは壁面の前（+0.012 m）に置き、その裏に暗い室内の板を置く
    dark = cmat('win_dark', (0.05, 0.05, 0.06), 0.95)
    if kind in ('alu', 'alu_curtain'):
        # 引き違いのガラス 2 枚（中央にレール）、裏は暗い室内
        mid = (wx0 + wx1) / 2
        box(wx0, wx1, y0, y1, zf + s * 0.002, zf + s * 0.01, dark, f'b{idx}_interior')
        box(wx0, mid - 0.02, y0, y1, zf + s * 0.012, zf + s * 0.024, MATS['glass'], f'b{idx}_glassL')
        box(mid + 0.02, wx1, y0, y1, zf + s * 0.012, zf + s * 0.024, MATS['glass'], f'b{idx}_glassR')
        box(mid - 0.02, mid + 0.02, y0, y1, zf - s * 0.01, zf + s * 0.03, frame, f'b{idx}_rail')
        if kind == 'alu_curtain':
            # 片側に寄せたカーテン（窓の外側、ガラスの手前）
            cc = cmat(f'curt{random.randrange(4)}', random.choice(CURTAIN), 0.95)
            box(wx0 - 0.02, wx0 + 0.2, y0 - 0.1, y1 + 0.05, zf + s * 0.0, zf + s * 0.05, cc, f'b{idx}_curtain')
    elif kind == 'closed':
        # 雨戸を閉めた状態：窓いっぱいの横すじの板（スラット）と、上の戸袋（同じ横すじ）
        sh = cmat(f'shut{idx}', random.choice(SHUTTER), 0.7)
        box(wx0, wx1, y0, y1, zf + s * 0.0, zf + s * 0.05, sh, f'b{idx}_shutter')
        slats(wx0, wx1, y0, y1, zf + s * 0.05, s, 0.14, sh, f'b{idx}_shutterslat')
        box(wx0 - 0.05, wx1 + 0.05, y1 + 0.06, y1 + 0.2, zf, zf + s * 0.12, sh, f'b{idx}_shutterbox')
        slats(wx0 - 0.05, wx1 + 0.05, y1 + 0.06, y1 + 0.2, zf + s * 0.12, s, 0.07, sh, f'b{idx}_boxslat')
    else:
        # 雨戸を開けた状態：ガラスが見え、戸が両脇に畳まれている（横すじ付き）
        box(wx0, wx1, y0, y1, zf + s * 0.002, zf + s * 0.01, dark, f'b{idx}_interior')
        box(wx0, wx1, y0, y1, zf + s * 0.012, zf + s * 0.024, MATS['glass'], f'b{idx}_glass')
        sh = cmat(f'shut{idx}', random.choice(SHUTTER), 0.7)
        box(wx0 - 0.34, wx0 - 0.06, y0, y1, zf + s * 0.0, zf + s * 0.05, sh, f'b{idx}_shutterL')
        box(wx1 + 0.06, wx1 + 0.34, y0, y1, zf + s * 0.0, zf + s * 0.05, sh, f'b{idx}_shutterR')
        slats(wx0 - 0.34, wx0 - 0.06, y0, y1, zf + s * 0.05, s, 0.14, sh, f'b{idx}_slatL')
        slats(wx1 + 0.06, wx1 + 0.34, y0, y1, zf + s * 0.05, s, 0.14, sh, f'b{idx}_slatR')
    # 窓台（壁から出る）
    box(wx0 - 0.12, wx1 + 0.12, y0 - 0.1, y0 - 0.02, zf + s * 0.04, zf + s * 0.2, MATS['frame'], f'b{idx}_sill')


def building(b, idx):
    x0, z0, w, d, floors, front = b['x0'], b['z0'], b['w'], b['d'], b['floors'], b['front']
    h = floors * 3.1 + 0.5
    s = 1 if front == '+z' else -1
    zf = z0 + d if front == '+z' else z0          # 道に面する壁の位置
    zb = zf - s * 0.4                              # 1階の店先（0.4 m 引っ込む）
    kind, col = random.choice(WALLS)
    wall = wall_mat(WALL_TEX[kind])
    tile = cmat('tilebase', (0.36, 0.33, 0.30), 0.5)
    concrete = cmat('concrete', (0.66, 0.65, 0.62), 0.9)
    # 2階以上の壁（全奥行き）。1階は店先だけ奥へ下げ、両脇に柱（タイル張り）を残す
    s2_uv(box(x0, x0 + w, GROUND, h, z0, z0 + d, wall, f'b{idx}_body'))
    lo, hi = (z0, zb) if s > 0 else (zb, z0 + d)
    pw = 0.3
    s2_uv(box(x0, x0 + w, 0, GROUND, lo, hi, wall, f'b{idx}_lower'))
    pl = sorted([zb, zf])
    box(x0, x0 + pw, 0, GROUND, pl[0], pl[1], tile, f'b{idx}_pillarL')
    box(x0 + w - pw, x0 + w, 0, GROUND, pl[0], pl[1], tile, f'b{idx}_pillarR')
    box(x0 + pw, x0 + w - pw, 0, 0.9, zb, zb + s * 0.02, tile, f'b{idx}_tileband')
    # 屋上：パラペット（縁）と、たまに給水タンク
    s2_uv(box(x0 - 0.04, x0 + w + 0.04, h, h + 0.5, z0 - 0.04, z0 + d + 0.04, MATS['roof'], f'b{idx}_parapet'))
    if random.random() < 0.35:
        tx = x0 + random.uniform(0.8, w - 1.6)
        box(tx, tx + 1.1, h + 0.5, h + 1.6, z0 + 2, z0 + 3.2, cmat('tank', (0.55, 0.55, 0.52), 0.6, 0.3), f'b{idx}_tank')
    colour = b['signColor']
    sm = mat(f'sign{idx}', tuple(colour), 0.5)
    awn = random.choice(AWNING_COLORS)
    am = mat(f'awn{idx}', awn, 0.85)
    balcony = random.random() < 0.3
    metal_m = MATS['metal']
    # 1階：看板帯（壁面に付く）、庇、奥の店先（木の枠・ガラス戸・暖簾）
    box(x0 + 0.15, x0 + w - 0.15, GROUND + 0.1, GROUND + 0.7, zf + s * 0.05, zf + s * 0.30, sm, f'b{idx}_fascia')
    # 庇：上の鉄の横棒（濃い灰色）、壁から斜めに出る布（傾き）、前の端の垂れ（valance）
    steel_dark = cmat('steel_dark', (0.24, 0.26, 0.28), 0.5, 0.6)
    ax0, ax1 = x0 + 0.05, x0 + w - 0.05
    box(ax0, ax1, 3.04, 3.12, zf, zf + s * 0.07, steel_dark, f'b{idx}_awntop')
    prism_x(ax0, ax1, [(zf, 3.04), (zf + s * 0.85, 2.62), (zf + s * 0.85, 2.59), (zf, 3.01)], am, f'b{idx}_awning')
    prism_x(ax0, ax1, [(zf + s * 0.85, 2.62), (zf + s * 0.87, 2.62), (zf + s * 0.87, 2.45), (zf + s * 0.85, 2.45)],
            am, f'b{idx}_valance')
    inner = w - 2 * pw
    door_w = inner * random.uniform(0.5, 0.8)
    dx0 = x0 + pw + (inner - door_w) * random.uniform(0.0, 1.0)
    fw = 0.07
    wood = MATS['wood']
    # 店先：ガラスは奥まりの前寄り（zb から 0.36 m）。裏の室内は暗い箱（枠から 0.3 m 内側）と棚（薄い箱、暖色）と商品（小さい箱）
    gz = zb + s * 0.36
    dark = cmat('shop_dark', (0.05, 0.05, 0.06), 0.95)
    box(dx0 + 0.3, dx0 + door_w - 0.3, 1.28, 2.30, zb + s * 0.02, zb + s * 0.30, dark, f'b{idx}_interior')
    warm = [(0.78, 0.46, 0.24), (0.62, 0.36, 0.22), (0.82, 0.70, 0.46), (0.55, 0.30, 0.18), (0.74, 0.58, 0.34)]
    for yb in (1.50, 1.86, 2.20):
        box(dx0 + 0.3, dx0 + door_w - 0.3, yb, yb + 0.025, zb + s * 0.05, zb + s * 0.22,
            cmat(f'shelf{random.randrange(5)}', random.choice(warm), 0.7), f'b{idx}_shelf')
        cx = dx0 + 0.36
        while True:
            pw2 = random.uniform(0.14, 0.26); ph = random.uniform(0.12, 0.26)
            if cx + pw2 > dx0 + door_w - 0.36:
                break
            box(cx, cx + pw2, yb + 0.025, yb + 0.025 + ph, zb + s * 0.07, zb + s * 0.16,
                cmat(f'prod{random.randrange(5)}', random.choice(warm), 0.6), f'b{idx}_product')
            cx += pw2 + random.uniform(0.06, 0.2)
    box(dx0, dx0 + door_w, 0.98, GROUND - 0.5, gz, gz + s * 0.02, MATS['glass'], f'b{idx}_shopglass')
    box(dx0 - fw, dx0 + door_w + fw, 0.9, 0.98, gz - s * 0.03, zf, wood, f'b{idx}_sillwood')
    box(dx0 - fw, dx0 + door_w + fw, GROUND - 0.57, GROUND - 0.5, gz - s * 0.03, zf, wood, f'b{idx}_headwood')
    box(dx0 - fw, dx0, 0.98, GROUND - 0.5, gz - s * 0.03, zf, wood, f'b{idx}_postL')
    box(dx0 + door_w, dx0 + door_w + fw, 0.98, GROUND - 0.5, gz - s * 0.03, zf, wood, f'b{idx}_postR')
    if random.random() < 0.5:
        # 暖簾（店の入口の布）：ガラスの前に垂れる
        box(dx0 + 0.08, dx0 + door_w - 0.08, GROUND - 1.0, GROUND - 0.6, gz + s * 0.03, zf, am, f'b{idx}_noren')
    # ローラーシャッターの戸袋：扉の上（枠の上から庇の下まで）。前面に横すじ（薄い箱）を並べる
    shutter_m = cmat('shop_shutter', (0.50, 0.52, 0.54), 0.5, 0.5)
    sx0, sx1 = dx0 - fw, dx0 + door_w + fw
    box(sx0, sx1, 2.62, 2.94, zb + s * 0.10, zf, shutter_m, f'b{idx}_rollerbox')
    slats(sx0 + 0.02, sx1 - 0.02, 2.62, 2.94, zf, s, 0.07, cmat('shop_slat', (0.40, 0.42, 0.44), 0.5, 0.5), f'b{idx}_rollerslat')
    # 突き出し看板：枠（濃い色）、看板の面、文字を書く白い板、壁の取り付け板と腕（上と下）
    if not balcony and random.random() < 0.6:
        bx = x0 + random.uniform(0.2, w - 0.7)
        bt, bb = GROUND + 1.75, GROUND + 1.0          # 看板の上端と下端
        zs0, zs1 = zf + s * 0.04, zf + s * 0.66       # 壁から道へ出る幅
        tr = cmat('blade_trim', (0.12, 0.10, 0.09), 0.6)
        cream = cmat('blade_cream', (0.85, 0.82, 0.74), 0.7)
        bt_w = 0.08                                   # 看板の厚み
        box(bx, bx + bt_w, bt - 0.06, bt, zs0, zs1, tr, f'b{idx}_bladeTop')
        box(bx, bx + bt_w, bb, bb + 0.06, zs0, zs1, tr, f'b{idx}_bladeBottom')
        box(bx, bx + bt_w, bb + 0.06, bt - 0.06, zs0, zs0 + 0.06, tr, f'b{idx}_bladeFront')
        box(bx, bx + bt_w, bb + 0.06, bt - 0.06, zs1 - 0.06, zs1, tr, f'b{idx}_bladeBack')
        box(bx + 0.02, bx + 0.06, bb + 0.06, bt - 0.06, zs0 + 0.06, zs1 - 0.06, sm, f'b{idx}_bladeFace')
        box(bx + 0.058, bx + 0.068, bb + 0.18, bt - 0.18, zs0 + 0.14, zs1 - 0.14, cream, f'b{idx}_bladeTextA')
        box(bx + 0.012, bx + 0.022, bb + 0.18, bt - 0.18, zs0 + 0.14, zs1 - 0.14, cream, f'b{idx}_bladeTextB')
        box(bx + 0.03, bx + 0.05, bt + 0.02, bt + 0.05, zf, zs1 - 0.1, tr, f'b{idx}_bladeArmTop')
        box(bx + 0.03, bx + 0.05, bb - 0.05, bb - 0.02, zf, zs1 - 0.1, tr, f'b{idx}_bladeArmBottom')
        box(bx, bx + bt_w, bb + 0.1, bt - 0.1, zf, zf + s * 0.04, tr, f'b{idx}_bladePlate')
    # 2階以上：窓（枠を壁から出し、ガラスは 2 cm 奥へ）。下から 2 階の窓台の高さに合わせる
    cols = max(1, round(w / 1.9)); cw = w / cols
    for k in range(1, floors):
        y0 = k * 3.1 + 0.95; y1 = y0 + 1.4
        for c in range(cols):
            wx0 = x0 + c * cw + cw * 0.18; wx1 = wx0 + cw * 0.64
            window(idx, wx0, wx1, y0, y1, zf, s)
            if random.random() < 0.3 and not (k == 1 and balcony):
                box(wx1 - 0.6, wx1 - 0.05, y0 - 0.7, y0 - 0.2, zf + s * 0.09, zf + s * 0.55, MATS['ac'], f'b{idx}_ac')
    # 2 階のベランダ（約 3 割）：床、手すり、干し物
    if balcony:
        bz = zf + s * 0.9
        bl, bh = x0 + 0.05, x0 + w - 0.05
        box(bl, bh, 3.75, 3.9, zf, bz, concrete, f'b{idx}_balslab')
        box(bl, bh, 3.7, 3.9, bz - s * 0.04, bz, concrete, f'b{idx}_baledge')
        box(bl, bh, 4.85, 4.9, bz - s * 0.02, bz, metal_m, f'b{idx}_railtop')
        box(bl, bl + 0.05, 3.9, 4.9, zf, bz, metal_m, f'b{idx}_railL')
        box(bh - 0.05, bh, 3.9, 4.9, zf, bz, metal_m, f'b{idx}_railR')
        n = max(2, int((bh - bl) / 0.25))
        for i in range(1, n):
            px = bl + i * (bh - bl) / n
            box(px, px + 0.02, 3.9, 4.85, bz - s * 0.03, bz - s * 0.01, metal_m, f'b{idx}_baluster')
        # 物干し竿と洗濯物
        box(bl + 0.2, bh - 0.2, 4.45, 4.48, zf + s * 0.6, zf + s * 0.62, metal_m, f'b{idx}_pole')
        for i in range(random.randint(1, 3)):
            cx = bl + 0.3 + random.uniform(0, bh - bl - 1.2)
            box(cx, cx + random.uniform(0.35, 0.55), 4.0, 4.45, zf + s * 0.6, zf + s * 0.61,
                cmat(f'cloth{random.randrange(4)}', random.choice(CLOTH), 0.9), f'b{idx}_laundry')
    # 屋根の縁
    box(x0 - 0.1, x0 + w + 0.1, h + 0.45, h + 0.5, zf + s * 0.0, zf + s * 0.35, MATS['frame'], f'b{idx}_eave')


def s2_uv(obj):
    """平面投影の UV（単位は m）を付ける。box() は UV を作らないので、2 階建ての部品だけに付ける。
    テクスチャを GLB に書き出すとき（Image Texture を Base Color に直接つないだ材質）に必要。"""
    me = obj.data
    uv = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if ax == 2:
                u, v = co.x, co.y
            elif ax == 1:
                u, v = co.x, co.z
            else:
                u, v = co.y, co.z
            uv.data[li].uv = (u, v)


def tex_image(name):
    """テクスチャ画像は一度だけ読む（同じ名前は使い回す）。"""
    return bpy.data.images.get(name) or bpy.data.images.load(os.path.join(TEX, name))


def s2_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m


def s2_bump(nd, ln, crd, bsdf, image_name, scale, strength):
    """テクスチャの明暗を凹凸（バンプ）にして、Normal に入れる。座標は UV（s2_uv() で作る平面投影）。"""
    mp = nd.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale, scale, scale)
    ln.new(crd.outputs['UV'], mp.inputs['Vector'])
    img = nd.new('ShaderNodeTexImage'); img.image = tex_image(image_name)
    ln.new(mp.outputs['Vector'], img.inputs['Vector'])
    bump = nd.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    bump.inputs['Distance'].default_value = 0.01
    ln.new(img.outputs['Color'], bump.inputs['Height'])
    ln.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return img


def s2_wall(name, base):
    """2階建ての外壁。Base Color は基準色のまま、足元と屋上の下に汚れ（Noise と Map Range で混ぜる）、
    窓から下へ流れる雨だれのような縦すじ、モルタル（plaster.png）の粒の凹凸を重ねる。"""
    m = s2_mat(name)
    nt = m.node_tree; nd = nt.nodes; ln = nt.links
    bsdf = nd['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.9
    # 既定値も基準色にする（glTF には Mix ノードが書き出されず、この既定値だけが残るため）
    bsdf.inputs['Base Color'].default_value = (*base, 1)
    crd = nd.new('ShaderNodeTexCoord')
    sep = nd.new('ShaderNodeSeparateXYZ')
    ln.new(crd.outputs['Object'], sep.inputs['Vector'])   # Z = 高さ（ゲームの y）

    def mrange(src, f0, f1, t0, t1):
        n = nd.new('ShaderNodeMapRange'); n.clamp = True
        n.inputs['From Min'].default_value = f0; n.inputs['From Max'].default_value = f1
        n.inputs['To Min'].default_value = t0; n.inputs['To Max'].default_value = t1
        ln.new(src, n.inputs['Value'])
        return n.outputs['Result']

    def math(op, a, b, clamp=False):
        n = nd.new('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
        ln.new(a, n.inputs[0])
        if isinstance(b, (int, float)):
            n.inputs[1].default_value = b
        else:
            ln.new(b, n.inputs[1])
        return n.outputs[0]

    bottom = mrange(sep.outputs['Z'], 0.0, 1.3, 1.0, 0.0)     # 足元（0〜1.3 m）
    under_eave = mrange(sep.outputs['Z'], 4.6, 6.0, 0.0, 0.7)  # 屋上の縁の下（4.6〜6.0 m）
    dirt = math('ADD', bottom, under_eave, clamp=True)
    mp = nd.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (2.5, 2.5, 0.08)   # X に少し細かく、高さ方向に長く（雨だれの筋）
    ln.new(crd.outputs['Object'], mp.inputs['Vector'])
    nz = nd.new('ShaderNodeTexNoise'); nz.inputs['Detail'].default_value = 4.0
    ln.new(mp.outputs['Vector'], nz.inputs['Vector'])
    streak = mrange(nz.outputs['Fac'], 0.5, 0.8, 0.0, 1.0)
    total = math('ADD', dirt, math('MULTIPLY', streak, 0.2), clamp=True)
    mix = nd.new('ShaderNodeMixRGB'); mix.blend_type = 'MIX'
    ln.new(total, mix.inputs['Fac'])
    mix.inputs['Color1'].default_value = (*base, 1)        # 基準色
    mix.inputs['Color2'].default_value = (0.42, 0.39, 0.34, 1)   # 汚れの色
    ln.new(mix.outputs['Color'], bsdf.inputs['Base Color'])
    s2_bump(nd, ln, crd, bsdf, 'plaster.png', 1.5, 0.15)
    return m


def s2_glass():
    """ガラス：商店街と同じ glass 材質（Base Color と Alpha が GLB に出る）。以前の黒いノード式は書き出されず、暗い箱になっていた。"""
    return MATS['glass']


def s2_canvas(name, base):
    """帆布（キャンバス）：粗い面に、斜めから光る薄いシーン（Sheen）をつける。"""
    m = s2_mat(name)
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*base, 1)
    bsdf.inputs['Roughness'].default_value = 0.8
    bsdf.inputs['Sheen Weight'].default_value = 0.5
    bsdf.inputs['Sheen Roughness'].default_value = 0.4
    bsdf.inputs['Sheen Tint'].default_value = (0.9, 0.9, 0.9, 1)   # 4.0 では色（RGBA）
    return m


def build_shophouse2(b, idx):
    """2階建て店舗兼住宅。仕様は docs/reference/specs/shophouse2.md（乱数を使わない）。
    b: x0, z0, w（間口）, d（奥行）, front（道に面する壁の向き '+z' か '-z'）。
    寸法（本体 5.0 x 6.4 x 10.0 m）は仕様のまま。質感は材質（ノード）と小さな部品で足す。"""
    x0, z0, w, d = b['x0'], b['z0'], b['w'], b['d']
    s = 1 if b['front'] == '+z' else -1
    zf = z0 + d if s > 0 else z0          # 道に面する壁
    zb = zf - s * 0.4                      # 1階の店先（0.4 m 奥へ引っ込む）
    GF, TOP, EDGE = 3.0, 6.0, 6.4          # 1階と2階の階高、2階の壁の上端、屋上の縁の上端
    xl, xr = x0 + 0.05, x0 + w - 0.05      # 看板・庇の左右端
    pw = 0.3                               # 店先の両側の柱の幅
    ix0, ix1 = x0 + pw, x0 + w - pw        # 店先の開口
    dx0, dx1 = x0 + 0.35, x0 + 1.25        # ガラス戸（扉）の左右
    WY0, WY1 = 3.9, 5.0                    # 2階の窓の下端・上端
    WIN = [(x0 + 0.6, x0 + 1.8), (x0 + 3.2, x0 + 4.4)]   # 2階の窓 2 つの x 範囲
    # 壁：クリーム色のモルタル画像を Base Color に直接つなぐ（GLB に書き出される）。1 m = 1 枚（UV は m 単位）
    wall = mat('s2_mortar', (0.86, 0.82, 0.72), 0.9, image='shophouse_mortar.png', scale=(1, 1))
    conc = cmat('s2_concrete', (0.66, 0.65, 0.62), 0.9)
    wood = cmat('s2_wood', (0.33, 0.24, 0.16), 0.85)
    glass = s2_glass()
    alu = cmat('s2_alu', (0.62, 0.64, 0.67), 0.45, 0.5)
    sign = cmat('s2_sign', (0.62, 0.12, 0.10), 0.5)
    panel = cmat('s2_panel', (0.93, 0.91, 0.85), 0.7)      # 文字を書く場所（明るい板）
    trim = cmat('s2_trim', (0.12, 0.10, 0.09), 0.6)        # 看板の縁の濃い色
    awn = s2_canvas('s2_awning', (0.18, 0.38, 0.24))
    shutter = cmat('s2_shutter', (0.55, 0.57, 0.60), 0.5, 0.6)
    ac = cmat('s2_ac', (0.80, 0.82, 0.84), 0.6)
    pole = cmat('s2_pole', (0.55, 0.57, 0.60), 0.5, 0.6)
    pipe = cmat('s2_pipe', (0.50, 0.50, 0.48), 0.6)
    meter = cmat('s2_meter', (0.80, 0.80, 0.77), 0.5, 0.3)
    dark = cmat('s2_interior', (0.04, 0.04, 0.05), 0.95)   # 窓の奥の暗い室内
    ridge = cmat('s2_ridge', (0.50, 0.50, 0.50), 0.6)      # 屋上の縁の灰色の笠木
    roof = s2_mat('s2_roof')
    rb = roof.node_tree.nodes['Principled BSDF']
    rb.inputs['Roughness'].default_value = 0.8
    rb.inputs['Base Color'].default_value = (0.42, 0.44, 0.46, 1)
    rimg = roof.node_tree.nodes.new('ShaderNodeTexImage'); rimg.image = tex_image('shophouse_roof.png')
    rcrd = roof.node_tree.nodes.new('ShaderNodeTexCoord')
    rmp = roof.node_tree.nodes.new('ShaderNodeMapping'); rmp.inputs['Scale'].default_value = (1.0, 1.0, 1.0)
    roof.node_tree.links.new(rcrd.outputs['UV'], rmp.inputs['Vector'])
    roof.node_tree.links.new(rmp.outputs['Vector'], rimg.inputs['Vector'])
    roof.node_tree.links.new(rimg.outputs['Color'], rb.inputs['Base Color'])
    s2_bump(roof.node_tree.nodes, roof.node_tree.links, rcrd, rb, 'shophouse_roof.png', 1.0, 0.3)

    # 本体：2階の壁。窓の位置だけ穴をあけるため、箱を分けて組む（窓の奥に暗い室内を置く）
    box(x0, x0 + w, GF, WY0, z0, z0 + d, wall, 's2_body_upper_a')
    box(x0, x0 + w, WY1, TOP, z0, z0 + d, wall, 's2_body_upper_c')
    edges = [x0] + [v for pr in WIN for v in pr] + [x0 + w]
    for i in range(0, len(edges), 2):
        box(edges[i], edges[i + 1], WY0, WY1, z0, z0 + d, wall, f's2_body_upper_b{i // 2}')
    # 1階：店先だけ奥へ下げ、両側に柱を残す
    lo, hi = (z0, zb) if s > 0 else (zb, z0 + d)
    box(x0, x0 + w, 0, GF, lo, hi, wall, 's2_body_lower')
    pl = sorted([zb, zf])
    box(x0, x0 + pw, 0, GF, pl[0], pl[1], wall, 's2_body_pillarL')
    box(x0 + w - pw, x0 + w, 0, GF, pl[0], pl[1], wall, 's2_body_pillarR')
    # 屋上：陸屋根。上面に瓦の質感（roof_tile.png の凹凸）、前縁に灰色の笠木
    par = box(x0, x0 + w, TOP, EDGE, z0, z0 + d, conc, 's2_parapet')
    par.data.materials.append(roof)
    for p in par.data.polygons:
        if p.normal.z > 0.5:
            p.material_index = 1
    box(x0 - 0.05, x0 + w + 0.05, 6.28, EDGE, zf - s * 0.14, zf + s * 0.02, ridge, 's2_ridge')

    # 1階の店先：腰板（木）、ガラス戸と木の枠、右側のショーウィンドウ、扉の上のシャッターボックス
    box(ix0, ix1, 0, 0.45, zb, zb + s * 0.06, wood, 's2_kickband')
    box(dx0, dx1, 0.45, 2.05, zb + s * 0.02, zb + s * 0.04, glass, 's2_doorglass')
    box(dx0 - 0.07, dx0, 0.45, 2.05, zb, zb + s * 0.08, wood, 's2_doorpostL')
    box(dx1, dx1 + 0.07, 0.45, 2.05, zb, zb + s * 0.08, wood, 's2_doorpostR')
    box(dx1 + 0.07, ix1, 0.45, 2.05, zb + s * 0.02, zb + s * 0.04, glass, 's2_shopglass')
    box(dx0 - 0.07, dx1 + 0.07, 2.05, 2.35, zb, zb + s * 0.2, shutter, 's2_shutterbox')
    # 店先の天井、平板の横長の看板（全幅）と、文字を書く明るい板（枠は濃い色）
    box(ix0, ix1, 2.60, GF, zb, zf, wall, 's2_soffit')
    box(xl, xr, 2.60, GF, zf, zf + s * 0.12, sign, 's2_fascia')
    box(xl + 0.3, xr - 0.3, 2.68, 2.92, zf + s * 0.12, zf + s * 0.14, panel, 's2_sign_panel')
    box(xl + 0.25, xr - 0.25, 2.92, 2.95, zf + s * 0.12, zf + s * 0.15, trim, 's2_trim_top')
    box(xl + 0.25, xr - 0.25, 2.65, 2.68, zf + s * 0.12, zf + s * 0.15, trim, 's2_trim_bottom')
    box(xl + 0.25, xl + 0.28, 2.65, 2.95, zf + s * 0.12, zf + s * 0.15, trim, 's2_trim_left')
    box(xr - 0.28, xr - 0.25, 2.65, 2.95, zf + s * 0.12, zf + s * 0.15, trim, 's2_trim_right')
    # 低い平板の庇（canvas、壁面から 0.8 m 出る）と、下端の垂れ（valance）
    box(xl, xr, 2.40, 2.60, zb, zf + s * 0.8, awn, 's2_awning')
    box(xl, xr, 2.28, 2.40, zf + s * 0.7, zf + s * 0.8, awn, 's2_awning_valance')

    # 2階の窓 2 つ：アルミ枠、窓台、奥に 0.3 m 引っ込んだ暗い室内、ガラス（フレネル）
    fr = 0.05
    for k, (wx0, wx1) in enumerate(WIN):
        box(wx0 - fr, wx1 + fr, WY1, WY1 + fr, zf, zf + s * fr, alu, f's2_win{k}_top')
        box(wx0 - fr, wx1 + fr, WY0 - fr, WY0, zf, zf + s * fr, alu, f's2_win{k}_bottom')
        box(wx0 - fr, wx0, WY0, WY1, zf, zf + s * fr, alu, f's2_win{k}_left')
        box(wx1, wx1 + fr, WY0, WY1, zf, zf + s * fr, alu, f's2_win{k}_right')
        box(wx0 - 0.08, wx1 + 0.08, WY0 - 0.1, WY0 - 0.04, zf, zf + s * 0.12, conc, f's2_win{k}_sill')
        box(wx0, wx1, WY0, WY1, zf - s * 0.3, zf - s * 0.28, dark, f's2_win{k}_interior')
        box(wx0, wx1, WY0, WY1, zf + s * 0.01, zf + s * 0.02, glass, f's2_win{k}_glass')

    # 室外機（1 台、窓の間）と小さい物干し竿（ブラケット 2 本で壁から出す）
    box(x0 + 2.2, x0 + 2.9, 3.3, 3.85, zf, zf + s * 0.4, ac, 's2_ac')
    box(x0 + 0.5, x0 + 1.5, 3.5, 3.53, zf + s * 0.5, zf + s * 0.53, pole, 's2_pole')
    box(x0 + 0.5, x0 + 0.52, 3.5, 3.53, zf, zf + s * 0.5, pole, 's2_bracketL')
    box(x0 + 1.48, x0 + 1.5, 3.5, 3.53, zf, zf + s * 0.5, pole, 's2_bracketR')
    # 竪樋（左の柱の前、軒から地面まで）と、右の柱の前のガスメーター（地面に近い）
    box(x0 + 0.12, x0 + 0.2, 0.0, EDGE, zf, zf + s * 0.1, pipe, 's2_downpipe')
    box(x0 + w - 0.27, x0 + w - 0.1, 0.5, 0.9, zf, zf + s * 0.15, meter, 's2_gasmeter')
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o.name.startswith('s2_') and not o.data.uv_layers:
            s2_uv(o)



def bounds(prefixes):
    """指定の名前で始まる部品の範囲（ゲーム座標: x 横、y 高さ、z 奥行き）。Blender の X=x, Y=-z, Z=y から変換。"""
    lo, hi = [1e9] * 3, [-1e9] * 3
    for o in bpy.data.objects:
        if o.type != 'MESH' or not o.name.startswith(prefixes):
            continue
        for c in o.bound_box:
            g = (c[0], c[2], -c[1])
            for i in range(3):
                lo[i], hi[i] = min(lo[i], g[i]), max(hi[i], g[i])
    return lo, hi


SIGN_TEXTS = ['食堂', '酒', '薬局', '米穀', '喫茶', '鮮魚', '精肉', '珈琲', '居酒屋', '和菓子',
              'クリーニング', '理髪', '文具', '八百屋', '豆腐', 'そば', 'ラーメン', 'たばこ', '花屋', '書店']


def sign_info(b):
    """看板の文字と色を決める（JS 側で文字を描く）。"""
    c = random.choice(SIGN_COLORS)
    b['sign'] = random.choice(SIGN_TEXTS)
    b['signColor'] = [round(v, 3) for v in c]
    return b


def layout():
    """二列の商店街。向かい合う建物の間は約13m（車道と両側の歩道を含む）。"""
    rows = []
    x = 8.0
    while x < 59.5:
        w = min(random.uniform(4.5, 7.0), 60 - x)
        rows.append(sign_info({'x0': x, 'z0': -14.5, 'w': w, 'd': 10, 'floors': random.choice([2, 2, 3, 3, 3, 4]), 'front': '+z'})); x += w
    x = -60.0
    while x < 59.5:
        w = min(random.uniform(4.5, 7.0), 60 - x)
        rows.append(sign_info({'x0': x, 'z0': 9.0, 'w': w, 'd': 10, 'floors': random.choice([2, 2, 3, 3, 3, 4]), 'front': '-z'})); x += w
    return rows


if ONLY_SHOPHOUSE2:
    # テスト用：2階建て店舗兼住宅 1 棟だけ（商店街の配置 layout() は使わない）
    rows = [{'x0': -2.5, 'z0': -10.0, 'w': 5.0, 'd': 10.0, 'floors': 2, 'front': '+z'}]
    build_shophouse2(rows[0], 0)
    lo, hi = bounds(('s2_body', 's2_parapet'))
    print('shophouse2 body bounds (m): x', lo[0], hi[0], ' y', lo[1], hi[1], ' z', lo[2], hi[2])
    print('shophouse2 body size (m): w', round(hi[0] - lo[0], 3), ' h', round(hi[1] - lo[1], 3), ' d', round(hi[2] - lo[2], 3))
    lo, hi = bounds(('s2_',))
    print('shophouse2 all parts (m): x', lo[0], hi[0], ' y', lo[1], hi[1], ' z', lo[2], hi[2])
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'shophouse2.glb'), export_format='GLB', use_selection=False)
    print('exported shophouse2 test to', OUT)
else:
    rows = layout()
    for i, b in enumerate(rows):
        building(b, i)

    bpy.ops.object.select_all(action='SELECT')
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'street_buildings.glb'), export_format='GLB', use_selection=False)
    with open(os.path.join(OUT, 'street_layout.json'), 'w', encoding='utf-8') as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    print('exported', len(rows), 'buildings to', OUT)
