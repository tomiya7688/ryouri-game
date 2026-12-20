// 田舎（車で行く畑の東側）：農道、農家、小屋、貯水タンク、防風林、畑、水田。
// 設計は docs/game-design.md の 13.1 と 13.2 を参照。建物は少なく、80〜100m おきに点在させる。
// 商店街（x −62〜62）には置かない。畑（x 275〜325）と農産物直売所（x 252〜264）は districts.js と world.js にある。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { roofTile } from './textures.js';

// 地面・農道・畑・水田の範囲（x, z）
const GROUND = { cx: 462.5, cz: 0, w: 275, d: 160 };
const LANE = { x0: 325, x1: 560, z0: 14, z1: 18 };     // 農道（砂利）。farm.js の農道の続き
const FIELD = { x0: 332, x1: 384, z0: -50, z1: -20 };  // 耕した畑
const PADDY = { x0: 458, x1: 522, z0: -50, z1: -18 };  // 水田（外側の畦まで）
const PADDY_WATER = { x0: 460, x1: 520, z0: -48, z1: -20 };

// 農家（12m × 8m、軒の高さ 3.2m、平屋）。front は道に面する側
const HOUSES = [
  { x0: 340, z0: -2, front: '+z', wall: 'plaster' },
  { x0: 434, z0: 22, front: '-z', wall: 'wood' },
  { x0: 524, z0: -2, front: '+z', wall: 'plaster' },
  { x0: 394, z0: -70, front: '+z', wall: 'wood' },
];
// 小屋（5m × 4m、トタン屋根）
const SHEDS = [
  { x0: 358, z0: -10, w: 5, d: 4 },
  { x0: 452, z0: 33, w: 5, d: 4 },
  { x0: 516, z0: -9, w: 5, d: 4 },
];
// 貯水タンク（中心 x, z）
const TANK = { x: 546, z: -2 };

const hashRand = i => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1; // 同じ配置なら同じ見た目にする

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...opts });

// 直方体のジオメトリ（x0..x1, y0..y1, z0..z1）。結合できるように非インデックスにする
function box(x0, x1, y0, y1, z0, z1) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g.toNonIndexed();
}

// 水平の平面（中心 x, z、幅 w、奥行 d）
function flat(w, d, x, y, z) {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

// 結合（ジオメトリの属性は揃っていること）
function merged(list) {
  const g = mergeGeometries(list, false);
  if (!g) throw new Error('rural: merge failed');
  return g;
}

// 頂点色つきのジオメトリを組み立てる（法線つき・非インデックス）。テクスチャを使わず、色の差で見せる
class VC {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.k = 0; }
  tri(a, b, c, n, col) {
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(n[0], n[1], n[2]);
      this.col.push(col.r, col.g, col.b);
    }
  }
  // 四角形（a→b→c→d の順）。out は外向きの向き。外を向くように巻き順を決める
  quad(a, b, c, d, hex, out, jitter = 0.94 + 0.12 * hashRand(++this.k)) {
    const col = new THREE.Color(hex).multiplyScalar(jitter);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = norm([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
    let v = [a, b, c, d];
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) { v = [a, d, c, b]; n = n.map(x => -x); }
    this.tri(v[0], v[1], v[2], n, col);
    this.tri(v[0], v[2], v[3], n, col);
  }
  // 直方体（外向きの面すべて）
  box(x0, x1, y0, y1, z0, z1, hex) {
    const A = [x0, y0, z0], B = [x1, y0, z0], C = [x1, y0, z1], D = [x0, y0, z1];
    const E = [x0, y1, z0], F = [x1, y1, z0], G = [x1, y1, z1], H = [x0, y1, z1];
    this.quad(E, F, G, H, hex, [0, 1, 0]);
    this.quad(A, B, C, D, hex, [0, -1, 0]);
    this.quad(A, B, F, E, hex, [0, 0, -1]);
    this.quad(D, C, G, H, hex, [0, 0, 1]);
    this.quad(A, E, H, D, hex, [-1, 0, 0]);
    this.quad(B, C, G, F, hex, [1, 0, 0]);
  }
  // 水平の四角形（中心でなく範囲で指定）
  flat(x0, x1, z0, z1, y, hex) {
    this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], hex, [0, 1, 0]);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

