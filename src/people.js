// 人（来店客・通行人）の体を作る。寸法は実寸（メートル）、足もとが y=0、前は +z。
// 身長は基準 1.70 m に対して ±3%。肩幅は約 0.42 m、頭の高さは約 0.22 m（楕円体）。
// 胴は回転体（LatheGeometry）で、腰のくびれ・胸・肩の傾きを出す。
// 服は上半身と下半身で色を分け、襟・袖・裾・ベルトの段差で服の形を読めるようにする。
// 体の部品は色ごとに1つのメッシュへまとめ、描画の回数を減らす。
// 服は 6 種類（ジャケットとジーンズ、シャツとスラックス、浴衣、エプロン、制服、作業服）。
// 年代（若い・中年・高齢）で身長と前傾（高齢は背中が丸い）、髪型（おさげ・巻き毛・薄毛など）、
// 顔（口の上くちびる、眉、高齢はしわとめがね）、持ち物（手さげ・肩掛け・リュック）、帽子（高齢の女性は日よけ）を変える。
// 1人ごとに seed から乱数を作り、服・髪・肌・体格・持ち物をすべてそこから決める。
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BASE_HEIGHT = 1.70;
const SKIN = [0xf1c7a5, 0xe0a97d, 0xc68642, 0x8d5524, 0xffdbb4];
const HAIR = [0x1d1a17, 0x2f2118, 0x6b4a2b, 0x9a9a9a, 0xd8d8d8]; // 黒・茶・灰・白髪
const GREY = [0x9a9a9a, 0xd8d8d8];
const EYE = 0x2a2420;
const Y = new THREE.Vector3(0, 1, 0);
const LEAN = 0.21;     // 上半身の前傾（高さに比例して前へずらす割合。約 12 度。頭の高さで腰から約 0.15 m 前へ）
const LEAN_Y = 0.97;   // 前傾の支点の高さ（腰）
const HEAD_NOD = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.05); // 頭を少し前へ傾ける（歩く姿の視線の下げ。約 3 度）
const HEAD_PIVOT_Y = 1.48;  // 頭の傾きの支点（首の上）
// 年代ごとの値。身長の倍率、前傾（高齢は背中が丸く頭が前へ出る）、髪型の候補
const AGE_H = { young: 1, middle: 0.99, elder: 0.95 };
const AGE_LEAN = { young: LEAN, middle: 0.19, elder: 0.27 };
const HAIR_STYLES = {
  f: { young: ['bob', 'long', 'bun', 'short', 'ponytail', 'curly'], middle: ['bob', 'bun', 'ponytail', 'long', 'short'], elder: ['bun', 'short', 'bob', 'thin'] },
  m: { young: ['short', 'buzz', 'short', 'curly', 'bald'], middle: ['short', 'buzz', 'thin', 'bald'], elder: ['thin', 'bald', 'short', 'buzz'] },
};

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
const shade = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex();
// 下あご・首・手の肌色。顔の上側より赤みを強め、少し濃くして、肌を一色に見せない
const warmSkin = c => { const k = new THREE.Color(c); k.r *= 0.97; k.g *= 0.88; k.b *= 0.84; return k.getHex(); };
const rot = (z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, z));

const matCache = new Map();
function materialFor(color) {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
    matCache.set(color, m);
  }
  return m;
}

// 上半身の前傾。LEAN_Y より上の頂点を前（+z）へずらす（せん断）。法線も同じ変形に合わせる。
// 腰より下（脚・骨盤の下半分）はずれないので、脚と胴はつながったまま。
function leanGeo(geo, lean) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y <= LEAN_Y) continue;
    p.setZ(i, p.getZ(i) + lean * (y - LEAN_Y));
    if (n) n.setY(i, n.getY(i) - lean * n.getZ(i));
  }
}
// 頭の部品を、首の上を支点に少し前へ傾ける（前傾のあとの座標で回す）
function headTilt(geo, lean) {
  const pz = lean * (HEAD_PIVOT_Y - LEAN_Y);
  geo.translate(0, -HEAD_PIVOT_Y, -pz);
  geo.applyQuaternion(HEAD_NOD);
  geo.translate(0, HEAD_PIVOT_Y, pz);
}

// 回転体の頂点を shape で書き換え、法線を作り直す（継ぎ目の重複頂点をまとめて、継ぎ目に線を出さない）
function reshape(geo, shape) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = shape(p.getX(i), p.getY(i), p.getZ(i));
    p.setXYZ(i, v[0], v[1], v[2]);
  }
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const m = mergeVertices(geo);
  m.computeVertexNormals();
  m.setAttribute('uv', new THREE.Float32BufferAttribute(m.attributes.position.count * 2, 2));
  return m;
}

// 高さ y の山（中心 c、幅 w）。0〜1
const bump = (y, c, w) => Math.exp(-(((y - c) / w) ** 2));

// 上半身の形。前（z>0）は胸で張り、腰でくびれる（fk は前面の厚みの増減の割合）。
// 肩は外へ行くほど少し下がる（なで肩の傾き）。頂点の数は変えない。
function torsoShape(fk) {
  return (x, y, z) => {
    const rad = Math.hypot(x, z);
    const ramp = Math.min(1, Math.max(0, (y - 1.25) / 0.12));
    const drop = rad > 0.02 ? 0.025 * (x / rad) ** 2 * ramp : 0;
    return [x, y - drop, z > 0 ? z * (1 + fk(y)) : z];
  };
}

// 部品を色ごとに集め、最後に色ごとに1メッシュへまとめる
class Body {
  constructor(lean = LEAN) { this.buckets = new Map(); this.lean = lean; this.headOn = false; }

