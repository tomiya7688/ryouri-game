// 街の質感と小物。参考：東京の下町の商店街（谷中銀座・高円寺の類）。
// 道路はアスファルトの補修痕、歩道は舗装タイル、車道側は点字ブロック、マンホール。
// 店先に自転車・野菜の箱・植木鉢・ゴミ箱・店の看板・のぼり、街路樹は葉の塊を重ねる。
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

function canvasTex(w, h, draw, rep = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function speckle(g, w, h, n, colors, rMin, rMax) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = pick(colors); g.globalAlpha = rnd(0.08, 0.35);
    g.beginPath(); g.arc(rnd(0, w), rnd(0, h), rnd(rMin, rMax), 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
}

// アスファルト（4m × 4m を1枚に）
export function asphaltTex(rep) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#3b3e44'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 2600, ['#575b61', '#2a2c30', '#6c7076'], 0.5, 1.7);
    for (let i = 0; i < 7; i++) {           // 補修の痕（黒いタール）
      g.fillStyle = '#1b1d20'; g.globalAlpha = 0.4;
      g.beginPath(); g.ellipse(rnd(0, w), rnd(0, h), rnd(18, 55), rnd(6, 18), rnd(0, 3), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    g.strokeStyle = '#26282c'; g.lineWidth = 2; g.globalAlpha = 0.6;   // 継ぎ目
    g.beginPath(); g.moveTo(0, rnd(0, h)); g.lineTo(w, rnd(0, h)); g.stroke();
    g.beginPath(); g.moveTo(rnd(0, w), 0); g.lineTo(rnd(0, w), h); g.stroke();
    g.globalAlpha = 1;
  }, rep);
}

// 舗装タイル（50cm 格子、4m × 4m を1枚に）
export function pavingTex(rep) {
  return canvasTex(512, 512, (g, w, h) => {
    const n = 8, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const t = rnd(-8, 8) | 0;
      g.fillStyle = `rgb(${199 + t},${195 + t},${184 + t})`;
      g.fillRect(i * s, j * s, s, s);
    }
    speckle(g, w, h, 900, ['#8f8a7e', '#e4e0d6'], 0.5, 1.4);
    g.strokeStyle = '#8f8a7e'; g.lineWidth = 3;             // 目地
    for (let i = 0; i <= n; i++) {
      g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, h); g.stroke();
      g.beginPath(); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke();
    }
  }, rep);
}

// 点字ブロック（黄色の地に点の突起）
export function tactileTex(rep) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#e8c326'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const cx = 16 + x * 32, cy = 16 + y * 32;
      g.fillStyle = '#b8920f'; g.beginPath(); g.arc(cx + 1.5, cy + 1.5, 7, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff09a'; g.beginPath(); g.arc(cx, cy, 7, 0, Math.PI * 2); g.fill();
    }
  }, rep);
}

// 瓦屋根（灰色の波の列）
export function tileRoofTex(rep, base) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const row = 16;
    for (let y = 0, r = 0; y < h; y += row, r++) {
      for (let x = (r % 2) * 16 - 16; x < w; x += 32) {
        g.fillStyle = r % 2 ? '#3f434a' : '#5a5f67';
        g.beginPath(); g.arc(x + 16, y + row, 16, Math.PI, 0); g.fill();
      }
    }
    speckle(g, w, h, 300, ['#2e3238', '#7a7f87'], 0.5, 1.2);
  }, rep);
}

// 日よけ（縞）
export function awningTex(colors) {
  return canvasTex(256, 64, (g, w, h) => {
    const n = 8, s = w / n;
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? colors[0] : colors[1]; g.fillRect(i * s, 0, s, h); }
  });
}

// のぼり（縦長の旗に文字）
function nobori(world, x, z, text, color) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.6, 6), new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.5, roughness: 0.4 }));
  pole.position.y = 1.8;
  const tex = canvasTex(128, 320, (c, w, h) => {
    c.fillStyle = color; c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff'; c.font = 'bold 44px "Noto Sans JP", "Hiragino Sans", sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    [...text].forEach((ch, i) => c.fillText(ch, w / 2, 50 + i * 56));
  });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.9), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide }));
  flag.position.set(0.4, 2.6, 0);
  g.add(pole, flag);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.position.set(x, 0, z);
  world.scene.add(g);
}

function bicycle(world, x, z, color) {
  const g = new THREE.Group();
  const tyre = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.9 });
  const frame = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.2 });
  for (const dx of [-0.5, 0.5]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.025, 6, 16), tyre);
    wheel.position.set(dx, 0.33, 0);
    g.add(wheel);
  }
  const bar = (len, x0, y0, rot) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.05), frame);
    m.position.set(x0, y0, 0); m.rotation.z = rot; g.add(m);
  };
  bar(0.75, -0.05, 0.6, 0.2);     // 三角のフレーム
  bar(0.55, 0.15, 0.62, -0.3);
  bar(0.6, 0.0, 0.42, 0);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.12), new THREE.MeshStandardMaterial({ color: 0x222222 }));
  seat.position.set(-0.36, 0.85, 0); g.add(seat);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.04), frame);
  handle.position.set(0.42, 0.82, 0); g.add(handle);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  g.position.set(x, 0, z);
  g.rotation.y = rnd(-0.25, 0.25);
  world.scene.add(g);
}