function add(world, geo, material, { shadow = true } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = shadow;
  m.receiveShadow = true;
  world.scene.add(m);
  return m;
}

function collide(world, x0, x1, z0, z1) {
  world.colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
}

const norm = v => { const l = Math.hypot(v[0], v[1], v[2]); return v.map(x => x / l); };

// 切妻屋根（棟は x 方向）。軒の高さ y0、棟までの高さ rise、軒の出 oh。中心は原点
function gableGeo(w, d, rise, oh, y0, uvS) {
  const hx = w / 2 + oh, hw = d / 2 + oh, yr = y0 + rise;
  const A = [-hx, y0, -hw], B = [hx, y0, -hw], C = [hx, y0, hw], D = [-hx, y0, hw];
  const R1 = [-hx, yr, 0], R2 = [hx, yr, 0];
  const n1 = norm([0, hw, -rise]), n2 = norm([0, hw, rise]);
  const pos = [], nor = [], uv = [];
  const tri = (a, b, c, n) => {
    for (const p of [a, b, c]) {
      pos.push(p[0], p[1], p[2]);
      nor.push(n[0], n[1], n[2]);
      uv.push(p[0] * uvS, (hw - Math.abs(p[2])) * uvS);
    }
  };
  tri(A, B, R2, n1); tri(A, R2, R1, n1);   // 手前側の屋根
  tri(D, R1, R2, n2); tri(D, R2, C, n2);   // 奥側の屋根
  tri(A, R1, D, [-1, 0, 0]); tri(B, C, R2, [1, 0, 0]); // 妻側
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// トタン（縦の波）の質感
function corrugatedTex() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#c4cbd1' : '#8f979e'; g.fillRect(i * 8, 0, 8, 64); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeMaterials() {
  const tile = roofTile([1, 1]);
  return {
    vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
    lane: mat(0xa89c7e, { roughness: 1 }),
    plaster: mat(0xf2ead6, { roughness: 0.95 }),
    wood: mat(0x8c6a48, { roughness: 0.95 }),
    glass: mat(0x2c4358, { roughness: 0.2, metalness: 0.1 }),
    dark: mat(0x3a2c20),
    tile: new THREE.MeshStandardMaterial({ map: tile, color: 0xe0a878, roughness: 0.85, side: THREE.DoubleSide }),
    corr: new THREE.MeshStandardMaterial({ map: corrugatedTex(), roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }),
    shedWall: mat(0x7f6040),
    metal: mat(0x8a9096, { roughness: 0.5, metalness: 0.5 }),
    tank: mat(0x5f7f96, { roughness: 0.5, metalness: 0.3 }),
    bark: mat(0x6b4f33),
    leaves: [mat(0x3f7d3a), mat(0x5a8f3f), mat(0x2f6b3a)],
    bank: mat(0x7a6544, { roughness: 1 }),
    water: mat(0x23332b, { roughness: 0.08, metalness: 0.2 }),
    rice: mat(0x7fa33a),
  };
}

