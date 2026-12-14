// 街の質感と小物。参考：東京の下町の商店街（谷中銀座・高円寺の類）。
// 車道はアスファルト（補修の継ぎ、タイヤの筋、摩耗した白線）、縁石と側溝、街路の雨水ますの蓋、
// 歩道は不規則な舗装タイル（ひび・ガムのしみ）、車道側は点字ブロック、マンホール。
// 店先に自転車・野菜の箱・植木鉢・ゴミ箱・店の看板・のぼり、街路樹は葉の塊を重ねる。
import * as THREE from 'three';
import { tactile, roofTile, plaster } from './textures.js';
import gravelUrl from './assets/tex/street_gravel.png';
import roadUrl from './assets/tex/asphalt_road.png';
import roadPatchUrl from './assets/tex/road_patch.png';
import walkUrl from './assets/tex/paving_walk.png';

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

// 画像ファイルを、繰り返し付きのテクスチャにする（sRGB）
function fileTex(url, rep) {
  const t = new THREE.TextureLoader().load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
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

// 平らな面（地面に寝かせた長方形）
function flatPlane(world, x0, x1, z0, z1, y, mat) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  m.receiveShadow = true;
  world.scene.add(m);
  return m;
}

// 直方体（座標の最小と最大で指定）
function block(world, x0, x1, y0, y1, z0, z1, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.receiveShadow = true;
  m.castShadow = true;
  world.scene.add(m);
  return m;
}

