// 街の見た目。参考：東京の下町の商店街（谷中・高円寺あたりの低層の店舗兼住宅）。
// 低い建物、店の看板、ひさし、洗濯物、街路樹、電柱と電線、街灯、駐車車両を置く。
import * as THREE from 'three';
import { makeTree, tileRoofTex, awningTex, plaster } from './streetdress.js';

const SIGNS = ['食堂', '酒', '薬局', '米穀', '喫茶', '鮮魚', '精肉', '珈琲', '居酒屋', '和菓子',
  'クリーニング', '理髪', '文具', '八百屋', '豆腐', 'そば', 'ラーメン', 'たばこ', '花屋', '書店'];
const WALLS = [0xe9e2d0, 0xd9c7a7, 0xc9d3d6, 0xe8d3c4, 0xb9c7b0, 0xf1efe9, 0xd7b8a0, 0xcfcab9, 0xa9b4bd];
const SIGN_BG = [0xb3261e, 0x1e5b8c, 0x2e7d32, 0x8a5a00, 0x3b2f6b, 0x1b1b1b, 0xc0392b];
const GLASS = [0x8fb3c9, 0x6f7f8a, 0x3a4650, 0xa8c4d4];
const LAUNDRY = [0xf5f5f5, 0xf08080, 0x87ceeb, 0xffd27f, 0x98d8a0];

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const hex = c => `#${c.toString(16).padStart(6, '0')}`;