  put(geo, color, pos, quat = null, scale = [1, 1, 1]) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...pos), quat || new THREE.Quaternion(), new THREE.Vector3(...(scale || [1, 1, 1])));
    geo.applyMatrix4(m);
    leanGeo(geo, this.lean);
    if (this.headOn) headTilt(geo, this.lean);
    let list = this.buckets.get(color);
    if (!list) this.buckets.set(color, list = []);
    list.push(geo);
  }

  // fn の中で作る部品を、頭の傾きに含める（頭・髪・帽子）
  inHead(fn) { const prev = this.headOn; this.headOn = true; fn(); this.headOn = prev; }

  ball(p, r, color, scale, seg = [10, 7]) { this.put(new THREE.SphereGeometry(r, seg[0], seg[1]), color, p, null, scale); }

  box(size, p, color, quat = null) { this.put(new THREE.BoxGeometry(...size), color, p, quat); }

  // 高さ 1 の円柱を (rx, h, rz) に伸ばした輪（袖口・裾の帯）。中心は y
  ring(rx, rz, y, h, color) { this.put(new THREE.CylinderGeometry(1, 1, 1, 20, 1, true), color, [0, y, 0], null, [rx, h, rz]); }

  // 指先の丸いカプセル（半径 r、直線部分 len）。中心は pos
  capsule(pos, r, len, color, quat = null) { this.put(new THREE.CapsuleGeometry(r, len, 3, 6), color, pos, quat); }

  // A から B へ伸びる、両端が丸く細くなる棒（A 側の半径 rA、B 側 rB）。関節の丸みを兼ねる
  taper(A, B, rA, rB, color) {
    const d = new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
    const len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize());
    const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
    const h = len / 2, pts = [];
    for (let i = 0; i <= 3; i++) { const a = -Math.PI / 2 + (Math.PI / 2) * i / 3; pts.push(new THREE.Vector2(rA * Math.cos(a), -h + rA * Math.sin(a))); }
    for (let i = 0; i <= 3; i++) { const a = (Math.PI / 2) * i / 3; pts.push(new THREE.Vector2(rB * Math.cos(a), h + rB * Math.sin(a))); }
    this.put(new THREE.LatheGeometry(pts, 12), color, mid, q);
  }

  // 回転体。pts は [半径, 高さ] を下から上へ並べる（足もとが y=0 の座標）
  // shape（任意）は頂点の位置を書き換える関数。胸・肩の形を作るために使う
  lathe(pts, color, scale, seg = 20, shape = null) {
    let geo = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
    if (shape) geo = reshape(geo, shape);
    this.put(geo, color, [0, 0, 0], null, scale);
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

// 帽子の丸い頭（頭頂の半球。ひさしの土台）
function hatDome(B, r, color) {
  B.put(new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), color, [0, 1.59, 0], null, [0.7, 1, 0.86]);
}

// 頭の断面。[半径, 高さ] を下（あご先）から上（頭頂）へ並べる。HEAD_S で横と奥行きを縮めて楕円の頭にする。
// 下あごは幅を保って前へ張り、頬の下でくびれ、額と頭頂へ丸く細まる。
const HEAD_S = [0.74, 1, 0.9];
const HEAD_P = [[0, 1.486], [0.042, 1.49], [0.068, 1.504], [0.086, 1.524], [0.096, 1.546], [0.1, 1.567],
  [0.106, 1.592], [0.109, 1.618], [0.106, 1.645], [0.101, 1.67], [0.094, 1.69], [0.072, 1.704], [0.04, 1.712], [0, 1.7135]];
const HEAD_TOP = 1.7135;
// 高さ y での断面の半径（回転体の断面 pts を線形に補間）
function profileR(pts, y) {
  for (let i = 1; i < pts.length; i++) {
    const [r1, y1] = pts[i];
    if (y <= y1) { const [r0, y0] = pts[i - 1]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); }
  }
  return 0;
}
// 高さ y での断面の半径（HEAD_P を線形に補間）
function headR(y) {
  for (let i = 1; i < HEAD_P.length; i++) {
    const [r1, y1] = HEAD_P[i];
    if (y <= y1) { const [r0, y0] = HEAD_P[i - 1]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); }
  }
  return 0;
}
// 頭の表面の前側の z（x の位置。楕円の断面に沿う）。目・鼻・口をこの面の上に置くために使う
function faceZ(x, y) {
  const r = headR(y), q = x / (HEAD_S[0] * r);
  return HEAD_S[2] * r * Math.sqrt(Math.max(0, 1 - q * q));
}

// 髪は頭の断面（HEAD_P）に一定の厚みで沿わせた回転体の殻にする。別の丸い椀（ドーム）にしない。
const HAIR_T = 0.006;                // 髪の厚み（頭の表面からの距離。頭と髪の間に隙間を作らない）
const HAIRLINE = 1.665;               // 前の生え際（額の上）。横の生え際は下の band で作る
// 髪の束（筋）の凹凸。殻を外へ少しだけ押し出し、光の当たり方で筋の陰影を出す（色は増やさない）
const HAIR_RIB = 0.0042;
function hairRibs(geo) {
  return reshape(geo, (x, y, z) => {
    const r = Math.hypot(x, z);
    if (r < 1e-6) return [x, y, z];
    const phi = Math.atan2(x, z);
    const rib = Math.max(0, Math.cos(7 * phi)) ** 2;     // 筋の山（前から後ろへ回る）
    const back = 0.5 + 0.5 * Math.cos(phi);             // 後ろほど強い（0 が前、1 が後ろ）
    const top = y > 1.6 ? 1 : 0.45;                     // 頭頂と上側ほど強い
    const d = HAIR_RIB * rib * (0.4 + 0.6 * back) * top;
    const k = (r + d) / r;
    return [x * k, y, z * k];
  });
}
// 殻の一部。y0〜y1 の高さで、phi0 から phiLen の角度だけ覆う（phi=0 が前、π が後ろ）
function shell(B, color, t, y0, y1, phi0, phiLen, seg = 14) {
  const ys = [y0];
  for (const [, y] of HEAD_P) if (y > y0 && y < y1) ys.push(y);
  ys.push(y1);
  const pts = ys.map(y => new THREE.Vector2(headR(y) + t, y));
  if (y1 >= HEAD_TOP) pts.push(new THREE.Vector2(0, HEAD_TOP + t)); // 頭頂は閉じる
  B.put(hairRibs(new THREE.LatheGeometry(pts, seg, phi0, phiLen)), color, [0, 0, 0], null, HEAD_S);
}

