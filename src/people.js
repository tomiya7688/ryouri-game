// 人（来店客・通行人）の体を作る。寸法は実寸（メートル）、足もとが y=0、前は +z。
// 身長は基準 1.70 m に対して ±3%。肩幅は約 0.42 m、頭の高さは約 0.22 m（楕円体）。
// 体の部品は色ごとに1つのメッシュへまとめ、描画の回数を減らす。
// 服は 6 種類（ジャケットとジーンズ、シャツとスラックス、浴衣、エプロン、制服、作業服）。
// 1人ごとに seed から乱数を作り、服・髪・肌・体格をすべてそこから決める。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BASE_HEIGHT = 1.70;
const SKIN = [0xf1c7a5, 0xe0a97d, 0xc68642, 0x8d5524, 0xffdbb4];
const HAIR = [0x1d1a17, 0x2f2118, 0x6b4a2b, 0x9a9a9a, 0xd8d8d8]; // 黒・茶・灰・白髪
const EYE = 0x2a2420;
const Y = new THREE.Vector3(0, 1, 0);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickR = (R, arr) => arr[Math.floor(R() * arr.length)];

const matCache = new Map();
function materialFor(color) {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
    matCache.set(color, m);
  }
  return m;
}

// 部品を色ごとに集め、最後に色ごとに1メッシュへまとめる
class Body {
  constructor() { this.buckets = new Map(); }

  put(geo, color, pos, quat = null, scale = [1, 1, 1]) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...pos), quat || new THREE.Quaternion(), new THREE.Vector3(...scale));
    geo.applyMatrix4(m);
    let list = this.buckets.get(color);
    if (!list) this.buckets.set(color, list = []);
    list.push(geo);
  }

  ball(p, r, color, scale) { this.put(new THREE.SphereGeometry(r, 14, 10), color, p, null, scale); }

  box(size, p, color) { this.put(new THREE.BoxGeometry(...size), color, p); }

  // A から B へ伸びる円柱（A 側の半径 rA、B 側の半径 rB）
  limb(A, B, rA, rB, color) {
    const d = new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
    const len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize());
    const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
    this.put(new THREE.CylinderGeometry(rB, rA, len, 12, 1), color, mid, q);
  }

  build() {
    const g = new THREE.Group();
    for (const [color, list] of this.buckets) {
      const merged = mergeGeometries(list, false);
      for (const geo of list) geo.dispose();
      const mesh = new THREE.Mesh(merged, materialFor(color));
      mesh.castShadow = true;
      g.add(mesh);
    }
    return g;
  }
}

// 頭の上の半球（髪・帽子）。顔の正面（目の高さ）までは覆わない
function cap(B, r, color) {
  B.put(new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), color, [0, 1.59, 0], null, [0.7, 1, 0.86]);
}

function hair(B, style, color) {
  if (style === 'bald') return;
  if (style === 'buzz') { cap(B, 0.114, color); return; }
  cap(B, 0.12, color);
  if (style === 'bob') B.box([0.17, 0.16, 0.08], [0, 1.54, -0.085], color);
  if (style === 'long') B.box([0.18, 0.42, 0.07], [0, 1.42, -0.09], color);
  if (style === 'bun') B.ball([0, 1.67, -0.07], 0.055, color);
}

function arm(B, s, o) {
  const S = [s * 0.2, 1.39, 0], E = [s * 0.215, 1.11, 0], W = [s * 0.225, 0.84, 0];
  const upper = o.sleeve === 'none' ? o.skin : o.sleeveCol;   // 上腕
  const lower = o.sleeve === 'long' ? o.sleeveCol : o.skin;   // 前腕
  B.ball(S, 0.058, upper);
  B.limb(S, E, 0.05, 0.045, upper);
  B.ball(E, 0.045, lower);          // 肘
  B.limb(E, W, 0.045, 0.035, lower);
  B.ball([W[0], W[1] - 0.05, 0], 0.04, o.skin, [0.9, 1.2, 0.6]); // 手
}

