"""絵本調の小料理屋（店内・店先・向かいの町並み）を作り、godot/assets/shop.glb に書き出す。

実行: blender -b --factory-startup --python tools/blender/build_shop.py -- godot/assets
座標はゲーム（x 横・y 高さ・z 奥行き）で書く。Blender へは (x, -z, y) に直す。
材質は名前と色だけ持たせる。質感（木目・タイルなど）は Godot 側のシェーダーが名前で決める。
"""
import math
import random
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

OUT = sys.argv[sys.argv.index("--") + 1]
random.seed(20)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

PALETTE = {
    "wood_dark": (0.20, 0.10, 0.055), "wood_mid": (0.42, 0.22, 0.10), "wood_light": (0.76, 0.52, 0.28),
    "floor": (0.36, 0.21, 0.11), "plaster": (0.93, 0.83, 0.64), "plaster_warm": (0.80, 0.52, 0.33),
    "plaster_green": (0.44, 0.55, 0.42), "plaster_blue": (0.38, 0.49, 0.62),
    "tile_indigo": (0.11, 0.24, 0.38), "brick": (0.60, 0.22, 0.14), "stone": (0.46, 0.43, 0.40),
    "iron": (0.07, 0.07, 0.09), "steel": (0.62, 0.66, 0.70), "copper": (0.76, 0.40, 0.20),
    "paper": (0.97, 0.93, 0.80), "glow_window": (1.00, 0.74, 0.36), "lantern_white": (1.00, 0.84, 0.50),
    "lantern_red": (0.92, 0.17, 0.09), "screen": (0.45, 0.85, 0.80), "cloth_indigo": (0.08, 0.15, 0.34),
    "cloth_red": (0.66, 0.10, 0.08), "ceramic_white": (0.93, 0.93, 0.89), "ceramic_blue": (0.20, 0.38, 0.62),
    "ceramic_brown": (0.44, 0.24, 0.13), "ceramic_green": (0.35, 0.52, 0.36), "leaf": (0.24, 0.52, 0.20),
    "veg_red": (0.86, 0.16, 0.10), "veg_orange": (0.95, 0.48, 0.08), "veg_white": (0.94, 0.93, 0.82),
    "veg_brown": (0.78, 0.55, 0.26), "veg_purple": (0.30, 0.10, 0.30), "bamboo": (0.72, 0.62, 0.30),
    "straw": (0.80, 0.64, 0.32), "roof": (0.14, 0.18, 0.25), "glass_green": (0.16, 0.40, 0.26),
    "black": (0.03, 0.03, 0.035), "car_body": (0.93, 0.89, 0.74), "car_trim": (0.16, 0.46, 0.44),
    "skin": (0.93, 0.70, 0.54), "shirt": (0.5, 0.5, 0.5), "hair": (0.09, 0.06, 0.05),
}
MATS = {}
for name, rgb in PALETTE.items():
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    lin = [c ** 2.2 for c in rgb]
    bsdf.inputs["Base Color"].default_value = (*lin, 1)
    bsdf.inputs["Roughness"].default_value = 0.8
    MATS[name] = m


def P(x, y, z):
    return Vector((x, -z, y))


STATIC = []


def finish(bm, name, mat, loc, bevel=0.0, smooth=False, static=True, rot=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    me.materials.append(MATS[mat])
    ob.location = loc
    if rot:
        ob.rotation_euler = rot
    if smooth:
        for poly in me.polygons:
            poly.use_smooth = True
    if bevel > 0:
        mod = ob.modifiers.new("bev", "BEVEL")
        mod.width = bevel
        mod.segments = 1
        mod.limit_method = "ANGLE"
    if static:
        STATIC.append(ob)
    return ob


def box(mat, size, pos, bevel=0.012, ry=0.0, rx=0.0, name="b", static=True):
    sx, sy, sz = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sz, sy), verts=bm.verts)
    return finish(bm, name, mat, P(*pos), min(bevel, min(size) * 0.3), static=static, rot=(rx, 0, ry))


def lathe(mat, profile, pos, seg=20, name="l", static=True, smooth=True):
    """profile = [(半径, 高さ), ...] を縦軸まわりに回した形。"""
    bm = bmesh.new()
    rings = []
    for r, h in profile:
        rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), h))
                      for a in (i * math.tau / seg for i in range(seg))])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    return finish(bm, name, mat, P(*pos), 0.0, smooth, static)