// 巻き毛。頭の周りに小さな球を並べて、もじゃもじゃの輪郭を出す（前の生え際は空ける）
function curlyHair(B, color) {
  for (const y of [1.6, 1.65, 1.7]) {
    const n = y > 1.68 ? 5 : 9;
    for (let i = 0; i < n; i++) {
      const phi = (i + (y > 1.68 ? 0.5 : 0.2)) / n * Math.PI * 2;
      if (Math.cos(phi) > 0.55 && y < 1.68) continue;      // 前の生え際は空ける
      const r = headR(y);
      const x = Math.sin(phi) * (r * HEAD_S[0] + 0.012), z = Math.cos(phi) * (r * HEAD_S[2] + 0.012);
      B.ball([x, y, z], 0.024, color, null, [6, 4]);
    }
  }
  B.ball([0, 1.7, -0.01], 0.04, color, null, [8, 5]);     // 頭頂の束
}

// 髪の形。bald は無し、buzz は短い刈り（耳の上まで、薄い）、short は前髪つき（耳の上まで）、
// bob はあご下まで、long は肩まで（後ろに垂れる髪の塊）、bun は後ろで結う。
// 頭頂は全周を覆い、前の生え際は額の上（HAIRLINE）、横と後ろは耳の上から後頭部へ回り込む。
function hair(B, style, color) {
  if (style === 'bald') return;
  if (style === 'curly') return curlyHair(B, color);
  const GAP = 0.8;                                    // 前の生え際の隙間（前から片側の角度）
  const thin = style === 'buzz' || style === 'thin';  // 短い刈り・薄毛は薄い殻
  const t = thin ? 0.003 : HAIR_T;
  const crownLow = style === 'buzz' ? 1.645 : style === 'thin' ? 1.67 : HAIRLINE;
  shell(B, color, t, crownLow, HEAD_TOP, 0, Math.PI * 2);                  // 頭頂（全周）
  const low = { buzz: 1.60, short: 1.60, thin: 1.58, ponytail: 1.56, bun: 1.56, bob: 1.52, long: 1.52 }[style];
  shell(B, color, t, low, crownLow, GAP, Math.PI * 2 - 2 * GAP);          // 側頭部と後ろ
  if (thin) return;
  if (style === 'short' || style === 'bob' || style === 'ponytail') {
    shell(B, color, t + 0.002, 1.645, 1.672, -0.6, 1.2, 8);                // 前髪（額に少しかかる）
  }
  if (style === 'ponytail') {
    // おさげ（後ろで結んで下へ垂らす細い束）
    B.taper([0, 1.62, -0.085], [0, 1.43, -0.16], 0.034, 0.02, color);
  }
  if (style === 'long') {
    // 背中へ垂れる髪（後ろ半分の塊。頭の後ろに沿って肩の上まで）
    const pts = [[0.095, 1.42], [0.1, 1.48], [headR(1.52) + 0.008, 1.52], [headR(1.6) + 0.008, 1.6], [headR(1.66) + 0.008, 1.66]];
    B.put(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 14, Math.PI - 1.25, 2.5),
      color, [0, 0, 0], null, [HEAD_S[0], 1, HEAD_S[2] * 1.02]);
  } else if (style === 'bun') {
    B.ball([0, 1.7, -0.075], 0.046, color);                                // まとめ髪（後ろの丸い束）
  }
}

