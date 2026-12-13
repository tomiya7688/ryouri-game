// 地区：他のレストラン、コンビニ、スーパー、農産物直売所、海辺の魚市場。
// 設計は docs/game-design.md の 13.1 を参照。店の買い物・客の流れは未実装（見た目だけ）。
import * as THREE from 'three';
import { addBuilding } from './city.js';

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

// コンビニ：夜も明るい看板帯
function buildConvenience(world) {
  const x0 = -76, z0 = -14.5, w = 9, d = 9;
  const m = storeBox(world, { x0, z0, w, d, h: 4.2, front: '+z', wall: 0xeeeeee, bg: 0x1e7f4f, text: 'コンビニ', awning: 0x1e7f4f });
  const glow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.35, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xbfffd6, emissive: 0x7fffb0, emissiveIntensity: 0.7 }));
  glow.position.set(x0 + w / 2, 4.0, z0 + d + 0.03);
  world.scene.add(glow);
  return m;
}

// スーパー：平屋の大きな箱と駐車場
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
  storeBox(world, { x0: -92, z0: 22.4, w: 30, d: 12, h: 5.2, front: '-z', wall: 0xf4f1ea, bg: 0x1e5b8c, text: 'スーパー', sub: '食品・日用品', roof: 0x9aa0a6 });
  // 屋上の看板柱
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2, 0.3), new THREE.MeshStandardMaterial({ color: 0x777777 }));
  pole.position.set(-80, 6.2, 28);
  world.scene.add(pole);
}

// 農産物直売所：木造の小屋、野菜の箱、のぼり
function buildFarmStand(world) {
  const x0 = 252, z0 = 2;
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a6b3f, roughness: 0.95 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(12, 3, 8), wood);
  body.position.set(x0 + 6, 1.5, z0 + 4); body.castShadow = true; body.receiveShadow = true;
  const top = new THREE.Mesh(new THREE.BoxGeometry(13.4, 0.3, 9.4), roof);
  top.position.set(x0 + 6, 3.15, z0 + 4); top.castShadow = true;
  world.scene.add(body, top);
  world.colliders.push({ minX: x0, maxX: x0 + 12, minZ: z0, maxZ: z0 + 8 });
  // 看板（直売所）
  const sign = storeFrontTexture({ w: 12, h: 3, bg: 0x2e7d32, text: '農産物直売所', sub: '地元の野菜' });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.6), new THREE.MeshStandardMaterial({ map: sign }));
  board.position.set(x0 + 6, 2.4, z0 - 0.05); board.rotation.y = Math.PI;
  world.scene.add(board);
  // 野菜の箱（台の上）
  const crateColors = [0xe04a3a, 0x4f8f3a, 0xf28a2e, 0xeedcae, 0x7a1f3d];
  for (let i = 0; i < 5; i++) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 0.9), new THREE.MeshStandardMaterial({ color: crateColors[i], roughness: 0.7 }));
    crate.position.set(x0 + 1.5 + i * 2.2, 1.2, z0 - 1.2);
    crate.castShadow = true;
    world.scene.add(crate);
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