def cyl(mat, r, h, pos, seg=16, **kw):
    return lathe(mat, [(0.001, -h / 2), (r * 0.94, -h / 2), (r, -h / 2 + min(h, r) * 0.08),
                       (r, h / 2 - min(h, r) * 0.08), (r * 0.94, h / 2), (0.001, h / 2)], pos, seg, **kw)


def ball(mat, r, pos, sy=1.0, seg=10, **kw):
    prof = [(max(0.001, r * math.sin(math.pi * i / 7)), -r * sy * math.cos(math.pi * i / 7)) for i in range(8)]
    return lathe(mat, prof, pos, seg, **kw)


def rod(mat, a, b, r=0.02, seg=8):
    a, b = P(*a), P(*b)
    d = b - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=d.length)
    ob = finish(bm, "rod", mat, (a + b) / 2)
    ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    return ob


def bowl(mat, r, pos):
    lathe(mat, [(0.001, 0), (r * 0.45, 0), (r * 0.5, 0.012), (r * 0.9, r * 0.45), (r, r * 0.62),
                (r * 0.93, r * 0.62), (r * 0.8, r * 0.42), (r * 0.4, 0.03), (0.001, 0.03)], pos, 18)


def bottle(mat, pos, s=1.0):
    lathe(mat, [(0.001, 0), (0.06 * s, 0), (0.065 * s, 0.02 * s), (0.065 * s, 0.2 * s), (0.025 * s, 0.27 * s),
                (0.022 * s, 0.34 * s), (0.028 * s, 0.35 * s), (0.001, 0.36 * s)], pos, 14)
    box("paper", (0.07 * s, 0.09 * s, 0.002), (pos[0], pos[1] + 0.11 * s, pos[2] + 0.066 * s), 0)


def jar(mat, pos, s=1.0):
    lathe(mat, [(0.001, 0), (0.09 * s, 0), (0.14 * s, 0.09 * s), (0.13 * s, 0.2 * s), (0.08 * s, 0.25 * s),
                (0.09 * s, 0.28 * s), (0.001, 0.28 * s)], pos, 16)


def lantern(mat, pos, s=1.0):
    x, y, z = pos
    prof = []
    for i in range(25):
        t = i / 24
        r = 0.22 * s * (0.55 + 0.45 * math.sin(math.pi * t)) * (1.0 + (0.035 if i % 2 else 0.0))
        prof.append((r, (t - 0.5) * 0.52 * s))
    lathe(mat, prof, pos, 20, smooth=False)
    cyl("black", 0.13 * s, 0.05 * s, (x, y + 0.28 * s, z))
    cyl("black", 0.13 * s, 0.05 * s, (x, y - 0.28 * s, z))
    cyl("cloth_red", 0.012, 0.1 * s, (x, y - 0.36 * s, z), 6)


# ---------------- 店の骨組み ----------------
box("floor", (10, 0.12, 9), (0, 0.06, -8.5), 0)
box("wood_dark", (10.6, 0.16, 9.6), (0, 3.72, -8.5), 0)
for z in (-12.2, -10.4, -8.6, -6.8, -5.0):
    box("wood_mid", (10.0, 0.22, 0.2), (0, 3.53, z), 0.025)
box("wood_mid", (0.24, 0.26, 9.0), (0, 3.38, -8.5), 0.03)

# 左右の壁：腰板 + 漆喰 + 柱 + 障子
for sx in (-1, 1):
    x = 5.0 * sx
    ix = x - 0.14 * sx
    box("plaster", (0.25, 3.6, 9.0), (x, 1.8, -8.5), 0)
    box("wood_dark", (0.06, 0.08, 9.0), (ix, 0.95, -8.5))
    z = -12.9
    while z < -4.1:
        box("wood_mid", (0.04, 0.88, 0.19), (ix, 0.5, z), 0.008)
        z += 0.21
    for z in (-12.9, -10.7, -8.5, -6.3, -4.1):
        box("wood_dark", (0.14, 3.6, 0.16), (ix, 1.8, z))
    box("wood_dark", (0.12, 0.12, 9.0), (ix, 2.72, -8.5))
    for zc in (-9.6, -7.4):
        box("glow_window", (0.02, 1.15, 1.5), (ix, 1.75, zc), 0)
        for k in range(6):
            box("wood_mid", (0.03, 1.2, 0.028), (ix - 0.02 * sx, 1.75, zc - 0.75 + k * 0.3), 0)
        for k in range(5):
            box("wood_mid", (0.03, 0.028, 1.55), (ix - 0.02 * sx, 1.17 + k * 0.29, zc), 0)