// 建物の正面の絵。参考：下町の商店街の店舗兼住宅（512px、汚れ・庇の影・窓の奥行き・配管）。
function facadeTexture({ w, h, floors, wall }) {
  const W = 512, H = Math.round(512 * Math.min(4, Math.max(0.25, h / w)));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = hex(wall); g.fillRect(0, 0, W, H);

  // 壁の質感（ざらつき）と、上から流れた汚れ
  for (let i = 0; i < 2200; i++) {
    g.fillStyle = Math.random() < 0.5 ? '#000' : '#fff';
    g.globalAlpha = rnd(0.01, 0.035);
    g.fillRect(rnd(0, W), rnd(0, H), rnd(1, 3), rnd(1, 3));
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 16; i++) {
    const x = rnd(0, W), len = rnd(H * 0.2, H * 0.7);
    const grad = g.createLinearGradient(0, 0, 0, len);
    grad.addColorStop(0, 'rgba(40,35,30,0.22)'); grad.addColorStop(1, 'rgba(40,35,30,0)');
    g.fillStyle = grad; g.fillRect(x, 0, rnd(4, 12), len);
  }

  const floorH = H / (floors + 0.6);
  const groundH = floorH * 1.2;
  const groundTop = H - groundH;

  // 階の境目（スラブの縁：明るい上端と暗い影）
  for (let f = 1; f < floors; f++) {
    const y = H - groundH - f * floorH;
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, y - 3, W, 2);
    g.fillStyle = 'rgba(30,25,20,0.35)'; g.fillRect(0, y + 1, W, 5);
  }

  // 2階以上の窓：枠・奥行きの影・ガラスの映り込み・格子・時々のエアコン・洗濯竿
  const cols = Math.max(2, Math.round(w / 2.0));
  const colW = W / cols;
  for (let f = 0; f < floors - 1; f++) {
    const top = H - groundH - (f + 1) * floorH;
    for (let i = 0; i < cols; i++) {
      const x = i * colW + colW * 0.2, ww = colW * 0.6;
      const y = top + floorH * 0.2, wh = floorH * 0.55;
      g.fillStyle = '#d8d4cb'; g.fillRect(x - 6, y + wh, ww + 12, 7);        // 窓台
      g.fillStyle = '#e9e6de'; g.fillRect(x - 4, y - 4, ww + 8, wh + 8);     // 窓枠
      const glass = g.createLinearGradient(0, y, 0, y + wh);
      glass.addColorStop(0, hex(pick(GLASS))); glass.addColorStop(1, '#1d262e');
      g.fillStyle = glass; g.fillRect(x, y, ww, wh);
      g.fillStyle = 'rgba(255,255,255,0.18)';                                   // 映り込み
      g.beginPath(); g.moveTo(x + ww * 0.1, y + wh); g.lineTo(x + ww * 0.45, y); g.lineTo(x + ww * 0.6, y); g.lineTo(x + ww * 0.25, y + wh); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, y, ww, 5);                // 奥の影
      g.fillStyle = '#e4e0d7'; g.fillRect(x + ww / 2 - 2, y, 4, wh);            // 中央の桟
      if (Math.random() < 0.3) {                                                 // カーテン
        g.fillStyle = hex(pick(LAUNDRY)); g.globalAlpha = 0.85;
        g.fillRect(x + 2, y, ww * 0.3, wh * 0.45); g.globalAlpha = 1;
      }
      if (Math.random() < 0.22) {                                                // エアコン室外機（窓の下）
        g.fillStyle = '#c8cbcf'; g.fillRect(x + 4, y + wh + 10, ww - 8, floorH * 0.22);
        g.fillStyle = '#7d848c';
        for (let k = 0; k < 4; k++) g.fillRect(x + 8, y + wh + 14 + k * 6, ww - 16, 2);
      } else if (Math.random() < 0.3) {                                          // 洗濯竿と洗濯物
        g.fillStyle = '#6b6b6b'; g.fillRect(x - 10, y + wh * 0.8, ww + 20, 2);
        g.fillStyle = hex(pick(LAUNDRY)); g.fillRect(x + ww * 0.2, y + wh * 0.8, ww * 0.25, wh * 0.45);
      }
    }
  }
  // 縦看板（2階の壁から下がる細長い板）
  if (floors >= 2 && w > 5) {
    const bx = W - 52, by = H - groundH - floorH * 1.8, bw = 30, bh = floorH * 0.95;
    g.fillStyle = '#2a2a2a'; g.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
    g.fillStyle = '#f4f1e8'; g.fillRect(bx, by, bw, bh);
    g.fillStyle = hex(pick(SIGN_BG));
    g.font = `bold 20px "Noto Sans JP", "Hiragino Sans", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    [...pick(SIGNS)].forEach((ch, i) => g.fillText(ch, bx + bw / 2, by + 18 + i * 22));
  }
  // 縦の雨樋（排水管）
  for (let i = 0; i < 2; i++) {
    const x = rnd(W * 0.05, W * 0.95);
    g.fillStyle = 'rgba(120,120,115,0.85)'; g.fillRect(x, 0, 5, H - groundH * 0.2);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x + 1, 0, 1.5, H - groundH * 0.2);
  }

  // 1階：庇の影、店先（木枠・ガラス・暖簾）、シャッター、看板
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, groundTop, W, 16);           // 庇の影
  const shut = Math.random() < 0.3;
  const bulk = groundTop + groundH * 0.72;
  g.fillStyle = '#4a3a2c'; g.fillRect(0, bulk, W, H - bulk);                  // 腰板（木）
  for (let y = bulk; y < H; y += 9) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y, W, 1.5); }
  // 看板（fascia）
  g.fillStyle = hex(pick(SIGN_BG)); g.fillRect(0, groundTop + 6, W, floorH * 0.42);
  g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(0, groundTop + 6, W, 3);
  g.fillStyle = '#fff';
  g.font = `bold ${Math.round(floorH * 0.27)}px "Noto Sans JP", "Hiragino Sans", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(pick(SIGNS), W / 2, groundTop + 6 + floorH * 0.21);
  // 店の戸
  const doorTop = groundTop + floorH * 0.5, doorBottom = bulk;
  if (shut) {
    const sh = g.createLinearGradient(0, doorTop, 0, doorBottom);
    sh.addColorStop(0, '#c4c9cf'); sh.addColorStop(1, '#8c939b');
    g.fillStyle = sh; g.fillRect(16, doorTop, W - 32, doorBottom - doorTop);
    g.fillStyle = 'rgba(40,45,50,0.45)';
    for (let y = doorTop; y < doorBottom; y += 5) g.fillRect(16, y, W - 32, 1.5);
  } else {
    g.fillStyle = '#5b4a3a'; g.fillRect(14, doorTop - 4, W - 28, doorBottom - doorTop + 4);   // 木枠
    const glass = g.createLinearGradient(0, doorTop, 0, doorBottom);
    glass.addColorStop(0, '#9cc3d6'); glass.addColorStop(1, '#2a3440');
    g.fillStyle = glass; g.fillRect(22, doorTop, W - 44, doorBottom - doorTop);
    g.fillStyle = 'rgba(255,255,255,0.2)';
    g.beginPath(); g.moveTo(40, doorBottom); g.lineTo(140, doorTop); g.lineTo(170, doorTop); g.lineTo(70, doorBottom); g.fill();
    g.fillStyle = '#5b4a3a';
    for (let x = 22; x < W - 22; x += (W - 44) / 3) g.fillRect(x, doorTop, 4, doorBottom - doorTop);
    if (Math.random() < 0.45) {                                               // 暖簾
      g.fillStyle = hex(pick([0x1e3a5f, 0x7a1e1e, 0x2b4a2b, 0x2a2a2a]));
      g.fillRect(40, doorTop - 4, W - 80, floorH * 0.22);
      g.fillStyle = '#fff'; g.font = `bold ${Math.round(floorH * 0.14)}px sans-serif`;
      g.fillText('入', W / 2, doorTop - 4 + floorH * 0.11);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// 1 棟。(x0,z0) から w×d の箱。front は通りに面する側（'+z' か '-z'）
export function addBuilding(world, x0, z0, w, d, floors, front) {
  const h = floors * 3.3 + 0.6;
  const wall = pick(WALLS);
  const tex = facadeTexture({ w, h, floors, wall });
  const plain = new THREE.MeshStandardMaterial({ map: plaster([Math.max(1, d / 4), Math.max(1, h / 4)]), color: wall, roughness: 0.9 });
  const roofCol = pick([0x5a5f66, 0x6a5a4a, 0x4a525c]);
  const roof = new THREE.MeshStandardMaterial({ map: tileRoofTex([Math.max(1, w / 2.5), Math.max(1, d / 2.5)]), color: roofCol, roughness: 0.85 });
  const facing = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
  // BoxGeometry の面の順：+x, -x, +y, -y, +z, -z
  const mats = [plain, plain, roof, roof, front === '+z' ? facing : plain, front === '-z' ? facing : plain];
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
  m.position.set(x0 + w / 2, h / 2, z0 + d / 2);
  m.castShadow = true;
  m.receiveShadow = true;
  world.scene.add(m);
  world.colliders.push({ minX: x0, maxX: x0 + w, minZ: z0, maxZ: z0 + d });

  // 店先のひさし（縞）
  if (Math.random() < 0.7) {
    const groundTop = Math.min(h * 1.2 / (floors + 0.6), 2.9);
    const colors = pick([[0xb3261e, 0xf4f1e8], [0x1e5b8c, 0xf4f1e8], [0x2e7d32, 0xf4f1e8], [0x8a5a00, 0xf1e6c8]]);
    const aw = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.06, 0.9),
      new THREE.MeshStandardMaterial({ map: awningTex(colors), roughness: 0.8 }));
    const outZ = front === '+z' ? z0 + d + 0.45 : z0 - 0.45;
    aw.position.set(x0 + w / 2, groundTop - 0.1, outZ);
    aw.rotation.x = front === '+z' ? 0.12 : -0.12;
    aw.castShadow = true;
    world.scene.add(aw);
  }

  // 屋上のエアコンの室外機
  if (Math.random() < 0.6) {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.5), new THREE.MeshStandardMaterial({ color: 0xdedede, roughness: 0.6 }));
    ac.position.set(x0 + rnd(1, w - 1), h + 0.3, z0 + d / 2);
    ac.castShadow = true;
    world.scene.add(ac);
  }
  return m;
}