// 手。手のひら（扁平）、指は4本をまとめて並べたカプセル、親指は斜めに出す。s は左右（±1）、W は手首。
// 手は手首（W）を支点に、前腕の向きの半分ほど前へ倒す（力を抜いた手）
const HAND_TILT = 0.16;
function hand(B, s, W, skin, tilt = HAND_TILT) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -tilt);
  const at = p => new THREE.Vector3(...p).applyQuaternion(q).add(new THREE.Vector3(...W)).toArray();
  // 手のひら。手首（上、幅 0.044）から指の付け根（下、幅 0.078）へ広がる、先細りの形。厚さは 0.036 で一定。
  // 球の頂点を、高さごとの幅で書き換えて作る（だ円体にしない）
  const palm = reshape(new THREE.SphereGeometry(1, 10, 7), (x, y, z) => {
    const w = 0.031 - 0.009 * y;                       // 高さ y（+1 が手首、-1 が指の付け根）での半幅
    return [x * 0.018, y * 0.05, z * w];
  });
  B.put(palm, skin, at([0, -0.05, 0]), q);
  // 指（親指側の人差し指が +z）。4本は別々のカプセルで、付け根の間を 0.0085 m 空け、先は扇形に大きく開く（a は下向きからの開き角、+ で小指側）。
  // 付け根（-0.095）から開き角だけ傾けた中心に置く。中指が一番長い。
  const fingers = [[0.0308, 0.05, -0.16], [0.0103, 0.056, -0.05], [-0.0103, 0.05, 0.05], [-0.0308, 0.04, 0.15]];
  const FR = 0.0062;
  for (const [z, L, a] of fingers) {
    const h = L / 2 + FR;                                   // カプセルの半分の長さ（丸い先を含む）
    const c = [-s * 0.002, -0.095 - h * Math.cos(a), z - h * Math.sin(a)];  // 付け根（-0.095）から開き角だけ傾けた中心
    const fq = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI + a));
    B.put(new THREE.CapsuleGeometry(FR, L, 2, 6), skin, at(c), fq);
  }
  // 親指。手のひらの親指側の付け根（手首寄り）から前へ斜めに出る2節。関節（母指の付け根）で少し曲がり、
  // 1節目は太く、関節で細まり、先は丸い。各節は両端が丸い回転体（周方向 6 分割）。
  const thumbPiece = (P, Qv, rA, rB) => {
    const d = new THREE.Vector3().subVectors(Qv, P), h = d.length() / 2;
    const pts = [];
    for (let i = 0; i <= 2; i++) { const a = -Math.PI / 2 + (Math.PI / 2) * i / 2; pts.push(new THREE.Vector2(rA * Math.cos(a), -h + rA * Math.sin(a))); }
    for (let i = 0; i <= 2; i++) { const a = (Math.PI / 2) * i / 2; pts.push(new THREE.Vector2(rB * Math.cos(a), h + rB * Math.sin(a))); }
    const mid = new THREE.Vector3().addVectors(P, Qv).multiplyScalar(0.5);
    B.put(new THREE.LatheGeometry(pts, 6), skin, at(mid.toArray()),
      q.clone().multiply(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize())));
  };
  const T0 = new THREE.Vector3(-s * 0.012, -0.06, 0.028);                 // 親指の根（手のひらの親指側の縁）
  const d1 = new THREE.Vector3(-s * 0.35, -0.35, 0.87).normalize();       // 1節目：前へ斜めに出す
  const d2 = new THREE.Vector3(-s * 0.1, -0.8, 0.6).normalize();          // 2節目：関節で下へ曲がる
  const T1 = T0.clone().addScaledVector(d1, 0.026);
  const T2 = T1.clone().addScaledVector(d2, 0.022);
  thumbPiece(T0, T1, 0.0118, 0.0095);
  thumbPiece(T1, T2, 0.0095, 0.0072);
}

// 腕の姿勢。肩（S）、肘（E）、手首（W）の位置と、前腕の傾き（fore、ラジアン。+ が前）を返す。
// 前へ振る腕（前へ出した脚と反対側）は上腕を少し前へ、前腕を大きく前へ出して肘を曲げる。
// 後ろへ振る腕は上腕を後ろへ、前腕は少し後ろへ（肘は少し曲がる）。腕の長さは上腕 0.27、前腕 0.25。
function armPose(o, s) {
  const x = v => s * v * o.sw;
  const fw = s === -o.stride ? 1 : -1;                         // +1 前へ振る、-1 後ろへ振る
  const UL = 0.27, FL = 0.25;
  const up = fw > 0 ? 0.26 : -0.25;                            // 上腕の傾き（+ が前）
  const fore = fw > 0 ? 0.87 : -0.63;                          // 前腕の傾き（前へ振る腕は肘を約 35 度曲げる）
  const S = [x(0.19), 1.37, 0];
  const E = [x(0.21), S[1] - UL * Math.cos(up), UL * Math.sin(up)];
  const W = [x(0.215), E[1] - FL * Math.cos(fore), E[2] + FL * Math.sin(fore)];
  return { S, E, W, fore };
}

// 肩幅（o.sw）で腕の付け根と手を横へ動かす
function arm(B, s, o) {
  const { S, E, W, fore } = armPose(o, s);
  const upper = o.sleeve === 'none' ? o.skin : o.sleeveCol;   // 上腕
  const lower = o.sleeve === 'long' ? o.sleeveCol : o.skin;   // 前腕
  B.ball([S[0], S[1] - 0.008, S[2]], 0.055, upper, null, [12, 8]); // 肩の丸み（袖の上の出っ張りを抑える）
  B.taper(S, E, 0.056, 0.042, upper);                      // 上腕（肘へ細まり、両端が丸い）
  B.taper(E, W, 0.042, 0.03, lower);                       // 前腕（手首へ細まる。肘の丸みを兼ねる）
  if (o.sleeve === 'long') B.ring(0.034, 0.034, W[1] + 0.004, 0.024, shade(o.sleeveCol, 0.8)); // 袖口の帯
  hand(B, s, W, o.warm, fore);                             // 手は前腕の向きに合わせる
}