// 農家：白壁（しっくい）か板張り、瓦屋根、道側に窓・戸・縁側
function farmhouse(world, M, { x0, z0, front, wall }) {
  const w = 12, d = 8, h = 3.2;
  const cx = x0 + w / 2, cz = z0 + d / 2;
  const s = front === '+z' ? 1 : -1;
  const zF = s > 0 ? z0 + d : z0;
  // 正面に張り出す直方体（窓・戸・縁側）
  const face = (xa, xb, ya, yb, depth) => {
    const za = s > 0 ? zF : zF - depth;
    const zb = s > 0 ? zF + depth : zF;
    return box(xa, xb, ya, yb, za, zb);
  };
  add(world, box(x0, x0 + w, 0, h, z0, z0 + d), wall === 'plaster' ? M.plaster : M.wood);
  collide(world, x0, x0 + w, z0, z0 + d);
  const roof = add(world, gableGeo(w, d, 2.2, 0.8, h, 0.4), M.tile);
  roof.position.set(cx, 0, cz);
  add(world, merged([face(cx - 4.4, cx - 2.2, 1.0, 2.2, 0.12), face(cx + 2.2, cx + 4.4, 1.0, 2.2, 0.12)]), M.glass);
  add(world, face(cx - 0.6, cx + 0.6, 0, 2.2, 0.12), M.dark);      // 玄関の戸
  add(world, face(x0 + 0.5, x0 + w - 0.5, 0, 0.3, 1.2), M.wood);   // 縁側
  // 細部（頂点色）：石の基礎、軒の板、棟の瓦、玄関前の踏み石
  const T = new VC();
  T.box(x0 - 0.06, x0 + w + 0.06, 0, 0.35, z0 - 0.06, z0 + d + 0.06, 0x8f8a80);
  T.box(x0 - 0.8, x0 + w + 0.8, h - 0.28, h - 0.02, z0 - 0.8, z0 - 0.66, 0x4a3a2c);      // 軒の板（手前）
  T.box(x0 - 0.8, x0 + w + 0.8, h - 0.28, h - 0.02, z0 + d + 0.66, z0 + d + 0.8, 0x4a3a2c); // 軒の板（奥）
  T.box(x0 - 0.8, x0 + w + 0.8, h + 2.2 - 0.04, h + 2.2 + 0.16, cz - 0.22, cz + 0.22, 0x3d3f42); // 棟瓦
  const za = s > 0 ? zF + 1.2 : zF - 2.0, zb = s > 0 ? zF + 2.0 : zF - 1.2;
  T.box(cx - 0.9, cx + 0.9, 0, 0.16, za, zb, 0x9c968a);
  add(world, T.geo(), M.vc);
}

// 小屋：板張りの箱とトタン屋根
function shed(world, M, { x0, z0, w, d }) {
  const h = 2.4;
  add(world, box(x0, x0 + w, 0, h, z0, z0 + d), M.shedWall);
  collide(world, x0, x0 + w, z0, z0 + d);
  const roof = add(world, gableGeo(w, d, 1.1, 0.4, h, 1.2), M.corr);
  roof.position.set(x0 + w / 2, 0, z0 + d / 2);
}

// 貯水タンク（脚付きの円筒と屋根）
function watertank(world, M, cx, cz) {
  const leg = (x, z) => box(x - 0.06, x + 0.06, 0, 2.2, z - 0.06, z + 0.06);
  add(world, merged([leg(cx - 0.5, cz - 0.5), leg(cx + 0.5, cz - 0.5), leg(cx - 0.5, cz + 0.5), leg(cx + 0.5, cz + 0.5)]), M.metal);
  const body = new THREE.CylinderGeometry(0.9, 0.9, 1.8, 20);
  body.translate(cx, 3.1, cz);
  add(world, body, M.tank);
  const cap = new THREE.ConeGeometry(0.95, 0.5, 20);
  cap.translate(cx, 4.25, cz);
  add(world, cap, M.tank);
  collide(world, cx - 0.7, cx + 0.7, cz - 0.7, cz + 0.7);
}

// 木：幹と葉の塊（頂点をゆがめる。同じ位置の頂点は同じゆがみにして割れないようにする）
// trees: { x, z, s（大きさ）, c（葉の色の番号） }
function addTrees(world, M, trees) {
  const trunks = [];
  const leaves = M.leaves.map(() => []);
  const jitterCache = new Map();
  const jitter = (x, y, z) => {
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    if (!jitterCache.has(key)) jitterCache.set(key, 0.78 + 0.4 * hashRand(jitterCache.size + 1));
    return jitterCache.get(key);
  };
  for (const t of trees) {
    const th = 1.8 * t.s, r = 1.5 * t.s, k = 0.14 * t.s;
    trunks.push(box(t.x - k, t.x + k, 0, th, t.z - k, t.z + k));
    const g = new THREE.IcosahedronGeometry(r, 1).toNonIndexed();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const f = jitter(x, y, z);
      p.setXYZ(i, x * f, y * f, z * f);
    }
    g.computeVertexNormals();
    g.translate(t.x, th + r * 0.7, t.z);
    leaves[t.c % leaves.length].push(g);
  }
  add(world, merged(trunks), M.bark);
  leaves.forEach((list, i) => { if (list.length) add(world, merged(list), M.leaves[i]); });
}