function addTree(world, x, z) {
  const g = makeTree();
  g.position.set(x, 0, z);
  world.scene.add(g);
  world.colliders.push({ minX: x - 0.25, maxX: x + 0.25, minZ: z - 0.25, maxZ: z + 0.25 });
}

function addLamp(world, x, z) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 5.2, 8), new THREE.MeshStandardMaterial({ color: 0x59606a, metalness: 0.6, roughness: 0.5 }));
  pole.position.y = 2.6;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.3), new THREE.MeshStandardMaterial({ color: 0x2b2f35, roughness: 0.6 }));
  head.position.set(0.25, 5.2, 0);
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.24), new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffd98a, emissiveIntensity: 0.6 }));
  bulb.position.set(0.25, 5.13, 0);
  g.add(pole, head, bulb);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.position.set(x, 0, z);
  world.scene.add(g);
  world.colliders.push({ minX: x - 0.15, maxX: x + 0.15, minZ: z - 0.15, maxZ: z + 0.15 });
}

// 電柱と電線（電線は道の上を渡す）
function addUtilityPoles(world, z, xs) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 1 });
  for (const x of xs) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 8, 8), mat);
    pole.position.set(x, 4, z);
    pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.12), mat);
    arm.position.set(x, 7.2, z);
    arm.castShadow = true;
    world.scene.add(pole, arm);
    world.colliders.push({ minX: x - 0.2, maxX: x + 0.2, minZ: z - 0.2, maxZ: z + 0.2 });
  }
  const pts = [];
  for (let i = 0; i < xs.length - 1; i++) {
    for (const dz of [-0.6, 0, 0.6]) {
      pts.push(new THREE.Vector3(xs[i], 7.1, z + dz), new THREE.Vector3(xs[i + 1], 7.1, z + dz));
    }
  }
  if (pts.length) {
    const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x222222 }));
    world.scene.add(line);
  }
}

