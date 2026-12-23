// 地区：他のレストラン、コンビニ、スーパー、農産物直売所、海辺の魚市場。
// 設計は docs/game-design.md の 13.1 を参照。店の買い物・客の流れは未実装（見た目だけ）。
import * as THREE from 'three';

const hex = c => `#${c.toString(16).padStart(6, '0')}`;

// 店の正面（看板とガラス戸）
function storeFrontTexture({ w, h, bg, text, sub = null, glass = 0x2a3440 }) {
  const W = 256, H = Math.round(256 * Math.min(4, Math.max(0.25, h / w)));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = hex(bg); g.fillRect(0, 0, W, H);
  // 看板の帯
  g.fillStyle = hex(bg === 0xffffff ? 0x1e5b8c : 0xffffff);
  g.fillRect(10, H * 0.08, W - 20, H * 0.22);
  g.fillStyle = bg === 0xffffff ? '#1e5b8c' : '#ffffff';
  g.font = `bold ${Math.round(H * 0.15)}px "Noto Sans JP", "Hiragino Sans", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, W / 2, H * 0.19);
  // ガラス戸
  g.fillStyle = hex(glass);
  g.fillRect(16, H * 0.4, W - 32, H * 0.55);
  g.fillStyle = 'rgba(220,240,255,0.25)';
  g.fillRect(20, H * 0.44, W - 40, H * 0.2);
  if (sub) {
    g.fillStyle = '#fff'; g.font = `${Math.round(H * 0.05)}px sans-serif`;
    g.fillText(sub, W / 2, H * 0.36);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 店の箱（正面に看板、ひさし、屋根）
function storeBox(world, { x0, z0, w, d, h, front = '+z', wall = 0xf2efe6, bg = 0xb3261e, text, sub, awning = null, roof = 0x6b6f76, flat = false }) {
  const tex = storeFrontTexture({ w, h, bg, text, sub });
  const plain = new THREE.MeshStandardMaterial({ color: wall, roughness: 0.85 });
  const facing = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  const roofMat = new THREE.MeshStandardMaterial({ color: roof, roughness: 0.8 });
  const mats = [plain, plain, roofMat, roofMat, front === '+z' ? facing : plain, front === '-z' ? facing : plain];
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
  m.position.set(x0 + w / 2, h / 2, z0 + d / 2);
  m.castShadow = true; m.receiveShadow = true;
  world.scene.add(m);
  world.colliders.push({ minX: x0, maxX: x0 + w, minZ: z0, maxZ: z0 + d });
  if (awning !== null) {
    const zf = front === '+z' ? z0 + d + 0.6 : z0 - 0.6;
    const a = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.08, 1.2),
      new THREE.MeshStandardMaterial({ color: awning, roughness: 0.9 }));
    a.position.set(x0 + w / 2, 3.1, zf);
    a.castShadow = true;
    world.scene.add(a);
  }
  return m;
}

// 他のレストラン：暖簾とひさしの並び
function buildRestaurants(world) {
  const names = [['焼肉', 0xb3261e], ['寿司', 0x1e5b8c], ['イタリアン', 0x2e7d32], ['中華', 0xc0392b], ['カフェ', 0x8a5a00], ['そば', 0x3b2f6b]];
  let x = 62;
  for (const [text, bg] of names) {
    storeBox(world, { x0: x, z0: -14.5, w: 7, d: 10, h: 4.6, front: '+z', bg, text, sub: '営業中', awning: bg });
    x += 7.2;
  }
}

// 頂点の色の箱（テクスチャは使わない）。上を top、下を bottom の色にする
function vbox(world, w, h, d, x, y, z, top, bottom, { emissive = null, intensity = 0 } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  if (emissive !== null) { mat.emissive = new THREE.Color(emissive); mat.emissiveIntensity = intensity; }
  const m = new THREE.Mesh(vertexShaded(new THREE.BoxGeometry(w, h, d), top, bottom), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  world.scene.add(m);
  return m;
}

// 店の躯体。当たり判定は箱1つ（従来の storeBox と同じ足の跡）
function shopShell(world, { x0, z0, w, d, h, top, bottom }) {
  vbox(world, w, h, d, x0 + w / 2, h / 2, z0 + d / 2, top, bottom);
  world.colliders.push({ minX: x0, maxX: x0 + w, minZ: z0, maxZ: z0 + d });
}

// 買い物かご（手押し車）。床に置く飾り。当たり判定なし
function shoppingCart(world, x, z) {
  vbox(world, 0.56, 0.42, 0.74, x, 0.8, z, 0xc4cbd3, 0x8e96a0);          // かご
  vbox(world, 0.5, 0.05, 0.7, x, 0.58, z, 0x6d747c, 0x5a6168);           // 底の枠
  vbox(world, 0.62, 0.05, 0.05, x, 1.06, z - 0.38, 0x5f666e, 0x4a5058);  // 取っ手
  for (const [dx, dz] of [[-0.22, -0.28], [0.22, -0.28], [-0.22, 0.28], [0.22, 0.28]]) {
    vbox(world, 0.06, 0.08, 0.06, x + dx, 0.04, z + dz, 0x2a2a2a, 0x111111);
  }
}

// コンビニ：小さな箱、赤と白の看板帯、ガラスの正面、正面脇の ATM
function buildConvenience(world) {
  const x0 = -76, z0 = -14.5, w = 9, d = 9, H = 4.2;
  const cx = x0 + w / 2, zf = z0 + d;   // 正面は +z（zf = -5.5）
  shopShell(world, { x0, z0, w, d, h: H, top: 0xf6f6f6, bottom: 0xd2d2d2 });
  // 平らな屋根（少し出す）
  vbox(world, w + 0.3, 0.2, d + 0.3, cx, H + 0.1, z0 + d / 2, 0x7a7f86, 0x5e636a);
  // 赤と白の看板帯（白の縁、赤の地、白い文字の線）
  vbox(world, 8.4, 0.12, 0.2, cx, 4.1, zf + 0.1, 0xffffff, 0xe6e6e6);
  vbox(world, 8.4, 0.9, 0.18, cx, 3.6, zf + 0.09, 0xd32f2f, 0xa51f1f);
  vbox(world, 8.4, 0.12, 0.2, cx, 3.1, zf + 0.1, 0xffffff, 0xe6e6e6);
  vbox(world, 6.2, 0.36, 0.04, cx, 3.6, zf + 0.2, 0xffffff, 0xeeeeee);
  // ガラスの正面（x -75.2..-69.4）と、戸のあたりの明るい面
  const gx = -72.3;
  vbox(world, 5.8, 2.5, 0.08, gx, 1.6, zf + 0.04, 0x3b5469, 0x1c2630);
  vbox(world, 1.4, 2.35, 0.06, -73.2, 1.2, zf + 0.08, 0x9cc3d8, 0x5f8397);   // 出入口の戸
  for (const x of [-75.2, -69.4]) vbox(world, 0.14, 2.5, 0.12, x, 1.6, zf + 0.05, 0xdfe4e8, 0xb8bec6);
  vbox(world, 0.12, 2.5, 0.12, gx + 0.8, 1.6, zf + 0.05, 0xdfe4e8, 0xb8bec6);
  // 東の面（x -67）：ガラスの窓帯と、赤い看板帯（正面と同じ作り。当たり判定は足さない）
  const xe = x0 + w;                     // -67
  const ez = z0 + d / 2;                 // -10（東の面の中央）
  vbox(world, 0.08, 2.5, 6.4, xe + 0.04, 1.6, ez, 0x3b5469, 0x1c2630);            // 窓ガラス
  for (const dz of [-3.2, 0, 3.2]) vbox(world, 0.1, 2.5, 0.12, xe + 0.05, 1.6, ez + dz, 0xdfe4e8, 0xb8bec6);
  vbox(world, 0.12, 2.5, 0.12, xe + 0.05, 1.6, ez - 3.26, 0xdfe4e8, 0xb8bec6);
  vbox(world, 0.12, 2.5, 0.12, xe + 0.05, 1.6, ez + 3.26, 0xdfe4e8, 0xb8bec6);
  vbox(world, 0.18, 0.12, 7.8, xe + 0.01, 4.1, ez, 0xffffff, 0xe6e6e6);           // 看板の白い縁（上）
  vbox(world, 0.18, 0.9, 7.8, xe + 0.01, 3.6, ez, 0xd32f2f, 0xa51f1f);            // 赤い地
  vbox(world, 0.18, 0.12, 7.8, xe + 0.01, 3.1, ez, 0xffffff, 0xe6e6e6);           // 看板の白い縁（下）
  vbox(world, 0.2, 0.36, 6.2, xe + 0.01, 3.6, ez, 0xffffff, 0xeeeeee);            // 白い文字の線
  // ATM（正面の脇、ガラスの右）
  vbox(world, 0.8, 1.7, 0.55, -68.4, 0.85, zf + 0.28, 0x4a5058, 0x2c3138);
  vbox(world, 0.46, 0.26, 0.02, -68.4, 1.35, zf + 0.57, 0x7fd0ff, 0x2a6fb0, { emissive: 0x3a9ee0, intensity: 0.6 });
  vbox(world, 0.3, 0.12, 0.02, -68.4, 0.9, zf + 0.57, 0x333333, 0x1a1a1a);
}

// スーパー：平屋の大きな箱、看板帯、広いガラスの正面、駐車場の縁石、前のかご
function buildSupermarket(world) {
  // 駐車場（アスファルト）
  // 駐車場は建物の裏（南側 z 35〜49）
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(34, 16), new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 1 }));
  lot.rotation.x = -Math.PI / 2; lot.position.set(-77, 0.02, 42);
  lot.receiveShadow = true;
  world.scene.add(lot);
  for (let i = 0; i < 7; i++) {
    world.block(-92 + i * 4.5, -91.7 + i * 4.5, 0.02, 0.04, 36, 44, 0xf2f2ee, { collide: false, shadow: false });
  }
  // 駐車場の縁石（西・東・南の縁）
  const curbTop = 0xe6e2d6, curbBot = 0xa9a596;
  vbox(world, 0.3, 0.14, 16.4, -94.15, 0.07, 42, curbTop, curbBot);
  vbox(world, 0.3, 0.14, 16.4, -59.85, 0.07, 42, curbTop, curbBot);
  vbox(world, 34.6, 0.14, 0.3, -77, 0.07, 50.15, curbTop, curbBot);

  const x0 = -92, z0 = 22.4, W = 30, D = 12, H = 5.2;
  const cx = x0 + W / 2;               // -77（正面の中央）
  // 躯体（足の跡 x -92..-62, z 22.4..34.4 は従来と同じ）と平らな屋根
  shopShell(world, { x0, z0, w: W, d: D, h: H, top: 0xf7f4ed, bottom: 0xcdc7b8 });
  vbox(world, W + 0.4, 0.3, D + 0.4, cx, H + 0.15, z0 + D / 2, 0xa3a9af, 0x8c9399);
  vbox(world, 7, 0.7, 3, cx + 7, H + 0.65, z0 + 7, 0xb9bec4, 0x959ca4);   // 屋上の機械

  // 看板帯（濃い青の地に、白い文字の線）
  vbox(world, 28, 0.8, 0.2, cx, 4.6, z0 - 0.1, 0x2a6fb0, 0x1e4f80);
  vbox(world, 18, 0.36, 0.04, cx, 4.6, z0 - 0.22, 0xffffff, 0xeeeeee);
  // 広いガラスの正面（x -89..-65）と、白い方立て
  vbox(world, 24, 3.4, 0.08, cx, 2.1, z0 - 0.04, 0x3f5a70, 0x1f2c39);
  for (let k = -4; k <= 4; k++) {
    if (k === 0) continue;
    vbox(world, 0.12, 3.4, 0.12, cx + k * 3, 2.1, z0 - 0.1, 0xdfe4e8, 0xb8bec6);
  }
  // 中央の入口（明るい戸）
  vbox(world, 3.2, 2.9, 0.06, cx, 1.85, z0 - 0.08, 0xa8cfe2, 0x6d8fa3);
  vbox(world, 0.1, 2.9, 0.1, cx - 1.6, 1.85, z0 - 0.1, 0xdfe4e8, 0xb8bec6);
  vbox(world, 0.1, 2.9, 0.1, cx + 1.6, 1.85, z0 - 0.1, 0xdfe4e8, 0xb8bec6);

  // 入口の前に並んだ買い物かご
  shoppingCart(world, cx + 4.2, z0 - 1.3);
  shoppingCart(world, cx + 4.9, z0 - 1.3);

  // 屋上の看板柱（従来どおり）
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2, 0.3), new THREE.MeshStandardMaterial({ color: 0x777777 }));
  pole.position.set(-80, 6.2, 28);
  world.scene.add(pole);
}

// 農産物直売所：木造の小屋、野菜の箱、のぼり
// 頂点の色で下を暗く、上を明るくした形（新しい画像は使わない）
function vertexShaded(geo, top, bottom) {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const pos = geo.attributes.position;
  const cTop = new THREE.Color(top), cBot = new THREE.Color(bottom), c = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - min.y) / ((max.y - min.y) || 1);
    c.copy(cBot).lerp(cTop, t);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

// 農産物直売所：木造の小屋（切妻屋根）、前の庇、看板、台の上の野菜の箱
// 足の跡（x 252..264, z 2..10）と当たり判定の箱は変えない。店の前は開けたままにする。
function buildFarmStand(world) {
  const x0 = 252, z0 = 2, W = 12, D = 8, H = 3;
  const cx = x0 + W / 2, cz = z0 + D / 2;
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    world.scene.add(m);
    return m;
  };
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a6b3f, roughness: 0.95 });
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x5e3f22, roughness: 0.95 });
  const seam = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x4e4036, roughness: 0.9 });
  const gableMat = new THREE.MeshStandardMaterial({ color: 0x8a5d36, roughness: 0.95, side: THREE.DoubleSide });
  const vtx = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });

  // 壁（当たり判定と同じ箱）
  add(new THREE.BoxGeometry(W, H, D), wood, cx, H / 2, cz);
  world.colliders.push({ minX: x0, maxX: x0 + W, minZ: z0, maxZ: z0 + D });
  // 板の筋（正面と両側）
  for (let x = x0 + 1; x < x0 + W; x++) add(new THREE.BoxGeometry(0.05, H - 0.4, 0.04), seam, x, H / 2, z0 - 0.02);
  for (let z = z0 + 1; z < z0 + D; z++) for (const x of [x0 - 0.02, x0 + W + 0.02]) add(new THREE.BoxGeometry(0.04, H - 0.4, 0.05), seam, x, H / 2, z);
  // 木の骨組み：四隅の柱と、上の梁
  for (const x of [x0, x0 + W]) for (const z of [z0, z0 + D]) add(new THREE.BoxGeometry(0.3, H, 0.3), woodDark, x, H / 2, z);
  add(new THREE.BoxGeometry(W + 0.3, 0.3, 0.3), woodDark, cx, H - 0.15, z0);
  add(new THREE.BoxGeometry(W + 0.3, 0.3, 0.3), woodDark, cx, H - 0.15, z0 + D);
  add(new THREE.BoxGeometry(0.3, 0.3, D + 0.3), woodDark, x0, H - 0.15, cz);
  add(new THREE.BoxGeometry(0.3, 0.3, D + 0.3), woodDark, x0 + W, H - 0.15, cz);

  // 切妻屋根（棟は x 方向、軒の出し 0.6、棟の高さ 2）
  const halfRun = D / 2 + 0.6, rise = 2;
  const slope = Math.atan2(rise, halfRun), slopeLen = Math.hypot(halfRun, rise);
  for (const s of [1, -1]) {
    add(new THREE.BoxGeometry(W + 0.8, 0.18, slopeLen), roofMat, cx, H + rise / 2 + 0.12, cz + s * halfRun / 2).rotation.x = s * slope;
  }
  // 妻側の三角の壁
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-D / 2, 0); gableShape.lineTo(D / 2, 0); gableShape.lineTo(0, rise); gableShape.closePath();
  const gableGeo = new THREE.ShapeGeometry(gableShape);
  gableGeo.rotateY(Math.PI / 2);
  add(gableGeo, gableMat, x0 - 0.03, H, cz);
  add(gableGeo, gableMat, x0 + W + 0.03, H, cz);

  // 前の庇（壁から手前に出る）と、庇を支える柱
  add(new THREE.BoxGeometry(W + 0.6, 0.12, 2.2), roofMat, cx, 2.92, 0.9);
  for (const x of [x0 + 0.35, x0 + W - 0.35]) add(new THREE.BoxGeometry(0.18, 2.86, 0.18), woodDark, x, 1.43, -0.2);

  // 看板：木の枠と、既存の看板の絵（庇の下、柱の間）
  const signTex = storeFrontTexture({ w: 12, h: 3, bg: 0x2e7d32, text: '農産物直売所', sub: '地元の野菜' });
  add(new THREE.BoxGeometry(5.9, 1.2, 0.08), woodDark, cx, 2.25, -0.22);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 1.0), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 }));
  board.position.set(cx, 2.25, -0.27); board.rotation.y = Math.PI;
  world.scene.add(board);

  // 前の台（棚板、脚、下の板）
  add(new THREE.BoxGeometry(W - 0.6, 0.1, 1.3), wood, cx, 0.9, 1.25);
  add(new THREE.BoxGeometry(W - 0.6, 0.06, 1.3), woodDark, cx, 0.32, 1.25);
  for (const x of [x0 + 0.5, x0 + W - 0.5]) for (const z of [0.7, 1.8]) add(new THREE.BoxGeometry(0.12, 0.85, 0.12), woodDark, x, 0.425, z);

  // 野菜の箱（頂点の色の箱）と、箱の上の野菜（頂点の色の球）
  const crateGeo = vertexShaded(new THREE.BoxGeometry(1.6, 0.4, 0.9), 0xdcb27a, 0x8f5f32);
  const produce = [
    { top: 0xff6b57, bottom: 0xb3261e, r: 0.2, sy: 1, pts: [[-0.4, -0.2], [0.4, -0.2], [-0.4, 0.2], [0.4, 0.2]] },   // トマト
    { top: 0xa6d98a, bottom: 0x3f7d2a, r: 0.24, sy: 1, pts: [[-0.4, 0], [0, 0], [0.4, 0]] },                        // キャベツ
    { top: 0xffb347, bottom: 0xc85a12, r: 0.24, sy: 0.8, pts: [[-0.4, 0.1], [0.4, 0.1], [0, -0.2]] },               // かぼちゃ
    { top: 0x8e5ba8, bottom: 0x3d1b4f, r: 0.17, sy: 1.6, pts: [[-0.4, -0.15], [0, -0.15], [0.4, -0.15], [-0.2, 0.2], [0.2, 0.2]] }, // なす
    { top: 0xffe066, bottom: 0xc9a014, r: 0.18, sy: 1, pts: [[-0.36, 0], [-0.12, 0.1], [0.12, -0.1], [0.36, 0]] },   // とうもろこし
  ];
  for (let i = 0; i < 5; i++) {
    const crateX = x0 + 1.4 + i * 2.1;
    add(crateGeo, vtx, crateX, 1.15, 1.25);
    const p = produce[i];
    const sGeo = vertexShaded(new THREE.SphereGeometry(p.r, 12, 8), p.top, p.bottom);
    for (const [dx, dz] of p.pts) {
      const m = add(sGeo, vtx, crateX + dx, 1.35 + p.r * p.sy * 0.8, 1.25 + dz);
      m.scale.y = p.sy;
    }
  }

  // のぼり
  const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.6, 0.5), new THREE.MeshStandardMaterial({ color: 0xf1c40f }));
  pennant.position.set(x0 - 1, 1.3, z0 + 3); world.scene.add(pennant);
}

// 海辺の魚市場：海、砂浜、桟橋、開放的な市場の屋根、氷箱、船
function buildFishMarket(world) {
  // 海（北側。z ≤ -60）
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 120),
    new THREE.MeshStandardMaterial({ color: 0x2a7fa8, roughness: 0.15, metalness: 0.2 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.06, -120);
  sea.receiveShadow = true;
  world.scene.add(sea);
  // 砂浜（海沿い）と市場のコンクリート床（草地のままにしない）
  world.block(-700, 700, 0, 0.02, -60, -55, 0xd8c49a, { collide: false, shadow: false });
  world.block(76, 124, 0, 0.02, -56, -38, 0xb9b4a8, { collide: false });
  // 海には入れない（桟橋の部分を除く）
  world.colliders.push({ minX: -700, maxX: 94, minZ: -180, maxZ: -60.5 });
  world.colliders.push({ minX: 104, maxX: 700, minZ: -180, maxZ: -60.5 });
  // 桟橋
  world.block(94, 104, 0, 0.25, -90, -60, 0x8b6b4a, { collide: false });
  // 市場の屋根（開放的：柱と屋根）
  const roof = new THREE.Mesh(new THREE.BoxGeometry(36, 0.4, 14), new THREE.MeshStandardMaterial({ color: 0x8e9499, roughness: 0.8 }));
  roof.position.set(100, 4.2, -48); roof.castShadow = true;
  world.scene.add(roof);
  for (const px of [83, 117]) for (const pz of [-54, -42]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4, 0.3), new THREE.MeshStandardMaterial({ color: 0x555b62 }));
    post.position.set(px, 2, pz); post.castShadow = true;
    world.scene.add(post);
    world.colliders.push({ minX: px - 0.2, maxX: px + 0.2, minZ: pz - 0.2, maxZ: pz + 0.2 });
  }
  // 氷箱（魚を並べる台）
  for (let i = 0; i < 6; i++) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 1.1), new THREE.MeshStandardMaterial({ color: 0xe9f4f8, roughness: 0.6 }));
    box.position.set(88 + i * 4.8, 0.45, -48);
    box.castShadow = true; box.receiveShadow = true;
    world.scene.add(box);
    world.colliders.push({ minX: 88 + i * 4.8 - 1.2, maxX: 88 + i * 4.8 + 1.2, minZ: -48.6, maxZ: -47.4 });
    // 氷の上の魚（細長い箱）
    const fish = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.3), new THREE.MeshStandardMaterial({ color: pickFish(i), roughness: 0.4, metalness: 0.2 }));
    fish.position.set(88 + i * 4.8, 1.0, -48); world.scene.add(fish);
  }
  // 船
  for (const [bx, bz] of [[112, -78], [122, -84]]) {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 1.6), new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.6 }));
    hull.position.set(bx, 0.2, bz); hull.castShadow = true;
    world.scene.add(hull);
  }
}

const FISH_COLORS = [0xc7d3dc, 0xb0c4de, 0xd9a066, 0x8fa9b8];
function pickFish(i) { return FISH_COLORS[i % FISH_COLORS.length]; }

export function buildDistricts(world) {
  buildRestaurants(world);
  buildConvenience(world);
  buildSupermarket(world);
  buildFarmStand(world);
  buildFishMarket(world);
}
