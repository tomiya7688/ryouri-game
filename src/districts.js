// 地区：他のレストラン、コンビニ、スーパー、農産物直売所、海辺の魚市場。
// 設計は docs/game-design.md の 13.1 を参照。店の買い物・客の流れは未実装（見た目だけ）。
// 当たり判定（world.colliders）は従来と同じ箱・同じ順番で入れる。飾りは当たり判定を足さない。
import * as THREE from 'three';

const hex = c => `#${c.toString(16).padStart(6, '0')}`;

// ---- 共通の部品 ----

// キャンバスに絵を描いて、テクスチャにする
function canvasTex(W, H, draw) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  draw(c.getContext('2d'), W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// 決まった並び（同じ絵になるように）の乱数
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const JP_FONT = '"Noto Sans JP", "Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", sans-serif';

// 看板の絵（地の色、白い文字、小さい副題）
function signTex({ W = 1024, H = 256, bg, fg = '#ffffff', text, sub = null, size = 0.5 }) {
  return canvasTex(W, H, g => {
    g.fillStyle = hex(bg); g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(14, 14, W - 28, 6); g.fillRect(14, H - 20, W - 28, 6);   // 縁の細い線
    g.fillStyle = hex(fg);
    g.font = `900 ${Math.round(H * size)}px ${JP_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, W / 2, sub ? H * 0.44 : H / 2);
    if (sub) {
      g.font = `700 ${Math.round(H * 0.16)}px ${JP_FONT}`;
      g.fillText(sub, W / 2, H * 0.78);
    }
  });
}

// ひさし（縞の布）の絵
function stripeTex(colA, colB, n = 8) {
  return canvasTex(256, 32, g => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = hex(i % 2 ? colB : colA);
      g.fillRect((i * 256) / n, 0, 256 / n, 32);
    }
  });
}

// 平らな面（絵やラベル）。ry=π で -z を向く
function panel(world, w, h, x, y, z, mat, { ry = 0 } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z); m.rotation.y = ry;
  world.scene.add(m);
  return m;
}

// 同じ形の物をまとめて描く（InstancedMesh）。テンプレートの子ごとに1回の描画になる
function xf(x, y, z, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz));
}
function instanceTemplate(world, template, xforms, colors = null) {
  template.updateMatrixWorld(true);
  const made = [];
  const M = new THREE.Matrix4(), c = new THREE.Color();
  template.traverse(o => {
    if (!o.isMesh) return;
    const im = new THREE.InstancedMesh(o.geometry, o.material, xforms.length);
    xforms.forEach((T, i) => {
      im.setMatrixAt(i, M.multiplyMatrices(T, o.matrixWorld));
      if (colors) im.setColorAt(i, c.set(colors[i % colors.length]));
    });
    im.castShadow = true; im.receiveShadow = true;
    world.scene.add(im);
    made.push(im);
  });
  return made;
}
// テンプレート用の部品（原点に置く）
function part(geo, mat, x, y, z, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
  return m;
}
function templateOf(...meshes) {
  const g = new THREE.Group();
  g.add(...meshes);
  return g;
}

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

// 買い物かご（手押し車）の部品。原点は床の中心。飾りで当たり判定なし
function cartTemplate() {
  const wire = new THREE.MeshStandardMaterial({ color: 0xc9d0d8, roughness: 0.45, metalness: 0.6 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x5f666e, roughness: 0.5, metalness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 });
  return templateOf(
    part(new THREE.BoxGeometry(0.56, 0.42, 0.74), wire, 0, 0.8, 0),            // かご
    part(new THREE.BoxGeometry(0.5, 0.05, 0.7), frame, 0, 0.58, 0),            // 底の枠
    part(new THREE.BoxGeometry(0.62, 0.05, 0.05), frame, 0, 1.06, -0.38),      // 取っ手
    part(new THREE.BoxGeometry(0.06, 0.08, 0.06), dark, -0.22, 0.04, -0.28),   // 車輪
    part(new THREE.BoxGeometry(0.06, 0.08, 0.06), dark, 0.22, 0.04, -0.28),
    part(new THREE.BoxGeometry(0.06, 0.08, 0.06), dark, -0.22, 0.04, 0.28),
    part(new THREE.BoxGeometry(0.06, 0.08, 0.06), dark, 0.22, 0.04, 0.28),
  );
}

// コンビニ：小さな箱、赤と白の看板帯、ガラスの正面（中の棚と商品を描いた絵）、正面脇の ATM
function buildConvenience(world) {
  const x0 = -76, z0 = -14.5, w = 9, d = 9, H = 4.2;
  const cx = x0 + w / 2, zf = z0 + d;   // 正面は +z（zf = -5.5）
  shopShell(world, { x0, z0, w, d, h: H, top: 0xf6f6f6, bottom: 0xd2d2d2 });
  // 平らな屋根（少し出す）
  vbox(world, w + 0.3, 0.2, d + 0.3, cx, H + 0.1, z0 + d / 2, 0x7a7f86, 0x5e636a);
  // 屋根の室外機（2台）と、室外機の吹き出し口の格子
  const acTemplate = templateOf(
    part(new THREE.BoxGeometry(1.0, 0.56, 0.42), new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.6 }), 0, 0, 0),
    part(new THREE.BoxGeometry(0.8, 0.02, 0.32), new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.9 }), 0, 0.29, 0),
  );
  instanceTemplate(world, acTemplate, [xf(-73.2, H + 0.48, z0 + 2.4), xf(-70.2, H + 0.48, z0 + 2.4)]);
  // 赤と白の看板帯（白の縁、赤の地）。文字は絵にする
  vbox(world, 8.4, 0.12, 0.2, cx, 4.1, zf + 0.1, 0xffffff, 0xe6e6e6);
  vbox(world, 8.4, 0.9, 0.18, cx, 3.6, zf + 0.09, 0xd32f2f, 0xa51f1f);
  vbox(world, 8.4, 0.12, 0.2, cx, 3.1, zf + 0.1, 0xffffff, 0xe6e6e6);
  const convSign = signTex({ W: 1024, H: 106, bg: 0xd32f2f, text: 'まいにち便利', sub: null, size: 0.6 });
  panel(world, 8.2, 0.84, cx, 3.6, zf + 0.2, new THREE.MeshStandardMaterial({ map: convSign, roughness: 0.6 }));
  // ガラスの正面（x -75.2..-69.4）：中の棚・冷蔵ケース・レジを描いた絵を後ろに置く
  const gx = -72.3;
  const innerMat = new THREE.MeshStandardMaterial({ map: convInteriorTex(), emissiveMap: null, roughness: 0.35 });
  innerMat.emissive = new THREE.Color(0xfff2d6); innerMat.emissiveIntensity = 0.22;
  innerMat.emissiveMap = innerMat.map;
  panel(world, 5.8, 2.5, gx, 1.6, zf + 0.045, innerMat);
  vbox(world, 1.4, 2.35, 0.06, -73.2, 1.2, zf + 0.08, 0x9cc3d8, 0x5f8397);   // 出入口の戸
  for (const x of [-75.2, -69.4]) vbox(world, 0.14, 2.5, 0.12, x, 1.6, zf + 0.05, 0xdfe4e8, 0xb8bec6);
  vbox(world, 0.12, 2.5, 0.12, gx + 0.8, 1.6, zf + 0.05, 0xdfe4e8, 0xb8bec6);
  // 正面の庇（白と緑の縞）。ガラスの上に出す
  const awnMat = new THREE.MeshStandardMaterial({ map: stripeTex(0xf4f4f1, 0x2e7d4f, 10), roughness: 0.9 });
  const awn = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.07, 1.0), awnMat);
  awn.position.set(gx, 2.92, zf + 0.5); awn.castShadow = true;
  world.scene.add(awn);
  // 東の面（x -67）：ガラスの窓帯と、赤い看板帯。窓の中は暗い店内の絵
  const xe = x0 + w;                     // -67
  const ez = z0 + d / 2;                 // -10（東の面の中央）
  const eastMat = new THREE.MeshStandardMaterial({ map: convInteriorTex(3), roughness: 0.35 });
  eastMat.emissive = new THREE.Color(0xfff2d6); eastMat.emissiveIntensity = 0.18; eastMat.emissiveMap = eastMat.map;
  panel(world, 6.4, 2.5, xe + 0.045, 1.6, ez, eastMat, { ry: Math.PI / 2 });
  for (const dz of [-3.2, 0, 3.2]) vbox(world, 0.1, 2.5, 0.12, xe + 0.05, 1.6, ez + dz, 0xdfe4e8, 0xb8bec6);
  vbox(world, 0.12, 2.5, 0.12, xe + 0.05, 1.6, ez - 3.26, 0xdfe4e8, 0xb8bec6);
  vbox(world, 0.12, 2.5, 0.12, xe + 0.05, 1.6, ez + 3.26, 0xdfe4e8, 0xb8bec6);
  vbox(world, 0.18, 0.12, 7.8, xe + 0.01, 4.1, ez, 0xffffff, 0xe6e6e6);           // 看板の白い縁（上）
  vbox(world, 0.18, 0.9, 7.8, xe + 0.01, 3.6, ez, 0xd32f2f, 0xa51f1f);            // 赤い地
  vbox(world, 0.18, 0.12, 7.8, xe + 0.01, 3.1, ez, 0xffffff, 0xe6e6e6);           // 看板の白い縁（下）
  panel(world, 7.6, 0.84, xe + 0.12, 3.6, ez, new THREE.MeshStandardMaterial({ map: convSign, roughness: 0.6 }), { ry: Math.PI / 2 });
  // ATM（正面の脇、ガラスの右）
  vbox(world, 0.8, 1.7, 0.55, -68.4, 0.85, zf + 0.28, 0x4a5058, 0x2c3138);
  vbox(world, 0.46, 0.26, 0.02, -68.4, 1.35, zf + 0.57, 0x7fd0ff, 0x2a6fb0, { emissive: 0x3a9ee0, intensity: 0.6 });
  vbox(world, 0.3, 0.12, 0.02, -68.4, 0.9, zf + 0.57, 0x333333, 0x1a1a1a);
  // 飲み物の自販機（角の外、東の歩道側）。青と白の箱に、商品の列の絵
  const vmMat = new THREE.MeshStandardMaterial({ map: vendingTex(), roughness: 0.45 });
  const vmBody = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.6 });
  const vm = templateOf(
    part(new THREE.BoxGeometry(0.9, 1.9, 0.75), vmBody, 0, 0.95, 0),
    part(new THREE.BoxGeometry(0.72, 1.45, 0.02), vmMat, 0, 1.1, 0.385),
    part(new THREE.BoxGeometry(0.8, 0.14, 0.02), new THREE.MeshStandardMaterial({ color: 0x1e5b8c, roughness: 0.5 }), 0, 1.9, 0.385),
  );
  instanceTemplate(world, vm, [xf(-64.6, 0, zf + 0.6)]);
  // 駐車の白線（店の前の空き地。車の止める場所を示す）
  const paint = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.9 });
  for (const dx of [0, 2.6, 5.2]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 4.6), paint);
    m.position.set(-75 + dx, 0.03, zf + 2.6);     // 店の前（正面の外）に、奥行き方向の白線
    world.scene.add(m);
  }
}

// 店の中（ガラス越し）の絵。棚、飲み物の冷蔵ケース、レジ
function convInteriorTex(variant = 1) {
  return canvasTex(512, 224, (g, W, H) => {
    const r = rng(7 + variant);
    g.fillStyle = '#e8edf1'; g.fillRect(0, 0, W, H);            // 奥の壁
    g.fillStyle = '#ffffff';                                        // 天井の照明
    for (let x = 16; x < W; x += 110) g.fillRect(x, 6, 70, 8);
    const pal = ['#d32f2f', '#1e5b8c', '#ffffff', '#f2b705', '#2e7d32', '#8d5a2b', '#ff7043', '#eeeeee', '#5c6bc0'];
    for (const f of [0.28, 0.5]) {                                  // 棚（2段）
      const base = Math.round(H * f) + 46;
      g.fillStyle = '#6f7a84'; g.fillRect(6, base, W * 0.62, 5);
      let x = 12;
      while (x < W * 0.62 - 26) {
        const w = 12 + r() * 12, h = 20 + r() * 14;
        g.fillStyle = pal[Math.floor(r() * pal.length)];
        g.fillRect(x, base - h, w, h);
        x += w + 2 + r() * 3;
      }
    }
    g.fillStyle = '#3d4753'; g.fillRect(W * 0.7, H * 0.44, W * 0.27, H * 0.3);   // レジ台
    g.fillStyle = '#9fd4ee'; g.fillRect(W * 0.74, H * 0.4, W * 0.12, H * 0.06);  // レジの画面
    g.fillStyle = '#cfe6f2'; g.fillRect(6, H * 0.74, W - 12, H * 0.24);          // 冷蔵ケース
    for (let x = 14; x < W - 14; x += 20) {                                       // 飲み物のボトル
      g.fillStyle = r() > 0.5 ? '#3f8fd0' : '#f5f9fb';
      g.fillRect(x, H * 0.8, 11, H * 0.16);
    }
    g.fillStyle = 'rgba(255,255,255,0.2)';                                        // ガラスの映り込み
    g.beginPath(); g.moveTo(W * 0.1, 0); g.lineTo(W * 0.24, 0); g.lineTo(W * 0.12, H); g.lineTo(W * 0.0, H); g.closePath(); g.fill();
  });
}

// 飲み物の自販機の前面（商品の列）
function vendingTex() {
  return canvasTex(128, 256, (g, W, H) => {
    g.fillStyle = '#1e5b8c'; g.fillRect(0, 0, W, H);
    const cols = ['#e53935', '#fdd835', '#43a047', '#ffffff', '#8e24aa'];
    for (let row = 0; row < 5; row++) for (let col = 0; col < 3; col++) {
      g.fillStyle = cols[(row + col) % cols.length];
      g.fillRect(10 + col * 38, 14 + row * 46, 30, 36);
    }
    g.fillStyle = '#dfe9f2'; g.fillRect(0, H - 40, W, 40);
  });
}

// スーパー：平屋の大きな箱、看板帯、広いガラスの正面（中の棚の絵）、入口の庇、買い物かご、屋上の室外機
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
  // 屋上の室外機（格子の付いた箱、4台）
  const acMat = new THREE.MeshStandardMaterial({ color: 0xd3d8dd, roughness: 0.6 });
  const acTop = new THREE.MeshStandardMaterial({ color: 0x3b4149, roughness: 0.9 });
  instanceTemplate(world, templateOf(
    part(new THREE.BoxGeometry(2.0, 0.8, 1.1), acMat, 0, 0, 0),
    part(new THREE.BoxGeometry(1.7, 0.03, 0.8), acTop, 0, 0.42, 0),
  ), [-87, -83.6].flatMap(x => [xf(x, H + 0.3 + 0.4, z0 + 3.5), xf(x, H + 0.3 + 0.4, z0 + 6.3)]));

  // 看板帯（濃い青の地に、白い文字。文字は絵にする）
  vbox(world, 28, 0.8, 0.2, cx, 4.6, z0 - 0.1, 0x2a6fb0, 0x1e4f80);
  const supSign = signTex({ W: 1400, H: 40, bg: 0x2a6fb0, text: 'まいにちマーケット', sub: null, size: 0.8 });
  panel(world, 27.6, 0.74, cx, 4.6, z0 - 0.21, new THREE.MeshStandardMaterial({ map: supSign, roughness: 0.6 }), { ry: Math.PI });
  // 広いガラスの正面（x -89..-65）。中の棚と売り場の絵を後ろに置く
  const interior = new THREE.MeshStandardMaterial({ map: supInteriorTex(), roughness: 0.35 });
  interior.emissive = new THREE.Color(0xfff2d6); interior.emissiveIntensity = 0.2; interior.emissiveMap = interior.map;
  panel(world, 24, 3.4, cx, 2.1, z0 - 0.05, interior, { ry: Math.PI });
  // 白い方立て
  for (let k = -4; k <= 4; k++) {
    if (k === 0) continue;
    vbox(world, 0.12, 3.4, 0.12, cx + k * 3, 2.1, z0 - 0.1, 0xdfe4e8, 0xb8bec6);
  }
  // 中央の入口（明るい戸）
  vbox(world, 3.2, 2.9, 0.06, cx, 1.85, z0 - 0.08, 0xa8cfe2, 0x6d8fa3);
  vbox(world, 0.1, 2.9, 0.1, cx - 1.6, 1.85, z0 - 0.1, 0xdfe4e8, 0xb8bec6);
  vbox(world, 0.1, 2.9, 0.1, cx + 1.6, 1.85, z0 - 0.1, 0xdfe4e8, 0xb8bec6);
  // 入口の庇（青と白の縞。出入口の上、北へ出す）
  const canopyMat = new THREE.MeshStandardMaterial({ map: stripeTex(0x2a6fb0, 0xf4f4f1, 12), roughness: 0.9 });
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.12, 2.4), canopyMat);
  canopy.position.set(cx, 3.75, z0 - 1.2); canopy.castShadow = true;
  world.scene.add(canopy);
  for (const sx of [-4, 4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.6, 0.12), new THREE.MeshStandardMaterial({ color: 0xdfe4e8, roughness: 0.5 }));
    post.position.set(cx + sx, 1.8, z0 - 2.3); post.castShadow = true;
    world.scene.add(post);
  }

  // 入口の前に並んだ買い物かご（6台を一列に）
  const cartXf = [];
  for (let i = 0; i < 6; i++) cartXf.push(xf(cx + 5.4 + i * 0.7, 0, z0 - 1.3, { ry: 0.02 * (i % 2 ? 1 : -1) }));
  instanceTemplate(world, cartTemplate(), cartXf);
  // 買い物かごの置き場（柵の白線）
  panel(world, 4.6, 0.04, cx + 7.8, 0.03, z0 - 1.3, new THREE.MeshStandardMaterial({ color: 0xf2f2ee }), { ry: 0 }).rotation.x = -Math.PI / 2;

  // 屋上の看板柱（従来どおり）
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2, 0.3), new THREE.MeshStandardMaterial({ color: 0x777777 }));
  pole.position.set(-80, 6.2, 28);
  world.scene.add(pole);
}

// スーパーの中の絵：奥の棚（商品の列）、青果の台、レジ
function supInteriorTex() {
  return canvasTex(1024, 145, (g, W, H) => {
    const r = rng(21);
    g.fillStyle = '#eceff2'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff';
    for (let x = 30; x < W; x += 150) g.fillRect(x, 6, 90, 6);           // 天井の照明
    const pal = ['#d32f2f', '#f2b705', '#2e7d32', '#1e5b8c', '#ffffff', '#8d5a2b', '#ff7043', '#eeeeee', '#5c6bc0', '#43a047'];
    for (const f of [0.26, 0.52]) {                                      // 棚（2段）
      const base = Math.round(H * f) + 36;
      g.fillStyle = '#6f7a84'; g.fillRect(0, base, W, 4);
      let x = 0;
      while (x < W) {
        const w = 8 + r() * 12, h = 14 + r() * 12;
        g.fillStyle = pal[Math.floor(r() * pal.length)];
        g.fillRect(x, base - h, w, h);
        x += w + 1;
      }
    }
    // 青果の台（手前左）：野菜の箱
    g.fillStyle = '#c99a5a'; g.fillRect(40, H * 0.72, 280, H * 0.28);
    for (let x = 52; x < 310; x += 26) { g.fillStyle = ['#e53935', '#43a047', '#ffb300', '#8e24aa'][Math.floor(r() * 4)]; g.beginPath(); g.arc(x, H * 0.72, 10, Math.PI, 0); g.fill(); }
    // レジ（手前右）
    g.fillStyle = '#3d4753'; g.fillRect(W * 0.62, H * 0.66, W * 0.3, H * 0.34);
    g.fillStyle = '#9fd4ee'; g.fillRect(W * 0.66, H * 0.62, 60, 14);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath(); g.moveTo(W * 0.2, 0); g.lineTo(W * 0.3, 0); g.lineTo(W * 0.22, H); g.lineTo(W * 0.12, H); g.closePath(); g.fill();
  });
}

// 農産物直売所：木造の小屋（切妻屋根）、前の庇、看板、台の上の野菜の箱、のぼり、黒板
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

// 値札（白い札に黒い字）
function priceTex(lines) {
  return canvasTex(256, 128, (g, W, H) => {
    g.fillStyle = '#fffdf6'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#8a6a3a'; g.lineWidth = 6; g.strokeRect(6, 6, W - 12, H - 12);
    g.fillStyle = '#222'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 46px ${JP_FONT}`; g.fillText(lines[0], W / 2, H * 0.36);
    g.font = `900 40px ${JP_FONT}`; g.fillStyle = '#c62828'; g.fillText(lines[1], W / 2, H * 0.74);
  });
}

// のぼり（黄色の布に赤い字を縦に）
function nobori(text) {
  return canvasTex(128, 512, (g, W, H) => {
    g.fillStyle = '#f1c40f'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#b3261e';
    g.font = `900 84px ${JP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    [...text].forEach((ch, i) => g.fillText(ch, W / 2, 60 + i * 96));
  });
}

// 黒板（本日の収穫）
function chalkboard(lines) {
  return canvasTex(256, 320, (g, W, H) => {
    g.fillStyle = '#3a2a1e'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#263a2e'; g.fillRect(10, 10, W - 20, H - 20);
    g.fillStyle = '#f2f2ea'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 34px ${JP_FONT}`; g.fillText(lines[0], W / 2, 52);
    g.font = `700 26px ${JP_FONT}`;
    lines.slice(1).forEach((t, i) => g.fillText(t, W / 2, 104 + i * 44));
  });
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
  // 窓（正面の両側、格子の入った小窓）
  for (const x of [x0 + 1.6, x0 + W - 1.6]) {
    add(new THREE.BoxGeometry(1.6, 1.1, 0.06), new THREE.MeshStandardMaterial({ color: 0xbfe0ea, roughness: 0.3 }), x, 1.9, z0 - 0.03);
    for (const dx of [-0.4, 0, 0.4]) add(new THREE.BoxGeometry(0.05, 1.1, 0.08), woodDark, x + dx, 1.9, z0 - 0.04);
  }

  // 切妻屋根（棟は x 方向、軒の出し 0.6、棟の高さ 2）
  const halfRun = D / 2 + 0.6, rise = 2;
  const slope = Math.atan2(rise, halfRun), slopeLen = Math.hypot(halfRun, rise);
  for (const s of [1, -1]) {
    add(new THREE.BoxGeometry(W + 0.8, 0.18, slopeLen), roofMat, cx, H + rise / 2 + 0.12, cz + s * halfRun / 2).rotation.x = s * slope;
  }
  // 屋根の上の太陽光パネル（南の面に並べる。屋根の設備）
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x1d2b4a, roughness: 0.25, metalness: 0.4 });
  const solar = [];
  // 南の面（+z 側の屋根）の中ほどに、屋根と同じ傾きで置く（法線方向に 0.14 離す）
  const roofY = H + rise / 2 + 0.12, roofZ = cz + halfRun / 2;
  for (let i = 0; i < 4; i++) solar.push(xf(cx - 4.2 + i * 2.8, roofY + 0.14 * Math.cos(slope), roofZ + 0.14 * Math.sin(slope), { rx: slope }));
  instanceTemplate(world, templateOf(part(new THREE.BoxGeometry(2.4, 0.04, 1.6), panelMat, 0, 0, 0)), solar);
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
  const farmSign = signTex({ W: 1024, H: 186, bg: 0x2e7d32, text: '農産物直売所', sub: '地元の野菜', size: 0.34 });
  add(new THREE.BoxGeometry(5.9, 1.2, 0.08), woodDark, cx, 2.25, -0.22);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 1.0), new THREE.MeshStandardMaterial({ map: farmSign, roughness: 0.6 }));
  board.position.set(cx, 2.25, -0.27); board.rotation.y = Math.PI;
  world.scene.add(board);

  // 前の台（棚板、脚、下の板）
  add(new THREE.BoxGeometry(W - 0.6, 0.1, 1.3), wood, cx, 0.9, 1.25);
  add(new THREE.BoxGeometry(W - 0.6, 0.06, 1.3), woodDark, cx, 0.32, 1.25);
  for (const x of [x0 + 0.5, x0 + W - 0.5]) for (const z of [0.7, 1.8]) add(new THREE.BoxGeometry(0.12, 0.85, 0.12), woodDark, x, 0.425, z);

  // 野菜の箱（5か所）。箱と野菜は種類ごとに InstancedMesh にまとめる
  const crateX = [0, 1, 2, 3, 4].map(i => x0 + 1.4 + i * 2.1);
  const crateTpl = templateOf(part(vertexShaded(new THREE.BoxGeometry(1.6, 0.4, 0.9), 0xdcb27a, 0x8f5f32), vtx, 0, 0, 0));
  instanceTemplate(world, crateTpl, crateX.map(x => xf(x, 1.15, 1.25)));
  // 箱の中の野菜（種類ごとに一つの絵と形）
  const produce = [
    { geo: new THREE.SphereGeometry(0.13, 12, 8), top: 0xff6b57, bottom: 0xb3261e, sy: 1, pts: [[-0.4, -0.2], [-0.12, -0.2], [0.16, -0.2], [-0.4, 0.2], [-0.12, 0.2], [0.16, 0.2]], y: 0.1 },   // トマト
    { geo: new THREE.SphereGeometry(0.2, 12, 8), top: 0xa6d98a, bottom: 0x3f7d2a, sy: 0.9, pts: [[-0.5, 0], [0, 0], [0.5, 0]], y: 0.14 },                                       // キャベツ
    { geo: new THREE.SphereGeometry(0.22, 12, 8), top: 0xffb347, bottom: 0xc85a12, sy: 0.7, pts: [[-0.4, 0.1], [0.4, 0.1], [0, -0.2]], y: 0.1 },                              // かぼちゃ
    { geo: new THREE.CapsuleGeometry(0.07, 0.22, 4, 8), top: 0x8e5ba8, bottom: 0x3d1b4f, sy: 1, pts: [[-0.5, -0.12], [-0.25, -0.12], [0, -0.12], [0.25, -0.12], [0.5, -0.12], [-0.12, 0.2], [0.12, 0.2]], y: 0.1, rz: Math.PI / 2 }, // なす
    { geo: new THREE.CylinderGeometry(0.07, 0.07, 0.42, 8), top: 0xffe066, bottom: 0xc9a014, sy: 1, pts: [[-0.4, -0.2], [-0.13, -0.2], [0.13, -0.2], [0.4, -0.2], [-0.27, 0.2], [0, 0.2], [0.27, 0.2]], y: 0.08, rz: Math.PI / 2 }, // とうもろこし
  ];
  produce.forEach((p, i) => {
    const tpl = templateOf(part(vertexShaded(p.geo, p.top, p.bottom), vtx, 0, 0, 0));
    const xforms = p.pts.map(([dx, dz]) => xf(crateX[i] + dx, 1.35 + p.y, 1.25 + dz, { rz: p.rz || 0, sy: p.sy }));
    instanceTemplate(world, tpl, xforms);
  });
  // 値札（箱の前、客の側＝-z を向く）
  const priceLines = [['トマト', '3個 200円'], ['キャベツ', '1玉 180円'], ['かぼちゃ', '1個 380円'], ['なす', '3本 150円'], ['とうもろこし', '2本 200円']];
  priceLines.forEach(([name, price], i) => {
    const card = new THREE.MeshStandardMaterial({ map: priceTex([name, price]), roughness: 0.7 });
    panel(world, 0.52, 0.26, crateX[i], 1.16, 0.77, card, { ry: Math.PI });
  });

  // のぼり（黄色）。前の角に2本
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x777777, roughness: 0.5 });
  for (const px of [x0 - 1.2, x0 + W + 1.2]) {
    add(new THREE.BoxGeometry(0.05, 2.9, 0.05), poleMat, px, 1.45, z0 - 0.8);
    panel(world, 0.5, 2.0, px, 2.0, z0 - 0.8, new THREE.MeshStandardMaterial({ map: nobori('朝採り野菜'), roughness: 0.8, side: THREE.DoubleSide }));
  }

  // 黒板（本日の収穫）：庇の前の左、客の側を向く
  add(new THREE.BoxGeometry(0.06, 1.1, 0.06), woodDark, x0 + 0.9, 0.55, -0.9);
  panel(world, 1.0, 1.25, x0 + 0.9, 1.25, -0.95, new THREE.MeshStandardMaterial({ map: chalkboard(['本日の収穫', 'トマト・なす', 'とうもろこし', '朝採り直送']), roughness: 0.7 }), { ry: Math.PI });

  // 屋外の水タンク（裏の右）
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 16), new THREE.MeshStandardMaterial({ color: 0x2f6fa8, roughness: 0.4 }));
  tank.position.set(x0 + W + 1.6, 0.55, z0 + 6.5); tank.castShadow = true;
  world.scene.add(tank);
}