// 防風林の列（等間隔、大小を混ぜる）
function windbreak(list, { x0, z0, x1, z1, step, base }) {
  const out = [];
  let i = 0;
  if (z0 === z1) {
    for (let x = x0; x <= x1; x += step, i++) out.push({ x, z: z0 + (i % 2 ? 0.3 : -0.3), s: 0.9 + 0.5 * hashRand(base + i), c: i % 3 });
  } else {
    for (let z = z0; z <= z1; z += step, i++) out.push({ x: x0, z, s: 0.9 + 0.5 * hashRand(base + i), c: i % 3 });
  }
  list.push(...out);
}

// 水田：暗い水面、低い畦、稲の列（水面の内側は歩けない）
function paddy(world, M) {
  const P = PADDY, W = PADDY_WATER;
  add(world, merged([
    box(P.x0, P.x1, 0, 0.3, P.z0, W.z0),
    box(P.x0, P.x1, 0, 0.3, W.z1, P.z1),
    box(P.x0, W.x0, 0, 0.3, W.z0, W.z1),
    box(W.x1, P.x1, 0, 0.3, W.z0, W.z1),
  ]), M.bank);
  add(world, flat(W.x1 - W.x0, W.z1 - W.z0, (W.x0 + W.x1) / 2, 0.2, (W.z0 + W.z1) / 2), M.water);
  const rows = [];
  for (let i = 0; i < 11; i++) {
    const x = W.x0 + 3 + i * 5.4;
    rows.push(box(x, x + 0.4, 0.2, 0.7, W.z0 + 1, W.z1 - 1));
  }
  add(world, merged(rows), M.rice);
  collide(world, W.x0, W.x1, W.z0, W.z1);
}

// 畑：耕した土、うね、野菜の列（歩ける。畑の東側は防風林）
// 区画は 4列×3行。区画の中は畝（うね）の筋を縦に並べ、区画ごとに裸の土・キャベツ・若い麦の列を変える。
// 畝と溝の色は頂点色で付ける（テクスチャは使わない）。
function field(world, M) {
  const F = FIELD, V = new VC();
  const PATH = 0.6, COLS = 4, ROWS = 3;   // 畦道の幅、区画の列数と行数
  const pw = (F.x1 - F.x0 - PATH * (COLS - 1)) / COLS;
  const ph = (F.z1 - F.z0 - PATH * (ROWS - 1)) / ROWS;
  V.flat(F.x0, F.x1, F.z0, F.z1, 0.01, 0x6e6a45);          // 畦道（乾いた草の色）
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x0 = F.x0 + c * (pw + PATH), z0 = F.z0 + r * (ph + PATH);
    const kind = Math.floor(hashRand(400 + r * COLS + c) * 3);   // 0 裸の土、1 キャベツ、2 若い麦
    V.flat(x0, x0 + pw, z0, z0 + ph, 0.02, 0x5b4430);             // 溝（暗い土）
    const n = Math.round(ph / 0.8), step = ph / n;
    for (let i = 0; i < n; i++) {
      const zc = z0 + (i + 0.5) * step;
      V.box(x0, x0 + pw, 0.02, 0.1, zc - step * 0.36, zc + step * 0.36, 0x8d6d4c); // 畝（明るい土）
      if (kind === 1) {
        for (let x = x0 + 0.6; x < x0 + pw - 0.4; x += 0.9) {
          V.box(x - 0.24, x + 0.24, 0.1, 0.4, zc - 0.24, zc + 0.24, i % 2 ? 0x4e7f34 : 0x5f8f3e);
        }
      } else if (kind === 2) {
        V.box(x0 + 0.1, x0 + pw - 0.1, 0.1, 0.2, zc - 0.12, zc + 0.12, 0x7aa64a);
      }
    }
  }
  add(world, V.geo(), M.vc);
}

