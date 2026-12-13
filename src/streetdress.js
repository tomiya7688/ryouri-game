// 街の質感と小物。参考：東京の下町の商店街（谷中銀座・高円寺の類）。
// 道路はアスファルトの補修痕、歩道は舗装タイル、車道側は点字ブロック、マンホール。
// 店先に自転車・野菜の箱・植木鉢・ゴミ箱・店の看板・のぼり、街路樹は葉の塊を重ねる。
import * as THREE from 'three';
import { asphalt, paving, tactile, roofTile, plaster } from './textures.js';

export { plaster };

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
  return asphalt(rep);
}

// 舗装タイル（50cm 格子、4m × 4m を1枚に）
export function pavingTex(rep) {
  return paving(rep);
}

// 点字ブロック（黄色の地に点の突起）
export function tactileTex(rep) {
  return tactile(rep);
}

// 瓦屋根（灰色の波の列）
export function tileRoofTex(rep, base) {
  return roofTile(rep);
}

// 日よけ（縞）
export function awningTex(colors) {
  return canvasTex(256, 64, (g, w, h) => {
    const n = 8, s = w / n;
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? colors[0] : colors[1]; g.fillRect(i * s, 0, s, h); }
  });
}

// のぼり（縦長の旗に文字）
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
}