# 奥の壁（裏手への出入口 x=-1.2..1.2）
for sx in (-1, 1):
    box("plaster", (3.8, 3.6, 0.25), (3.1 * sx, 1.8, -13.0), 0)
    # 藍色のタイル腰壁
    for i in range(19):
        for j in range(9):
            box("tile_indigo", (0.188, 0.188, 0.03), (sx * (1.4 + i * 0.196), 0.22 + j * 0.196, -12.86), 0.014)
    box("wood_dark", (3.7, 0.09, 0.1), (3.1 * sx, 2.02, -12.84))
    box("wood_dark", (0.16, 3.6, 0.2), (1.25 * sx, 1.8, -12.86))
box("plaster", (2.4, 1.1, 0.25), (0, 3.05, -13.0), 0)
box("wood_dark", (2.66, 0.16, 0.22), (0, 2.52, -12.86))
for i in range(4):  # 裏口の暖簾
    box("cloth_indigo", (0.56, 0.55, 0.012), (-0.9 + i * 0.6, 2.17, -12.8), 0, ry=random.uniform(-0.05, 0.05))

# 器の棚（奥の壁の上側）
for sx in (-1, 1):
    for shelf_y in (2.25, 2.82):
        box("wood_mid", (3.3, 0.06, 0.34), (3.15 * sx, shelf_y, -12.72))
        x = 1.65
        while x < 4.65:
            kind = random.choice(["bowl", "stack", "jar", "bottle", "bottle"])
            col = random.choice(["ceramic_white", "ceramic_blue", "ceramic_brown", "ceramic_green"])
            if kind == "bowl":
                bowl(col, 0.12, (x * sx, shelf_y + 0.03, -12.72))
            elif kind == "stack":
                for k in range(3):
                    bowl(col, 0.13, (x * sx, shelf_y + 0.03 + k * 0.035, -12.72))
            elif kind == "jar" and (shelf_y < 2.5 or sx > 0):
                jar(col, (x * sx, shelf_y + 0.03, -12.72), 0.9)
            else:
                bottle(random.choice(["glass_green", "ceramic_brown", "ceramic_white"]), (x * sx, shelf_y + 0.03, -12.72), 1.0)
            x += random.uniform(0.28, 0.38)

# ---------------- 竈（コンロ） -2.8, -11.8 ----------------
for row in range(6):
    off = 0.1 if row % 2 else 0.0
    for i in range(8):
        w = 0.19
        x = -3.5 + i * 0.2 + off
        if x > -2.08:
            continue
        box("brick", (w, 0.12, 0.9), (x, 0.17 + row * 0.13, -11.8), 0.018)
box("stone", (1.64, 0.09, 1.0), (-2.8, 0.93, -11.8), 0.025)
box("iron", (0.4, 0.3, 0.05), (-2.8, 0.38, -11.34), 0.015)
for x in (-3.17, -2.43):
    lathe("iron", [(0.2, 0), (0.29, 0), (0.29, 0.035), (0.2, 0.035), (0.2, 0)], (x, 0.975, -11.8), 24)
# 銅の換気笠
lathe("copper", [(0.95, 0), (0.98, 0.06), (0.5, 0.52), (0.28, 0.56), (0.28, 1.4), (0.001, 1.4)], (-2.8, 2.2, -11.9), 4 * 6, smooth=False)
rod("iron", (-3.6, 2.12, -11.35), (-2.0, 2.12, -11.35), 0.016)
for i, x in enumerate((-3.45, -3.15, -2.45, -2.15)):  # 吊るした道具
    rod("steel", (x, 2.11, -11.35), (x, 1.8, -11.35), 0.009)
    if i % 2:
        box("steel", (0.09, 0.13, 0.012), (x, 1.74, -11.35))
    else:
        bowl("copper", 0.07, (x, 1.72, -11.35))