// 海辺の魚市場：海、砂浜、桟橋、開放的な市場の屋根、氷箱（魚を並べる）、船、看板
// 当たり判定（海の縁・柱・氷箱）は従来と同じ箱・同じ順番。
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
  // 桟橋（板の筋つき）
  world.block(94, 104, 0, 0.25, -90, -60, 0x8b6b4a, { collide: false });
  const plankMat = new THREE.MeshStandardMaterial({ color: 0x5e4630, roughness: 0.9 });
  for (let z = -89; z < -60; z += 2.2) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.02, 0.05), plankMat);
    plank.position.set(99, 0.27, z);
    world.scene.add(plank);
  }
  // 市場の屋根（開放的：柱と屋根）
  const roof = new THREE.Mesh(new THREE.BoxGeometry(36, 0.4, 14), new THREE.MeshStandardMaterial({ color: 0x8e9499, roughness: 0.8 }));
  roof.position.set(100, 4.2, -48); roof.castShadow = true;
  world.scene.add(roof);
  // 屋根の縁の波板（棟に沿った筋）
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x7b8187, roughness: 0.7 });
  instanceTemplate(world, templateOf(part(new THREE.BoxGeometry(0.12, 0.12, 14), ribMat, 0, 0, 0)),
    Array.from({ length: 13 }, (_, i) => xf(83 + i * 2.75, 4.44, -48)));
  for (const px of [83, 117]) for (const pz of [-54, -42]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4, 0.3), new THREE.MeshStandardMaterial({ color: 0x555b62 }));
    post.position.set(px, 2, pz); post.castShadow = true;
    world.scene.add(post);
    world.colliders.push({ minX: px - 0.2, maxX: px + 0.2, minZ: pz - 0.2, maxZ: pz + 0.2 });
  }
  // 屋根の前の看板（青い布に白い字）
  panel(world, 12, 1.0, 100, 3.45, -40.92, new THREE.MeshStandardMaterial({ map: signTex({ W: 1200, H: 100, bg: 0x1e5b8c, text: '海辺の魚市場', sub: null, size: 0.6 }), roughness: 0.6, side: THREE.DoubleSide }));

  // 氷箱（魚を並べる台）。箱・当たり判定は従来どおり、蓋と札を足す
  const iceMat = new THREE.MeshStandardMaterial({ color: 0xe9f4f8, roughness: 0.6 });
  const iceLid = new THREE.MeshStandardMaterial({ color: 0xc9dbe3, roughness: 0.5 });
  const labelMat = new THREE.MeshStandardMaterial({ map: canvasTex(256, 96, (g, W, H) => {
    g.fillStyle = '#fff8e1'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#b3261e'; g.font = `900 46px ${JP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('鮮魚', W / 2, H * 0.4);
    g.fillStyle = '#1e5b8c'; g.font = `700 26px ${JP_FONT}`; g.fillText('本日入荷', W / 2, H * 0.78);
  }), roughness: 0.6 });
  for (let i = 0; i < 6; i++) {
    const bx = 88 + i * 4.8;
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 1.1), iceMat);
    box.position.set(bx, 0.45, -48);
    box.castShadow = true; box.receiveShadow = true;
    world.scene.add(box);
    world.colliders.push({ minX: bx - 1.2, maxX: bx + 1.2, minZ: -48.6, maxZ: -47.4 });
    const lid = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.06, 1.0), iceLid);
    lid.position.set(bx, 0.93, -48); world.scene.add(lid);
    panel(world, 0.62, 0.24, bx + 0.7, 0.55, -47.44, labelMat);                 // 南の面
    panel(world, 0.62, 0.24, bx - 0.7, 0.55, -48.56, labelMat, { ry: Math.PI });  // 北の面（海側）
  }
  // 氷の上の魚（一箱に3匹。種類ごとに色を変える）
  const fishBody = new THREE.SphereGeometry(0.45, 12, 8);
  const fishTail = new THREE.ConeGeometry(0.22, 0.3, 3);
  const fishMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.3 });
  const fishTpl = templateOf(
    part(fishBody, fishMat, 0, 0, 0, { sx: 1.0, sy: 0.62, sz: 0.5 }),
    part(fishTail, fishMat, 0.52, 0, 0, { rz: -Math.PI / 2, sx: 1, sy: 1, sz: 0.8 }),
  );
  const fishXf = [], fishCol = [];
  const colors = [0xc7d3dc, 0x8fa9b8, 0xd9a066, 0xb8c9d6, 0x6e8799];
  for (let i = 0; i < 6; i++) {
    const bx = 88 + i * 4.8;
    for (const [dx, dz, ry] of [[-0.75, 0.2, 0.15], [0, -0.22, -0.1], [0.75, 0.15, 0.2]]) {
      fishXf.push(xf(bx + dx, 1.03, -48 + dz, { ry }));
      fishCol.push(colors[(i * 3 + (dx > 0 ? 2 : dx < 0 ? 0 : 1)) % colors.length]);
    }
  }
  instanceTemplate(world, fishTpl, fishXf, fishCol);
  // 魚を入れる赤いプラスチックの箱（トロ箱）を積む
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xd0392b, roughness: 0.6 });
  instanceTemplate(world, templateOf(part(new THREE.BoxGeometry(0.7, 0.3, 0.45), crateMat, 0, 0, 0)), [
    xf(79.6, 0.15, -44.5), xf(79.6, 0.45, -44.5), xf(120.6, 0.15, -44.5), xf(120.6, 0.45, -44.5), xf(120.6, 0.15, -45.2),
  ]);
  // 船（船体、客室、マスト）
  for (const [bx, bz] of [[112, -78], [122, -84]]) {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 1.6), new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.6 }));
    hull.position.set(bx, 0.2, bz); hull.castShadow = true;
    world.scene.add(hull);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.2), new THREE.MeshStandardMaterial({ color: 0xf7f7f7, roughness: 0.6 }));
    cabin.position.set(bx - 0.6, 0.88, bz); cabin.castShadow = true;
    world.scene.add(cabin);
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.9, 0.06), new THREE.MeshStandardMaterial({ color: 0x9aa3ad }));
    mast.position.set(bx + 0.9, 1.6, bz); world.scene.add(mast);
  }
}

export function buildDistricts(world) {
  buildRestaurants(world);
  buildConvenience(world);
  buildSupermarket(world);
  buildFarmStand(world);
  buildFishMarket(world);
}