function leg(B, s, o) {
  const H = [s * 0.09, 0.92, 0], K = [s * 0.095, 0.5, 0], A = [s * 0.095, 0.09, 0];
  const col = o.legs === 'skin' ? o.skin : o.bottom;
  B.limb(H, K, 0.075, 0.06, col);
  B.ball(K, 0.06, col);
  B.limb(K, A, 0.06, 0.05, col);
  B.box([0.1, 0.07, 0.24], [s * 0.095, 0.035, 0.03], o.shoe);
}

// 体・頭・腕・脚の共通部分。服の種類ごとの差は o で渡す
function figure(B, o) {
  const sx = o.female ? 1.4 : 1.5;
  if (!o.robe) {
    B.box([0.33, 0.16, 0.2], [0, 0.94, 0], o.bottom);          // 骨盤
    B.put(new THREE.CylinderGeometry(0.14, 0.12, 0.46, 14, 1), o.top, [0, 1.2, 0], null, [sx, 1, 0.75]); // 胴
    for (const s of [-1, 1]) leg(B, s, o);
  }
  B.put(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 12, 1), o.skin, [0, 1.48, 0]);   // 首
  B.ball([0, 1.59, 0], 0.11, o.skin, [0.7, 1, 0.86]);                                  // 頭（高さ約 0.22 m）
  B.ball([-0.035, 1.605, 0.088], 0.011, EYE);
  B.ball([0.035, 1.605, 0.088], 0.011, EYE);
  for (const s of [-1, 1]) arm(B, s, o);
  if (o.cap) {
    cap(B, 0.125, o.cap);
    B.box([0.2, 0.02, 0.1], [0, 1.66, 0.11], o.cap);
  } else {
    hair(B, o.hair, o.hairCol);
  }
  if (o.extra) o.extra(B, o);
}