# 木の冷蔵庫
box("wood_mid", (1.1, 2.0, 0.85), (-4.28, 1.0, -11.8), 0.05)
for y, h in ((1.45, 0.94), (0.47, 0.84)):
    box("wood_light", (0.94, h, 0.05), (-4.28, y, -11.36), 0.03)
    box("steel", (0.06, 0.22, 0.06), (-3.92, y, -11.31), 0.02)
    for dy in (-h / 2 + 0.08, h / 2 - 0.08):
        box("iron", (0.22, 0.05, 0.02), (-4.6, y + dy, -11.33), 0.006)

# PC の机
box("wood_mid", (1.4, 0.07, 0.8), (2.8, 0.83, -11.8), 0.02)
for x in (2.18, 3.42):
    for z in (-12.12, -11.48):
        box("wood_dark", (0.08, 0.8, 0.08), (x, 0.4, z))
box("car_body", (0.52, 0.4, 0.36), (2.8, 1.1, -11.95), 0.05)
box("screen", (0.4, 0.28, 0.02), (2.8, 1.12, -11.76), 0.01)
box("car_body", (0.5, 0.035, 0.2), (2.8, 0.89, -11.55), 0.01)

# 米俵と野菜籠
for i, (x, y) in enumerate(((4.15, 0.36), (4.6, 0.36), (4.38, 0.9))):
    lathe("straw", [(0.001, -0.35), (0.2, -0.35), (0.26, -0.2), (0.27, 0), (0.26, 0.2), (0.2, 0.35), (0.001, 0.35)], (x, y, -11.6), 14)
    for dy in (-0.18, 0.18):
        cyl("wood_dark", 0.275, 0.035, (x, y + dy, -11.6), 14)
for bx, mat, r in ((3.7, "veg_orange", 0.08), (4.35, "veg_purple", 0.1)):
    box("bamboo", (0.6, 0.28, 0.5), (bx, 0.26, -10.7), 0.04)
    for _ in range(11):
        ball(mat, r, (bx + random.uniform(-0.18, 0.18), 0.43 + random.uniform(0, 0.08), -10.7 + random.uniform(-0.14, 0.14)), 0.9, 10)

# ---------------- カウンター ----------------
box("wood_light", (6.55, 0.11, 1.0), (0, 0.9, -7.8), 0.035)
box("wood_dark", (6.3, 0.85, 0.7), (0, 0.43, -7.82), 0.02)
x = -3.08
while x <= 3.1:
    box("wood_mid", (0.07, 0.74, 0.05), (x, 0.47, -7.45), 0.015)
    x += 0.14
box("wood_dark", (6.4, 0.08, 0.1), (0, 0.1, -7.42))

# まな板と包丁、切りかけの大根
box("wood_light", (0.9, 0.07, 0.52), (1.5, 0.99, -7.8), 0.025)
for i in range(4):
    cyl("veg_white", 0.07, 0.025, (1.27 + i * 0.055, 1.04, -7.86 + i * 0.012), 14)
lathe("veg_white", [(0.001, -0.17), (0.04, -0.16), (0.075, 0.05), (0.07, 0.15), (0.001, 0.17)], (1.62, 1.09, -7.92), 14)
box("leaf", (0.07, 0.04, 0.16), (1.62, 1.09, -8.08), 0.015)
box("steel", (0.34, 0.012, 0.09), (1.72, 1.035, -7.66), 0.002, ry=0.25)
box("wood_dark", (0.14, 0.035, 0.04), (1.94, 1.043, -7.605), 0.012, ry=0.25)

# 黒電話
lathe("black", [(0.001, 0), (0.17, 0), (0.18, 0.04), (0.12, 0.13), (0.001, 0.14)], (2.55, 0.955, -7.8), 8, smooth=False)
cyl("ceramic_white", 0.06, 0.015, (2.55, 1.07, -7.69), 18)
rod("black", (2.38, 1.17, -7.82), (2.72, 1.17, -7.82), 0.028)
for x in (2.37, 2.73):
    ball("black", 0.055, (x, 1.16, -7.82), 0.8, 10)

# 箸立て・湯呑み・花
for x in (-0.55, -0.38):
    lathe("ceramic_blue", [(0.001, 0), (0.05, 0), (0.06, 0.11), (0.052, 0.11), (0.045, 0.02), (0.001, 0.02)], (x, 0.955, -7.55), 14)