// 地面：緑の濃淡を頂点色で付けた平面（草むらの斑）
function groundMesh(world, M) {
  const g = new THREE.PlaneGeometry(GROUND.w, GROUND.d, 110, 64);
  g.rotateX(-Math.PI / 2);
  g.translate(GROUND.cx, 0, GROUND.cz);
  const p = g.attributes.position, cols = new Float32Array(p.count * 3);
  const dark = new THREE.Color(0x7d9c52), light = new THREE.Color(0x8fa85e), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const t = 0.5 + 0.5 * Math.sin(x * 0.07 + z * 0.05) * Math.cos(z * 0.11);
    c.copy(dark).lerp(light, t).multiplyScalar(0.95 + 0.1 * hashRand(i + 7));
    cols.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return add(world, g, M.vc, { shadow: false });
}

// 道ばたの無人販売所（農産物の箱を台に並べ、縞の日よけ）。農産物直売所（districts.js）とは別の場所に置く
const STALL = { x0: 470, x1: 478, z0: 19.8, z1: 22.4 };
function roadsideStall(world, M) {
  const S = STALL, T = new VC();
  const wood = 0x9a6b3f, dark = 0x5a4a3a;
  for (const x of [S.x0, S.x1 - 0.14]) for (const z of [S.z0, S.z1 - 0.14]) T.box(x, x + 0.14, 0, 2.4, z, z + 0.14, wood);
  T.box(S.x0 + 0.2, S.x1 - 0.2, 0.8, 0.9, 20.5, 21.5, 0xb9885a);            // 台の天板
  for (const x of [S.x0 + 0.3, S.x1 - 0.4]) T.box(x, x + 0.1, 0, 0.8, 20.6, 21.4, dark); // 台の脚
  const crates = [0xd9472f, 0x4f8f3a, 0xf28a2e, 0xeedcae];
  crates.forEach((col, i) => {
    const x = S.x0 + 0.4 + i * 1.9;
    T.box(x, x + 1.5, 0.9, 1.2, 20.6, 21.4, 0xb08a5c);                      // 木箱
    T.box(x + 0.08, x + 1.42, 1.2, 1.28, 20.68, 21.32, col);                // 野菜（箱の上）
  });
  for (let i = 0; i < 4; i++) {                                              // 縞の日よけ
    const x = S.x0 - 0.2 + i * 2.1;
    T.box(x, x + 2.1, 2.4, 2.56, S.z0 - 0.2, S.z1 + 0.2, i % 2 ? 0xc8473a : 0xf4f1e8);
  }
  T.box(S.x0 + 0.14, S.x1 - 0.14, 1.9, 2.2, S.z0 + 0.02, S.z0 + 0.08, 0x2e7d32); // 看板（前の柱の間に渡す）
  add(world, T.geo(), M.vc);
}

// 畑の縁の木（西と南の縁。北と東の縁は防風林）。葉の色は頂点色で付け、テクスチャは使わない
const EDGE_TREES = [
  { x: 329.5, z: -46, s: 1.1, color: 0x3f7d3a },
  { x: 329.5, z: -38, s: 1.0, color: 0x5a8f3f },
  { x: 329.5, z: -30, s: 1.2, color: 0x2f6b3a },
  { x: 338, z: -17.5, s: 1.0, color: 0x4f8a3c },
  { x: 352, z: -17.5, s: 1.15, color: 0x3f7d3a },
  { x: 366, z: -17.5, s: 0.95, color: 0x5a8f3f },
  { x: 380, z: -17.5, s: 1.1, color: 0x2f6b3a },
];
// 農家の生け垣（低い緑の箱。道側と裏の敷地の境）。x0..x1, z0..z1
const HEDGES = [
  { x0: 332, x1: 354, z0: -5.0, z1: -4.2, seed: 600 },   // 農家1の裏
  { x0: 428, x1: 446, z0: 19.2, z1: 20.0, seed: 640 },   // 農家2の道側（家の正面と道の間）
  { x0: 522, x1: 538, z0: -5.0, z1: -4.2, seed: 680 },   // 農家3の裏
];