const OUTFITS = [
  { // ジャケットとジーンズ
    make: R => {
      const top = pickR(R, [0x2f3e4e, 0x5b4a3a, 0x3d4a2e, 0x333333, 0x7a2e2e]);
      return { top, sleeveCol: top, sleeve: 'long', bottom: pickR(R, [0x2b4a73, 0x31527f, 0x3a4e66]), shoe: pickR(R, [0x2a1d14, 0x111111]), legs: 'pants',
        extra: (B) => B.box([0.09, 0.24, 0.02], [0, 1.25, 0.112], 0xf2f2ee) };   // 中のシャツの襟元
    },
  },
  { // シャツとスラックス（ネクタイは半分）
    make: R => {
      const top = pickR(R, [0xf4f4f0, 0xd9eaf7, 0xf6e9d7, 0xcfe3cf, 0xffffff]);
      const tie = R() < 0.5 ? pickR(R, [0x8b1e1e, 0x1f3b63, 0x3b3b3b]) : null;
      return { top, sleeveCol: top, sleeve: R() < 0.5 ? 'long' : 'short', bottom: pickR(R, [0x3a3a40, 0x6b6257, 0x4a4f5c, 0x2f2f2f, 0x8a7d6b]), shoe: pickR(R, [0x2a1d14, 0x111111]), legs: 'pants',
        extra: tie ? (B) => B.box([0.035, 0.2, 0.02], [0, 1.3, 0.112], tie) : null };
    },
  },
  { // 浴衣（裾が足まで、帯、足袋）
    make: R => {
      const robe = pickR(R, [0x2d3a6b, 0x7a2f3b, 0x3e6b4f, 0x6d4f8a, 0x2f5f8a]);
      const obi = pickR(R, [0xe2b84a, 0xd9d2c0, 0x8c2b2b, 0xffffff]);
      return { robe: true, obi, top: robe, sleeveCol: robe, sleeve: 'long', bottom: robe, shoe: 0xf4f1ea, legs: 'none',
        extra: (B, o) => {
          B.put(new THREE.CylinderGeometry(0.165, 0.23, 1.31, 16, 1), robe, [0, 0.775, 0], null, [1.3, 1, 0.8]); // 着物
          B.box([0.36, 0.12, 0.2], [0, 1.0, 0.0], obi);
          B.box([0.12, 0.1, 0.08], [0, 0.98, -0.13], obi);
        } };
    },
  },
  { // 店員の前掛け（エプロン）と濃い色のズボン
    make: R => {
      const top = pickR(R, [0xf5f5f5, 0xa8d5e2, 0x6fa3c7]);
      const apron = pickR(R, [0xf2efe6, 0x3b3b3b, 0x9c3b2e, 0x2e6b3a]);
      return { top, sleeveCol: top, sleeve: R() < 0.5 ? 'long' : 'short', bottom: pickR(R, [0x2b2b2b, 0x3a3530, 0x4c4032]), shoe: 0x111111, legs: 'pants',
        extra: (B) => B.box([0.3, 0.5, 0.02], [0, 1.0, 0.112], apron) };
    },
  },
  { // 学校の制服（紺のブレザー、白い襟、女子はスカート）
    make: (R, female) => {
      const navy = pickR(R, [0x1f2f4f, 0x2b3a55]);
      const tie = R() < 0.5 ? 0xa23b3b : 0x1f2f4f;
      return { top: navy, sleeveCol: navy, sleeve: 'long', bottom: 0x2a2f4a, shoe: 0x111111, legs: female ? 'skin' : 'pants',
        extra: (B, o) => {
          B.box([0.12, 0.04, 0.02], [0, 1.41, 0.105], 0xf4f4f4);     // 白い襟
          B.box([0.035, 0.18, 0.02], [0, 1.3, 0.112], tie);            // 胸のリボン・ネクタイ
          if (o.female) B.put(new THREE.CylinderGeometry(0.19, 0.22, 0.42, 16, 1), 0x2a2f4a, [0, 0.76, 0], null, [1, 1, 0.75]); // 膝丈のスカート
        } };
    },
  },
  { // 作業服（つなぎ、胸当て、帽子は時々）
    make: R => {
      const inner = pickR(R, [0xe8e3d4, 0xc85a3a, 0x5b8f6a]);
      const over = pickR(R, [0x4d6b86, 0x6b6e3a, 0x505a63, 0x7a5a2d]);
      const capCol = R() < 0.4 ? pickR(R, [0x2a2a2a, 0x3b5b7a, 0xa8a27a]) : null;
      return { top: inner, sleeveCol: inner, sleeve: R() < 0.5 ? 'long' : 'short', bottom: over, shoe: 0x2a1d14, legs: 'pants', cap: capCol,
        extra: (B) => {
          B.box([0.26, 0.24, 0.03], [0, 1.24, 0.11], over);             // 胸当て
          B.box([0.04, 0.2, 0.03], [-0.09, 1.33, 0.095], over);         // 肩ひも
          B.box([0.04, 0.2, 0.03], [0.09, 1.33, 0.095], over);
        } };
    },
  },
];

// 1人の見た目を作る（seed は Math.random から取る）
export function createPerson() {
  const R = mulberry32(Math.floor(Math.random() * 4294967296));
  const female = R() < 0.5;
  const outfit = OUTFITS[Math.floor(R() * OUTFITS.length)].make(R, female);
  const hairStyle = female ? pickR(R, ['bob', 'long', 'bun', 'cap']) : pickR(R, ['cap', 'buzz', 'bald', 'cap']);
  const o = {
    female,
    skin: pickR(R, SKIN),
    hair: hairStyle,
    hairCol: pickR(R, HAIR),
    cap: null,
    robe: false,
    ...outfit,
  };
  const B = new Body();
  figure(B, o);
  const g = B.build();
  const height = BASE_HEIGHT * (0.97 + R() * 0.06); // 1.65〜1.75 m
  g.scale.setScalar(height / BASE_HEIGHT);
  g.userData.height = height;
  return g;
}
