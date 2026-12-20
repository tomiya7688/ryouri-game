"""遠景の町（プレイ範囲の外に置く、遠くの建物の箱）を Blender で作り、glTF(GLB) と配置の JSON を書き出す。

実行: blender -b --factory-startup --python tools/blender/build_far_town.py -- <出力フォルダ>
座標はゲームと同じ（x 横、y 高さ、z 奥行き）。Blender 内では Blender の X = x、Blender の Y = -z、Blender の Z = y に置く。
書き出し後、glTF で y 上・z 奥行きに戻る。

配置の決まり：
- すべての箱は、プレイ範囲（|x| <= 60 かつ |z| <= 30）の外にあり、さらに余白を取る。
  東西の帯は |x| >= 72、南北の帯は |z| >= 36。
- 店（street_layout.json）、家（street_houses.json）、路地（street_alleys.json）、車道とは重ならない。
  これらは |x| <= 67 かつ |z| <= 28 の内側にしか無いため、帯の外に置けば重ならない。
- 乱数はシードを固定する（再実行で同じ町になる）。

出力: far_town.glb（箱の本体と屋根）、far_town.json（箱の一覧。x0, z0, w, d は床の範囲、h は壁の高さ。床は y = 0）。
"""
import bpy, bmesh, json, math, os, random, sys

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = next((a for a in ARGS if not a.startswith('--')), '.')
TEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'tex')
random.seed(20260101)

bpy.ops.wm.read_factory_settings(use_empty=True)

# 遠景の色（くすんだクリーム、灰、茶。彩度を抑える）
PALETTE = [
    (0.84, 0.80, 0.70),   # クリーム
    (0.78, 0.74, 0.64),   # 薄いクリーム
    (0.66, 0.64, 0.61),   # 灰
    (0.56, 0.54, 0.52),   # 濃い灰
    (0.58, 0.46, 0.36),   # 茶
    (0.48, 0.38, 0.30),   # 濃い茶
]
ROOF_COLORS = [(0.30, 0.28, 0.27), (0.36, 0.26, 0.20), (0.40, 0.38, 0.36)]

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


