"""商店街の建物を Blender で作り、glTF(GLB) と当たり判定の JSON を書き出す。

実行: blender -b --python tools/blender/build_street.py -- <出力フォルダ>
座標はゲームと同じ（x 横、y 高さ、z 奥行き）。Blender 内では Blender の Y = -z、Z = y に置く。
書き出し後、glTF で y 上・z 奥行きに戻る。
"""
import bpy, bmesh, json, math, os, random, sys

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '.'
TEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'tex')
random.seed(20260101)

bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color, rough=0.8, metal=0.0, image=None, scale=(1, 1)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if image:
        tex = m.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(os.path.join(TEX, image))
        mapping = m.node_tree.nodes.new('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = (scale[0], scale[1], 1)
        coord = m.node_tree.nodes.new('ShaderNodeTexCoord')
        m.node_tree.links.new(coord.outputs['UV'], mapping.inputs['Vector'])
        m.node_tree.links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
        m.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = (*color, 1)
    return m


MATS = {
    'plaster': mat('plaster', (0.9, 0.87, 0.8), 0.9, image='plaster.png', scale=(0.25, 0.25)),
    'glass': mat('glass', (0.12, 0.17, 0.22), 0.08, 0.4),
    'frame': mat('frame', (0.88, 0.86, 0.82), 0.6),
    'wood': mat('wood', (0.33, 0.24, 0.16), 0.85),
    'roof': mat('roof', (0.42, 0.44, 0.46), 0.8, image='roof_tile.png', scale=(0.4, 0.4)),
    'metal': mat('metal', (0.55, 0.57, 0.6), 0.5, 0.6),
    'ac': mat('ac', (0.8, 0.82, 0.84), 0.6),
}
AWNING_COLORS = [(0.7, 0.14, 0.11), (0.12, 0.36, 0.55), (0.18, 0.49, 0.18), (0.55, 0.36, 0.1)]
SIGN_COLORS = [(0.7, 0.14, 0.11), (0.12, 0.36, 0.55), (0.18, 0.49, 0.18), (0.55, 0.36, 0.1), (0.23, 0.18, 0.42)]


def box(x0, x1, y0, y1, z0, z1, material, name='part'):
    """ゲームの座標（x, y 高さ, z）で直方体を作る。"""
    bx0, bx1 = sorted([x0, x1]); bz0, bz1 = sorted([y0, y1]); bz_y0, bz_y1 = sorted([z0, z1])
    o = bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.active_object
    obj.name = name
    obj.location = ((bx0 + bx1) / 2, -(bz_y0 + bz_y1) / 2, (bz0 + bz1) / 2)
    obj.scale = (bx1 - bx0, bz_y1 - bz_y0, bz1 - bz0)   # 立方体は一辺1なので、寸法がそのまま倍率
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(material)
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
SHUTTER = [(0.25, 0.30, 0.33), (0.45, 0.20, 0.15), (0.20, 0.36, 0.25), (0.62, 0.58, 0.50)]


def building(b, idx):
    x0, z0, w, d, floors, front = b['x0'], b['z0'], b['w'], b['d'], b['floors'], b['front']
    h = floors * 3.1 + 0.5
    s = 1 if front == '+z' else -1
    zf = z0 + d if front == '+z' else z0
    kind, col = random.choice(WALLS)
    wall = MATS['plaster'] if kind == 'mortar' and random.random() < 0.5 else mat(f'wall{idx}', col, 0.9)
    box(x0, x0 + w, 0, h, z0, z0 + d, wall, f'b{idx}_body')
    # 屋上：パラペット（縁）と、たまに給水タンク
    box(x0 - 0.04, x0 + w + 0.04, h, h + 0.5, z0 - 0.04, z0 + d + 0.04, MATS['roof'], f'b{idx}_parapet')
    if random.random() < 0.35:
        tx = x0 + random.uniform(0.8, w - 1.6)
        box(tx, tx + 1.1, h + 0.5, h + 1.6, z0 + 2, z0 + 3.2, mat(f'tank{idx}', (0.55, 0.55, 0.52), 0.6, 0.3), f'b{idx}_tank')
    colour = b['signColor']
    sm = mat(f'sign{idx}', tuple(colour), 0.5)
    awn = random.choice(AWNING_COLORS)
    am = mat(f'awn{idx}', awn, 0.85)
    shutter = mat(f'shutter{idx}', random.choice(SHUTTER), 0.7)
    ground = 3.1
    # 1階：看板帯、ガラス戸（奥に引っ込む）、木の腰板、庇（店ごとに幅が違う）
    box(x0 + 0.15, x0 + w - 0.15, ground + 0.1, ground + 0.7, zf + s * 0.05, zf + s * 0.30, sm, f'b{idx}_fascia')
    door_w = w * random.uniform(0.45, 0.7)
    dx0 = x0 + (w - door_w) * random.uniform(0.2, 0.8)
    box(dx0, dx0 + door_w, 0.45, ground - 0.5, zf - s * 0.08, zf + s * 0.03, MATS['glass'], f'b{idx}_shopglass')
    box(x0 + 0.1, x0 + w - 0.1, 0, 0.45, zf + s * 0.01, zf + s * 0.14, MATS['wood'], f'b{idx}_kick')
    box(x0 + 0.05, x0 + w - 0.05, ground - 0.12, ground + 0.02, zf + s * 0.02, zf + s * 0.85, am, f'b{idx}_awning')
    # 突き出し看板（壁から道に向かって出る板）：店の半分以上に付ける
    if random.random() < 0.6:
        bx = x0 + random.uniform(0.2, w - 0.7)
        box(bx, bx + 0.55, ground + 1.0, ground + 1.75, zf + s * 0.05, zf + s * 0.85, sm, f'b{idx}_blade')
        box(bx + 0.27, bx + 0.31, ground + 0.6, ground + 1.0, zf + s * 0.05, zf + s * 0.08, MATS['frame'], f'b{idx}_bracket')
    # 2階以上：窓。枠・奥の窓ガラス・窓台・エアコン・雨戸（一部）
    cols = max(1, round(w / 1.9)); cw = w / cols
    for f in range(floors - 1):
        y0 = ground + (f + 1) * 3.1 + 0.75; y1 = y0 + 1.2
        for c in range(cols):
            wx0 = x0 + c * cw + cw * 0.18; wx1 = wx0 + cw * 0.64
            box(wx0 - 0.07, wx1 + 0.07, y0 - 0.07, y1 + 0.07, zf + s * 0.0, zf + s * 0.1, MATS['frame'], f'b{idx}_frame')
            if random.random() < 0.8:
                box(wx0, wx1, y0, y1, zf + s * 0.03, zf + s * 0.09, MATS['glass'], f'b{idx}_glass')
            else:
                box(wx0, wx1, y0, y1, zf + s * 0.03, zf + s * 0.09, shutter, f'b{idx}_shutter')
            box(wx0 - 0.12, wx1 + 0.12, y0 - 0.12, y0 - 0.04, zf + s * 0.09, zf + s * 0.26, MATS['frame'], f'b{idx}_sill')
            if random.random() < 0.3:
                box(wx1 - 0.6, wx1 - 0.05, y0 - 0.75, y0 - 0.25, zf + s * 0.09, zf + s * 0.55, MATS['ac'], f'b{idx}_ac')
            if random.random() < 0.2:
                box(wx0 + 0.05, wx1 - 0.05, y1 + 0.2, y1 + 0.28, zf + s * 0.1, zf + s * 0.5, mat(f'laundry{idx}', (0.9, 0.9, 0.95), 0.9), f'b{idx}_laundry')
    # 屋根の縁
    box(x0 - 0.1, x0 + w + 0.1, h + 0.45, h + 0.5, zf + s * 0.0, zf + s * 0.35, MATS['frame'], f'b{idx}_eave')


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


rows = layout()
for i, b in enumerate(rows):
    building(b, i)

bpy.ops.object.select_all(action='SELECT')
os.makedirs(OUT, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'street_buildings.glb'), export_format='GLB', use_selection=False)
with open(os.path.join(OUT, 'street_layout.json'), 'w', encoding='utf-8') as f:
    json.dump(rows, f, ensure_ascii=False, indent=1)
print('exported', len(rows), 'buildings to', OUT)