// 腰幅（o.hw）で脚の付け根と足を横へ動かす
function leg(B, s, o) {
  const x = v => s * v * o.hw;
  // 歩き方：前へ出す脚は踵を前へ大きく出し（足首 z=+0.25）、後ろへ引く脚は爪先を支点に後ろへ（足首 z=-0.17）。
  // 後ろの脚は膝をわずかに曲げ、前の脚は少し伸ばす。歩幅（両足の距離）は約 0.42 m
  const fwd = s === o.stride;
  const zK = fwd ? 0.13 : -0.06, zA = fwd ? 0.25 : -0.17;
  const H = [x(0.09), 0.92, 0], K = [x(0.095), 0.5, zK], A = [x(0.095), 0.09, zA];
  const col = o.legs === 'skin' ? o.skin : o.bottom;
  B.taper(H, K, 0.075, 0.058, col);                         // 腿（膝へ細まり、両端が丸い）
  B.ball(K, 0.056, col, null, [12, 8]);                     // 膝
  B.ball([x(0.095), 0.49, 0.04 + zK], 0.026, col, [1, 0.8, 0.6], [8, 6]); // 膝の皿（前へ少し出る段差）
  B.taper(K, A, 0.056, 0.046, col);                         // すね
  B.ball([x(0.095), 0.3, -0.012 + (zK + zA) / 2], 0.062, col, [1, 1.2, 1], [12, 8]); // ふくらはぎ（後ろへ膨らむ）
  if (o.legs === 'pants') B.put(new THREE.CylinderGeometry(0.058, 0.058, 0.03, 16, 1), col, [x(0.095), 0.12, zA]); // ズボンの裾（すねより一段広い）
  B.ball([x(0.095), 0.036, 0.035 + zA], 0.05, o.shoe, [0.95, 0.72, 2.2], [10, 7]); // 靴（丸いつま先と踵）
}

// 胴の回転体。下半身（腰〜股）と上半身（胴〜肩）を別の色にして、腰のあたりで服の段差が出る
const PELVIS_M = [[0, 0.84], [0.12, 0.86], [0.135, 0.92], [0.13, 0.99]];
const UPPER_M = [[0.13, 0.97], [0.125, 1.04], [0.11, 1.10], [0.12, 1.18], [0.135, 1.28], [0.135, 1.36], [0.115, 1.41], [0.07, 1.44], [0, 1.45]];
const PELVIS_F = [[0, 0.84], [0.11, 0.86], [0.15, 0.92], [0.14, 0.99]];
const UPPER_F = [[0.14, 0.97], [0.115, 1.04], [0.095, 1.10], [0.105, 1.18], [0.125, 1.28], [0.13, 1.36], [0.11, 1.41], [0.065, 1.44], [0, 1.45]];

// 服の襟（両側の小さな板。外側へ開く）
function collar(B, col) {
  for (const s of [-1, 1]) B.box([0.07, 0.035, 0.02], [s * 0.035, 1.42, 0.1], col, rot(-s * 0.45));
}

// 上着の裾の帯（胴の下端を一段濃い色で巻く）
function hemBand(B, o, col) {
  B.ring((o.female ? 1.35 : 1.55) * 0.14, (o.female ? 0.78 : 0.8) * 0.14, 0.978, 0.03, col);
}

// 上着の衿（V字の折り返し）
function lapels(B, col, y, z) {
  for (const s of [-1, 1]) B.box([0.045, 0.2, 0.012], [s * 0.062, y, z], col, rot(s * 0.3));
}

// めがね（目の前に細い輪。ブリッジで両目をつなぐ）
function glasses(B) {
  for (const s of [-1, 1]) {
    const ex = s * 0.032, ey = 1.6;
    B.put(new THREE.TorusGeometry(0.0125, 0.0009, 5, 12), 0x2b2b2b, [ex, ey, faceZ(ex, ey) + 0.006]);
  }
  B.box([0.014, 0.0009, 0.0015], [0, 1.6, faceZ(0, 1.6) + 0.006], 0x2b2b2b);
}

// 年をとった顔のほうれい線（小鼻から口の両わきへ下がる、暗い細い板を面の上に置く）
function wrinkles(B, skin) {
  const c = shade(skin, 0.5);
  for (const s of [-1, 1]) B.box([0.006, 0.034, 0.003], [s * 0.042, 1.55, faceZ(s * 0.042, 1.55) + 0.002], c, rot(-s * 0.35));
}

// 持ち物。bag は 'tote'（手さげ）・'shoulder'（肩掛け）・'backpack'（背負い）。
// 手さげは手（肩幅の外、腕の先）にぶら下げる。手の向きは腕と同じ式で決める
function bagItem(B, o) {
  const { bag, bagCol, bagHand: s } = o;
  const handle = shade(bagCol, 0.7);
  if (bag === 'tote') {
    const [x, wy, z] = armPose(o, s).W;                                                   // 手さげは手（手首）からぶら下げる
    B.box([0.13, 0.13, 0.07], [x, wy - 0.175, z], bagCol);                                // 手さげの本体
    B.put(new THREE.TorusGeometry(0.035, 0.005, 4, 10, Math.PI), handle, [x, wy - 0.11, z]);  // 持ち手（上の半円）
  } else if (bag === 'shoulder') {
    // 肩から反対側の腰へ斜めに掛けたベルト、腰の横のかばん
    B.taper([s * 0.12 * o.sw, 1.4, 0.12], [-s * 0.12 * o.hw, 0.98, 0.135], 0.006, 0.006, handle);
    B.box([0.16, 0.14, 0.06], [-s * 0.12 * o.hw, 0.9, 0.14], bagCol);
    B.box([0.165, 0.03, 0.062], [-s * 0.12 * o.hw, 0.97, 0.14], shade(bagCol, 0.8));     // ふた
  } else if (bag === 'backpack') {
    B.box([0.26, 0.34, 0.13], [0, 1.3, -0.175], bagCol);                                  // 背中のリュック
    for (const t of [-1, 1]) B.box([0.035, 0.22, 0.02], [t * 0.09, 1.3, 0.1], handle);   // 肩ひも（前）
  }
}