function crates(world, x, z) {
  const cols = [0xe8a33a, 0x6fae4a, 0xf2f2ee, 0xd96b3a];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.42), new THREE.MeshStandardMaterial({ color: pick(cols), roughness: 0.9 }));
    b.position.set(x + i * 0.62, 0.15 + j * 0.31, z);
    b.castShadow = true; b.receiveShadow = true;
    world.scene.add(b);
  }
  world.colliders.push({ minX: x - 0.3, maxX: x + 0.92, minZ: z - 0.22, maxZ: z + 0.22 });
}

function planter(world, x, z) {
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.32, 10), new THREE.MeshStandardMaterial({ color: 0xa0522d, roughness: 0.9 }));
  pot.position.set(x, 0.16, z);
  const leaf = new THREE.MeshStandardMaterial({ color: pick([0x3f7f3a, 0x5d9b45, 0x2f6b34]), roughness: 0.95, flatShading: true });
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(rnd(0.2, 0.32), 1), leaf);
    b.position.set(x + rnd(-0.1, 0.1), 0.55 + rnd(0, 0.15), z + rnd(-0.1, 0.1));
    b.castShadow = true;
    world.scene.add(b);
  }
  pot.castShadow = true;
  world.scene.add(pot);
  world.colliders.push({ minX: x - 0.22, maxX: x + 0.22, minZ: z - 0.22, maxZ: z + 0.22 });
}

function bin(world, x, z, color) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 0.5), new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
  b.position.set(x, 0.4, z); b.castShadow = true;
  world.scene.add(b);
  world.colliders.push({ minX: x - 0.25, maxX: x + 0.25, minZ: z - 0.25, maxZ: z + 0.25 });
}

// A 型看板（店先の立て看板）
function aBoard(world, x, z, text) {
  const tex = canvasTex(128, 160, (c, w, h) => {
    c.fillStyle = '#1e1e1e'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f7f3e6'; c.font = 'bold 26px "Noto Sans JP", "Hiragino Sans", sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    text.split('\n').forEach((line, i) => c.fillText(line, w / 2, 40 + i * 40));
  });
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.9 });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.85, 0.03), [wood, wood, wood, wood, face, face]);
    p.position.set(x, 0.42, z);
    p.rotation.x = s * 0.22;
    p.castShadow = true;
    world.scene.add(p);
  }
  world.colliders.push({ minX: x - 0.3, maxX: x + 0.3, minZ: z - 0.15, maxZ: z + 0.15 });
}

// 街路樹：葉の塊を重ねる（単純な1つの球にしない）
export function makeTree() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 2.6, 7), new THREE.MeshStandardMaterial({ color: 0x5b4330, roughness: 1 }));
  trunk.position.y = 1.3;
  g.add(trunk);
  const leaves = [0x4f8f3a, 0x5d9b45, 0x3f7f3a, 0x6aa84f, 0x2f6b34].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true }));
  for (let i = 0; i < 7; i++) {
    const r = rnd(0.45, 0.85);
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), pick(leaves));
    s.position.set(rnd(-0.6, 0.6), rnd(2.9, 3.9), rnd(-0.6, 0.6));
    g.add(s);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function flatPlane(world, x0, x1, z0, z1, y, mat) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  m.receiveShadow = true;
  world.scene.add(m);
  return m;
}

// 街の地面（都会の範囲）と、道・歩道・点字ブロック・マンホール・小物
export function dressStreet(world) {
  const pave = new THREE.MeshStandardMaterial({ map: pavingTex([50, 25]), roughness: 0.95 });
  flatPlane(world, -100, 100, -60, 40, -0.05, pave);                   // 都会の舗装
  const road = new THREE.MeshStandardMaterial({ map: asphaltTex([11, 2.5]), roughness: 0.97 });
  flatPlane(world, -22, 22, 10, 20, 0.03, road);                       // 車道
  const walk = new THREE.MeshStandardMaterial({ map: pavingTex([11, 3.5]), roughness: 0.95 });
  flatPlane(world, -22, 22, -4, 9.8, 0.03, walk);                      // 店側の歩道
  flatPlane(world, -22, 22, 20.2, 22, 0.03, walk);                     // 向こう側の歩道
  const tact = new THREE.MeshStandardMaterial({ map: tactileTex([44, 1]), roughness: 0.6 });
  flatPlane(world, -22, 22, 8.9, 9.5, 0.035, tact);                    // 点字ブロック（縁石の前）

  const manhole = new THREE.MeshStandardMaterial({ color: 0x2c2e33, roughness: 0.5, metalness: 0.4 });
  for (const [x, z] of [[-6, 15], [12, 16.5], [3, 6.2]]) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.4, 18), manhole);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.045, z);
    world.scene.add(m);
  }

  // 店先の小物（店の前の歩道）
  bicycle(world, -19, 0.6, 0x2b5f8a);
  bicycle(world, 1.5, 1.2, 0xb8422e);
  bicycle(world, 15, 0.4, 0x3d3d3d);
  crates(world, -13, -3.2);
  crates(world, 6, -3.2);
  crates(world, 21, -3.2);
  for (const [x, z] of [[-9, -2.3], [10, -2.2], [17, -2.2], [-21, -2.3]]) planter(world, x, z);
  bin(world, 0.5, -3.4, 0x2f6f4f);
  bin(world, -4, -3.4, 0x2b5f8a);
  aBoard(world, -5, 2.5, '本日\n特売');
  aBoard(world, 13, 3.8, '鮮魚\n入荷');
  nobori(world, -20, -1.6, '特売', '#c0392b');
  nobori(world, 8, -1.2, '新米', '#1e5b8c');
  nobori(world, 19, -1.4, '豆腐', '#2e7d32');
}