// 頂点色つきの木の葉（塊）。幹は bark の別メッシュ
function vertexTrees(world, M, trees) {
  const trunks = [], crowns = [];
  for (const t of trees) {
    const th = 1.8 * t.s, r = 1.5 * t.s, k = 0.14 * t.s;
    trunks.push(box(t.x - k, t.x + k, 0, th, t.z - k, t.z + k));
    const g = new THREE.IcosahedronGeometry(r, 1).toNonIndexed();
    g.deleteAttribute('uv');
    const p = g.attributes.position, cols = new Float32Array(p.count * 3);
    const base = new THREE.Color(t.color), c = new THREE.Color();
    const cache = new Map();   // 同じ位置の頂点は同じゆがみ・色にして割れないようにする（木ごとに別）
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      if (!cache.has(key)) cache.set(key, hashRand(t.seed * 31 + cache.size + 1));
      const u = cache.get(key);
      const f = 0.78 + 0.4 * u;
      p.setXYZ(i, x * f, y * f, z * f);
      const h = Math.min(1, Math.max(0, (y / r + 1) / 2));     // 下の方が暗い
      c.copy(base).multiplyScalar((0.8 + 0.4 * h) * (0.92 + 0.16 * u));
      cols.set([c.r, c.g, c.b], i * 3);
    }
    g.computeVertexNormals();
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.translate(t.x, th + r * 0.7, t.z);
    crowns.push(g);
    // 幹の当たり判定（歩いてぶつかる位置だけ）
    collide(world, t.x - k - 0.05, t.x + k + 0.05, t.z - k - 0.05, t.z + k + 0.05);
  }
  add(world, merged(trunks), M.bark);
  add(world, merged(crowns), M.vc);
}

// 生け垣：2m ごとに高さと緑を変えた箱を並べる（頂点色の差で刈り込みの凹凸を見せる）
function hedgeRow(world, M, { x0, x1, z0, z1, seed }) {
  const V = new VC();
  const greens = [0x3b6e2e, 0x4d7f3a, 0x30602a];
  let i = 0;
  for (let x = x0; x < x1 - 0.5; x += 2, i++) {
    const xe = Math.min(x + 2, x1);
    const h = 0.75 + 0.3 * hashRand(seed + i);
    const hex = greens[Math.floor(hashRand(seed + 50 + i) * greens.length)];
    V.box(x, xe - 0.05, 0, h, z0, z1, hex);
  }
  add(world, V.geo(), M.vc);
  collide(world, x0, x1, z0, z1);   // 生け垣は歩いて入れない
}

export function buildRural(world) {
  const M = makeMaterials();

  // 地面（草地）と農道（砂利。中央線はない）
  groundMesh(world, M);
  add(world, box(LANE.x0, LANE.x1, 0, 0.03, LANE.z0, LANE.z1), M.lane, { shadow: false });

  field(world, M);
  paddy(world, M);

  for (const h of HOUSES) farmhouse(world, M, h);
  for (const s of SHEDS) shed(world, M, s);
  watertank(world, M, TANK.x, TANK.z);
  roadsideStall(world, M);

  // 防風林：畑の北側の列と、畑の東側の列（幹の位置に細長い当たり判定を置く）
  const trees = [];
  windbreak(trees, { x0: 326, z0: -56, x1: 420, z1: -56, step: 4.2, base: 100 });
  windbreak(trees, { x0: 388, z0: -50, x1: 388, z1: -22, step: 4.2, base: 200 });
  // 家の庭の木
  [[336, 9], [356, 11], [436, 36], [536, -11], [548, 8]].forEach(([x, z], i) => {
    trees.push({ x, z, s: 1.0 + 0.4 * hashRand(300 + i), c: i % 3 });
  });
  addTrees(world, M, trees);
  collide(world, 325, 421, -58, -54);
  collide(world, 387, 389, -51, -21);

  // 畑の西と南の縁の木、農家の生け垣
  vertexTrees(world, M, EDGE_TREES.map((t, i) => ({ ...t, seed: 700 + i })));
  for (const h of HEDGES) hedgeRow(world, M, h);
}
