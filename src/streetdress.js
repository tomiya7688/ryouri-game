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
import yardUrl from './assets/tex/yard_ground.png';
import yardGravelUrl from './assets/tex/yard_gravel.png';
import { dressBackground } from './background.js';
import { loadFarTown } from './fartown.js';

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

// 画像ファイルを、繰り返し付きのテクスチャにする（sRGB）。
// 開始位置は乱数でずらす（同じ模様の繰り返しが目立たないように）。歩道は目地の向きを保つため x だけずらす
function fileTex(url, rep, off = [Math.random(), Math.random()]) {
  const t = new THREE.TextureLoader().load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  t.offset.set(off[0], off[1]);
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

// 地面の大きな濃淡（頂点色）：数十 m の周期でゆるく明暗が変わる（±8% ほど）。絵の繰り返しを崩す
function toneFn() {
  const p = [rnd(0, 6.3), rnd(0, 6.3), rnd(0, 6.3)];
  return (x, z) => 1 + 0.05 * Math.sin(x * 0.09 + p[0]) * Math.cos(z * 0.07 + p[1]) + 0.035 * Math.sin((x + z) * 0.23 + p[2]);
}

// 草地の面：4 m ごとに頂点を置き、その頂点に濃淡を入れる（平らな一色にしない）
function groundPlane(world, x0, x1, z0, z1, y, map) {
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.max(1, Math.round((x1 - x0) / 4)), Math.max(1, Math.round((z1 - z0) / 4)));
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const tone = toneFn();
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (let i = 0; i < pos.count; i++) {
    const t = tone(cx + pos.getX(i), cz - pos.getY(i));   // 寝かせた面：ローカル y は世界の -z
    col[i * 3] = t; col[i * 3 + 1] = t; col[i * 3 + 2] = t;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1 }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(cx, y, cz);
  m.receiveShadow = true;
  world.scene.add(m);
  return m;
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

// 排水の汚れ（車道の縁の黒い筋）：横長の絵。縁に沿って、長さの違う筋を重ねる
const drainTex = () => canvasTex(2048, 64, (g, w, h) => {
  for (let k = 0; k < 70; k++) {
    let y = rnd(0, h);
    const len = rnd(80, 700);
    g.strokeStyle = pick(['#1b1c1f', '#2a2b2e', '#141517']);
    g.globalAlpha = rnd(0.1, 0.4);
    g.lineWidth = rnd(1, 4);
    g.beginPath();
    g.moveTo(rnd(-40, w), y);
    for (let x = 0; x < len; x += 14) { y = Math.min(h, Math.max(0, y + rnd(-1.2, 1.2))); g.lineTo(rnd(0, w), y); }
    g.stroke();
  }
  g.globalAlpha = 1;
});

// 縁石の天端：少し明るい塗り、欠けた所の暗い点
const kerbTopTex = () => canvasTex(2048, 32, (g, w, h) => {
  g.fillStyle = 'rgba(236,234,228,0.3)'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 50; k++) {
    g.fillStyle = pick(['rgba(92,90,84,0.5)', 'rgba(120,118,110,0.4)']);
    g.beginPath(); g.arc(rnd(0, w), rnd(0, h), rnd(1.5, 4), 0, Math.PI * 2); g.fill();
  }
});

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

// 車道と歩道の境目（z）。歩道は両側とも 3.0 m、車道は約 6.6 m。
// 建物の正面は北 z=-4.5、南 z=9.0 にある（layout）。その間（13.5 m）に歩道・縁石・側溝・車道を収める。
export const ROAD_N = -1.05;   // 北の側溝の南端（車道の北の縁）
export const ROAD_S = 5.55;    // 南の側溝の北端（車道の南の縁）
const WALK_N = [-4.5, -1.5];   // 北の歩道（店の前）3.0 m
const WALK_S = [6.0, 9.0];     // 南の歩道 3.0 m
const KERB_N = [-1.5, -1.3];   // 北の縁石（歩道と側溝の間）
const KERB_S = [5.8, 6.0];     // 南の縁石
const GUTTER_N = [-1.3, -1.05];
const GUTTER_S = [5.55, 5.8];
const ROAD_LEN = ROAD_S - ROAD_N;

