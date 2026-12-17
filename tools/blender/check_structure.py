"""商店街の建物の幾何学的な健全性を検査する（GLB を読み、建物ごとに PASS / FAIL を出す）。

実行: blender -b --factory-startup --python tools/blender/check_structure.py -- <street_buildings.glb> [<street_layout.json>]
省略時の layout は GLB と同じフォルダの street_layout.json（階数に使う）。
FAIL が 1 つでもあれば終了コードは 1。詳細と限界は docs/structural-check.md。

座標：ゲームの座標（x 横、y 高さ、z 奥行き）。glTF を読んだ後の Blender では X = x、Z = y、Y = -z。
検査は部品（メッシュの島）ごとに行う。島は、頂点を共有する面のつながり。
接触は「各軸で範囲が 1 mm 以内に重なる」こと（軸平行の箱どうしの近似。斜めの接触は見逃さないが、
斜めに離れた 2 つを接触と判定することはある。このモデルの部品は軸平行の箱だけなので、この近似で足りる）。
"""
import bpy, json, os, re, sys

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
POS = [a for a in ARGS if not a.startswith('--')]
GLB = POS[0] if POS else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'models', 'street_buildings.glb')
GLB = os.path.abspath(GLB)
LAYOUT = os.path.abspath(POS[1]) if len(POS) > 1 else os.path.join(os.path.dirname(GLB), 'street_layout.json')

TOL = 0.001          # 1 mm
EAVE = 0.6           # 屋根の軒の張り出し（壁の範囲からの許容）
MIN_STOREY = 2.4     # 階高の下限（m）
MIN_CLEAR = 2.5     # 張り出し部材の最低の高さ（歩道から、m）
PROJ = 0.3           # これより外へ出る部材を「張り出し」とみなす（m）
ROOF_BAND = 0.25     # 屋根の部材とみなす下端の範囲（壁の上端から、m）

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)

with open(LAYOUT, encoding='utf-8') as f:
    LAYOUT_ROWS = json.load(f)


def game(v):
    """Blender の座標（ワールド）をゲームの座標へ。"""
    return (v.x, v.z, -v.y)


def faces_of(obj):
    """1 つのメッシュオブジェクトの面（ポリゴン）ごとに、範囲（ゲーム座標）を返す。
    glTF は面ごとに頂点を持つため、面どうしのつながり（同じ部品の面は辺でつながる）を接触で判定する。"""
    me = obj.data
    mw = obj.matrix_world
    out = []
    for p in me.polygons:
        pts = [game(mw @ me.vertices[i].co) for i in p.vertices]
        lo = tuple(min(q[k] for q in pts) for k in range(3))
        hi = tuple(max(q[k] for q in pts) for k in range(3))
        out.append({'name': obj.name, 'lo': lo, 'hi': hi})
    return out


def touches(a, b):
    """各軸で範囲が TOL 以内に重なる（接触）。"""
    for k in range(3):
        if a['lo'][k] > b['hi'][k] + TOL or b['lo'][k] > a['hi'][k] + TOL:
            return False
    return True


def fmt(p):
    return f"({p[0]:.2f},{p[1]:.2f},{p[2]:.2f})"


def bnd(isl):
    return f"x[{isl['lo'][0]:.2f},{isl['hi'][0]:.2f}] y[{isl['lo'][1]:.2f},{isl['hi'][1]:.2f}] z[{isl['lo'][2]:.2f},{isl['hi'][2]:.2f}]"


# 建物ごとの面を集める。名前は b<番号>_...（layout の行の番号と同じ）
buildings = {}
for o in bpy.data.objects:
    if o.type != 'MESH':
        continue
    m = re.match(r'^b(\d+)_', o.name)
    if not m:
        continue
    buildings.setdefault(int(m.group(1)), []).append(o)

rows = []   # (building, check, result, numbers)
counts = {'PASS': 0, 'FAIL': 0}


def record(b, check, ok, numbers):
    res = 'PASS' if ok else 'FAIL'
    counts[res] += 1
    rows.append((b, check, res, numbers))


# 投影部材（庇、看板）の材質。建物の部品の名前は GLB では材質の名前で残る
PROJ_MAT = ('_awn', '_awv', 'hood_metal', '_sign', '_hand', 'blade_trim', 'blade_cream')

