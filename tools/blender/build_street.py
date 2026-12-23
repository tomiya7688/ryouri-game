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


# 壁の画像：モルタル 1 枚と、その色違い 2 枚（GLB に画像は 3 枚まで）。壁の種類ごとに選ぶ。
WALL_TEX = {'mortar': 'shophouse_mortar.png', 'white': 'shophouse_mortar.png',
            'wood': 'shophouse_mortar_warm.png', 'ochre': 'shophouse_mortar_warm.png',
            'tile': 'shophouse_mortar_grey.png', 'steel': 'shophouse_mortar_grey.png'}
WALL_MATS = {}


def tinted_mat(name, image):
    """テクスチャの壁。色合いは頂点の色（paint_tint で入れる）をテクスチャに掛ける。画像は増やさない。"""
    m = mat(name, (1, 1, 1), 0.9, image=image, scale=(1, 1))
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
    for lk in list(nt.links):
        if lk.to_socket == bsdf.inputs['Base Color']:
            nt.links.remove(lk)
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Tint'
    mix = nt.nodes.new('ShaderNodeMixRGB')
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Fac'].default_value = 1.0
    nt.links.new(tex.outputs['Color'], mix.inputs['Color1'])
    nt.links.new(vc.outputs['Color'], mix.inputs['Color2'])
    nt.links.new(mix.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def paint_tint(obj, tint):
    """部品の全頂点に、壁の色合い（Tint の頂点色）を入れる。tinted_mat() の材質を使う部品に付ける。"""
    col = obj.data.color_attributes.new('Tint', 'FLOAT_COLOR', 'CORNER')
    for dt in col.data:
        dt.color = (*tint, 1.0)


SHUTTER = [(0.27, 0.30, 0.32), (0.38, 0.27, 0.22), (0.25, 0.32, 0.27), (0.55, 0.52, 0.46)]   # 退色した色


def cmat(key, color, rough=0.8, metal=0.0):
    """同じ材質は一度だけ作る（材質の数を抑える）。"""
    if key not in MATS:
        MATS[key] = mat(key, color, rough, metal)
    return MATS[key]


CURTAIN = [(0.72, 0.64, 0.50), (0.50, 0.60, 0.63), (0.62, 0.42, 0.37), (0.78, 0.76, 0.72)]
CLOTH = [(0.85, 0.85, 0.84), (0.55, 0.62, 0.70), (0.72, 0.48, 0.42), (0.52, 0.62, 0.50)]
GROUND = 3.1   # 1階の高さ。2階以上は 3.1 m ごと


def faded(c, k):
    """色を灰色へ k（0〜1）だけ寄せる。派手な原色を退色させるため。"""
    g = (c[0] + c[1] + c[2]) / 3
    return tuple(v + (g - v) * k for v in c)


def lighten(c, k):
    """白へ k だけ寄せる（退色した庇の垂れ、看板の明るい面）。"""
    return tuple(v + (1 - v) * k for v in c)


def tone(c, R):
    """同じ色の系統の中で、建物ごとに明るさと色味（赤み、青み）をずらす。遠くから見て店の区別が付くように。"""
    k = R.uniform(0.80, 1.10)
    d = [R.uniform(-0.05, 0.05) for _ in range(3)]
    return tuple(min(1.0, max(0.0, v * k + dv)) for v, dv in zip(c, d))


# 窓と室外機の色：頂点の色で決める（GLB では頂点色が材質の色に掛かる）
GLASS_TOP, GLASS_BOT = (0.90, 0.94, 0.95), (0.24, 0.30, 0.34)   # ガラス：上は空の映り込み（明るい）、下は暗い
INNER_TOP, INNER_BOT = (1.00, 0.80, 0.50), (0.40, 0.25, 0.12)   # 店内の明かり：上が暖色、下は暗い
LACE_TOP, LACE_BOT = (0.97, 0.96, 0.92), (0.80, 0.78, 0.72)     # レースのカーテン
# 明かりの入った店（shop_lit）の窓：店内は暖色で強く光り、レースとガラスは暖色に染まって半透明に（明かりを隠さない）
LIT_INNER_TOP, LIT_INNER_BOT = (1.00, 0.90, 0.66), (0.80, 0.52, 0.26)
LIT_LACE_TOP, LIT_LACE_BOT = (1.00, 0.84, 0.56), (0.92, 0.62, 0.34)
LIT_GLASS_TOP, LIT_GLASS_BOT = (1.00, 0.86, 0.62), (0.70, 0.46, 0.24)


def shop_lit(b):
    """明かりの入った店かどうか。店の x0 と z0 だけから決める（乱数は使わない）。約 3 割の店が点く。"""
    return (int(round(b['x0'] * 10)) * 7 + int(round(b['z0'] * 10)) * 13) % 10 < 3
AC_BASE, AC_DIRT = (0.80, 0.82, 0.84), (0.40, 0.37, 0.33)       # 室外機：新しい色と、汚れの色


def lerp3(a, b, t):
    t = min(1.0, max(0.0, t))
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def vc_mat(name, rough, alpha=None, emit=None):
    """頂点の色（Tint）が材質の色になる材質。Base Color は白にして、頂点色をそのまま使う（tinted_mat と同じ考え）。
    alpha を入れると半透明（BLEND）。emit は発光の色（一定値）：窓の奥は建物の影に入って暗くなるため、少し持ち上げる。"""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Tint'
    nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    if alpha is not None:
        bsdf.inputs['Alpha'].default_value = alpha
        m.blend_method = 'BLEND'
    if emit is not None:
        em = bsdf.inputs['Emission'] if 'Emission' in bsdf.inputs else bsdf.inputs['Emission Color']
        em.default_value = (*emit, 1.0)
        bsdf.inputs['Emission Strength'].default_value = 1.0
    return m


def paint_by(obj, fn):
    """頂点の色を、頂点の位置（Blender の Z が高さ）から決める。Tint の頂点色（隅ごと）。"""
    ca = obj.data.color_attributes.new('Tint', 'FLOAT_COLOR', 'CORNER')
    vs = obj.data.vertices
    for lp in obj.data.loops:
        ca.data[lp.index].color = (*fn(vs[lp.vertex_index].co), 1.0)


MATS.update({
    'glass_vc': vc_mat('glass_vc', 0.05, alpha=0.45, emit=(0.10, 0.12, 0.14)),
    'win_inner': vc_mat('win_inner', 0.9, emit=(0.50, 0.30, 0.12)),
    'lace': vc_mat('lace', 0.95, alpha=0.6),
    'ac_dirty': vc_mat('ac_dirty', 0.6),
    # 明かりの入った店の窓（shop_lit）だけが使う材質
    'win_inner_lit': vc_mat('win_inner_lit', 0.9, emit=(0.90, 0.56, 0.22)),
    'lace_lit': vc_mat('lace_lit', 0.95, alpha=0.4),
    'glass_lit': vc_mat('glass_lit', 0.05, alpha=0.45, emit=(0.34, 0.22, 0.08)),
    # 店先の奥まり（ガラス越しに見える室内）：暗い店の奥の壁、天井（暗い店・明かりの店）、明かりの店の照明
    'shop_back': vc_mat('shop_back', 0.9),
    'shop_ceil': vc_mat('shop_ceil', 0.8),
    'shop_lamp_lit': vc_mat('shop_lamp_lit', 0.9, emit=(1.0, 0.85, 0.55)),
})
SHOP_BACK_TOP, SHOP_BACK_BOT = (0.46, 0.41, 0.34), (0.20, 0.18, 0.16)   # 暗い店の奥の壁：上が明るく、下が暗い（床に近い）
SHOP_CEIL_C = (0.62, 0.60, 0.56)                                       # 天井の色（暗い店）


RECESS = 0.20   # 窓の奥行き：壁面から奥へ引っ込む量（15〜25 cm の中央）


def face_box(ax, a0, a1, y0, y1, d0, d1, material, name='part'):
    """壁面の座標で直方体を作る。ax='z' の壁は a が x、d が z。ax='x' の壁は a が z、d が x。"""
    lo, hi = min(d0, d1), max(d0, d1)
    if ax == 'z':
        return box(a0, a1, y0, y1, lo, hi, material, name)
    return box(lo, hi, y0, y1, a0, a1, material, name)


def slats_face(ax, face, s, a0, a1, y0, y1, o, pitch, material, name):
    """壁面に平行な横すじ（雨戸の板）。o は壁面からの外向きの距離。"""
    y = y0 + pitch
    while y < y1 - 0.02:
        face_box(ax, a0, a1, y, y + 0.02, face + s * o, face + s * (o + 0.015), material, name)
        y += pitch


def skin_cells(ax, a0, a1, y0, y1, d0, d1, holes):
    """壁の外皮（厚み d0〜d1）を、開口 holes（(a0, a1, y0, y1) の並び）を除いて小さい箱に分ける。
    戻り値は (x0, x1, y0, y1, z0, z1) の並び。ax='z' なら a は x、ax='x' なら a は z。"""
    xs = sorted({a0, a1} | {v for h in holes for v in (h[0], h[1]) if a0 < v < a1})
    ys = sorted({y0, y1} | {v for h in holes for v in (h[2], h[3]) if y0 < v < y1})
    lo, hi = min(d0, d1), max(d0, d1)
    out = []
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            cx, cy = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
            if any(h[0] < cx < h[1] and h[2] < cy < h[3] for h in holes):
                continue
            if ax == 'z':
                out.append((xs[i], xs[i + 1], ys[j], ys[j + 1], lo, hi))
            else:
                out.append((lo, hi, ys[j], ys[j + 1], xs[i], xs[i + 1]))
    return out


def body_boxes(x0, x1, z0, z1, y0, y1, s, front_holes, left_holes, right_holes):
    """壁の箱を、芯と 4 面の外皮（厚み RECESS）に分ける。道に面する外皮（向き s）と、通りに見える側面の外皮に
    開口を空ける。開口の中に窓を置くので、窓は壁面から RECESS だけ奥に引っ込む。"""
    T = RECESS
    out = [(x0 + T, x1 - T, y0, y1, z0 + T, z1 - T)]
    fz = (z1 - T, z1) if s > 0 else (z0, z0 + T)
    bz = (z0, z0 + T) if s > 0 else (z1 - T, z1)
    out += skin_cells('z', x0, x1, y0, y1, fz[0], fz[1], front_holes)
    out += skin_cells('z', x0, x1, y0, y1, bz[0], bz[1], [])
    out += skin_cells('x', z0 + T, z1 - T, y0, y1, x0, x0 + T, left_holes)
    out += skin_cells('x', z0 + T, z1 - T, y0, y1, x1 - T, x1, right_holes)
    return out


def multi_box(name, boxes, material):
    """直方体の並び（x0, x1, y0, y1, z0, z1）を 1 つのメッシュにまとめる。box() と同じ頂点の順。"""
    verts, faces = [], []
    for (x0, x1, y0, y1, z0, z1) in boxes:
        xa, xb = sorted([x0, x1]); ya, yb = sorted([y0, y1]); za, zb = sorted([z0, z1])
        off = len(verts)
        verts += [(xa, -za, ya), (xb, -za, ya), (xb, -zb, ya), (xa, -zb, ya),
                  (xa, -za, yb), (xb, -za, yb), (xb, -zb, yb), (xa, -zb, yb)]
        faces += [tuple(off + i for i in f) for f in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()
    me.materials.append(material)
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def dirt_fn(y0, y1, ph):
    """室外機の汚れ：下ほど汚れ、汚れの濃さは場所で変わる（ph は窓ごとに変える）。"""
    def fn(v):
        t = (v.z - y0) / (y1 - y0)
        n = 0.5 + 0.5 * math.sin(v.x * 11.3 + v.z * 7.1 + ph)
        stain = (1 - min(1.0, max(0.0, t))) ** 2 * (0.45 + 0.55 * n)
        return lerp3(AC_BASE, AC_DIRT, min(1.0, stain))
    return fn


def boxes_overlap(a, b, eps=0.005):
    """箱 (x0, x1, y0, y1, z0, z1) どうしが重なるか。接しているだけなら重ならない。"""
    return all(a[i] < b[i + 1] - eps and b[i] < a[i + 1] - eps for i in (0, 2, 4))


def storefront_keepout(x0, w, zf, s, hand_box):
    """1 階の店先のうち、2 階以上の室外機が重なってはいけない部分（外へ出ている看板、庇、手書きの板）。
    看板の文字板は JS 側で作る（buildings3d.js の signPlane）。その位置は GROUND+0.12〜0.72、壁から 0.34 m 出る。"""
    def zr(a, b):
        return (min(zf + s * a, zf + s * b), max(zf + s * a, zf + s * b))
    ax0, ax1 = x0 + 0.05, x0 + w - 0.05
    boxes = [
        (x0 + 0.15, x0 + w - 0.15, GROUND + 0.1, GROUND + 0.7) + zr(-0.05, 0.30),   # 看板帯（壁の板）
        (x0 + 0.3, x0 + w - 0.3, GROUND + 0.12, GROUND + 0.72) + zr(0.0, 0.34),     # 看板の文字板（JS）
        (ax0, ax1, 2.52, 3.12) + zr(0.0, 0.87),                                      # 庇（布と金属の横棒）
    ]
    if hand_box is not None:
        boxes.append(hand_box)
    return boxes


def ac_unit(name, xr, yr, zr, face, sg, Q):
    """室外機：汚れの頂点色の箱と、道に面する表（face は 'x' か 'z'、sg は外向き +1 か -1）の格子の筋（横の細い板 5 本）。"""
    x0, x1 = xr; y0, y1 = yr; z0, z1 = zr
    body = box(x0, x1, y0, y1, z0, z1, MATS['ac_dirty'], name)
    paint_by(body, dirt_fn(y0, y1, Q.uniform(0, 6.28)))
    grille = cmat('ac_grille', (0.40, 0.42, 0.44), 0.7)
    F = (x1 if sg > 0 else x0) if face == 'x' else (z1 if sg > 0 else z0)
    for j in range(5):
        yy = y0 + (y1 - y0) * (j + 1) / 6
        if face == 'x':
            box(F - sg * 0.005, F + sg * 0.02, yy, yy + 0.03, z0 + 0.06, z1 - 0.06, grille, name + '_grille')
        else:
            box(x0 + 0.06, x1 - 0.06, yy, yy + 0.03, F - sg * 0.005, F + sg * 0.02, grille, name + '_grille')


def window(idx, ax, a0, a1, y0, y1, face, s, R, style='mixed', kind=None, lit=False):
    """2階以上の窓 1 つ。開口は body_boxes で壁に空いていて、窓の面は壁面から RECESS だけ奥にある。
    枠（幅と厚みは窓ごとに変える）、ガラス（上が明るく下が暗い頂点色＝映り込み、桟入り）、
    店内の明かり（暖色の面、ガラスの後ろ）、レースのカーテン（ガラスと室内の間）を作る。
    ax と face は壁の向き（'z' の壁は face が z、'x' の壁は face が x）、s は外向き（+1 か -1）、
    a0〜a1 は壁に沿う範囲。kind を省くと style から決める（R は建物ごとの乱数）。
    style: sash（上下 2 段）、sliding（引き違い）、shutter（雨戸が多い）、mixed（混ぜる）。
    窓ごとの細部（枠の幅、室内の色、レースの有無）は Q で決める。R は kind にだけ使い、配置の乱数の順番を変えない。
    lit が真なら、明かりの入った店の窓：店内・レース・ガラスを暖色の材質にする（乱数は増やさない）。偽なら従来どおり。"""
    Q = random.Random(9973 * (idx + 1) + int(round(a0 * 100)) * 31 + int(round(y0 * 100)) * 7)
    if lit:
        inner_m, glass_m, lace_m = MATS['win_inner_lit'], MATS['glass_lit'], MATS['lace_lit']
        in_top, in_bot, gl_top, gl_bot, lc_top, lc_bot = LIT_INNER_TOP, LIT_INNER_BOT, LIT_GLASS_TOP, LIT_GLASS_BOT, LIT_LACE_TOP, LIT_LACE_BOT
    else:
        inner_m, glass_m, lace_m = MATS['win_inner'], MATS['glass_vc'], MATS['lace']
        in_top, in_bot, gl_top, gl_bot, lc_top, lc_bot = INNER_TOP, INNER_BOT, GLASS_TOP, GLASS_BOT, LACE_TOP, LACE_BOT

    def P(o):
        return face + s * o

    def B(p0, p1, q0, q1, o0, o1, material, name, fn=None):
        obj = face_box(ax, p0, p1, q0, q1, P(o0), P(o1), material, f'b{idx}_{name}')
        if fn is not None:
            paint_by(obj, fn)
        return obj

    if kind is None:
        r = R.random()
        if style == 'sash':
            kind = 'sash'
        elif style == 'sliding':
            kind = 'alu' if r < 0.8 else 'alu_curtain'
        elif style == 'shutter':
            kind = 'closed' if r < 0.6 else 'open'
        else:
            kind = 'alu' if r < 0.6 else ('closed' if r < 0.75 else ('open' if r < 0.85 else 'alu_curtain'))
    R_ = -RECESS                                   # 窓の基準（壁の外皮の内側の面）
    G0, G1 = R_ + 0.02, R_ + 0.03                  # ガラスの面（枠の内側に、枠より 4 cm 奥）
    fw = Q.uniform(0.045, 0.085)                   # 枠の幅（窓ごとに違う）
    fd = Q.uniform(0.05, 0.085)                    # 枠の厚み（窓の奥からの出っ張り、窓ごとに違う）
    frame = cmat('alu', (0.50, 0.52, 0.54), 0.5, 0.5)
    # 枠：開口の内側の四辺
    B(a0, a1, y1 - fw, y1, R_, R_ + fd, frame, 'wframe')
    B(a0, a1, y0, y0 + fw, R_, R_ + fd, frame, 'wframe')
    B(a0, a0 + fw, y0 + fw, y1 - fw, R_, R_ + fd, frame, 'wframe')
    B(a1 - fw, a1, y0 + fw, y1 - fw, R_, R_ + fd, frame, 'wframe')
    ga0, ga1, gy0, gy1 = a0 + fw, a1 - fw, y0 + fw, y1 - fw
    k_in = Q.uniform(0.85, 1.0)                    # 店ごとではなく窓ごとの明るさ

    def inner_fn(v):                               # 店内の明かり：上が暖色、下が暗い
        return tuple(c * k_in for c in lerp3(in_bot, in_top, (v.z - gy0) / (gy1 - gy0)))

    def glass_fn(v):                               # ガラス：上は空の映り込み（明るい）、下は暗い（明かりの店は暖色）
        return lerp3(gl_bot, gl_top, (v.z - gy0) / (gy1 - gy0))

    # 店内の明かり：窓の後ろ（ガラスより奥）の暖色の面。暗い箱の代わり
    B(ga0, ga1, gy0, gy1, R_, R_ + 0.01, inner_m, 'interior', inner_fn)
    if kind == 'sash':
        # 上げ下げ窓：横の桟（中央）で上下 2 段のガラス、縦の桟を段ごとの中央に
        mid = (y0 + y1) / 2
        B(ga0, ga1, mid + 0.02, gy1, G0, G1, glass_m, 'glassU', glass_fn)
        B(ga0, ga1, gy0, mid - 0.02, G0, G1, glass_m, 'glassD', glass_fn)
        B(ga0, ga1, mid - 0.02, mid + 0.02, R_, R_ + 0.05, MATS['frame'], 'transom')
        mx = (ga0 + ga1) / 2
        B(mx - 0.015, mx + 0.015, gy0, gy1, R_ + 0.01, R_ + 0.04, MATS['frame'], 'muntin')
    elif kind in ('alu', 'alu_curtain'):
        # 引き違いのガラス 2 枚（中央にレール、上の段の下に横の桟）
        mid = (a0 + a1) / 2
        B(ga0, mid - 0.02, gy0, gy1, G0, G1, glass_m, 'glassL', glass_fn)
        B(mid + 0.02, ga1, gy0, gy1, G0, G1, glass_m, 'glassR', glass_fn)
        B(mid - 0.02, mid + 0.02, gy0, gy1, R_, R_ + 0.05, frame, 'rail')
        yy = gy0 + (gy1 - gy0) * 0.78
        B(ga0, ga1, yy - 0.015, yy + 0.015, R_ + 0.01, R_ + 0.04, frame, 'muntin')
    if kind in ('sash', 'alu', 'alu_curtain') and (kind == 'alu_curtain' or Q.random() < 0.3):
        # レースのカーテン：ガラスの後ろ（室内側）に、片側へ寄せて掛ける（半透明）
        lw = (ga1 - ga0) * Q.uniform(0.38, 0.5)
        lx0, lx1 = (ga0, ga0 + lw) if Q.random() < 0.5 else (ga1 - lw, ga1)

        def lace_fn(v):
            return lerp3(lc_bot, lc_top, (v.z - gy0) / (gy1 - gy0))
        B(lx0, lx1, gy0, gy1, R_ + 0.011, R_ + 0.016, lace_m, 'lace', lace_fn)
    if kind == 'closed':
        # 雨戸を閉めた状態：窓いっぱいの横すじの板（壁面の前）と、上の戸袋
        sh = cmat(f'shut{idx}', R.choice(SHUTTER), 0.7)
        B(a0 - 0.03, a1 + 0.03, y0, y1, 0.0, 0.05, sh, 'shutter')
        slats_face(ax, face, s, a0 - 0.03, a1 + 0.03, y0, y1, 0.05, 0.14, sh, f'b{idx}_shutterslat')
        B(a0 - 0.05, a1 + 0.05, y1 + 0.06, y1 + 0.2, 0.0, 0.12, sh, 'shutterbox')
        slats_face(ax, face, s, a0 - 0.05, a1 + 0.05, y1 + 0.06, y1 + 0.2, 0.12, 0.07, sh, f'b{idx}_boxslat')
    elif kind == 'open':
        # 雨戸を開けた状態：ガラスが見え、戸が両脇に畳まれている（横すじ付き）
        B(ga0, ga1, gy0, gy1, G0, G1, glass_m, 'glass', glass_fn)
        sh = cmat(f'shut{idx}', R.choice(SHUTTER), 0.7)
        B(a0 - 0.34, a0 - 0.06, y0, y1, 0.0, 0.05, sh, 'shutterL')
        B(a1 + 0.06, a1 + 0.34, y0, y1, 0.0, 0.05, sh, 'shutterR')
        slats_face(ax, face, s, a0 - 0.34, a0 - 0.06, y0, y1, 0.05, 0.14, sh, f'b{idx}_slatL')
        slats_face(ax, face, s, a1 + 0.06, a1 + 0.34, y0, y1, 0.05, 0.14, sh, f'b{idx}_slatR')
    # 窓台：開口の底に付き、壁面から 10 cm 出る
    B(a0 - 0.08, a1 + 0.08, y0 - 0.04, y0, R_, 0.10, MATS['frame'], 'sill')


def lattice(idx, wx0, wx1, y0, y1, zf, s):
    """格子の戸：窓の前に、横の桟 3 本と縦の桟 2 本（木）。ガラスは格子の間から見える。"""
    wood = cmat('lattice_wood', (0.30, 0.22, 0.15), 0.85)
    for yy in (y0 - 0.03, (y0 + y1) / 2 - 0.025, y1 - 0.02):
        box(wx0 - 0.04, wx1 + 0.04, yy, yy + 0.05, zf, zf + s * 0.08, wood, f'b{idx}_lattice')
    for f in (1 / 3, 2 / 3):
        xx = wx0 + (wx1 - wx0) * f
        box(xx, xx + 0.05, y0 - 0.03, y1 + 0.03, zf, zf + s * 0.08, wood, f'b{idx}_lattice')


def mini_rail(idx, wx0, wx1, y0, zf, s):
    """窓の前の小さいバルコニー：薄い床と、細い金属の手すり（前の 1 本）。"""
    slab = cmat('concrete', (0.60, 0.59, 0.56), 0.9)
    box(wx0 - 0.08, wx1 + 0.08, y0 - 0.14, y0 - 0.08, zf, zf + s * 0.45, slab, f'b{idx}_minislab')
    box(wx0 - 0.08, wx1 + 0.08, y0 - 0.08, y0 + 0.36, zf + s * 0.44, zf + s * 0.47, MATS['metal'], f'b{idx}_minirail')


UPPER = {}   # 建物の番号 -> 2 階以上の割り付け（隣の店と同じ割り付けにしないために使う）
WSTYLES = ['sash', 'sliding', 'shutter', 'mixed']
FASCIA = [(0.20, 0.30, 0.24), (0.45, 0.16, 0.14), (0.16, 0.22, 0.36), (0.55, 0.50, 0.40),
          (0.30, 0.28, 0.26), (0.62, 0.58, 0.50), (0.25, 0.36, 0.30)]   # 屋上の縁（帯）の色


def upper_pattern(R, w):
    """2 階以上の割り付けを店ごとに決める：窓の列数、窓の幅、窓の形、窓の高さ、小さい手すり、帯の高さ、帯の色、文字の板。"""
    lo = 2 if w > 5 else 1
    return {
        'cols': min(4, max(lo, round(w / R.choice([1.2, 1.5, 1.9, 2.4, 2.9])))),
        'frac': R.choice([0.5, 0.6, 0.7]),        # 窓の幅（列の幅に対する割合）
        'wstyle': R.choice(WSTYLES),
        'base': R.choice([0.85, 0.95, 1.05]),     # 窓の下端（階の床からの高さ）
        'hgt': R.choice([1.2, 1.4, 1.6]),         # 窓の高さ
        'rail': R.random() < 0.35,                # 小さい手すり（列の片方に付く）
        'fh': R.choice([0.5, 0.7, 0.95]),         # 帯の高さ
        'fcol': R.randrange(len(FASCIA)),         # 帯の色
        'letter': R.random() < 0.6,               # 文字の板を付けるか
        'lw': R.choice([0.35, 0.5, 0.7]),         # 文字の板の長さ（帯の幅に対する割合）
    }


def upper_sig(p):
    return (p['cols'], p['frac'], p['wstyle'], p['base'], p['hgt'], p['rail'], p['fh'], p['fcol'], p['letter'], p['lw'])


def pavement_stand(idx, bx, zf, s, R):
    """歩道に出す置き看板：立て板（2本の脚）と、その前の台に商品の箱を 3 つ。"""
    wood = cmat('stand_wood', (0.36, 0.28, 0.20), 0.85)
    board = mat(f'b{idx}_standboard', R.choice(SIGN_PANEL), 0.7)
    fz = zf + s * 0.55                                  # 立て板の位置（店の前、歩道側）
    box(bx, bx + 0.5, 0.35, 0.95, fz, fz + s * 0.03, board, f'b{idx}_standboard')
    box(bx + 0.04, bx + 0.07, 0, 0.35, fz, fz + s * 0.03, wood, f'b{idx}_standleg')
    box(bx + 0.43, bx + 0.46, 0, 0.35, fz, fz + s * 0.03, wood, f'b{idx}_standleg')
    tz0, tz1 = zf + s * 0.10, zf + s * 0.42             # 台（奥行き 0.32 m）
    box(bx, bx + 0.6, 0.62, 0.68, tz0, tz1, wood, f'b{idx}_standtable')
    box(bx + 0.04, bx + 0.08, 0, 0.62, tz0 + s * 0.02, tz0 + s * 0.06, wood, f'b{idx}_standtableleg')
    box(bx + 0.52, bx + 0.56, 0, 0.62, tz0 + s * 0.02, tz0 + s * 0.06, wood, f'b{idx}_standtableleg')
    px = bx + 0.05
    for _ in range(3):
        pw2, ph = R.uniform(0.15, 0.2), R.uniform(0.12, 0.2)
        box(px, px + pw2, 0.68, 0.68 + ph, tz0 + s * 0.06, tz1 - s * 0.06, cmat(f'goods{R.randrange(6)}', R.choice(GOODS), 0.8), f'b{idx}_standgoods')
        px += pw2 + 0.02


def vitrine(idx, vx0, vx1, zb, s, R):
    """ガラスのショーケース：木の枠、ガラスの前面、棚 2 段に商品の箱。店の奥（ガラス戸の内側）に置く。"""
    wood = MATS['wood']
    z0_, z1_ = zb + s * 0.06, zb + s * 0.26
    box(vx0, vx1, 0.0, 1.0, z0_, z1_, wood, f'b{idx}_vitbase')
    box(vx0, vx1, 1.95, 2.0, z0_, z1_, wood, f'b{idx}_vittop')
    box(vx0, vx0 + 0.04, 1.0, 1.95, z0_, z1_, wood, f'b{idx}_vitside')
    box(vx1 - 0.04, vx1, 1.0, 1.95, z0_, z1_, wood, f'b{idx}_vitside')
    box(vx0, vx1, 1.0, 1.95, z1_, z1_ + s * 0.01, MATS['glass'], f'b{idx}_vitglass')
    for yb in (1.33, 1.63):
        box(vx0 + 0.04, vx1 - 0.04, yb, yb + 0.025, z0_, z1_, wood, f'b{idx}_vitshelf')
        cx = vx0 + 0.1
        while True:
            pw2, ph = R.uniform(0.1, 0.18), R.uniform(0.1, 0.22)
            if cx + pw2 > vx1 - 0.1:
                break
            box(cx, cx + pw2, yb + 0.025, yb + 0.025 + ph, z0_ + s * 0.03, z1_ - s * 0.04,
                cmat(f'goods{R.randrange(6)}', R.choice(GOODS), 0.7), f'b{idx}_vitgoods')
            cx += pw2 + R.uniform(0.04, 0.12)


ARCHETYPES = ['mortar', 'lattice', 'tile', 'corrugated']   # 外壁の種類。隣の店と必ず違う（下の式）
PAINT = [(0.55, 0.49, 0.38), (0.40, 0.45, 0.41), (0.60, 0.58, 0.52), (0.47, 0.39, 0.33)]   # 退色した塗り壁
TILE_FACE = [(0.66, 0.67, 0.63), (0.58, 0.60, 0.57), (0.70, 0.68, 0.62)]                      # 白茶のタイル
STONE = [(0.46, 0.45, 0.42), (0.40, 0.39, 0.37)]                                             # 基礎の石
METAL = [(0.44, 0.48, 0.50), (0.50, 0.46, 0.40), (0.41, 0.44, 0.42)]                         # トタン（くすんだ）
AWNING_FADED = [(0.56, 0.33, 0.28), (0.30, 0.42, 0.48), (0.36, 0.46, 0.35), (0.62, 0.50, 0.34), (0.42, 0.37, 0.45)]
NOREN = [(0.30, 0.32, 0.40), (0.50, 0.25, 0.20), (0.36, 0.34, 0.28), (0.25, 0.33, 0.30)]
SIGN_PANEL = [(0.22, 0.25, 0.23), (0.40, 0.20, 0.17), (0.20, 0.25, 0.33), (0.60, 0.56, 0.48), (0.23, 0.22, 0.21)]
GOODS = [(0.66, 0.44, 0.30), (0.55, 0.50, 0.34), (0.60, 0.62, 0.56), (0.48, 0.40, 0.30), (0.70, 0.64, 0.50), (0.42, 0.50, 0.40)]


SHOP_COMPS = [
    # 店先の型（隣と必ず違う。comp_index() が並びを決める）
    # 1 全面ガラスの店：縞の庇（布）、アルミの枠、大きめのローラーシャッター
    {'name': 'display', 'door': (0.62, 0.82), 'awning': 'stripe', 'glass': 'display', 'frame': 'alu', 'roller': 'full', 'noren': 0.4},
    # 2 小さい引き戸に格子：金属のひさし（布なし）、濃い鉄の枠、シャッターなし
    {'name': 'sliding', 'door': (0.34, 0.48), 'awning': 'metal', 'glass': 'sliding', 'frame': 'dark', 'roller': None, 'noren': 0.25},
    # 3 木枠の入口：庇なし、桟のあるガラス、低く小さいシャッター
    {'name': 'wood', 'door': (0.46, 0.66), 'awning': None, 'glass': 'wood', 'frame': 'wood', 'roller': 'small', 'noren': 0.9},
    # 4 狭い縞の庇（戸の上だけ）、高く細いシャッター
    {'name': 'narrow', 'door': (0.36, 0.52), 'awning': 'stripe_narrow', 'glass': 'display', 'frame': 'alu', 'roller': 'tall', 'noren': 0.6},
]


def comp_index(idx):
    """店の型の番号。前の店と同じ型にならないように、順に決める（同じ番号なら同じ型）。"""
    rng = random.Random(555)
    prev, c = -1, 0
    for _ in range(idx + 1):
        c = rng.choice([k for k in range(len(SHOP_COMPS)) if k != prev])
        prev = c
    return c


def shopfront(idx, tag, x0, w, zf, zb, s, sm, awn_c, S, lit=False):
    """1階の店先。型（SHOP_COMPS）で、庇の形、戸の位置と幅、ガラスの種類、ローラーシャッターの大きさを変える。
    S は店ごとの乱数（建物の番号から決まる）。lit は明かりの入った店（奥の壁と照明が光る）。"""
    comp = SHOP_COMPS[comp_index(idx)]
    pw, fw = 0.3, 0.07
    ax0, ax1 = x0 + 0.05, x0 + w - 0.05
    wood = MATS['wood']
    steel_dark = cmat('steel_dark', (0.26, 0.27, 0.28), 0.5, 0.6)
    fm = {'alu': MATS['frame'], 'dark': steel_dark, 'wood': wood}[comp['frame']]
    inner = w - 2 * pw
    door_w = inner * S.uniform(*comp['door'])
    dx0 = x0 + pw + (inner - door_w) * S.uniform(0.0, 1.0)
    gz = zb + s * 0.36
    # 看板帯（壁面に付く）と、上の鉄の横棒
    box(x0 + 0.15, x0 + w - 0.15, GROUND + 0.1, GROUND + 0.7, zf - s * 0.05, zf + s * 0.30, sm, f'{tag}_fascia')
    box(ax0, ax1, 3.04, 3.12, zf, zf + s * 0.07, steel_dark, f'{tag}_awntop')
    # 庇（布は縞、金属のひさし、なし）
    kind = comp['awning']
    if kind is not None:
        profile = [(zf, 3.04), (zf + s * 0.85, 2.62), (zf + s * 0.85, 2.59), (zf, 3.01)]
        if kind == 'metal':
            hood = cmat('hood_metal', (0.42, 0.44, 0.45), 0.5, 0.5)
            prism_x(ax0, ax1, profile, hood, f'{tag}_hood')
            box(ax0, ax1, 2.52, 2.62, zf + s * 0.84, zf + s * 0.87, steel_dark, f'{tag}_hoodedge')
        else:
            am = mat(f'{tag}_awn', awn_c, 0.9)
            awl = mat(f'{tag}_awnL', lighten(awn_c, 0.6), 0.9)       # 縞の明るい方
            awv = mat(f'{tag}_awv', lighten(awn_c, 0.3), 0.9)        # 垂れは日に焼けて淡い
            val = [(zf + s * 0.85, 2.62), (zf + s * 0.87, 2.62), (zf + s * 0.87, 2.52), (zf + s * 0.85, 2.52)]
            if kind == 'stripe':
                xa, xb, n = ax0, ax1, 8
            else:
                xa, xb, n = max(ax0, dx0 - 0.25), min(ax1, dx0 + door_w + 0.25), 4
            step = (xb - xa) / n
            for i in range(n):
                prism_x(xa + i * step, xa + (i + 1) * step, profile, am if i % 2 == 0 else awl, f'{tag}_awning')
            prism_x(xa, xb, val, awv, f'{tag}_valance')
    # 店先の奥まり：室内。奥の壁は開口の全幅に立つ薄い板（前は空いていて、棚と商品が見える）。天井と、天井から下がる照明。
    # 明かりの店の奥の壁は名前を {tag}_interior にする（ゲームが発光を強める。buildings3d.js）。暗い店は {tag}_backwall（発光しない）。
    dark = cmat('shop_dark', (0.05, 0.05, 0.06), 0.95)
    ib0, ib1 = zb, zb + s * 0.06                  # 奥の壁は店の奥の壁（zb）に付き、棚（zb + 0.05 から）とつながる
    ytop = GROUND - 0.5
    if lit:
        box(dx0, dx0 + door_w, 0.98, ytop, ib0, ib1, dark, f'{tag}_interior')
    else:
        back = box(dx0, dx0 + door_w, 0.98, ytop, ib0, ib1, MATS['shop_back'], f'{tag}_backwall')
        paint_by(back, lambda v: lerp3(SHOP_BACK_BOT, SHOP_BACK_TOP, (v.z - 0.98) / (ytop - 0.98)))
    ce = box(dx0 + 0.1, dx0 + door_w - 0.1, 2.52, 2.58, ib0, zb + s * 0.30, MATS['shop_ceil'], f'{tag}_ceiling')
    paint_by(ce, lambda v: SHOP_CEIL_C)
    mx = dx0 + door_w / 2
    lamp = MATS['shop_lamp_lit'] if lit else MATS['shop_ceil']      # 照明：明かりの店は発光、暗い店は色のついた笠
    lp = box(mx - 0.2, mx + 0.2, 2.12, 2.18, zb + s * 0.26, zb + s * 0.34, lamp, f'{tag}_lamp')
    paint_by(lp, lambda v: (1.0, 0.95, 0.85) if lit else (0.62, 0.60, 0.56))
    cord = box(mx - 0.012, mx + 0.012, 2.18, 2.52, zb + s * 0.29, zb + s * 0.31, MATS['shop_ceil'], f'{tag}_lampcord')
    paint_by(cord, lambda v: (0.25, 0.24, 0.23))                       # 照明を天井から吊る細い線
    for yb in (1.50, 1.86, 2.20):
        box(dx0 + 0.3, dx0 + door_w - 0.3, yb, yb + 0.025, zb + s * 0.05, zb + s * 0.22,
            cmat(f'shelf{S.randrange(5)}', S.choice(GOODS), 0.7), f'{tag}_shelf')
        cx = dx0 + 0.36
        while True:
            pw2 = S.uniform(0.14, 0.26); ph = S.uniform(0.12, 0.26)
            if cx + pw2 > dx0 + door_w - 0.36:
                break
            box(cx, cx + pw2, yb + 0.025, yb + 0.025 + ph, zb + s * 0.07, zb + s * 0.16,
                cmat(f'prod{S.randrange(6)}', S.choice(GOODS), 0.6), f'{tag}_product')
            cx += pw2 + S.uniform(0.06, 0.2)
    # ガラスと枠（型ごとに違う）
    box(dx0, dx0 + door_w, 0.98, GROUND - 0.5, gz, gz + s * 0.02, MATS['glass'], f'{tag}_shopglass')
    box(dx0 - fw, dx0 + door_w + fw, 0.9, 0.98, gz - s * 0.03, zf, fm, f'{tag}_sillwood')
    box(dx0 - fw, dx0 + door_w + fw, 0.0, 0.9, gz - s * 0.03, zf, cmat('tilebase', (0.36, 0.33, 0.30), 0.5), f'{tag}_plinth')
    box(dx0 - fw, dx0 + door_w + fw, GROUND - 0.57, GROUND - 0.5, gz - s * 0.03, zf, fm, f'{tag}_headwood')
    box(dx0 - fw, dx0, 0.98, GROUND - 0.5, gz - s * 0.03, zf, fm, f'{tag}_postL')
    box(dx0 + door_w, dx0 + door_w + fw, 0.98, GROUND - 0.5, gz - s * 0.03, zf, fm, f'{tag}_postR')
    if comp['glass'] == 'wood':
        for f in (1 / 3, 2 / 3):
            xm = dx0 + door_w * f
            box(xm, xm + 0.05, 0.98, GROUND - 0.5, gz, gz + s * 0.04, wood, f'{tag}_mullion')
        box(dx0, dx0 + door_w, 2.0, 2.06, gz, gz + s * 0.04, wood, f'{tag}_transom')
    if comp['glass'] == 'sliding':
        lattice(idx, dx0 + 0.04, dx0 + door_w - 0.04, 0.98, GROUND - 0.5, gz, s)
    if S.random() < comp['noren']:
        # 暖簾（店の入口の布）：2 枚に分けて、ガラスの前に垂れる。色は店ごと
        nm = mat(f'{tag}_noren', S.choice(NOREN), 0.95)
        mid = dx0 + door_w / 2
        box(dx0 + 0.08, mid - 0.03, GROUND - 1.0, GROUND - 0.55, gz + s * 0.02, zf, nm, f'{tag}_noren')
        box(mid + 0.03, dx0 + door_w - 0.08, GROUND - 1.0, GROUND - 0.55, gz + s * 0.02, zf, nm, f'{tag}_noren')
    # 店先の脇（奥まりの左右のどちらか広い方）に、ガラスのショーケース
    lw = (dx0 - fw) - (x0 + pw)
    rw = (x0 + w - pw) - (dx0 + door_w + fw)
    if max(lw, rw) > 0.8 and comp['name'] != 'sliding':
        if rw >= lw:
            vitrine(idx, dx0 + door_w + fw + 0.12, x0 + w - pw - 0.08, zb, s, S)
        else:
            vitrine(idx, x0 + pw + 0.08, dx0 - fw - 0.12, zb, s, S)
    # ローラーシャッター（型ごとに高さと幅が違う。なしの型もある）
    roll = comp['roller']
    if roll is not None:
        shutter_m = cmat('shop_shutter', (0.46, 0.48, 0.50), 0.5, 0.5)
        slat_m = cmat('shop_slat', (0.36, 0.38, 0.40), 0.5, 0.5)
        ry0 = {'full': 2.62, 'small': 2.78, 'tall': 2.40}[roll]
        sx0, sx1 = dx0 - fw, dx0 + door_w + fw
        box(sx0, sx1, ry0, GROUND, zb + s * 0.10, zf, shutter_m, f'{tag}_rollerbox')
        slats(sx0 + 0.02, sx1 - 0.02, ry0, 2.94, zf, s, 0.07, slat_m, f'{tag}_rollerslat')


def side_openings(z0, d, floors):
    """通りに見える側面の窓の位置：(za, zq, y0, y1)。壁の開口（body_boxes）と側面の窓の両方に使う。"""
    sw = (d - 1.0) / 3                       # 窓の並ぶ幅（奥行き方向に 3 列）
    out = []
    for k in range(1, floors):
        y0 = k * GROUND + 0.95
        for c in range(3):   # 通りに見える壁には、空の階を作らない（窓を必ず 3 つ付ける）
            za = z0 + 0.5 + c * sw + sw * 0.2
            out.append((za, za + sw * 0.6, y0, y0 + 1.25))
    return out


def side_wall(idx, tag, xf, nx, z0, d, floors, h, zf, s, W, lit=False):
    """通りから見える側面の壁に、窓（雨戸を閉めた窓と、ガラスの窓）、室外機、雨樋（縦の管）、メーターを付ける。
    窓の開口は body_boxes で壁に空けてある。xf は壁の面の x、nx は外向き（-1 か +1）。W は側面の乱数。"""
    for (za, zq, y0, y1) in side_openings(z0, d, floors):
        if W.random() < 0.4:
            window(idx, 'x', za, zq, y0, y1, xf, nx, W, kind='closed', lit=lit)
        else:
            window(idx, 'x', za, zq, y0, y1, xf, nx, W, kind='alu', lit=lit)
    # 室外機：通りから遠い端に、2 階以上の壁へ（約半分の階）
    zac = z0 + 0.2 if s > 0 else z0 + d - 0.95
    for k in range(1, floors):
        if W.random() < 0.5 or k == floors - 1:   # 最上階には必ず 1 台
            y0a = k * GROUND + 0.3
            ac_unit(f'{tag}_sideac', sorted((xf, xf + nx * 0.45)), (y0a, y0a + 0.42), sorted((zac, zac + 0.75)),
                    'x', nx, random.Random(7001 * (idx + 1) + k * 131 + int(round(xf * 10))))
    # 1 階の壁にメーターの箱（約 6 割）
    if W.random() < 0.6:
        zm = zf - s * 1.6
        box(xf, xf + nx * 0.14, 1.0, 1.45, zm, zm + 0.5, MATS['metal'], f'{tag}_sidemeter')
    # 雨樋：通りの側の角に、縦の管（地面から屋根の下まで）
    zp = zf - s * 0.3
    box(xf, xf + nx * 0.07, 0.25, h - 0.3, zp - 0.05, zp + 0.05,
        cmat('pipe', (0.52, 0.52, 0.50), 0.5, 0.3), f'{tag}_sidepipe')


def exposed_sides(b, rows):
    """左右の側面が、隣の建物と接しておらず通りから見えるかどうか（接している面は見えないので作らない）。"""
    x0, x1 = b['x0'], b['x0'] + b['w']
    left = not any(r['front'] == b['front'] and abs(r['x0'] + r['w'] - x0) < 1e-6 for r in rows)
    right = not any(r['front'] == b['front'] and abs(r['x0'] - x1) < 1e-6 for r in rows)
    return left, right


def building(b, idx, rows):
    """店ごとに違う建物を作る。乱数は建物の番号から決まる（同じ番号なら同じ建物）。
    外形（x0, z0, w, d, 階数）と当たり判定は layout のまま。"""
    R = random.Random(7919 * (idx + 1) + 17)
    S = random.Random(4001 * (idx + 1) + 29)     # 店先の型（店先だけが使う）
    W = random.Random(6007 * (idx + 1) + 41)     # 側面の壁（側面だけが使う）
    tag = f'b{idx}'
    lit = shop_lit(b)                            # 明かりの入った店の窓（窓の材質だけが変わる。乱数は使わない）
    x0, z0, w, d, floors, front = b['x0'], b['z0'], b['w'], b['d'], b['floors'], b['front']
    h = floors * 3.1 + 0.5
    s = 1 if front == '+z' else -1
    zf = z0 + d if front == '+z' else z0          # 道に面する壁の位置
    zb = zf - s * 0.4                              # 1階の店先（0.4 m 引っ込む）
    arch = ARCHETYPES[(idx * 2 + idx // 3) % len(ARCHETYPES)]
    tile = cmat('tilebase', (0.36, 0.33, 0.30), 0.5)
    concrete = cmat('concrete', (0.60, 0.59, 0.56), 0.9)
    # 外壁の材質（種類ごと）
    # 壁の色合いは建物ごとに変える（同じ系統の中で明暗と色味をずらす）。遠くの店を色で区別するため
    wtint = None                                 # 壁の色合い（テクスチャの壁だけ）
    if arch == 'mortar':
        upper = tinted_mat(f'{tag}_wall', R.choice(['shophouse_mortar.png', 'shophouse_mortar_warm.png', 'shophouse_mortar_grey.png']))
        wtint = tone((0.9, 0.9, 0.9), R)
        lower, pillar = upper, tile
    elif arch == 'lattice':
        upper = mat(f'{tag}_paint', tone(R.choice(PAINT), R), 0.85)
        lower, pillar = upper, tile
    elif arch == 'tile':
        upper = mat(f'{tag}_tile', tone(R.choice(TILE_FACE), R), 0.55)
        lower = mat(f'{tag}_stone', R.choice(STONE), 0.95)   # 石の基礎
        pillar = lower
    else:
        upper = mat(f'{tag}_metal', tone(R.choice(METAL), R), 0.45, 0.45)
        lower, pillar = upper, tile
    # 2階以上の壁（全奥行き）。1階は店先だけ奥へ下げ、両脇に柱を残す
    lo, hi = (z0, zb) if s > 0 else (zb, z0 + d)
    lowerobj = s2_uv(box(x0, x0 + w, 0, GROUND, lo, hi, lower, f'{tag}_lower'))
    if wtint:
        paint_tint(lowerobj, wtint)
    pw = 0.3
    pl = sorted([zb, zf])
    box(x0, x0 + pw, 0, GROUND, pl[0], pl[1], pillar, f'{tag}_pillarL')
    box(x0 + w - pw, x0 + w, 0, GROUND, pl[0], pl[1], pillar, f'{tag}_pillarR')
    box(x0 + pw, x0 + w - pw, 0, 0.9, zb, zb + s * 0.02, tile, f'{tag}_tileband')
    # 階の境目の帯（約半分の店）
    if R.random() < 0.5:
        sc = cmat('string', (0.62, 0.60, 0.56), 0.8)
        for k in range(1, floors):
            box(x0 - 0.02, x0 + w + 0.02, k * GROUND, k * GROUND + 0.1, zf, zf + s * 0.05, sc, f'{tag}_string')
    # 2 階以上の割り付け（窓の列、窓の形、帯）。隣の店と同じ割り付けにならないように決める
    prev = UPPER.get(idx - 1) if idx > 0 and rows[idx - 1]['front'] == front else None
    up = upper_pattern(R, w)
    for _ in range(20):
        if prev is None or upper_sig(up) != upper_sig(prev):
            break
        up = upper_pattern(R, w)
    UPPER[idx] = up
    # 2 階以上の壁（外皮に窓の開口を空ける。窓は壁面から RECESS だけ奥に引っ込む）
    front_holes = []
    for k in range(1, floors):
        y0 = k * GROUND + up['base']; y1 = y0 + up['hgt']
        for c in range(up['cols']):
            wx0 = x0 + c * (w / up['cols']) + (w / up['cols']) * (1 - up['frac']) / 2
            front_holes.append((wx0, wx0 + (w / up['cols']) * up['frac'], y0, y1))
    left_open, right_open = exposed_sides(b, rows)
    side_holes = side_openings(z0, d, floors)
    body = multi_box(f'{tag}_body_{arch}', body_boxes(x0, x0 + w, z0, z0 + d, GROUND, h, s, front_holes,
                                                      side_holes if left_open else [], side_holes if right_open else []), upper)
    s2_uv(body)
    if wtint:
        paint_tint(body, wtint)
    # 屋上の縁（帯）：高さ、色、文字の板は店ごとに違う。帯の上に、笠木・一段高い箱・タンクを載せる
    fh = up['fh']
    fas = mat(f'{tag}_fascia', tone(FASCIA[up['fcol']], R), 0.75)
    box(x0 - 0.04, x0 + w + 0.04, h, h + fh, z0 - 0.04, z0 + d + 0.04, fas, f'{tag}_fascia')
    if up['letter']:
        lw = w * up['lw']
        lx = x0 + (w - lw) * R.uniform(0.2, 0.8)
        lp = cmat('fascia_panel', (0.16, 0.16, 0.15), 0.7)
        cream_f = cmat('blade_cream', (0.82, 0.79, 0.70), 0.7)
        box(lx, lx + lw, h + fh * 0.2, h + fh * 0.8, zf, zf + s * 0.03, lp, f'{tag}_fasciapanel')
        cx = lx + 0.12
        while cx < lx + lw - 0.16:
            sw = R.uniform(0.08, 0.14)
            box(cx, cx + sw, h + fh * 0.35, h + fh * 0.65, zf + s * 0.03, zf + s * 0.04, cream_f, f'{tag}_fasciastroke')
            cx += sw + R.uniform(0.05, 0.1)
    par_style = R.choice(['plain', 'cornice', 'stepped'])
    if par_style == 'cornice':
        box(x0 - 0.1, x0 + w + 0.1, h - 0.22, h + 0.02, z0 - 0.06, z0 + d + 0.06,
            cmat('cornice', (0.60, 0.58, 0.54), 0.8), f'{tag}_cornice')
    elif par_style == 'stepped':
        stepobj = s2_uv(box(x0 + w * 0.3, x0 + w * 0.7, h + fh, h + fh + 0.5, z0 + d * 0.3, z0 + d * 0.7, upper, f'{tag}_stepblock'))
        if wtint:
            paint_tint(stepobj, wtint)
    if R.random() < 0.35:
        tx = x0 + R.uniform(0.8, w - 1.6)
        box(tx, tx + 1.1, h + fh, h + fh + 1.1, z0 + 2, z0 + 3.2, cmat('tank', (0.50, 0.50, 0.48), 0.6, 0.3), f'{tag}_tank')
    colour = b['signColor']
    sm = mat(f'{tag}_sign', faded(colour, 0.5), 0.6)       # 看板の色も退色させる
    awn_c = R.choice(AWNING_FADED)
    balcony = R.random() < 0.3
    metal_m = MATS['metal']
    cream = cmat('blade_cream', (0.82, 0.79, 0.70), 0.7)   # 文字を書く白い板（突き出し看板と手書き看板で共用）
    # 1階の店先（型ごとに作り分ける。看板帯、庇、戸、ガラス、ローラーシャッター）
    shopfront(idx, tag, x0, w, zf, zb, s, sm, awn_c, S, lit)
    # 柱の前の値札（白い札に赤い字の線）
    card = cmat('card', (0.86, 0.83, 0.72), 0.7)
    red = cmat('card_red', (0.55, 0.22, 0.17), 0.7)
    px = x0 + 0.05
    box(px, px + 0.22, 1.25, 1.62, zf, zf + s * 0.03, card, f'{tag}_pricecard')
    box(px + 0.03, px + 0.19, 1.49, 1.52, zf + s * 0.03, zf + s * 0.04, red, f'{tag}_pricestroke')
    box(px + 0.03, px + 0.14, 1.34, 1.37, zf + s * 0.03, zf + s * 0.04, red, f'{tag}_pricestroke')
    # 突き出し看板：枠（濃い色）、看板の面、文字を書く白い板、壁の取り付け板と腕（上と下）
    def blade_x(v):
        """突き出し看板の取り付け位置：窓の開口（外皮の穴）の上に来ないように、ずらす。合う位置が無ければ None。"""
        spans = [(h[0], h[1]) for h in front_holes if h[2] < GROUND + 1.75 and h[3] > GROUND + 1.0]
        def free(q):
            return all(q + 0.13 <= a or q - 0.05 >= c for a, c in spans)
        if free(v) and x0 + 0.05 <= v and v + 0.08 <= x0 + w - 0.05:
            return v
        for a, c in spans:
            for q in (c + 0.05, a - 0.13):
                if x0 + 0.05 <= q and q + 0.08 <= x0 + w - 0.05 and free(q):
                    return q
        return None

    bx = None
    if not balcony and R.random() < 0.6:
        bx = blade_x(x0 + R.uniform(0.2, w - 0.7))
    if bx is not None:
        bt, bb = GROUND + 1.75, GROUND + 1.0          # 看板の上端と下端
        zs0, zs1 = zf + s * 0.04, zf + s * 0.66       # 壁から道へ出る幅
        tr = cmat('blade_trim', (0.12, 0.10, 0.09), 0.6)
        bt_w = 0.08                                  # 看板の厚み
        box(bx, bx + bt_w, bt - 0.06, bt, zs0, zs1, tr, f'{tag}_bladeTop')
        box(bx, bx + bt_w, bb, bb + 0.06, zs0, zs1, tr, f'{tag}_bladeBottom')
        box(bx, bx + bt_w, bb + 0.06, bt - 0.06, zs0, zs0 + 0.06, tr, f'{tag}_bladeFront')
        box(bx, bx + bt_w, bb + 0.06, bt - 0.06, zs1 - 0.06, zs1, tr, f'{tag}_bladeBack')
        box(bx + 0.02, bx + 0.06, bb + 0.06, bt - 0.06, zs0 + 0.06, zs1 - 0.06, sm, f'{tag}_bladeFace')
        box(bx + 0.058, bx + 0.068, bb + 0.18, bt - 0.18, zs0 + 0.14, zs1 - 0.14, cream, f'{tag}_bladeTextA')
        box(bx + 0.012, bx + 0.022, bb + 0.18, bt - 0.18, zs0 + 0.14, zs1 - 0.14, cream, f'{tag}_bladeTextB')
        box(bx + 0.03, bx + 0.05, bt + 0.02, bt + 0.05, zf, zs1 - 0.1, tr, f'{tag}_bladeArmTop')
        box(bx + 0.03, bx + 0.05, bb - 0.05, bb - 0.02, zf, zs1 - 0.1, tr, f'{tag}_bladeArmBottom')
        box(bx, bx + bt_w, bb + 0.1, bt - 0.1, zf, zf + s * 0.04, tr, f'{tag}_bladePlate')
    # 手書きの看板（横長の板）：屋根の下の帯に、幅と色を変えて付ける。文字は白の線で書く
    hand_box = None
    if R.random() < 0.75:
        bw = R.uniform(0.8, max(0.9, w - 0.6))
        bx0 = x0 + R.uniform(0.2, max(0.25, w - bw - 0.2))
        hb = mat(f'{tag}_hand', R.choice(SIGN_PANEL), 0.8)
        box(bx0, bx0 + bw, 5.72, 6.08, zf, zf + s * 0.04, hb, f'{tag}_handboard')
        hand_box = (bx0, bx0 + bw, 5.72, 6.08, zf, zf + s * 0.04)
        cx = bx0 + 0.12
        for _ in range(R.randint(2, 4)):
            sw = R.uniform(0.08, 0.14)
            if cx + sw > bx0 + bw - 0.1:
                break
            box(cx, cx + sw, 5.80, 6.00, zf + s * 0.04, zf + s * 0.05, cream, f'{tag}_handstroke')
            cx += sw + R.uniform(0.05, 0.1)
    # 2階以上：窓（枠を壁から出し、ガラスは 2 cm 奥へ）。下から 2 階の窓台の高さに合わせる
    cols = up['cols']
    cw = w / cols
    # 室外機が重なってはいけない店先の部品（看板、庇、手書きの板）。室外機の置き場所の判定に使う
    keep = storefront_keepout(x0, w, zf, s, hand_box)
    placed_ac = []
    for k in range(1, floors):
        y0 = k * 3.1 + up['base']; y1 = y0 + up['hgt']
        for c in range(cols):
            wx0 = x0 + c * cw + cw * (1 - up['frac']) / 2; wx1 = wx0 + cw * up['frac']
            window(idx, 'z', wx0, wx1, y0, y1, zf, s, R, up['wstyle'], lit=lit)
            if arch == 'lattice':
                lattice(idx, wx0, wx1, y0, y1, zf, s)
            if up['rail'] and c % 2 == 0:
                mini_rail(idx, wx0, wx1, y0, zf, s)
            if R.random() < 0.3 and not (k == 1 and balcony):
                # 室外機は窓の真下に付ける。同じ列の 1 階上の窓の下も候補にし、どちらも店先の部品や他の室外機と重なるなら付けない
                zr = sorted((zf - s * 0.05, zf + s * 0.55))
                seed = random.Random(7003 * (idx + 1) + int(round(wx1 * 100)) + int(round(y0 * 100)))
                cands = [y0]
                if k + 1 < floors:
                    cands.append((k + 1) * 3.1 + up['base'])
                for yw in cands:
                    xr, yr = (wx1 - 0.6, wx1 - 0.05), (yw - 0.7, yw - 0.2)
                    ab = (xr[0], xr[1], yr[0], yr[1], zr[0], zr[1])
                    if not any(boxes_overlap(ab, p) for p in keep + placed_ac):
                        ac_unit(f'{tag}_ac', xr, yr, zr, 'z', s, seed)
                        placed_ac.append(ab)
                        break
    # トタンの店：横のリブ（波の筋）を正面の上の壁に
    if arch == 'corrugated':
        slats(x0, x0 + w, GROUND, h, zf, s, 0.5, cmat('rib', (0.36, 0.39, 0.41), 0.5, 0.45), f'{tag}_rib')
    # 2 階のベランダ（約 3 割）：床、手すり、干し物
    if balcony:
        bz = zf + s * 0.9
        bl, bh = x0 + 0.05, x0 + w - 0.05
        box(bl, bh, 3.75, 3.9, zf, bz, concrete, f'{tag}_balslab')
        box(bl, bh, 3.7, 3.9, bz - s * 0.04, bz, concrete, f'{tag}_baledge')
        box(bl, bh, 4.85, 4.9, bz - s * 0.02, bz, metal_m, f'{tag}_railtop')
        box(bl, bl + 0.05, 3.9, 4.9, zf, bz, metal_m, f'{tag}_railL')
        box(bh - 0.05, bh, 3.9, 4.9, zf, bz, metal_m, f'{tag}_railR')
        n = max(2, int((bh - bl) / 0.25))
        for i in range(1, n):
            px = bl + i * (bh - bl) / n
            box(px, px + 0.02, 3.9, 4.85, bz - s * 0.03, bz - s * 0.01, metal_m, f'{tag}_baluster')
        # 物干し竿と洗濯物
        box(bl + 0.2, bh - 0.2, 4.45, 4.48, zf, zf + s * 0.62, metal_m, f'{tag}_pole')
        for i in range(R.randint(1, 3)):
            cx = bl + 0.3 + R.uniform(0, bh - bl - 1.2)
            box(cx, cx + R.uniform(0.35, 0.55), 4.0, 4.45, zf + s * 0.6, zf + s * 0.61,
                cmat(f'cloth{R.randrange(4)}', R.choice(CLOTH), 0.9), f'{tag}_laundry')
    # 歩道に出す置き看板（2 軒だけ）
    if idx in (3, 17):
        pavement_stand(idx, x0 + w * 0.5 - 0.3, zf, s, R)
    # 屋根の縁
    box(x0 - 0.1, x0 + w + 0.1, h + fh - 0.05, h + fh, zf + s * 0.0, zf + s * 0.35, MATS['frame'], f'{tag}_eave')
    # 通りに見える側面（隣と接していない面）に窓や室外機を付ける
    left_open, right_open = exposed_sides(b, rows)
    if left_open:
        side_wall(idx, tag, x0, -1, z0, d, floors, h, zf, s, W, lit)
    if right_open:
        side_wall(idx, tag, x0 + w, 1, z0, d, floors, h, zf, s, W, lit)
    merge_building(idx)


def merge_building(idx):
    """店の小さい部品を、材質ごとに 1 つのメッシュへまとめる。部品ごとのメッシュは GLB の目録（JSON）を大きくするため。
    UV を持つ部品（s2_uv で付けた壁・屋上）は、テクスチャのために、まとめずに残す。"""
    prefix = f'b{idx}_'
    groups = {}
    for o in list(bpy.data.objects):
        if o.type != 'MESH' or not o.name.startswith(prefix) or o.data.uv_layers or not o.data.materials:
            continue
        groups.setdefault(o.data.materials[0].name, []).append(o)
    for key, objs in groups.items():
        if len(objs) < 2:
            continue
        verts, faces, cols = [], [], []
        tinted = any(o.data.color_attributes.get('Tint') for o in objs)   # 頂点色（窓・室外機）を運ぶ
        for o in objs:
            off = len(verts)
            verts += [tuple(v.co) for v in o.data.vertices]
            faces += [tuple(i + off for i in pg.vertices) for pg in o.data.polygons]
            if tinted:
                ca = o.data.color_attributes.get('Tint')
                for pg in o.data.polygons:
                    for li in range(pg.loop_start, pg.loop_start + pg.loop_total):
                        cols.append(tuple(ca.data[li].color) if ca else (1.0, 1.0, 1.0, 1.0))
        me = bpy.data.meshes.new(f'{prefix}merged_{key}')
        me.from_pydata(verts, [], faces)
        if tinted:
            ca = me.color_attributes.new('Tint', 'FLOAT_COLOR', 'CORNER')
            for dt, c in zip(ca.data, cols):
                dt.color = c
        me.materials.append(bpy.data.materials[key])
        obj = bpy.data.objects.new(me.name, me)
        bpy.context.collection.objects.link(obj)
        for o in objs:
            old = o.data
            bpy.data.objects.remove(o)
            bpy.data.meshes.remove(old)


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
    return obj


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


ALLEY_W = (1.5, 2.5)     # 路地の幅（m）
ALLEY_MIN_GAP = 4.0      # 北列と南列の路地の中心どうしの最小距離（同じ x にならないように）
SHOP_RUN = (2, 3)        # 路地までに並べる店の数（2〜3 店。4 店以上は続けない）


def street_row(x_start, x_end, z0, front, side, other_centers):
    """一列の店を並べ、店と店の間に路地を入れる。店の list と路地の list を返す。
    other_centers は反対側の列の路地の中心 x。これに近い位置には路地を入れない。"""
    shops, alleys = [], []
    x = x_start
    run, target = 0, random.choice(SHOP_RUN)
    while x < x_end - 0.01:
        if run >= target:
            aw = random.uniform(*ALLEY_W)
            cx = x + aw / 2
            fits = x_end - (x + aw) >= 4.5          # 路地の後に店が入る余地がある
            clear = all(abs(cx - oc) >= ALLEY_MIN_GAP for oc in other_centers)
            if fits and (clear or run >= 3):
                alleys.append({'x0': round(x, 3), 'x1': round(x + aw, 3), 'z_side': side})
                x += aw; run = 0; target = random.choice(SHOP_RUN)
                continue
            if fits and run < 3:
                target = run + 1                     # 反対列とずれるよう、もう1店置いてから入れ直す
        w = min(random.uniform(4.5, 7.0), x_end - x)
        shops.append(sign_info({'x0': x, 'z0': z0, 'w': w, 'd': 10, 'floors': random.choice([2, 2, 3, 3, 3, 4]), 'front': front}))
        x += w; run += 1
    return shops, alleys


def layout():
    """二列の商店街。向かい合う建物の間は約13m（車道と両側の歩道を含む）。
    店と店の間に路地（1.5〜2.5m）を入れる。路地は ALLEYS（グローバル）に入れ、main で書き出す。"""
    global ALLEYS
    south, south_alleys = street_row(-60.0, 59.5, 9.0, '-z', 'south', [])
    north, north_alleys = street_row(8.0, 59.5, -14.5, '+z', 'north',
                                     [(a['x0'] + a['x1']) / 2 for a in south_alleys])
    ALLEYS = north_alleys + south_alleys
    return north + south


# ---- 住宅（家）。店とは別の GLB（street_houses.glb）。乱数は使わない（店の配置の乱数を変えないため）----
HOUSE_W, HOUSE_D = 5.5, 7.5          # 間口、奥行き（m）
HOUSE_FLOORS, HOUSE_STOREY = 2, 2.9  # 2 階建て、階高（m）
HOUSE_WALL_TOP = HOUSE_FLOORS * HOUSE_STOREY   # 壁の上端 5.8 m
HOUSE_EAVE = 0.5                     # 軒の張り出し（m）。破風板（fascia）を軒の先に付ける
HOUSE_TINT = (1.0, 1.0, 0.94)        # 壁の頂点色：漆喰の画像に掛け、薄いクリーム色にする（店の灰色の壁と区別する）
ROOF_COURSES = 8                     # 瓦の段の数（斜面 1 面あたり）。街の高さから段の筋が読めるように 6 から増やす
HOUSE_RIDGE = 2.7                    # 棟の高さ（壁の上端から、m）。傾きは約 35 度（以前は約 27 度で、街の高さから屋根が読めなかった）
PASSAGE = 2.0                       # 列の端と家の間の横の通路の幅（m）
PATH_GAP = 1.5                       # 路地の奥の家と、列の後ろの壁との間（路地の続き、m）
NORTH_BACK, NORTH_FRONT = -14.5, -4.5   # 北列の後ろの壁と、道に面する壁（z）
SOUTH_FRONT, SOUTH_BACK = 9.0, 19.0     # 南列の道に面する壁と、後ろの壁（z）
PLAYER_SHOP_X0 = -6.0                   # プレイヤーの店の箱の西の面（src/world.js の block(-6, 6, ..., -14, -4)）
PLAYER_SHOP_MARGIN = 0.5                # 店の箱から家までの余白（m）
NORTH_WEST_X0 = PLAYER_SHOP_X0 - PLAYER_SHOP_MARGIN - HOUSE_W   # 北列の西の端の家：店の箱の西側（x0 = -12.0）


def house_layout(rows, alleys):
    """家の位置。路地ごとに奥に 1 軒（9 軒）、列の両端に 1 軒ずつ（4 軒）。店の配置は変えない。
    戻り値の各家は street_houses.json の項目（x0, z0, w, d, floors, front, entrance）と、
    作るときの向き（door: 'front' は道側の壁の戸、'side' は横の壁の戸）を持つ。"""
    north = [b for b in rows if b['z0'] < 0]
    south = [b for b in rows if b['z0'] > 0]
    n_lo, n_hi = min(b['x0'] for b in north), max(b['x0'] + b['w'] for b in north)
    s_lo, s_hi = min(b['x0'] for b in south), max(b['x0'] + b['w'] for b in south)
    W, D = HOUSE_W, HOUSE_D
    houses = []
    # 路地の奥：路地の中心に合わせ、列の後ろの壁から PATH_GAP 離して、玄関を路地に向ける
    for a in alleys:
        cx = (a['x0'] + a['x1']) / 2
        if a['z_side'] == 'north':
            zf = NORTH_BACK - PATH_GAP                   # 家の道側（路地側）の壁は z1
            z0, front = zf - D, '+z'
        else:
            zf = SOUTH_BACK + PATH_GAP                   # 家の道側（路地側）の壁は z0
            z0, front = zf, '-z'
        houses.append({'x0': round(cx - W / 2, 3), 'z0': round(z0, 3), 'w': W, 'd': D, 'floors': HOUSE_FLOORS,
                       'front': front, 'entrance': {'x': round(cx, 3), 'z': round(zf, 3)}, 'door': 'front'})
    # 列の両端：列の端から PASSAGE の横の通路を空けて、玄関を通路に向ける（道側の壁は列と同じ線）
    ends = [
        (n_hi + PASSAGE, NORTH_FRONT - D, '+z', 'west'),    # 北列の東の端：玄関は西の壁（通路側）
        (NORTH_WEST_X0, NORTH_FRONT - D, '+z', 'front'),     # 北列の西の端：店の箱の西側へ移し、玄関は道（歩道）に面する壁
        (s_lo - PASSAGE - W, SOUTH_FRONT, '-z', 'east'),     # 南列の西の端
        (s_hi + PASSAGE, SOUTH_FRONT, '-z', 'west'),         # 南列の東の端
    ]
    for x0, z0, front, door_side in ends:
        zc = z0 + D / 2
        if door_side == 'front':
            # 店の箱の西側の家：玄関は道（歩道）に面する壁（+z）の中央。路地の奥の家と同じ作り（door: 'front'）
            zf = z0 + D if front == '+z' else z0
            houses.append({'x0': round(x0, 3), 'z0': round(z0, 3), 'w': W, 'd': D, 'floors': HOUSE_FLOORS,
                           'front': front, 'entrance': {'x': round(x0 + W / 2, 3), 'z': round(zf, 3)}, 'door': 'front'})
            continue
        xs = x0 if door_side == 'west' else x0 + W       # 玄関の壁の x
        houses.append({'x0': round(x0, 3), 'z0': round(z0, 3), 'w': W, 'd': D, 'floors': HOUSE_FLOORS,
                       'front': front, 'entrance': {'x': round(xs, 3), 'z': round(zc, 3)}, 'door': 'side',
                       'side': door_side})
    return houses


def house_mats():
    """家の材質。外壁は店と違う薄いクリームの漆喰（plaster.png に頂点色）、灰色の瓦屋根、茶色の木（戸・窓枠・窓台）、
    暗い青のガラス、青灰色の雨戸、石の段、白い表札。"""
    return {
        'wall': tinted_mat('h_wall', 'plaster.png'),
        'roof': cmat('h_roof', (0.36, 0.37, 0.39), 0.8),        # 暗い灰色の下地（瓦の段が明るく浮くように）
        'tile': cmat('h_tile', (0.66, 0.67, 0.70), 0.7),        # 明るい灰色の瓦の段（下地との差をはっきり出す）
        'tile_dark': cmat('h_tile_dark', (0.22, 0.23, 0.26), 0.7),  # 暗い灰色の瓦の段（明るい段と交互に並べ、瓦の列を読ませる）
        'shadow': cmat('h_shadow', (0.14, 0.14, 0.15), 0.9),    # 各段の下の影の線（段の境目）
        'ridge': cmat('h_ridge', (0.10, 0.10, 0.11), 0.7),      # 棟の覆い（尾根の上）：瓦より暗い黒に近い色で、尾根の線を出す
        'fascia': cmat('h_fascia', (0.86, 0.85, 0.80), 0.7),    # 軒先の白っぽい破風板（軒の線を見せる）
        'wood': MATS['wood'],
        'glass': house_glass(),
        'shutter': cmat('h_shutter', (0.36, 0.40, 0.42), 0.8),
        'stone': cmat('h_stone', (0.55, 0.54, 0.50), 0.9),
        'plate': cmat('h_plate', (0.94, 0.94, 0.91), 0.6),
        'pot': cmat('h_pot', (0.55, 0.30, 0.20), 0.8),
        'leaf': cmat('h_leaf', (0.20, 0.42, 0.18), 0.9),
        'cloth': cmat('h_cloth', (0.88, 0.88, 0.86), 0.9),
    }


def house_glass():
    """住宅の窓ガラス：暗い青（店の明るいガラスと区別する）。反射は強め、少し透ける。"""
    m = bpy.data.materials.new('h_glass')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.12, 0.20, 0.34, 1)
    b.inputs['Roughness'].default_value = 0.08
    b.inputs['Metallic'].default_value = 0.0
    b.inputs['Alpha'].default_value = 0.6
    m.blend_method = 'BLEND'
    return m


def house_window(M, xa, xb, ya, yb, zf, s, name):
    """窓（壁の面に付く）：木の枠、暗い青のガラス（枠の手前）、木の窓台（12 cm 出す）、雨戸（片側）。"""
    box(xa - 0.05, xb + 0.05, ya - 0.05, yb + 0.05, zf, zf + s * 0.05, M['wood'], name + '_frame')
    box(xa, xb, ya, yb, zf + s * 0.05, zf + s * 0.06, M['glass'], name + '_glass')
    box(xa - 0.1, xb + 0.1, ya - 0.1, ya - 0.05, zf, zf + s * 0.14, M['wood'], name + '_sill')
    box(xa - 0.45, xa - 0.07, ya - 0.05, yb + 0.05, zf, zf + s * 0.03, M['shutter'], name + '_shutter')


def house_window_end(M, za, zb, ya, yb, xf, s, name):
    """横の壁（家の両端の壁、x の面）に付く窓。house_window と同じ部品（枠、ガラス、窓台、雨戸）を、
    壁の向き（x）に付ける。za, zb は窓の奥行き方向（z）の範囲、xf は壁の面（x）、s は外向き（-1 西、+1 東）。"""
    def xr(d0, d1):
        return sorted([xf + s * d0, xf + s * d1])
    lo, hi = xr(0, 0.05)
    box(lo, hi, ya - 0.05, yb + 0.05, za - 0.05, zb + 0.05, M['wood'], name + '_frame')
    lo, hi = xr(0.05, 0.06)
    box(lo, hi, ya, yb, za, zb, M['glass'], name + '_glass')
    lo, hi = xr(0, 0.14)
    box(lo, hi, ya - 0.1, ya - 0.05, za - 0.1, zb + 0.1, M['wood'], name + '_sill')
    lo, hi = xr(0, 0.03)
    box(lo, hi, ya - 0.05, yb + 0.05, za - 0.45, za - 0.07, M['shutter'], name + '_shutter')


def house_wall(name, x0, x1, y0, y1, z0, z1, M):
    """家の壁の 1 部品。UV を付け、頂点色（HOUSE_TINT）で白っぽいクリームに寄せる。"""
    o = s2_uv(box(x0, x1, y0, y1, z0, z1, M['wall'], name))
    paint_tint(o, HOUSE_TINT)
    return o


def prism_z(z0, z1, profile, material, name='part'):
    """(x, y) の凸多角形を z 方向に押し出した板（横の壁に付く庇に使う）。prism_x と同じ作り。"""
    n = len(profile)
    verts = [(x, -z, y) for z in (z0, z1) for (x, y) in profile]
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


def roof_course(name, x0, x1, E, R, sg, k, n, M):
    """瓦の段：斜面（軒の点 E から尾根の点 R まで）を n 段に分け、段ごとに 5 cm 外へ出した薄い板を重ねる。
    横の帯が重なって見え、瓦の筋になる。段の下端には影の線（暗い薄い帯）を付けて、段の境目をはっきりさせる。
    段は明るい（偶数番）と暗い（奇数番）を交互にし、遠くから瓦の列として読めるようにする。
    sg は斜面の外向き（左の斜面 -1、右の斜面 +1）。"""
    vz, vy = R[0] - E[0], R[1] - E[1]
    L = math.hypot(vz, vy)
    nz, ny = sg * vy / L, -sg * vz / L          # 斜面の外向きの法線（上向き）
    uz, uy = vz / L, vy / L                     # 斜面に沿って上へ向かう単位ベクトル
    t0, t1 = k / n, (k + 1) / n
    P0 = (E[0] + vz * t0, E[1] + vy * t0)
    P1 = (E[0] + vz * t1, E[1] + vy * t1)
    T = 0.05
    prof = [P0, P1, (P1[0] + nz * T, P1[1] + ny * T), (P0[0] + nz * T, P0[1] + ny * T)]
    tile = s2_uv(prism_x(x0, x1, prof, M['tile'] if k % 2 == 0 else M['tile_dark'], name))
    # 影の線：段の下端から上へ 8 cm の帯を、段の面より 4 mm 外に置く（段の面と重ならないように）
    Q0 = (P0[0] + uz * 0.08, P0[1] + uy * 0.08)
    e = T + 0.004
    shade = [P0, Q0, (Q0[0] + nz * e, Q0[1] + ny * e), (P0[0] + nz * e, P0[1] + ny * e)]
    s2_uv(prism_x(x0, x1, shade, M['shadow'], name + '_shadow'))
    return tile


def build_house(h, i, M):
    """2 階建ての住宅 1 軒。部品の名前は b<番号>_ で始める（check_structure.py と同じ番号）。
    壁は 1 階（b<番号>_lower）と 2 階（b<番号>_body_upper）。屋根は切妻（尾根が道と平行）の瓦屋根。
    屋根：暗い下地、明るい瓦の段（下端に影の線）、棟の覆い、軒先の破風板（軒は HOUSE_EAVE 出す）。
    戻り値は表札の位置（street_houses_nameplates.json の 1 項目。house_index は呼び出し側で付ける）。"""
    x0, z0, w, d = h['x0'], h['z0'], h['w'], h['d']
    x1, z1 = x0 + w, z0 + d
    s = 1 if h['front'] == '+z' else -1
    zf = z1 if s > 0 else z0                 # 道（または路地）に面する壁
    tag = f'b{i}'
    H = HOUSE_WALL_TOP
    house_wall(f'{tag}_lower', x0, x1, 0, HOUSE_STOREY, z0, z1, M)
    house_wall(f'{tag}_body_upper', x0, x1, HOUSE_STOREY, H, z0, z1, M)
    # 切妻の瓦屋根：軒は前後に HOUSE_EAVE 出し、傾きは約 35 度。斜面は瓦の段（筋）で覆う
    zm = (z0 + z1) / 2
    E_L, E_R, R = (z0 - HOUSE_EAVE, H - 0.25), (z1 + HOUSE_EAVE, H - 0.25), (zm, H + HOUSE_RIDGE)
    s2_uv(prism_x(x0, x1, [E_L, R, E_R], M['roof'], f'{tag}_roof'))
    for k in range(ROOF_COURSES):
        roof_course(f'{tag}_tileL{k}', x0, x1, E_L, R, -1, k, ROOF_COURSES, M)
        roof_course(f'{tag}_tileR{k}', x0, x1, E_R, R, 1, k, ROOF_COURSES, M)
    # 棟の覆い：尾根の上に載る暗い色の帯（瓦の明るい段と、空の明るさの両方に対して際立つ）。
    # 下端は斜面の中に埋まる位置（側面が斜面から浮かない）
    s2_uv(prism_x(x0, x1, [(zm - 0.30, R[1] - 0.30), (zm + 0.30, R[1] - 0.30),
                           (zm + 0.26, R[1] + 0.14), (zm - 0.26, R[1] + 0.14)], M['ridge'], f'{tag}_ridge'))
    # 破風板：軒の先端（外側）に付く板（幅 8 cm、軒の高さから下へ 22 cm）と、その下の暗い影の線
    for E in (E_L, E_R):
        ins = 1 if E[0] < zm else -1            # 家の中へ向かう向き
        box(x0, x1, E[1] - 0.22, E[1] + 0.02, E[0] - 0.06 * ins, E[0] + 0.02 * ins, M['fascia'], f'{tag}_fascia')
        box(x0, x1, E[1] - 0.26, E[1] - 0.22, E[0] - 0.08 * ins, E[0] + 0.02 * ins, M['shadow'], f'{tag}_fascia_shadow')
    # 窓：2 階に 2 つ、1 階に 2 つ（道に面する壁）。1 階の玄関の両脇を空ける
    for k, (ra, rb) in enumerate([(1.0, 1.7), (3.8, 4.5)]):
        house_window(M, x0 + ra, x0 + rb, 4.1, 4.9, zf, s, f'{tag}_win2_{k}')
    for k, (ra, rb) in enumerate([(0.6, 1.3), (4.3, 5.0)]):
        house_window(M, x0 + ra, x0 + rb, 1.3, 2.1, zf, s, f'{tag}_win1_{k}')
    # 両端の壁（x0 側の西、x1 側の東）にも各階 2 つ。奥行きの中心（z0 + 3.75）に対して左右対称。
    # 1 階は、横の壁の戸（door: 'side'）と表札・玄関の段の位置（z0 + 3.2 .. 4.8）を避ける
    for xf, se, side in ((x0, -1, 'w'), (x1, 1, 'e')):
        for k, (za, zb) in enumerate([(z0 + 1.9, z0 + 2.6), (z0 + 4.9, z0 + 5.6)]):
            house_window_end(M, za, zb, 4.1, 4.9, xf, se, f'{tag}_endwin2{side}_{k}')
        for k, (za, zb) in enumerate([(z0 + 1.0, z0 + 1.7), (z0 + 5.8, z0 + 6.5)]):
            house_window_end(M, za, zb, 1.3, 2.1, xf, se, f'{tag}_endwin1{side}_{k}')
    # 洗濯竿と洗濯物（2 階の窓の下）
    box(x0 + 0.2, x0 + 0.9, 3.6, 3.7, zf, zf + s * 0.5, M['wood'], f'{tag}_rod')
    box(x0 + 0.3, x0 + 0.7, 2.9, 3.6, zf + s * 0.45, zf + s * 0.5, M['cloth'], f'{tag}_cloth')
    if h['door'] == 'front':
        # 路地の奥の家：玄関は道（路地）に面する壁の中央。木の引き戸（2 枚）、小さな瓦の庇、表札、石の段
        xc = h['entrance']['x']
        dx0, dx1 = xc - 0.45, xc + 0.45          # 表札と石の段の位置（表札の位置は JSON に出すので変えない）
        # 戸：幅 0.8 m、高さ 2.0 m の 2 枚（枠は戸より 3 cm ずつ広い）。戸の上に小さな瓦の庇（床から 2.5 m 以上）
        box(xc - 0.43, xc + 0.43, 0, 2.03, zf, zf + s * 0.06, M['wood'], f'{tag}_door_frame')
        box(xc - 0.40, xc, 0, 2.0, zf + s * 0.06, zf + s * 0.10, M['wood'], f'{tag}_door_a')
        box(xc, xc + 0.40, 0, 2.0, zf + s * 0.09, zf + s * 0.13, M['wood'], f'{tag}_door_b')
        s2_uv(prism_x(xc - 0.5, xc + 0.5, [(zf, 2.85), (zf + s * 0.7, 2.62), (zf + s * 0.7, 2.54), (zf, 2.75)],
                      M['roof'], f'{tag}_canopy'))
        box(dx1 + 0.12, dx1 + 0.52, 1.3, 1.75, zf, zf + s * 0.03, M['plate'], f'{tag}_nameplate')
        box(dx0 - 0.25, dx1 + 0.25, 0, 0.16, zf, zf + s * 0.6, M['stone'], f'{tag}_step')
        plate = {'x': round(dx1 + 0.32, 3), 'y': 1.525, 'z': round(zf + s * 0.03, 3),
                 'width': 0.40, 'height': 0.45, 'facing': h['front']}
        px = x0 + 0.1                       # 植木鉢は玄関の脇（窓の下）
        pz0, pz1 = zf + s * 0.2, zf + s * 0.55
    else:
        # 列の端の家：玄関は横の壁（通路側）。木の戸、小さな瓦の庇、表札、石の段
        xs = h['entrance']['x']
        zc = h['entrance']['z']
        sx = -1 if h.get('side') == 'west' else 1    # 外向き（横の壁から通路へ）
        # 戸：幅 0.8 m、高さ 2.0 m の 2 枚（枠は戸より 3 cm ずつ広い）。戸の上に小さな瓦の庇（床から 2.5 m 以上）
        box(xs, xs + sx * 0.06, 0, 2.03, zc - 0.43, zc + 0.43, M['wood'], f'{tag}_door_frame')
        box(xs + sx * 0.06, xs + sx * 0.10, 0, 2.0, zc - 0.40, zc, M['wood'], f'{tag}_door_a')
        box(xs + sx * 0.09, xs + sx * 0.13, 0, 2.0, zc, zc + 0.40, M['wood'], f'{tag}_door_b')
        s2_uv(prism_z(zc - 0.5, zc + 0.5, [(xs, 2.85), (xs + sx * 0.7, 2.62), (xs + sx * 0.7, 2.54), (xs, 2.75)],
                      M['roof'], f'{tag}_canopy'))
        box(xs, xs + sx * 0.03, 1.3, 1.75, zc + 0.62, zc + 1.0, M['plate'], f'{tag}_nameplate')
        box(xs, xs + sx * 0.6, 0, 0.16, zc - 0.7, zc + 0.7, M['stone'], f'{tag}_step')
        plate = {'x': round(xs + sx * 0.03, 3), 'y': 1.525, 'z': round(zc + 0.81, 3),
                 'width': 0.38, 'height': 0.45, 'facing': '-x' if sx < 0 else '+x'}
        px = x1 - 0.45 if sx < 0 else x0 + 0.1   # 植木鉢は通路と反対側の角
        pz0, pz1 = zf + s * 0.2, zf + s * 0.55
    # 植木鉢（土の鉢と葉）
    box(px, px + 0.35, 0, 0.3, pz0, pz1, M['pot'], f'{tag}_pot')
    box(px - 0.05, px + 0.4, 0.3, 0.7, pz0 - s * 0.05, pz1 + s * 0.05, M['leaf'], f'{tag}_plant')
    return plate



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
        building(b, i, rows)

    bpy.ops.object.select_all(action='SELECT')
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'street_buildings.glb'), export_format='GLB', use_selection=False)
    with open(os.path.join(OUT, 'street_layout.json'), 'w', encoding='utf-8') as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    # 路地（次の作業で家の位置に使う）。street_layout.json は配列のままにして world.js の読み込みを変えない
    with open(os.path.join(OUT, 'street_alleys.json'), 'w', encoding='utf-8') as f:
        json.dump(ALLEYS, f, ensure_ascii=False, indent=1)
    print('exported', len(rows), 'buildings,', len(ALLEYS), 'alleys to', OUT)
    # 家（住宅）は店と別の GLB。店の部品を消してから作るので、店の GLB と店の配置は上のまま
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    houses = house_layout(rows, ALLEYS)
    HM = house_mats()
    plates = []
    for i, h in enumerate(houses):
        plates.append({'house_index': i, **build_house(h, i, HM)})
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'street_houses.glb'), export_format='GLB', use_selection=False)
    keys = ('x0', 'z0', 'w', 'd', 'floors', 'front', 'entrance')
    with open(os.path.join(OUT, 'street_houses.json'), 'w', encoding='utf-8') as f:
        json.dump([{k: h[k] for k in keys} for h in houses], f, ensure_ascii=False, indent=1)
    # 表札の位置（文字は JS 側で入れる）：street_houses.json の外に出す。形式は {house_index, x, y, z, width, height, facing}
    with open(os.path.join(OUT, 'street_houses_nameplates.json'), 'w', encoding='utf-8') as f:
        json.dump(plates, f, ensure_ascii=False, indent=1)
    print('exported', len(houses), 'houses to', OUT)