// 日よけの帽子（つば広・高い帽子の頭）。頭の上に重ねる
function sunHat(B, col) {
  B.put(new THREE.CylinderGeometry(0.2, 0.2, 0.008, 20, 1), col, [0, 1.665, 0]);
  B.put(new THREE.CylinderGeometry(0.11, 0.12, 0.1, 16, 1), col, [0, 1.72, 0]);
}

function figure(B, o) {
  const f = o.female;
  const sx = f ? 1.35 : 1.55, sz = f ? 0.78 : 0.8;
  const prof = f ? UPPER_F : UPPER_M;
  const fk = y => 0.07 * bump(y, 1.27, 0.12) - 0.05 * bump(y, 1.08, 0.07); // 前面の厚みの増減（胸で出て、腰で引く）
  // 前面の厚みの変化（m）。服の前面の飾りは、この分だけ前後に動かして胴の面から浮かせない
  o.dz = y => sz * profileR(prof, y) * fk(y);
  if (!o.robe) {
    B.lathe(f ? PELVIS_F : PELVIS_M, o.bottom, [sx * o.hw, 1, sz]);       // 下半身（ズボン・スカート）。腰幅は hw
    B.lathe(prof, o.top, [sx * o.sw, 1, sz], 20, torsoShape(fk));         // 上半身（服の色）。肩幅は sw。胸・腰・肩の傾き
    for (const s of [-1, 1]) leg(B, s, o);
  }
  // 首と頭。頭は断面（HEAD_P）の回転体で、顔の目・鼻・口は表面（faceZ）の上に置く
  B.put(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 12, 1), o.warm, [0, 1.48, 0]);   // 首（下の肌の色）
  B.inHead(() => head(B, o));                                                             // 頭・顔（首の上で少し前へ傾ける）
  for (const s of [-1, 1]) arm(B, s, o);
  if (o.bag) bagItem(B, o);
  B.inHead(() => {
    if (o.cap) {
      hatDome(B, 0.125, o.cap);
      B.box([0.2, 0.02, 0.11], [0, 1.645, 0.12], o.cap);                              // 帽子のひさし
    } else {
      hair(B, o.hair, o.hairCol);
    }
    if (o.sunHat) sunHat(B, o.sunHat);
  });
  if (o.extra) o.extra(B, o);
}

// 頭と顔の部品（頭の回転体、下あご、頬、目・鼻・口・耳、年配の皺とめがね）
function head(B, o) {
  B.lathe(HEAD_P, o.skin, HEAD_S, 14);                                                    // 頭（頭蓋・頬・あご）
  // 下あご（顎の線より下を下の肌の色で覆う。少し外へ出して段差で顎の線を出す）
  B.lathe([1.488, 1.494, 1.508, 1.526].map(y => [headR(y) + 0.0015, y]), o.warm, HEAD_S, 14);
  for (const s of [-1, 1]) B.ball([s * 0.058, 1.578, 0.022], 0.03, o.skin, [0.85, 1, 0.85], [8, 6]); // 頬骨（横の張り）
  // 眉の骨（目の上の出っ張り。目の上に影を作る）
  B.ball([0, 1.618, faceZ(0, 1.618) - 0.0072], 0.017, o.skin, [2.6, 0.45, 0.6], [10, 6]);
  for (const s of [-1, 1]) {
    // 目。くぼみ（肌より少し暗い楕円）の中に白目・黒目を置き、上まぶたを被せる
    const ex = s * 0.032, ey = 1.6, ez = faceZ(ex, ey);
    B.ball([ex, ey + 0.001, ez - 0.004], 0.0125, o.warm, [1.3, 0.85, 0.45], [8, 5]);   // くぼみ（目の回りの影）
    B.ball([ex, ey, ez - 0.002], 0.0095, 0xf2efe8, [1.15, 0.8, 0.35], [8, 5]);         // 白目（くぼみの中）
    B.ball([ex, ey, ez + 0.0005], 0.0055, EYE, [1, 1, 0.3], [8, 5]);                   // 黒目（虹彩）
    B.ball([ex + s * 0.002, ey + 0.002, ez + 0.0022], 0.0017, 0xffffff, [1, 1, 0.3], [4, 3]); // 目の光
    B.ball([ex, ey + 0.0078, ez], 0.0105, o.skin, [1.45, 0.4, 0.55], [8, 5]);          // 上まぶた（黒目の上の縁だけを覆う）
    // 眉（眉の骨の上に乗せる細い楕円）
    B.ball([ex, 1.632, faceZ(ex, 1.632) - 0.001], 0.0075, o.hairCol, [2.2, 0.55, 0.6], [6, 4]);
  }
  B.ball([0, 1.59, 0.093], 0.0125, o.skin, [0.75, 2.4, 0.9], [6, 5]);                  // 鼻すじ（目の間から下へ）
  B.ball([0, 1.563, 0.098], 0.0105, o.skin, [1, 0.9, 1], [6, 5]);                      // 鼻先
  for (const s of [-1, 1]) B.ball([s * 0.005, 1.556, 0.09], 0.0032, shade(o.skin, 0.6), null, [4, 3]); // 小鼻の影
  B.box([0.032, 0.0045, 0.008], [0, 1.537, faceZ(0, 1.537) + 0.001], 0x6b3a36);        // 口の線（表面の上）
  B.ball([0, 1.547, faceZ(0, 1.547) + 0.003], 0.0065, 0xb06c66, [2.0, 0.5, 0.6], [6, 4]); // 上くちびる（口の線の上）
  B.ball([0, 1.527, faceZ(0, 1.527) + 0.005], 0.006, 0xa35f5a, [1.8, 0.55, 0.6], [6, 4]); // 下くちびるの丸み
  for (const s of [-1, 1]) B.ball([s * 0.08, 1.58, 0], 0.024, o.skin, [0.45, 1, 0.7], [8, 6]); // 耳（楕円体）
  if (o.age === 'elder') wrinkles(B, o.skin);
  if (o.glasses) glasses(B);
}