for b in sorted(buildings):
    objs = buildings[b]
    isl = []
    for o in objs:
        isl += faces_of(o)
    body = [i for i in isl if i['name'].startswith(f'b{b}_body_')]
    lower = [i for i in isl if i['name'] == f'b{b}_lower']
    if not body or not lower:
        record(b, '(a) ground contact', False, 'missing body or lower part')
        continue
    fx0 = min(i['lo'][0] for i in body); fx1 = max(i['hi'][0] for i in body)
    fz0 = min(i['lo'][2] for i in body); fz1 = max(i['hi'][2] for i in body)
    H = max(i['hi'][1] for i in body)            # 壁の上端（ゲームの y）

    # (a) 基礎：1 階の基部（lower）の最も低い点が y = 0
    base_min = min(i['lo'][1] for i in lower)
    record(b, '(a) ground contact', abs(base_min) <= TOL,
           f'lowest y of base = {base_min:.4f} m; footprint x[{fx0:.2f},{fx1:.2f}] z[{fz0:.2f},{fz1:.2f}]')

    # 接触の連なり（つながり部品）：接触する面どうしを同じ部品とみなす
    n = len(isl)
    adj = [[] for _ in range(n)]
    for i in range(n):
        for j in range(i + 1, n):
            if touches(isl[i], isl[j]):
                adj[i].append(j)
                adj[j].append(i)
    comp = [-1] * n
    comps = []
    for i in range(n):
        if comp[i] >= 0:
            continue
        cid = len(comps)
        members = [i]
        comp[i] = cid
        k = 0
        while k < len(members):
            for j in adj[members[k]]:
                if comp[j] < 0:
                    comp[j] = cid
                    members.append(j)
            k += 1
        comps.append(members)

    # (b) 浮いている部品：どの部品も、地面（y = 0）と接触でつながっていること
    grounded = [any(isl[i]['lo'][1] <= TOL for i in mem) for mem in comps]
    floating = [mem for mem, g in zip(comps, grounded) if not g]
    detail = f'parts {len(comps)}, floating {len(floating)}'
    if floating:
        parts = []
        for mem in floating[:4]:
            lo = tuple(min(isl[i]['lo'][k] for i in mem) for k in range(3))
            hi = tuple(max(isl[i]['hi'][k] for i in mem) for k in range(3))
            names = sorted({isl[i]['name'] for i in mem})
            parts.append(f"{','.join(names[:2])} x[{lo[0]:.2f},{hi[0]:.2f}] y[{lo[1]:.2f},{hi[1]:.2f}] z[{lo[2]:.2f},{hi[2]:.2f}]")
        detail += '; ' + ' | '.join(parts)
    record(b, '(b) no floating parts', not floating, detail)

    # (c) 屋根と壁：屋根の部品は壁の範囲 + 軒 0.6 m 以内。壁につながっていること。壁に接する部分は壁の上端以下
    body_ids = set(i for i, p in enumerate(isl) if p['name'].startswith(f'b{b}_body_'))
    body_comps = set(comp[i] for i in body_ids)
    roof = [i for i, p in enumerate(isl) if p['lo'][1] >= H - ROOF_BAND and p['hi'][1] > H + TOL]
    bad_xz = []
    not_joined = []
    above_wall = []
    for i in roof:
        p = isl[i]
        if (p['lo'][0] < fx0 - EAVE - TOL or p['hi'][0] > fx1 + EAVE + TOL or
                p['lo'][2] < fz0 - EAVE - TOL or p['hi'][2] > fz1 + EAVE + TOL):
            bad_xz.append(p)
        if comp[i] not in body_comps:
            not_joined.append(p)
        if any(j in body_ids and touches(p, isl[j]) for j in adj[i]) and p['lo'][1] > H + TOL:
            above_wall.append(p)
    ok_c = not bad_xz and not not_joined and not above_wall
    detail = (f'wall top {H:.2f} m; roof faces {len(roof)}; outside footprint+0.6 m {len(bad_xz)}; '
              f'not joined to wall {len(not_joined)}; touching wall above its top {len(above_wall)}')
    if bad_xz or not_joined or above_wall:
        detail += '; ' + ' | '.join(f"{p['name']} {bnd(p)}" for p in (bad_xz + not_joined + above_wall)[:3])
    record(b, '(c) wall-roof continuity', ok_c, detail)

    # (d) 階高：1 階は基部の高さ、2 階以上は（壁の上端 − 1 階）÷（階数 − 1）
    floors = LAYOUT_ROWS[b]['floors'] if b < len(LAYOUT_ROWS) else None
    if floors is None:
        record(b, '(d) storey height', False, 'no floors in layout')
    else:
        g = max(i['hi'][1] for i in lower)
        pitch = (H - g) / (floors - 1) if floors > 1 else g
        worst = min(g, pitch)
        record(b, '(d) storey height', worst >= MIN_STOREY - TOL,
               f'{floors} storeys; ground {g:.2f} m; upper pitch {pitch:.2f} m; minimum {worst:.2f} m (limit {MIN_STOREY})')

    # (e) 張り出し（庇、看板）の最低の高さ：歩道（y = 0）から 2.5 m。部材は材質の名前で選ぶ（庇の布、金属のひさし、看板）
    proj_objs = [o for o in objs if o.material_slots and o.material_slots[0].material and
                 any(k in o.material_slots[0].material.name for k in PROJ_MAT)]
    pts = [game(o.matrix_world @ v.co) for o in proj_objs for v in o.data.vertices]
    if pts:
        low = min(pts, key=lambda q: q[1])
        ok_e = low[1] >= MIN_CLEAR - TOL
        detail = f'projecting objects {len(proj_objs)}; lowest {low[1]:.3f} m at ({low[0]:.2f},{low[2]:.2f})'
    else:
        ok_e = True
        detail = 'no projecting parts'
    record(b, '(e) sign and awning clearance', ok_e, detail)


print()
print(f'Structural check: {GLB}')
print(f'Buildings: {len(buildings)}')
print()
print(f"{'building':<10}{'check':<30}{'result':<8}numbers")
for b, check, res, numbers in rows:
    print(f"{'b' + str(b):<10}{check:<30}{res:<8}{numbers}")
print()
print(f"SUMMARY PASS={counts['PASS']} FAIL={counts['FAIL']}")
sys.stdout.flush()
if counts['FAIL']:
    sys.exit(1)