// 上に重ねる透明な絵（車線の白線、道の補修の絵）。少し浮かせて、面のちらつきを防ぐ
function overlayMat(map) {
  return new THREE.MeshStandardMaterial({
    map, transparent: true, depthWrite: false, roughness: 0.97,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

// 白線：点線は一本ごとに濃さが違い、途切れたものもある（摩耗）。実線は塗りむらのある帯
function markingTex(dashed) {
  return canvasTex(1024, 32, (g, w) => {
    g.fillStyle = '#e4e1d6';
    if (dashed) {
      for (let x = 0; x < w;) {
        const len = rnd(22, 30);
        g.globalAlpha = rnd(0.15, 0.9);
        if (Math.random() > 0.08) g.fillRect(x, 8, len, 16);   // たまに消えている
        x += len + rnd(30, 42);
      }
    } else {
      for (let x = 0; x < w; x += 24) {
        g.globalAlpha = rnd(0.2, 0.8);
        g.fillRect(x, 8, 24, 16);
      }
    }
    g.globalAlpha = 1;
  });
}

// 雨水ますの蓋（側溝の上）：鉄のすのこ
const grateTex = () => canvasTex(128, 64, (g, w, h) => {
  g.fillStyle = '#3a3d43'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#7a7f87';
  for (let y = 6; y < h - 4; y += 8) g.fillRect(4, y, w - 8, 4);   // すのこの板
  g.strokeStyle = '#5b6068'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
});

// マンホールの蓋：細かい滑り止めの筋（斜めの肋）
const coverTex = () => canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#5f646b'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#8c929a'; g.lineWidth = 5;
  for (let k = -2; k <= 10; k++) {
    g.beginPath(); g.moveTo(k * 18, 0); g.lineTo(k * 18 + 70, h); g.stroke();
  }
  g.strokeStyle = '#4a4e55'; g.lineWidth = 3;
  for (let k = -2; k <= 10; k++) {
    g.beginPath(); g.moveTo(k * 18 + 6, 0); g.lineTo(k * 18 + 76, h); g.stroke();
  }
});

// 街の地面（都会の範囲）と、道・縁石・側溝・歩道・点字ブロック・マンホール・小物
export function dressStreet(world) {
  // 商店街の外は土と草（舗装は道と歩道だけ。広場にしない）
  // 地面は砂利（street_gravel.png は 1 m 分の絵。4 m ごとに繰り返す）
  const gravel = new THREE.TextureLoader().load(gravelUrl);
  gravel.wrapS = gravel.wrapT = THREE.RepeatWrapping;
  gravel.repeat.set(100, 100);
  gravel.colorSpace = THREE.SRGBColorSpace;
  gravel.anisotropy = 8;
  const ground = new THREE.MeshStandardMaterial({ map: gravel, roughness: 1 });
  flatPlane(world, -200, 200, -200, 200, -0.05, ground);

  // 車道：基本の絵（16 × 1.8 回の繰り返し）と、別の周期の補修・タイヤの筋（31 m で 4 回）
  const road = new THREE.MeshStandardMaterial({ map: fileTex(roadUrl, [16, 1.8]), roughness: 0.97 });
  flatPlane(world, -62, 62, -2.2, 7.0, 0.03, road);                    // 車道（約9m）
  flatPlane(world, -62, 62, -2.2, 7.0, 0.033, overlayMat(fileTex(roadPatchUrl, [4, 1])));

  // 側溝（コンクリートの樋）と縁石（歩道より 12 cm 高い段）
  const gutterMat = new THREE.MeshStandardMaterial({ color: 0x6a6a66, roughness: 0.9 });
  flatPlane(world, -62, 62, -2.2, -1.75, 0.04, gutterMat);             // 北側の側溝
  flatPlane(world, -62, 62, 6.45, 6.8, 0.04, gutterMat);               // 南側の側溝
  const kerbMat = new THREE.MeshStandardMaterial({ color: 0xb9b6ad, roughness: 0.9 });
  block(world, -62, 62, 0, 0.15, -2.4, -2.2, kerbMat);                 // 北の縁石
  block(world, -62, 62, 0, 0.15, 6.8, 7.0, kerbMat);                   // 南の縁石

  // 雨水ますの蓋：側溝の上に 8 m おき
  const grate = new THREE.MeshStandardMaterial({ map: grateTex(), roughness: 0.6, metalness: 0.5 });
  for (let x = -56; x <= 56; x += 8) {
    for (const z of [-1.97, 6.6]) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), grate);
      g.rotation.x = -Math.PI / 2; g.position.set(x, 0.06, z);
      g.receiveShadow = true;
      world.scene.add(g);
    }
  }

  // 白線：車線の中央（点線）と、側溝の外の実線（摩耗で薄い）
  flatPlane(world, -62, 62, 2.35, 2.47, 0.036, overlayMat(markingTex(true)));
  flatPlane(world, -62, 62, -1.7, -1.55, 0.036, overlayMat(markingTex(false)));
  flatPlane(world, -62, 62, 6.1, 6.25, 0.036, overlayMat(markingTex(false)));

  // 歩道：50 cm 格子の不規則な舗装（4 m の絵を 31 回、奥行きは歩道の幅に合わせる）
  const walkN = new THREE.MeshStandardMaterial({ map: fileTex(walkUrl, [31, 2.1 / 4]), roughness: 0.95 });
  flatPlane(world, -62, 62, -4.5, -2.4, 0.03, walkN);                  // 北側の歩道（店の前）
  const walkS = new THREE.MeshStandardMaterial({ map: fileTex(walkUrl, [31, 2.0 / 4]), roughness: 0.95 });
  flatPlane(world, -62, 62, 7.0, 9.0, 0.03, walkS);                    // 南側の歩道（店の前）
  const tact = new THREE.MeshStandardMaterial({ map: tactileTex([44, 1]), roughness: 0.6 });
  flatPlane(world, -62, 62, 7.05, 7.35, 0.035, tact);                  // 点字ブロック（縁石の内側）

  // マンホール：少し明るい鉄の蓋、細い溝（くぼみの輪）、滑り止めの筋
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.7, roughness: 0.4 });
  const gapMat = new THREE.MeshStandardMaterial({ color: 0x1d1f23, roughness: 0.8 });
  const coverMat = new THREE.MeshStandardMaterial({ map: coverTex(), metalness: 0.5, roughness: 0.45 });
  for (const [x, z] of [[-6, 1.5], [12, 3.0], [3, -0.6]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.46, 32), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.05, z);
    const gap = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.38, 32), gapMat);
    gap.rotation.x = -Math.PI / 2; gap.position.set(x, 0.052, z);
    const cover = new THREE.Mesh(new THREE.CircleGeometry(0.36, 32), coverMat);
    cover.rotation.x = -Math.PI / 2; cover.position.set(x, 0.056, z);
    world.scene.add(ring, gap, cover);
  }

  // 店先の小物（店の前の歩道）
}