const OUTFITS = [
  { // ジャケットとジーンズ（上着の衿、中のシャツ、ボタン）
    make: R => {
      const top = pickR(R, [0x2f3e4e, 0x5b4a3a, 0x3d4a2e, 0x333333, 0x7a2e2e]);
      return { top, sleeveCol: top, sleeve: 'long', bottom: pickR(R, [0x2b4a73, 0x31527f, 0x3a4e66]), shoe: pickR(R, [0x2a1d14, 0x111111]), legs: 'pants',
        extra: (B, o) => {
          for (const s of [-1, 1]) B.box([0.03, 0.15, 0.012], [s * 0.02, 1.3, 0.11 + o.dz(1.3)], 0xf2f2ee, rot(-s * 0.2)); // 中のシャツの V 字
          collar(B, 0xf2f2ee);
          lapels(B, shade(top, 0.8), 1.3, 0.113 + o.dz(1.3));             // 上着の衿
          hemBand(B, o, shade(top, 0.7));                                 // 上着の裾の帯
          B.ball([0, 1.14, 0.118 + o.dz(1.14)], 0.01, 0x1a1a1a);          // ボタン
        } };
    },
  },
  { // シャツとスラックス（白い襟、ネクタイは半分、ベルト）。女性は時々スカート
    make: (R, c) => {
      const top = pickR(R, [0xf4f4f0, 0xd9eaf7, 0xf6e9d7, 0xcfe3cf, 0xffffff]);
      const tie = R() < 0.5 ? pickR(R, [0x8b1e1e, 0x1f3b63, 0x3b3b3b]) : null;
      const skirt = c.female && R() < 0.5;
      return { top, sleeveCol: top, sleeve: R() < 0.5 ? 'long' : 'short', bottom: pickR(R, [0x3a3a40, 0x6b6257, 0x4a4f5c, 0x2f2f2f, 0x8a7d6b]), shoe: pickR(R, [0x2a1d14, 0x111111]), legs: skirt ? 'skin' : 'pants',
        extra: (B, o) => {
          collar(B, 0xffffff);
          if (skirt) B.put(new THREE.CylinderGeometry(0.19, 0.22, 0.42, 16, 1), o.bottom, [0, 0.76, 0], null, [1, 1, 0.75]); // スカート
          else B.put(new THREE.CylinderGeometry(0.135, 0.135, 0.028, 20, 1), 0x222222, [0, 0.97, 0], null, [1.6, 1, 0.84]); // ベルト
          if (tie) {
            B.box([0.035, 0.2, 0.02], [0, 1.3, 0.112 + o.dz(1.3)], tie);
            B.box([0.05, 0.04, 0.03], [0, 1.4, 0.113 + o.dz(1.4)], tie);  // 結び目
          }
        } };
    },
  },
  { // 浴衣（裾が足まで、衿の合わせ、帯、後ろのお太鼓）
    make: R => {
      const robe = pickR(R, [0x2d3a6b, 0x7a2f3b, 0x3e6b4f, 0x6d4f8a, 0x2f5f8a]);
      const obi = pickR(R, [0xe2b84a, 0xd9d2c0, 0x8c2b2b, 0xffffff]);
      return { robe: true, obi, top: robe, sleeveCol: robe, sleeve: 'long', bottom: robe, shoe: 0xf4f1ea, legs: 'none',
        extra: (B, o) => {
          // 着物の胴（肩は少し張り、裾は広がる）
          B.lathe([[0, 0.01], [0.19, 0.02], [0.165, 0.4], [0.14, 0.8], [0.125, 0.98], [0.12, 1.04], [0.128, 1.18], [0.14, 1.3], [0.128, 1.4], [0.09, 1.44], [0, 1.45]], robe, [1.15 * o.sw, 1, 0.8]);
          lapels(B, shade(robe, 0.85), 1.2, 0.108);                       // 衿の合わせ
          collar(B, 0xf4f1ea);                                            // 襦袢の衿
          B.put(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 20, 1), o.obi, [0, 1.0, 0], null, [1.25, 1, 0.9]); // 帯
          B.box([0.14, 0.13, 0.07], [0, 0.99, -0.16], o.obi);             // 後ろのお太鼓
        } };
    },
  },
  { // 店員の前掛け（エプロン：胸当て、ひも、裾）と濃い色のズボン
    make: R => {
      const top = pickR(R, [0xf5f5f5, 0xa8d5e2, 0x6fa3c7]);
      const apron = pickR(R, [0xf2efe6, 0x3b3b3b, 0x9c3b2e, 0x2e6b3a]);
      return { top, sleeveCol: top, sleeve: R() < 0.5 ? 'long' : 'short', bottom: pickR(R, [0x2b2b2b, 0x3a3530, 0x4c4032]), shoe: 0x111111, legs: 'pants',
        extra: (B, o) => {
          B.box([0.22, 0.22, 0.018], [0, 1.22, 0.113 + o.dz(1.22)], apron); // 胸当て
          B.box([0.3, 0.46, 0.018], [0, 0.9, 0.112], apron);             // 前掛けの裾
          B.put(new THREE.CylinderGeometry(0.146, 0.146, 0.012, 20, 1), apron, [0, 1.0, 0], null, [1.55, 1, 0.82]); // 腰の紐
          B.box([0.07, 0.05, 0.03], [0, 1.0, -0.15], apron);             // 紐の結び（後ろ）
          for (const s of [-1, 1]) B.box([0.014, 0.13, 0.012], [s * 0.075, 1.385, 0.1], apron, rot(s * 0.35)); // 首の掛け紐
        } };
    },
  },
  { // 学校の制服（紺のブレザー、白い襟、リボン、女子はスカート）
    make: (R, c) => {
      const navy = pickR(R, [0x1f2f4f, 0x2b3a55]);
      const tie = R() < 0.5 ? 0xa23b3b : 0x1f2f4f;
      return { top: navy, sleeveCol: navy, sleeve: 'long', bottom: 0x2a2f4a, shoe: 0x111111, legs: c.female ? 'skin' : 'pants',
        extra: (B, o) => {
          collar(B, 0xf4f4f4);                                            // 白い襟
          hemBand(B, o, shade(navy, 0.7));                                // 上着の裾の帯
          lapels(B, shade(navy, 0.8), 1.3, 0.113 + o.dz(1.3));            // ブレザーの衿
          B.box([0.035, 0.18, 0.02], [0, 1.3, 0.112 + o.dz(1.3)], tie);   // 胸のリボン・ネクタイ
          B.ball([0, 1.15, 0.116 + o.dz(1.15)], 0.009, 0xd8d0b8);         // ボタン
          if (o.female) B.put(new THREE.CylinderGeometry(0.19, 0.22, 0.42, 16, 1), 0x2a2f4a, [0, 0.76, 0], null, [1, 1, 0.75]); // 膝丈のスカート
        } };
    },
  },
  { // 作業服（つなぎ、胸当て、ポケット、帽子は時々）
    make: R => {
      const inner = pickR(R, [0xe8e3d4, 0xc85a3a, 0x5b8f6a]);
      const over = pickR(R, [0x4d6b86, 0x6b6e3a, 0x505a63, 0x7a5a2d]);
      const capCol = R() < 0.4 ? pickR(R, [0x2a2a2a, 0x3b5b7a, 0xa8a27a]) : null;
      return { top: inner, sleeveCol: inner, sleeve: R() < 0.5 ? 'long' : 'short', bottom: over, shoe: 0x2a1d14, legs: 'pants', cap: capCol,
        extra: (B, o) => {
          B.box([0.24, 0.22, 0.03], [0, 1.2, 0.12 + o.dz(1.2)], over);    // 胸当て
          hemBand(B, o, shade(over, 0.75));                               // 作業服の裾の帯
          B.box([0.08, 0.07, 0.012], [0.06, 1.12, 0.137 + o.dz(1.12)], shade(over, 0.8)); // ポケット
          B.box([0.04, 0.2, 0.03], [-0.09, 1.33, 0.1], over);             // 肩ひも
          B.box([0.04, 0.2, 0.03], [0.09, 1.33, 0.1], over);
          for (const s of [-1, 1]) B.put(new THREE.CylinderGeometry(0.066, 0.066, 0.022, 16, 1, true), 0xd9c24a, [s * 0.095 * o.hw, 0.27, 0]); // 膝下の反射テープ（黄色の帯）
        } };
    },
  },
];