def make_mesh(name, verts, faces, material):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])   # 外向きの法線にそろえる
    bm.to_mesh(me); bm.free()
    me.materials.append(material)
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def box(x0, x1, y0, y1, z0, z1, material, name='part'):
    """ゲームの座標（x, y 高さ, z）で直方体を作る。寸法は min/max の全長で渡す。"""
    xa, xb = sorted([x0, x1]); ya, yb = sorted([y0, y1]); za, zb = sorted([z0, z1])
    # Blender: X = x, Y = -z, Z = y
    verts = [(xa, -za, ya), (xb, -za, ya), (xb, -zb, ya), (xa, -zb, ya),
             (xa, -za, yb), (xb, -za, yb), (xb, -zb, yb), (xa, -zb, yb)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return make_mesh(name, verts, faces, material)


def uv_box(obj, tile=3.0):
    """箱の UV を、面の向きごとに投影して入れる（1 枚の絵を約 tile m ごとに繰り返す）。"""
    me = obj.data
    uv = me.uv_layers.new(name='UVMap')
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


def gable(xa, xb, za, zb, y, rh, material, name='roof'):
    """切妻屋根（三角柱）。長い方向に棟を通す。床の面（y）から rh 高く。少し軒を出す。"""
    o = 0.3
    xa, xb, za, zb = xa - o, xb + o, za - o, zb + o
    if xb - xa >= zb - za:
        zc = (za + zb) / 2
        tri = [(za, y), (zc, y + rh), (zb, y)]          # (z, y)
        verts = [(xa, -z, yy) for z, yy in tri] + [(xb, -z, yy) for z, yy in tri]
    else:
        xc = (xa + xb) / 2
        tri = [(xa, y), (xc, y + rh), (xb, y)]          # (x, y)
        verts = [(x, -za, yy) for x, yy in tri] + [(x, -zb, yy) for x, yy in tri]
    faces = [(0, 1, 2), (5, 4, 3)]                      # 両端の三角
    for i in range(3):                                  # 辺ごとの面（底の辺 2→0 も面になる）
        j = (i + 1) % 3
        faces.append((i, j, 3 + j, 3 + i))
    return make_mesh(name, verts, faces, material)


def flat_top(x0, x1, z0, z1, y, rh, material, name='parapet'):
    """陸屋根の立ち上がり（パラペット）。ごく低い箱を屋上の縁に乗せる。"""
    t = 0.25
    parts = [
        box(x0, x1, y, y + rh, z0, z0 + t, material, name),
        box(x0, x1, y, y + rh, z1 - t, z1, material, name),
        box(x0, x0 + t, y, y + rh, z0, z1, material, name),
        box(x1 - t, x1, y, y + rh, z0, z1, material, name),
    ]
    return parts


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


def cell_block(cx, cz):
    if random.random() < 0.15:
        return None
    w = random.uniform(5.0, 8.0)
    d = random.uniform(6.0, 9.0)
    x0 = cx + random.uniform(0.0, PITCH - w - 1.5)
    z0 = cz + random.uniform(0.0, PITCH - d - 1.5)
    floors = random.choice([2, 2, 3, 3, 3, 4, 4, 5, 6])
    h = floors * 3.2 + random.uniform(0.0, 0.6)
    roof = random.choice(['gable', 'gable', 'flat'])
    color_i = random.randrange(len(PALETTE))
    plaster = random.random() < 0.25
    return dict(x0=round(x0, 3), z0=round(z0, 3), w=round(w, 3), d=round(d, 3),
                h=round(h, 3), roof=roof, color=color_i, plaster=plaster)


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

# 材料（色ごと、屋根ごと）
for i, b in enumerate(blocks):
    x0, z0, w, d, h = b['x0'], b['z0'], b['w'], b['d'], b['h']
    if b['plaster']:
        body = plaster_mat()
    else:
        body = solid_mat('wall_%d' % b['color'], PALETTE[b['color']])
    obj = box(x0, x0 + w, 0.0, h, z0, z0 + d, body, 'far_block_%03d' % i)
    if b['plaster']:
        uv_box(obj)
    if b['roof'] == 'gable':
        rc = ROOF_COLORS[i % len(ROOF_COLORS)]
        rh = min(w, d) * 0.35
        gable(x0, x0 + w, z0, z0 + d, h, rh, solid_mat('roof_%d' % (i % len(ROOF_COLORS)), rc, 0.8),
              'far_roof_%03d' % i)
    else:
        # 陸屋根：縁の立ち上がり（低い箱 4 枚）
        flat_top(x0, x0 + w, z0, z0 + d, h, 0.6, solid_mat('parapet', (0.62, 0.61, 0.59)),
                 'far_parapet_%03d' % i)

bpy.ops.object.select_all(action='SELECT')
os.makedirs(OUT, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'far_town.glb'), export_format='GLB',
                          use_selection=False, export_yup=True, export_apply=True)

out_blocks = [{'x0': b['x0'], 'z0': b['z0'], 'w': b['w'], 'd': b['d'], 'h': b['h']} for b in blocks]
with open(os.path.join(OUT, 'far_town.json'), 'w', encoding='utf-8') as f:
    json.dump(out_blocks, f, ensure_ascii=False, indent=1)

print('exported', len(blocks), 'far blocks to', OUT)
# 境界の確認（ゲームの座標に直して、全体の範囲を出す）
allv = []
for o in bpy.data.objects:
    if o.type == 'MESH':
        allv += [o.matrix_world @ v.co for v in o.data.vertices]
gx = [v.x for v in allv]; gy = [v.z for v in allv]; gz = [-v.y for v in allv]
print('bounds x %.2f..%.2f  y %.2f..%.2f  z %.2f..%.2f' % (min(gx), max(gx), min(gy), max(gy), min(gz), max(gz)))
print('objects', len(bpy.data.objects), 'images', len(bpy.data.images))