cyl("bamboo", 0.055, 0.17, (-2.7, 1.04, -7.6), 12)
for i in range(7):
    rod("wood_light", (-2.7 + random.uniform(-0.03, 0.03), 1.08, -7.6 + random.uniform(-0.03, 0.03)),
        (-2.7 + random.uniform(-0.07, 0.07), 1.3, -7.6 + random.uniform(-0.07, 0.07)), 0.005, 5)
jar("ceramic_brown", (-3.0, 0.955, -8.0), 0.8)
for _ in range(9):
    tip = (-3.0 + random.uniform(-0.2, 0.2), 1.42 + random.uniform(-0.08, 0.18), -8.0 + random.uniform(-0.14, 0.14))
    rod("wood_dark", (-3.0, 1.15, -8.0), tip, 0.006, 5)
    ball(random.choice(["lantern_red", "paper", "paper"]), 0.035, tip, 0.8, 8)

# 腰掛け
for x in (-2.3, -0.8, 0.8, 2.3):
    cyl("cloth_red", 0.2, 0.09, (x, 0.66, -6.75), 18)
    cyl("wood_mid", 0.19, 0.05, (x, 0.6, -6.75), 18)
    for a in range(4):
        dx, dz = 0.13 * math.cos(a * math.tau / 4 + 0.78), 0.13 * math.sin(a * math.tau / 4 + 0.78)
        rod("wood_dark", (x + dx * 0.6, 0.6, -6.75 + dz * 0.6), (x + dx * 1.35, 0.1, -6.75 + dz * 1.35), 0.025)

# 注文ボード（厨房の左の壁の木札と紙）
bx, bz = -4.8, -9.5
box("wood_dark", (0.07, 0.98, 1.52), (bx, 1.75, bz), 0.03)
box("wood_light", (0.03, 0.84, 1.38), (bx + 0.045, 1.75, bz), 0.015)
for i in range(3):
    pz = bz - 0.42 + i * 0.42
    box("paper", (0.008, 0.5, 0.32), (bx + 0.065, 1.71, pz), 0)
    ball("lantern_red", 0.022, (bx + 0.075, 1.99, pz), 1.0, 8)
    for k in range(5):
        box("black", (0.003, 0.014, random.uniform(0.14, 0.24)), (bx + 0.072, 1.87 - k * 0.07, pz), 0)

# ---------------- 提灯 ----------------
for x in (-3.4, 3.4):
    lantern("lantern_white", (x, 2.55, -7.7), 1.0)
    rod("black", (x, 2.85, -7.7), (x, 3.45, -7.7), 0.008)
lantern("lantern_white", (0, 2.75, -10.6), 1.1)
rod("black", (0, 3.05, -10.6), (0, 3.45, -10.6), 0.008)

# 掛け軸
box("cloth_indigo", (0.62, 1.4, 0.02), (4.1, 2.0, -4.16), 0)
box("paper", (0.46, 1.02, 0.01), (4.1, 2.0, -4.175), 0)
for k in range(4):
    ball("black", 0.07 - k * 0.008, (4.1 + (0.04 if k % 2 else -0.04), 2.33 - k * 0.22, -4.18), 1.0, 10)

# ---------------- 店先 ----------------
for sx in (-1, 1):
    box("plaster", (3.7, 3.6, 0.25), (3.15 * sx, 1.8, -4.0), 0)
    z = -3.84
    for i in range(24):
        box("wood_dark", (0.06, 1.75, 0.05), (sx * (1.5 + i * 0.145), 1.35, z), 0.008)
    for y in (0.48, 2.24):
        box("wood_dark", (3.6, 0.13, 0.09), (3.15 * sx, y, z), 0.02)
    box("glow_window", (3.4, 1.68, 0.02), (3.15 * sx, 1.36, -3.865), 0)
    box("wood_mid", (0.18, 3.6, 0.22), (1.32 * sx, 1.8, -3.9), 0.02)
    lantern("lantern_red", (1.72 * sx, 2.25, -3.45), 1.25)
    jar("ceramic_brown", (3.6 * sx, 0.02, -3.4), 1.6)
    for _ in range(26):
        ball("leaf", random.uniform(0.07, 0.13), (3.6 * sx + random.uniform(-0.2, 0.2), 0.55 + random.uniform(0, 0.35), -3.4 + random.uniform(-0.15, 0.15)), 0.8, 8)