// 駐車（長い方向は x 軸）
function addParked(world, x, z, color) {
  const car = world.makeCar(color);
  car.rotation.y = Math.PI / 2;
  car.position.set(x, 0, z);
  return car;
}

export function buildCity(world) {
  const s = world.scene;
  // 歩道の縁石（歩道と車道の境）
  world.block(-22, 22, 0, 0.14, 9.8, 10.0, 0xb8b4a8, { collide: false });
  world.block(-22, 22, 0, 0.14, 20.0, 20.2, 0xb8b4a8, { collide: false });
  // 遠い側の歩道
  world.block(-22, 22, 0, 0.03, 20.2, 22, 0xd9d4c7, { collide: false, shadow: false });

  // 車道の中央線（破線）
  for (let x = -21; x < 21; x += 5) {
    world.block(x, x + 2.5, 0, 0.04, 14.85, 15.15, 0xf2f2ee, { collide: false, shadow: false });
  }
  // 車道の端の白線
  world.block(-22, 22, 0, 0.035, 10.4, 10.6, 0xeeeeea, { collide: false, shadow: false });
  world.block(-22, 22, 0, 0.035, 19.4, 19.6, 0xeeeeea, { collide: false, shadow: false });

  // 店の両側の建物（店の向かい側は商店街の続き）
  const frontZ = -4.5, depth = 10;
  for (const [a, b] of [[8, 60], [-60, -8]]) {
    let x = a;
    while (x < b - 0.5) {
      const rest = b - x;
      const w = rest <= 9 ? rest : rnd(6, 9);
      addBuilding(world, x, frontZ - depth, w, depth, pick([2, 2, 3, 3, 3, 4, 5]), '+z');
      x += w;
    }
  }
  // 車道の向こう側の建物
  let x = -60;
  while (x < 59.5) {
    const rest = 60 - x;
    const w = rest <= 9 ? rest : rnd(6, 9);
    addBuilding(world, x, 22.4, w, 10, pick([2, 3, 3, 4]), '-z');
    x += w;
  }

  // 街路樹（歩道の車道側）
  for (let tx = -19; tx <= 19; tx += 7.5) {
    if (tx < -14) continue;                 // ガソリンスタンドの前は除く
    addTree(world, tx, 8.4);
  }
  // 街灯
  for (let lx = -18; lx <= 18; lx += 12) addLamp(world, lx, 9.2);
  for (let lx = -12; lx <= 12; lx += 24) addLamp(world, lx, -2.8);

  // 電柱と電線（歩道の店の側と、向こう側）
  addUtilityPoles(world, -3.2, [-18, -2, 14, 30]);
  addUtilityPoles(world, 21.2, [-26, -10, 6, 22]);

  // 自販機
  for (const vx of [17, -9]) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.8), new THREE.MeshStandardMaterial({ color: pick([0x2e86c1, 0xc0392b, 0xecf0f1]), roughness: 0.4 }));
    v.position.set(vx, 0.9, 8.0);
    v.castShadow = true;
    s.add(v);
    world.colliders.push({ minX: vx - 0.45, maxX: vx + 0.45, minZ: 7.6, maxZ: 8.4 });
  }

  // 駐車中の車（道の端）
  addParked(world, -4, 11.2, 0x7f8c8d);
  addParked(world, 14, 11.2, 0xecf0f1);
  addParked(world, 3, 18.8, 0x1f3a5f);
  addParked(world, -16, 18.8, 0xa04000);
}