// 1人の見た目を作る（seed は Math.random から取る）
export function createPerson() {
  const R = mulberry32(Math.floor(Math.random() * 4294967296));
  const female = R() < 0.5;
  const ar = R();
  const age = ar < 0.4 ? 'young' : ar < 0.75 ? 'middle' : 'elder';   // 若い 40%・中年 35%・高齢 25%
  const outfit = OUTFITS[Math.floor(R() * OUTFITS.length)].make(R, { female, age });
  const hairStyle = pickR(R, HAIR_STYLES[female ? 'f' : 'm'][age]);
  const skin = pickR(R, SKIN);
  let hairCol = pickR(R, HAIR);
  if (age === 'elder' && R() < 0.7) hairCol = pickR(R, GREY);       // 高齢は白髪が多い
  const bag = R() < 0.4 ? pickR(R, ['tote', 'shoulder', 'backpack']) : null;
  const bagCol = pickR(R, [0x8c5a3a, 0x2f3b4f, 0xc2526a, 0xe8e0cf, 0x4f6b4a, 0x3a3a3a]);
  const bagHand = R() < 0.5 ? 1 : -1;
  const hatCol = age === 'elder' && female && R() < 0.35 ? pickR(R, [0xe8d8a8, 0x6b8e5a, 0xf2f2f2]) : null;
  const glasses = age === 'elder' ? R() < 0.55 : R() < 0.1;
  const o = {
    female,
    age,
    skin,
    warm: warmSkin(skin),
    hair: hairStyle,
    hairCol,
    cap: null,
    robe: false,
    bag,
    bagCol,
    bagHand,
    sunHat: hatCol,
    glasses,
    ...outfit,
  };
  // 身長と体格は、服・髪・肌の乱数の後に引く（同じ seed なら服と髪は変わらない）
  const height = BASE_HEIGHT * (female ? 0.95 : 1) * AGE_H[age] * (0.97 + R() * 0.06); // 女性は少し低く、高齢は約 5% 低い
  o.sw = 0.93 + R() * 0.14;                          // 肩幅（±7%）
  o.hw = 0.94 + R() * 0.12;                          // 腰幅（±6%）
  o.stride = o.sw >= 1 ? 1 : -1;                     // 前へ出す脚の側（乱数は使わず、肩幅から決める）
  const B = new Body(AGE_LEAN[age]);
  figure(B, o);
  const g = B.build();
  g.scale.setScalar(height / BASE_HEIGHT);
  g.userData.height = height;
  g.userData.age = age;
  return g;
}
