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
    ground: mat(0x7d9c52, { roughness: 1 }),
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
    soil: mat(0x6e5235, { roughness: 1 }),
    ridge: mat(0x8a6a48, { roughness: 1 }),
    crop: mat(0x4f8f3a),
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
function field(world, M) {
  const F = FIELD;
  add(world, flat(F.x1 - F.x0, F.z1 - F.z0, (F.x0 + F.x1) / 2, 0.02, (F.z0 + F.z1) / 2), M.soil);
  const ridges = [], crops = [];
  for (let i = 0; i < 11; i++) {
    const z = F.z0 + 2 + i * 2.6;
    ridges.push(box(F.x0, F.x1, 0.02, 0.24, z - 0.45, z + 0.45));
    for (let j = 0; j < 20; j++) {
      const x = F.x0 + 2 + j * 2.5;
      crops.push(box(x - 0.35, x + 0.35, 0.24, 0.6, z - 0.35, z + 0.35));
    }
  }
  add(world, merged(ridges), M.ridge);
  add(world, merged(crops), M.crop);
}

export function buildRural(world) {
  const M = makeMaterials();

  // 地面（草地）と農道（砂利。中央線はない）
  add(world, flat(GROUND.w, GROUND.d, GROUND.cx, 0, GROUND.cz), M.ground, { shadow: false });
  add(world, box(LANE.x0, LANE.x1, 0, 0.03, LANE.z0, LANE.z1), M.lane, { shadow: false });

  field(world, M);
  paddy(world, M);

  for (const h of HOUSES) farmhouse(world, M, h);
  for (const s of SHEDS) shed(world, M, s);
  watertank(world, M, TANK.x, TANK.z);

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
}