box("plaster", (2.6, 1.0, 0.25), (0, 3.1, -4.0), 0)
rod("bamboo", (-1.3, 2.62, -3.88), (1.3, 2.62, -3.88), 0.028)
for i in range(3):
    cx = -0.82 + i * 0.82
    box("cloth_indigo", (0.78, 0.72, 0.016), (cx, 2.24, -3.88), 0, ry=random.uniform(-0.04, 0.04))
    lathe("paper", [(0.13, 0), (0.17, 0), (0.17, 0.004), (0.13, 0.004), (0.13, 0)], (cx, 2.24, -3.86), 24)
    STATIC[-1].rotation_euler = (math.pi / 2, 0, 0)
# 瓦のひさしと看板
for i in range(44):
    x = -5.2 + i * 0.242
    rod("roof", (x, 3.74, -4.0), (x, 3.38, -2.95), 0.065, 10)
box("roof", (10.6, 0.05, 1.18), (0, 3.52, -3.48), 0, rx=0.33)
box("roof", (10.7, 0.18, 0.18), (0, 3.86, -4.02), 0.05)
box("wood_dark", (3.2, 0.78, 0.12), (0, 4.28, -3.9), 0.04)
box("wood_light", (3.0, 0.62, 0.04), (0, 4.28, -3.82), 0.02)

# ---------------- 通りと向かいの町並み ----------------
for i in range(-46, 47):
    for j in range(4):
        box("stone", (0.6, 0.04, 0.6), (i * 0.62 + (0.31 if j % 2 else 0), 0.012, -2.5 + j * 0.62), 0.012)