// 駐車場の白線（ベイ）を、地面の上に描いた絵。canvas の 1 px = 2.5 cm（40 px/m）
function bayMarkingTex(x0, x1, z0, z1, xs, zTop, zBot) {
  const ppm = 40;
  return canvasTex(Math.round((x1 - x0) * ppm), Math.round((z1 - z0) * ppm), (g) => {
    g.fillStyle = '#e8e6dc';
    const lw = 0.14 * ppm;
    for (const x of xs) g.fillRect((x - x0) * ppm - lw / 2, (zTop - z0) * ppm, lw, (zBot - zTop) * ppm);
    g.fillRect((xs[0] - x0) * ppm, (zTop - z0) * ppm - lw / 2, (xs[xs.length - 1] - xs[0]) * ppm, lw);
  });
}

// 駐車場（西側の空き地）：アスファルトの床と、等間隔の白線（ベイ）。床は平ら（車道と同じ高さ）
export function dressParkingLot(world, x0, x1, z0, z1, xs, zTop, zBot) {
  const asph = new THREE.MeshStandardMaterial({ map: fileTex(roadUrl, [(x1 - x0) / 7.75, (z1 - z0) / 5.1]), roughness: 0.97 });
  flatPlane(world, x0, x1, z0, z1, 0.03, asph);
  flatPlane(world, x0, x1, z0, z1, 0.036, overlayMat(bayMarkingTex(x0, x1, z0, z1, xs, zTop, zBot)));
}

const curbMaterial = () => new THREE.MeshStandardMaterial({ color: 0xb9b6ad, roughness: 0.9 });