x = -34.0
while x < 34.0:
    w = random.uniform(3.6, 5.4)
    h = random.uniform(4.2, 6.2)
    cx = x + w / 2
    wall = random.choice(["plaster", "plaster_warm", "plaster_green", "plaster_blue", "wood_mid"])
    box(wall, (w - 0.12, h, 2.4), (cx, h / 2, 10.6), 0.05)
    box("roof", (w + 0.15, 0.3, 3.2), (cx, h + 0.12, 10.5), 0.08)
    box("roof", (w, 0.16, 1.0), (cx, 2.75, 9.1), 0.04, rx=-0.3)
    for fx in (x + 0.08, x + w - 0.08):
        box("wood_dark", (0.16, h, 0.12), (fx, h / 2, 9.38))
    n = int((w - 0.6) // 1.1)
    for k in range(n):
        wx = cx - (n - 1) * 0.55 + k * 1.1
        lit = random.random() < 0.65
        box("glow_window" if lit else "tile_indigo", (0.82, 1.0, 0.04), (wx, h - 1.35, 9.38), 0)
        for d in (-0.2, 0.2):
            box("wood_dark", (0.035, 1.04, 0.05), (wx + d, h - 1.35, 9.35), 0)
        box("wood_dark", (0.96, 0.08, 0.16), (wx, h - 1.9, 9.34))
    box("glow_window", (w * 0.62, 1.7, 0.04), (cx, 1.15, 9.38), 0)
    for k in range(int(w * 0.62 / 0.22)):
        box("wood_dark", (0.05, 1.74, 0.05), (cx - w * 0.31 + k * 0.22, 1.15, 9.34), 0)
    noren = random.choice(["cloth_indigo", "cloth_red", "ceramic_green", "ceramic_brown"])
    for k in range(3):
        box(noren, (w * 0.2, 0.55, 0.02), (cx - w * 0.21 + k * w * 0.21, 2.05, 9.25), 0, ry=random.uniform(-0.06, 0.06))
    lantern(random.choice(["lantern_red", "lantern_white"]), (x + 0.45, 2.2, 9.0), 1.1)
    x += w

for x in (-22.0, -8.0, 6.0, 20.0):  # 木の街灯
    box("wood_dark", (0.18, 4.2, 0.18), (x, 2.1, -1.2), 0.03)
    box("wood_dark", (0.16, 0.14, 0.9), (x, 4.1, -0.85), 0.03)
    lantern("lantern_white", (x, 3.72, -0.55), 1.15)
for x in (-31, -17.5, -4.5, 12, 27):
    cyl("wood_dark", 0.13, 2.4, (x, 1.2, 7.6), 10)
    for _ in range(34):
        ball(random.choice(["leaf", "leaf", "ceramic_green"]), random.uniform(0.3, 0.55),
             (x + random.uniform(-0.8, 0.8), 2.8 + random.uniform(-0.35, 0.8), 7.6 + random.uniform(-0.6, 0.6)), 0.85, 8)

# 給油機
box("cloth_red", (0.9, 1.6, 0.6), (-13.5, 0.85, -2.8), 0.12)
box("paper", (0.66, 0.4, 0.03), (-13.5, 1.3, -2.48), 0.02)
ball("lantern_white", 0.24, (-13.5, 1.95, -2.8), 0.8, 14)
rod("black", (-13.05, 1.2, -2.8), (-12.85, 0.5, -2.6), 0.035)

# 裏手の直売台
box("wood_light", (2.8, 0.1, 1.0), (0, 0.92, -15.2), 0.03)
for x in (-1.3, 1.3):
    for z in (-15.6, -14.8):
        box("wood_dark", (0.1, 2.2 if z < -15 else 0.9, 0.1), (x, 1.1 if z < -15 else 0.45, z))
for i in range(6):
    box("cloth_red" if i % 2 else "paper", (0.5, 0.05, 1.3), (-1.25 + i * 0.5, 2.25, -15.25), 0.01, rx=-0.25)
for k, mat in enumerate(("veg_red", "veg_orange", "leaf")):
    box("bamboo", (0.72, 0.16, 0.6), (-0.9 + k * 0.9, 1.05, -15.2), 0.03)
    for _ in range(10):
        ball(mat, 0.085, (-0.9 + k * 0.9 + random.uniform(-0.24, 0.24), 1.17, -15.2 + random.uniform(-0.18, 0.18)), 0.9, 9)


# ---------------- 静的な物は材質ごとに 1 つにまとめる ----------------
def apply_all(obs):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.convert(target="MESH")


apply_all(STATIC)
by_mat = {}
for ob in STATIC:
    by_mat.setdefault(ob.data.materials[0].name, []).append(ob)
for name, obs in by_mat.items():
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    obs[0].name = "st_" + name


# ---------------- 動かす物（原点が中心の別ノード） ----------------
def group(name, build, pos):
    start = len(STATIC)
    build()
    parts = STATIC[start:]
    del STATIC[start:]
    apply_all(parts)
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    scene.cursor.location = P(*pos)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return ob


def pot(at, s):
    def build():
        x, y, z = at
        lathe("iron", [(0.001, -0.11 * s), (0.15 * s, -0.11 * s), (0.19 * s, -0.04 * s), (0.19 * s, 0.1 * s),
                       (0.21 * s, 0.11 * s), (0.175 * s, 0.11 * s), (0.17 * s, -0.07 * s), (0.001, -0.07 * s)], at, 22)
        for sx in (-1, 1):
            rod("iron", (x + sx * 0.19 * s, y + 0.05 * s, z), (x + sx * 0.27 * s, y + 0.05 * s, z), 0.022 * s)
    return build


group("Pot", pot((-1.4, 1.07, -7.8), 1.0), (-1.4, 1.07, -7.8))
group("StovePot", pot((-3.17, 1.17, -11.8), 1.45), (-3.17, 1.17, -11.8))


def pan():
    lathe("iron", [(0.001, -0.035), (0.14, -0.035), (0.18, 0.035), (0.165, 0.035), (0.13, -0.015), (0.001, -0.015)], (-0.9, 1.0, -7.8), 24)
    rod("wood_dark", (-0.9, 1.02, -7.64), (-0.9, 1.06, -7.38), 0.022)


def plate():
    lathe("ceramic_white", [(0.001, -0.02), (0.08, -0.02), (0.16, 0.012), (0.17, 0.022), (0.14, 0.014), (0.08, -0.006), (0.001, -0.006)], (0.0, 0.975, -7.8), 28)
    lathe("ceramic_blue", [(0.148, 0.0), (0.162, 0.008), (0.162, 0.011), (0.148, 0.003), (0.148, 0.0)], (0.0, 0.99, -7.8), 28)


def tomato():
    ball("veg_red", 0.075, (0.4, 1.025, -7.72), 0.86, 16)
    for a in range(5):
        box("leaf", (0.07, 0.008, 0.018), (0.4 + 0.024 * math.cos(a * 1.256), 1.092, -7.72 + 0.024 * math.sin(a * 1.256)), 0.002, ry=a * 1.256)


def onion():
    lathe("veg_brown", [(0.001, -0.065), (0.045, -0.055), (0.078, -0.01), (0.062, 0.04), (0.018, 0.068), (0.008, 0.1), (0.001, 0.1)], (0.72, 1.02, -7.86), 16)


def customer():
    # 腰掛けに座った客。原点は座面の上。胸は +y、顔は店の奥（-z）を向く
    lathe("shirt", [(0.001, 0.0), (0.2, 0.02), (0.22, 0.18), (0.2, 0.42), (0.23, 0.52), (0.1, 0.6), (0.001, 0.62)], (0, 0, 0), 18)
    ball("skin", 0.15, (0, 0.77, -0.02), 1.06, 18)
    ball("hair", 0.16, (0, 0.815, 0.015), 0.92, 18)
    for sx in (-1, 1):
        rod("shirt", (sx * 0.2, 0.48, 0), (sx * 0.24, 0.3, -0.2), 0.055, 10)
        rod("skin", (sx * 0.24, 0.3, -0.2), (sx * 0.1, 0.3, -0.42), 0.035, 10)
        ball("skin", 0.045, (sx * 0.1, 0.3, -0.43), 1.0, 10)
        rod("black", (sx * 0.1, 0.03, 0), (sx * 0.12, 0.02, -0.3), 0.075, 10)
        rod("black", (sx * 0.12, 0.02, -0.3), (sx * 0.12, -0.5, -0.32), 0.065, 10)
        ball("black", 0.028, (sx * 0.055, 0.79, -0.166), 1.0, 8)


# 軽トラック（車）: 長手は z。畑にも同じ物を置くので別の物にする
def truck():
    cx, cz = -9.0, 1.0
    box("car_trim", (1.8, 0.35, 3.9), (cx, 0.55, cz), 0.12)
    box("car_body", (1.76, 0.95, 1.45), (cx, 1.2, cz - 1.15), 0.28)
    box("screen", (1.5, 0.45, 0.04), (cx, 1.38, cz - 1.89), 0.02)
    for sx in (-0.89, 0.89):
        box("screen", (0.03, 0.42, 0.8), (cx + sx, 1.38, cz - 1.15), 0.01)
        box("car_body", (0.08, 0.42, 2.25), (cx + sx, 0.93, cz + 0.75), 0.03)
        for dz in (-1.25, 1.3):
            tire = cyl("black", 0.34, 0.24, (cx + sx * 1.02, 0.34, cz + dz), 18)
            tire.rotation_euler = (0, math.pi / 2, 0)
            hub = cyl("steel", 0.15, 0.26, (cx + sx * 1.02, 0.34, cz + dz), 14)
            hub.rotation_euler = (0, math.pi / 2, 0)
        ball("lantern_white", 0.1, (cx + sx * 0.68, 0.95, cz - 1.9), 1.0, 10)
    box("car_body", (1.8, 0.42, 0.08), (cx, 0.93, cz + 1.9), 0.03)
    box("wood_light", (1.0, 0.4, 0.8), (cx, 0.98, cz + 0.9), 0.04)
    for _ in range(14):
        ball("leaf", 0.13, (cx + random.uniform(-0.35, 0.35), 1.24, cz + 0.9 + random.uniform(-0.25, 0.25)), 0.8, 9)


group("Truck", truck, (-9.0, 0.0, 1.0))
group("Pan", pan, (-0.9, 1.0, -7.8))
group("Plate", plate, (0.0, 0.975, -7.8))
group("TomatoProp", tomato, (0.4, 1.025, -7.72))
group("OnionProp", onion, (0.72, 1.02, -7.86))
group("Customer", customer, (0, 0, 0))

import os
os.makedirs(OUT, exist_ok=True)
path = os.path.join(OUT, "shop.glb")
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_apply=True)
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == "MESH")
print("exported", path, "bytes", os.path.getsize(path), "tris", tris, "nodes", len(scene.objects))