// 街の地面（都会の範囲）と、道・縁石・側溝・歩道・点字ブロック・マンホール・小物
export function dressStreet(world) {
  loadFarTown(world);
  // 商店街の外は土と草（舗装は道と歩道だけ。広場にしない）
  // 地面は砂利（street_gravel.png は 1 m 分の絵。4 m ごとに繰り返す）
  const gravel = new THREE.TextureLoader().load(gravelUrl);
  gravel.wrapS = gravel.wrapT = THREE.RepeatWrapping;
  gravel.repeat.set(100, 100);
  gravel.colorSpace = THREE.SRGBColorSpace;
  gravel.anisotropy = 8;
  const ground = new THREE.MeshStandardMaterial({ map: gravel, roughness: 1 });
  flatPlane(world, -200, 200, -200, 200, -0.05, ground);

  // 街の外（北の店の裏、西の端）は草地。砂利の黒い面を見せない。
  // 縁石で街と区切る：北は店の裏の線（z -4.5）、西は街の端（x -62）。駐車場の入口（x -62..-40）は空けておく
  // 草地：8 m の絵（草、黄緑の乾いた草の斑、少しの土）を繰り返し、頂点で大きな濃淡を入れる
  const grassRep = (x0, x1, z0, z1) => fileTex(yardUrl, [(x1 - x0) / 8, (z1 - z0) / 8]);
  // 北の店の足元（z -5.0..-4.5）は歩道と同じ舗装の帯にする。店の壁が歩道の縁より奥にあると、
  // その隙間から草の面が見えて、店の前の緑の筋になるため（草は z -5.0 より外だけ）
  const apron = new THREE.MeshStandardMaterial({ map: fileTex(walkUrl, [31, 0.125], [Math.random(), 0]), roughness: 0.95 });
  flatPlane(world, -62, 62, -5.0, -4.5, 0.03, apron);
  groundPlane(world, -200, 200, -200, -5.0, -0.02, grassRep(-200, 200, -200, -5.0));   // 北の外（店の裏）
  groundPlane(world, -200, -62, -4.5, 200, -0.02, grassRep(-200, -62, -4.5, 200));      // 西の外
  // 西の縁（駐車場の外側）：白っぽい砂利の帯（縁石の外、幅 3.8 m）
  const gravelEdge = new THREE.MeshStandardMaterial({ map: fileTex(yardGravelUrl, [3.8, 23]), roughness: 1 });
  flatPlane(world, -66, -62.2, -14, 9, -0.01, gravelEdge);
  block(world, -62.2, -62, 0, 0.12, -14, 9, curbMaterial());            // 西の縁石（駐車場の西側も含む）
  block(world, -40, 8, 0, 0.12, -4.7, -4.5, curbMaterial());            // 北の縁石（店の裏の線）

  // 車道：基本の絵（16 × 1.8 回の繰り返し）と、別の周期の補修・タイヤの筋（31 m で 4 回）。
  // 絵の 1 回の大きさは、前の 9.2 m 幅のときと同じにする（縦方向の繰り返しだけ幅に合わせる）
  const road = new THREE.MeshStandardMaterial({ map: fileTex(roadUrl, [16, 1.8 * ROAD_LEN / 9.2]), roughness: 0.97 });
  flatPlane(world, -62, 62, ROAD_N, ROAD_S, 0.03, road);                 // 車道（約6.6m）
  flatPlane(world, -62, 62, ROAD_N, ROAD_S, 0.033, overlayMat(fileTex(roadPatchUrl, [4, ROAD_LEN / 9.2])));
  // 車道と側溝の境の排水の汚れ（車道側 0.4 m）
  flatPlane(world, -62, 62, ROAD_N, ROAD_N + 0.4, 0.0395, overlayMat(drainTex()));
  flatPlane(world, -62, 62, ROAD_S - 0.4, ROAD_S, 0.0395, overlayMat(drainTex()));

  // 側溝（コンクリートの樋）と縁石（歩道より 15 cm 高い段）
  const gutterMat = new THREE.MeshStandardMaterial({ color: 0x6a6a66, roughness: 0.9 });
  flatPlane(world, -62, 62, GUTTER_N[0], GUTTER_N[1], 0.04, gutterMat);  // 北側の側溝
  flatPlane(world, -62, 62, GUTTER_S[0], GUTTER_S[1], 0.04, gutterMat);  // 南側の側溝
  const kerbMat = new THREE.MeshStandardMaterial({ color: 0xb9b6ad, roughness: 0.9 });
  block(world, -62, 62, 0, 0.15, KERB_N[0], KERB_N[1], kerbMat);         // 北の縁石
  block(world, -62, 62, 0, 0.15, KERB_S[0], KERB_S[1], kerbMat);         // 南の縁石
  flatPlane(world, -62, 62, KERB_N[0], KERB_N[1], 0.152, overlayMat(kerbTopTex()));   // 北の縁石の天端
  flatPlane(world, -62, 62, KERB_S[0], KERB_S[1], 0.152, overlayMat(kerbTopTex()));   // 南の縁石の天端

  // 雨水ますの蓋：側溝の上に 8 m おき
  const grate = new THREE.MeshStandardMaterial({ map: grateTex(), roughness: 0.6, metalness: 0.5 });
  for (let x = -56; x <= 56; x += 8) {
    for (const z of [(GUTTER_N[0] + GUTTER_N[1]) / 2, (GUTTER_S[0] + GUTTER_S[1]) / 2]) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), grate);
      g.rotation.x = -Math.PI / 2; g.position.set(x, 0.06, z);
      g.receiveShadow = true;
      world.scene.add(g);
    }
  }

  // 白線：車線の中央（点線）と、側溝の外の実線（摩耗で薄い）
  const mid = (ROAD_N + ROAD_S) / 2;
  flatPlane(world, -62, 62, mid - 0.06, mid + 0.06, 0.036, overlayMat(markingTex(true)));
  flatPlane(world, -62, 62, ROAD_N + 0.1, ROAD_N + 0.25, 0.036, overlayMat(markingTex(false)));
  flatPlane(world, -62, 62, ROAD_S - 0.4, ROAD_S - 0.25, 0.036, overlayMat(markingTex(false)));

  // 歩道：50 cm 格子の真っ直ぐな舗装（4 m の絵を 31 回、奥行き 3.0 m は 4 m の絵の 0.75 回分）
  const walkN = new THREE.MeshStandardMaterial({ map: fileTex(walkUrl, [31, 0.75], [Math.random(), 0]), roughness: 0.95 });
  flatPlane(world, -62, 62, WALK_N[0], WALK_N[1], 0.03, walkN);        // 北側の歩道（店の前）
  const walkS = new THREE.MeshStandardMaterial({ map: fileTex(walkUrl, [31, 0.75], [Math.random(), 0]), roughness: 0.95 });
  flatPlane(world, -62, 62, WALK_S[0], WALK_S[1], 0.03, walkS);        // 南側の歩道（店の前）
  const tact = new THREE.MeshStandardMaterial({ map: tactileTex([44, 1]), roughness: 0.6 });
  flatPlane(world, -62, 62, KERB_S[1] + 0.05, KERB_S[1] + 0.35, 0.035, tact);   // 点字ブロック（縁石の内側）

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

  // 街の外の遠くの地面の濃淡と町並み（src/background.js）。当たり判定は付けない
  dressBackground(world);
}
