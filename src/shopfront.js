// player's restaurant (一膳食堂) exterior: a 2-storey 食堂兼住宅 with its own character.
// Ground floor: wood posts and a wood band, a lattice display window on the left, a small
// lattice window on the right, a noren-hung entrance, a dark-wood hanging sign, a lantern and
// a pavement A-board with today's menu. Upper floor: plaster with a narrow tall sash window with a half-open shutter (left),
// a wide low window with a flower box (right), and a small balcony in the middle whose rail is fine-barred on the left and solid on the right. Roof: tiled eave with a dark wood fascia. Awning: muted fabric with a steel bar.
// Visual only: nothing here adds to world.colliders, so the entrance stays walkable.
// Front face of the shop is z = -4 (street side is +z). The menu board position is kept as before.
import * as THREE from 'three';
import { plaster, roofTile } from './textures.js';

const WOOD = 0x553b29;
const WOOD_LIGHT = 0x8a6444;
const FRAME = 0x2f2620;     // 格子や枠は濃い木（白い枠の店とずらす）
const STEEL = 0x7d848b;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// 決まった乱数（同じ入力で同じ模様になる）
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// 直方体（x0..x1, y0..y1, z0..z1）。当たり判定には入れない
function box(scene, x0, x1, y0, y1, z0, z1, mat, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.castShadow = shadow;
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

// 暖簾（食 と 堂 を左右に分けて染める）
function norenTex(char) {
  return canvasTex(256, 224, (g, w, h) => {
    g.fillStyle = '#7d2a22'; g.fillRect(0, 0, w, h);          // 少しくすんだ藍のような赤
    g.fillStyle = '#4d1915'; g.fillRect(0, h - 16, w, 16);   // 裾の濃い縁
    g.fillStyle = '#efe4cc'; g.font = 'bold 150px "Noto Sans JP", "Hiragino Sans", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(char, w / 2, h / 2 - 8);
  });
}

// おしながき（壁に掛かる黒板風の札。位置は変えない）
function menuTex() {
  return canvasTex(340, 290, (g, w, h) => {
    g.fillStyle = '#2a2019'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#c9a25a'; g.lineWidth = 5; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#f1d88e'; g.font = 'bold 50px "Noto Sans JP", "Hiragino Sans", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('おしながき', w / 2, 46);
    g.fillStyle = '#f4efe4'; g.font = 'bold 32px "Noto Sans JP", "Hiragino Sans", sans-serif';
    g.textAlign = 'left';
    ['日替り定食', '焼魚定食', '肉じゃが定食', '味噌汁・小鉢'].forEach((s, i) => {
      g.fillText('・' + s, 30, 112 + i * 50);
    });
  });
}

// 置き看板（A 型の黒板）。本日の定食を書く
function boardTex() {
  return canvasTex(300, 456, (g, w, h) => {
    g.fillStyle = '#1f2623'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8f7a55'; g.lineWidth = 8; g.strokeRect(12, 12, w - 24, h - 24);
    g.fillStyle = '#e9dfc4'; g.font = 'bold 44px "Noto Sans JP", "Hiragino Sans", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('本日の定食', w / 2, 62);
    g.fillStyle = '#d7cdb2'; g.font = 'bold 34px "Noto Sans JP", "Hiragino Sans", sans-serif';
    g.textAlign = 'left';
    ['日替り定食', '焼魚定食', '味噌汁・小鉢'].forEach((s, i) => {
      g.fillText('・' + s, 40, 170 + i * 74);
    });
    g.fillStyle = '#8f7a55'; g.font = '26px "Noto Sans JP", "Hiragino Sans", sans-serif';
    g.textAlign = 'center';
    g.fillText('— 売切れ次第終了 —', w / 2, 410);
  });
}

// 木の看板（横長の板に木目。文字は店名 一膳食堂）
function hangingSignTex() {
  return canvasTex(768, 132, (g, w, h) => {
    const r = rng(7);
    g.fillStyle = '#5b3c22'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {               // 木目の筋
      const y = r() * h;
      g.strokeStyle = r() < 0.5 ? 'rgba(40,24,12,0.35)' : 'rgba(150,110,70,0.25)';
      g.lineWidth = 1 + r() * 2.5;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 10, w * 0.6, y + (r() - 0.5) * 10, w, y + (r() - 0.5) * 6);
      g.stroke();
    }
    g.strokeStyle = '#2b1a0c'; g.lineWidth = 10; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#f0dca0'; g.font = 'bold 106px "Noto Sans JP", "Hiragino Sans", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 4; g.shadowOffsetY = 3;
    g.fillText('一膳食堂', w / 2, h / 2 + 4);
  });
}

// 雨戸（縦の板を横に並べた木）
function shutterTex() {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#6b4b30'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 26) {
      g.fillStyle = '#3d2a1a'; g.fillRect(0, y, w, 4);
      g.fillStyle = 'rgba(200,160,110,0.18)'; g.fillRect(0, y + 5, w, 5);
    }
  });
}

// 布の庇（くすんだ緑の灰色。かすかに布目）
function awningTex() {
  return canvasTex(256, 128, (g, w, h) => {
    const r = rng(3);
    g.fillStyle = '#56604f'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 2) {
      g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
      g.fillRect(x, 0, 1, h);
    }
  });
}

// 額の中の札（生成りの地に、濃い茶の文字「家庭の味」。下に小さな二行目）
function plaqueTex() {
  return canvasTex(512, 122, (g, w, h) => {
    g.fillStyle = '#e9dfc4'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8f7a55'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#3a2a1c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 60px "Noto Sans JP", "Hiragino Sans", serif';
    g.fillText('家庭の味', w / 2, 42);
    g.font = 'bold 32px "Noto Sans JP", "Hiragino Sans", sans-serif';
    g.fillText('ご飯・味噌汁・漬物', w / 2, 94);
  });
}

// 2階の漆喰の汚れ：雨筋（窓の敷居の下に縦に流れる暗い筋）と細いひび割れ。
// 見た目だけ。漆喰の面の 8 mm 前に出すので、面の上に浮く。当たり判定には入れない。
const crackMat = new THREE.MeshStandardMaterial({ color: 0x4a4036, roughness: 0.95 });

// 上が濃く、下へ薄れる雨筋の絵（alpha つき）。列ごとに濃さを変えて、筋が一様にならないようにする
function stainTex(seed) {
  const W = 48, H = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  const r = rng(seed);
  const streak = [];
  for (let x = 0; x < W; x++) streak.push(0.45 + 0.55 * r());
  for (let y = 0; y < H; y++) {
    const fade = Math.pow(1 - y / (H - 1), 1.7);
    for (let x = 0; x < W; x++) {
      const edge = Math.min(1, Math.min(x, W - 1 - x) / 10);
      const a = 0.5 * fade * edge * streak[x];
      const i = (y * W + x) * 4;
      img.data[i] = 92; img.data[i + 1] = 76; img.data[i + 2] = 56;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stainMesh(seed, w, h) {
  const mat = new THREE.MeshStandardMaterial({
    map: stainTex(seed), transparent: true, depthWrite: false, roughness: 0.95,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

// 正面（z = -4 の面。道側は +z）：中心 (x, y)、幅 w、高さ h の雨筋
function frontStain(s, seed, x, y, w, h) {
  const m = stainMesh(seed, w, h);
  m.position.set(x, y, -3.992);
  s.add(m);
}

// 正面のひび：中心 (x, y)、長さ len、角度 ang（横軸から反時計回り）
function frontCrack(s, x, y, len, ang) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.014, 0.01), crackMat);
  m.position.set(x, y, -3.99);
  m.rotation.z = ang;
  s.add(m);
}

// 横の面（x = dir * 6.3 の面）：中心 (z, y) の雨筋。面の外へ 8 mm
function sideStain(s, dir, seed, z, y, w, h) {
  const m = stainMesh(seed, w, h);
  m.position.set(dir * 6.308, y, z);
  m.rotation.y = dir * Math.PI / 2;
  s.add(m);
}

// 横の面のひび：中心 (z, y)、長さ len（縦方向）、角度 ang（y 軸から z 方向へ）
function sideCrack(s, dir, z, y, len, ang) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.01, len, 0.014), crackMat);
  m.position.set(dir * 6.31, y, z);
  m.rotation.x = ang;
  s.add(m);
}

// 店の窓の発光：昼はガラスだけに見え、夜（22時前後）は店の中の灯りが透けて光る。
// 点光源は使わない。world.setTimeOfDay が毎フレーム決める太陽の強さ（夜 0.33、昼 2.2）から夜の度合いを求め、
// 描く直前に材質の emissiveIntensity を書き換える（形・配置・乱数の呼び出しは変えない）。
const GLOW_DAY = 0.4;      // 昼の値（従来どおり）
const GLOW_NIGHT = 1.8;    // 夜の値
function glowFor(world) {
  // k は昼夜と天気の掛け算（夜 0.12〜0.15、曇りの昼 0.85、雨 0.6 前後）。k ≤ 0.2 で全部点き、k ≥ 0.5 で消える
  const k = world.sun.intensity / 2.2;
  const night = Math.min(1, Math.max(0, (0.5 - k) / 0.3));
  return GLOW_DAY + (GLOW_NIGHT - GLOW_DAY) * night;
}

export function buildShopExterior(world) {
  const s = world.scene;
  const plasterMat = new THREE.MeshStandardMaterial({ map: plaster([2, 2]), color: 0xefe6d2, roughness: 0.9 });
  const woodMat = new THREE.MeshStandardMaterial({ color: WOOD, roughness: 0.85 });
  const woodLightMat = new THREE.MeshStandardMaterial({ color: WOOD_LIGHT, roughness: 0.8 });
  const frameMat = new THREE.MeshStandardMaterial({ color: FRAME, roughness: 0.7 });
  const steelMat = new THREE.MeshStandardMaterial({ color: STEEL, roughness: 0.45, metalness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xaed3e6, transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.1, depthWrite: false });
  const winGlassMat = new THREE.MeshStandardMaterial({ color: 0x2a3a48, roughness: 0.1, metalness: 0.4 });
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTile([4, 4]), color: 0x6f7478, roughness: 0.8, side: THREE.DoubleSide });
  const shutterMat = new THREE.MeshStandardMaterial({ map: shutterTex(), roughness: 0.85 });
  const awningMat = new THREE.MeshStandardMaterial({ map: awningTex(), roughness: 0.95, side: THREE.DoubleSide });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb8b2a4, roughness: 0.9 });   // 敷居の石（側面の窓と同じ）
  const slatMat = new THREE.MeshStandardMaterial({ color: 0x3d2a1a, roughness: 0.9 });
  const frameWoodMat = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.8 }); // 格子窓の外枠（薄い木）
  const warmMat = new THREE.MeshStandardMaterial({ color: 0xe9b872, emissive: 0xffa54a, emissiveIntensity: GLOW_DAY, roughness: 0.9 }); // 店の中の暖かい灯り（夜だけ強く光る）

  // 2階：漆喰の壁（床の上の高さ 3.2〜6.2、店の前面と同じ面）
  box(s, -6.3, 6.3, 3.2, 6.2, -14, -4, plasterMat);

  // 屋根：前（道側）に下がる瓦屋根。断面（z, y）を x 方向に押し出して作る
  const shape = new THREE.Shape();
  shape.moveTo(-14.4, 6.2); shape.lineTo(-3.0, 6.2); shape.lineTo(-3.0, 6.5); shape.lineTo(-14.4, 7.3); shape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: 12.8, bevelEnabled: false });
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.rotation.y = -Math.PI / 2; // 局所 x → 奥行き z、局所 z → 横 x
  roof.position.x = 6.4;
  roof.castShadow = true; roof.receiveShadow = true;
  s.add(roof);
  // 軒先：濃い木の鼻隠し（こけら板）と、その上の瓦の一段
  box(s, -6.6, 6.6, 6.05, 6.22, -3.25, -3.0, woodMat);
  box(s, -6.6, 6.6, 6.22, 6.3, -3.32, -2.95, roofMat);

  // 2階の窓（左右で形と大きさを変える）
  // 左：細く背の高い上げ下げ窓（幅 1.0）。雨戸は左の一枚を半分だけ外へ開いている（蝶番は窓の左端）
  {
    const cx = -3.4, w = 1.0, y0 = 3.72, y1 = 5.45;
    box(s, cx - w / 2 - 0.08, cx + w / 2 + 0.08, y0 - 0.08, y1 + 0.08, -4.0, -3.92, frameMat);
    box(s, cx - w / 2, cx + w / 2, y0, y1, -3.92, -3.88, winGlassMat);
    box(s, cx - w / 2, cx + w / 2, 4.55, 4.6, -3.9, -3.86, frameMat);          // 上下の桟
    box(s, cx - w / 2 - 0.15, cx + w / 2 + 0.15, y0 - 0.14, y0 - 0.06, -4.0, -3.7, frameMat);
    // 半開きの雨戸：蝶番の位置から手前左へ約 50 度開く板（幅 0.62）
    const hingeX = cx - w / 2 - 0.08, shW = 0.62, shH = y1 - y0 + 0.2;
    const hinge = new THREE.Group();
    hinge.position.set(hingeX, (y0 + y1) / 2, -3.96);
    hinge.rotation.y = -2.27;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(shW, shH, 0.04), shutterMat);
    leaf.position.set(shW / 2, 0, 0);
    leaf.castShadow = true; leaf.receiveShadow = true;
    hinge.add(leaf);
    s.add(hinge);
  }
  // 右：幅の広い低い窓（縦の桟で二枚）。下に花の箱をつるす（手すりはなし）
  {
    const cx = 3.4, w = 2.4, y0 = 4.2, y1 = 4.95;
    box(s, cx - w / 2 - 0.08, cx + w / 2 + 0.08, y0 - 0.08, y1 + 0.08, -4.0, -3.92, frameMat);
    box(s, cx - w / 2, cx + w / 2, y0, y1, -3.92, -3.88, winGlassMat);
    box(s, cx - 0.025, cx + 0.025, y0, y1, -3.9, -3.86, frameMat);             // 縦桟
    box(s, cx - w / 2 - 0.15, cx + w / 2 + 0.15, y0 - 0.14, y0 - 0.06, -4.0, -3.7, frameMat);
    // 花の箱：窓の下に、二本の鉄の腕で壁から吊る。箱の中に土と葉、赤と薄紅の花
    const fx0 = cx - 0.9, fx1 = cx + 0.9;
    box(s, fx0, fx1, 3.6, 3.78, -3.9, -3.62, woodMat);                        // 箱
    box(s, fx0 + 0.02, fx1 - 0.02, 3.78, 3.82, -3.88, -3.64, new THREE.MeshStandardMaterial({ color: 0x3f6b35, roughness: 0.9 }), false); // 土と葉
    for (const x of [fx0 + 0.25, fx1 - 0.25]) box(s, x - 0.02, x + 0.02, 3.84, 3.88, -3.96, -3.66, steelMat, false); // 腕
    const fl1 = new THREE.MeshStandardMaterial({ color: 0xc2435a, roughness: 0.8 });
    const fl2 = new THREE.MeshStandardMaterial({ color: 0xe8a0b0, roughness: 0.8 });
    for (let i = 0; i < 7; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), i % 2 ? fl2 : fl1);
      f.position.set(fx0 + 0.15 + i * 0.25, 3.9 + (i % 3) * 0.015, -3.78 + (i % 2) * 0.05);
      s.add(f);
    }
  }

  // 2階の中央の小さなバルコニー（床・手すり）。手すりは店の前に出る
  // 手すりは左半分が細かい格子（支柱は 25 cm 間隔）、右半分は板を張った一枚壁（左右で違う）
  box(s, -1.5, 1.5, 3.2, 3.3, -4.0, -3.35, woodLightMat);
  box(s, -1.5, 1.5, 3.85, 3.92, -3.4, -3.33, woodMat);
  box(s, -1.5, 1.5, 3.3, 3.34, -3.4, -3.33, woodMat);
  for (let x = -1.5; x <= 0.0001; x += 0.25) box(s, x - 0.025, x + 0.025, 3.3, 3.85, -3.4, -3.33, woodMat, false);
  box(s, 0.0, 1.5, 3.36, 3.82, -3.38, -3.35, woodMat, false);                 // 右半分の板壁
  box(s, -1.53, -1.47, 3.85, 3.92, -4.0, -3.33, woodMat);
  box(s, 1.47, 1.53, 3.85, 3.92, -4.0, -3.33, woodMat);

  // 両側の面（道の奥から見える面）：2階に小窓と、雨樋（縦の管）
  const sideWin = (xFace, dir, zc) => {
    const xo = xFace + dir * 0.06;
    const X = off => xFace + dir * off;                     // 壁の外側へ off だけ出た x
    const slab = (a, b, y0, y1, z0, z1, mat, shadow = true) =>
      box(s, Math.min(X(a), X(b)), Math.max(X(a), X(b)), y0, y1, z0, z1, mat, shadow);
    box(s, Math.min(xFace, xo), Math.max(xFace, xo), 3.82, 5.18, zc - 0.8, zc + 0.8, frameMat);
    box(s, Math.min(xo, xo + dir * 0.01), Math.max(xo, xo + dir * 0.01), 3.92, 5.08, zc - 0.7, zc + 0.7, winGlassMat);
    // 石の敷居（壁から 6 cm）
    slab(0, 0.06, 3.74, 3.82, zc - 0.92, zc + 0.92, stoneMat);
    // 半分だけ閉じた雨戸（窓の左半分を覆う）。縦の板の筋と、上下の木の桟
    slab(0.07, 0.1, 3.84, 5.16, zc - 0.82, zc - 0.02, shutterMat);
    for (let z = zc - 0.76; z < zc - 0.06; z += 0.2) slab(0.1, 0.11, 3.9, 5.1, z - 0.01, z + 0.01, slatMat, false);
    slab(0.07, 0.12, 5.16, 5.2, zc - 0.86, zc - 0.0, woodMat);
    slab(0.07, 0.12, 3.8, 3.84, zc - 0.86, zc - 0.0, woodMat);
    // 雨樋：道側の角（z = -4.5）に沿って下ろす
    box(s, Math.min(xFace, xFace + dir * 0.1), Math.max(xFace, xFace + dir * 0.1), 0.45, 6.1, -4.55, -4.45, steelMat);
  };
  sideWin(-6.3, -1, -8.0);
  sideWin(6.3, 1, -8.0);

  // 1階の柱（木）と、2階との境の木の帯（天井の白い帯を隠す）
  box(s, -6.25, -6.05, 0, 2.9, -4.1, -3.9, woodMat);
  box(s, 6.05, 6.25, 0, 2.9, -4.1, -3.9, woodMat);
  box(s, -6.3, 6.3, 2.9, 3.2, -4.06, -3.9, woodMat);

  // 1階の腰板（木）
  box(s, -6.3, -1.0, 0, 0.45, -4.0, -3.96, woodMat);
  box(s, 1.0, 6.3, 0, 0.45, -4.0, -3.96, woodMat);

  // 格子窓（ガラス・枠・格子）。z は壁の前
  // sx, sy は格子の間隔（窓ごとに変える）
  const lattice = (x0, x1, y0, y1, z, sx, sy) => {
    // 店の中の暖かい色の板（ガラスの奥、壁の直前）。ガラス越しに明るく見える
    const warm = box(s, x0, x1, y0, y1, z - 0.042, z - 0.032, warmMat, false);
    warm.onBeforeRender = () => { warmMat.emissiveIntensity = glowFor(world); };
    box(s, x0, x1, y0, y1, z - 0.02, z + 0.02, glassMat, false);
    const bw = 0.05, zb = 0.035;
    box(s, x0 - bw, x0, y0 - bw, y1 + bw, z - zb, z + zb, frameWoodMat);
    box(s, x1, x1 + bw, y0 - bw, y1 + bw, z - zb, z + zb, frameWoodMat);
    box(s, x0 - bw, x1 + bw, y0 - bw, y0, z - zb, z + zb, frameWoodMat);
    box(s, x0 - bw, x1 + bw, y1, y1 + bw, z - zb, z + zb, frameWoodMat);
    // 木の出窓の敷居（下枠の前に出る。壁から約 9 cm）
    box(s, x0 - bw - 0.04, x1 + bw + 0.04, y0 - bw - 0.05, y0 - bw, z - zb, z + 0.09, frameWoodMat);
    for (let x = x0 + sx; x < x1 - 0.2; x += sx) box(s, x - 0.025, x + 0.025, y0, y1, z - zb, z + zb, frameMat, false);
    for (let y = y0 + sy; y < y1 - 0.2; y += sy) box(s, x0, x1, y - 0.025, y + 0.025, z - zb, z + zb, frameMat, false);
  };
  lattice(-5.6, -1.4, 0.45, 2.2, -3.955, 0.42, 0.5);    // 左：幅が広く背の高いショーウィンドウ
  lattice(3.6, 5.4, 0.45, 1.8, -3.955, 0.3, 0.45);      // 右：幅の狭い、背の低い格子窓

  // 格子の上の漆喰の帯（左の窓の上は濃い赤茶の塗り帯、右の窓の上は額縁の札）。文字はなし
  box(s, -5.4, -1.6, 2.36, 2.5, -4.0, -3.95, new THREE.MeshStandardMaterial({ color: 0x5a2c20, roughness: 0.8 }), false);
  box(s, 3.4, 5.6, 2.28, 2.84, -3.99, -3.94, frameMat, false);            // 額縁（札の 1.3 倍に合わせて広げる）
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.976, 0.468),         // 額の中の札（文字つき。1.3 倍）
    new THREE.MeshStandardMaterial({ map: plaqueTex(), roughness: 0.9 }));
  plaque.position.set(4.5, 2.56, -3.915);
  s.add(plaque);

  // 庇（布。くすんだ緑の灰色）。壁の上端から道側へ下がる。鉄の上の棒と前の棒
  const awningLen = Math.hypot(0.33, 0.9);
  const awning = new THREE.Mesh(new THREE.PlaneGeometry(12.8, awningLen), awningMat);
  awning.rotation.x = -1.22; // 上端（局所 +y）が壁側、下端が道側へ下がる向き
  awning.position.set(0, 2.115, -3.55);
  awning.castShadow = true; awning.receiveShadow = true;
  s.add(awning);
  box(s, -6.4, 6.4, 2.25, 2.31, -4.06, -3.97, steelMat);   // 壁側の鉄の棒
  box(s, -6.4, 6.4, 1.92, 1.98, -3.13, -3.07, steelMat);   // 前の鉄の棒

  // 木の看板（一膳食堂）。梁から鉤で吊る。板の厚みは薄く
  const signMap = hangingSignTex();
  const hangSign = new THREE.Mesh(new THREE.PlaneGeometry(3.64, 0.624), new THREE.MeshStandardMaterial({
    map: signMap, emissiveMap: signMap, emissive: 0xffcf70, emissiveIntensity: 0.12, roughness: 0.6,
  }));
  hangSign.position.set(0, 2.62, -3.885);
  s.add(hangSign);
  box(s, -1.4, 1.4, 2.38, 2.86, -3.95, -3.9, woodMat);
  for (const x of [-1.1, 1.1]) box(s, x - 0.015, x + 0.015, 2.86, 2.92, -3.94, -3.91, steelMat, false);

  // 提灯（入口の左、庇の下。腕木で壁から出す）
  box(s, -1.55, -1.35, 2.0, 2.04, -4.0, -3.6, steelMat, false);
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0xf0d9a4, emissive: 0xffa640, emissiveIntensity: 0.45, roughness: 0.9 });
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.34, 16), lanternMat);
  lantern.position.set(-1.45, 1.8, -3.55);
  s.add(lantern);
  for (const y of [1.97, 1.63]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 16), woodMat);
    cap.position.set(-1.45, y, -3.55);
    s.add(cap);
  }

  // 暖簾（入口の上から下がる。二つに割れた赤い布）
  // 1.3 倍。上端は竿の位置（2.12）に合わせ、下へ伸ばす
  const norenW = 1.17, norenH = 1.027, norenY = 2.12 - norenH / 2;
  for (const [cx, ch] of [[-0.585, '食'], [0.585, '堂']]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(norenW, norenH),
      new THREE.MeshStandardMaterial({ map: norenTex(ch), roughness: 0.95, side: THREE.DoubleSide }));
    m.position.set(cx, norenY, -3.86);
    s.add(m);
  }
  box(s, -1.17, 1.17, 2.1, 2.14, -3.88, -3.84, woodMat, false);   // 暖簾の竿（暖簾の幅に合わせて伸ばす）

  // ガラス戸（2枚）と戸の枠。ガラスは見た目だけで、入口は歩ける
  // ガラスは暖かい色のすりガラス。各戸に細い木の桟（縦5本・横2本）、下に真鍮の蹴込み板、各戸に真鍮の引き手2つ。
  // 当たり判定には入れない（box は見た目だけ）。戸の位置・大きさ・暖簾は変えない
  const frostMat = new THREE.MeshStandardMaterial({ color: 0xf3dcae, emissive: 0xffc27a, emissiveIntensity: 0.18, transparent: true, opacity: 0.72, roughness: 0.85, metalness: 0, depthWrite: false });
  const muntinMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.8 });   // 細い木の桟（ガラスの前）
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.75 });
  const glassL = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.1, 0.03), frostMat);
  glassL.position.set(-0.52, 1.05, -3.97);
  const glassR = glassL.clone();
  glassR.position.set(0.52, 1.05, -3.97);
  s.add(glassL, glassR);
  for (const x of [-1.0, 0.0, 1.0]) box(s, x - 0.03, x + 0.03, 0, 2.12, -4.0, -3.9, frameMat, false);
  for (const [x0, x1] of [[-1.0, -0.04], [0.04, 1.0]]) {
    // 桟：戸の幅を6等分する縦の桟（5本）と、横の桟（2本）。ガラスの外側（道側）に薄く出す
    const step = (x1 - x0) / 6;
    for (let k = 1; k < 6; k++) {
      const x = x0 + step * k;
      box(s, x - 0.009, x + 0.009, 0.28, 2.1, -3.955, -3.925, muntinMat, false);
    }
    for (const y of [0.7, 1.4]) box(s, x0, x1, y - 0.009, y + 0.009, -3.955, -3.925, muntinMat, false);
    // 蹴込み板（下の真鍮の板。戸の下端）
    box(s, x0 + 0.03, x1 - 0.03, 0.03, 0.26, -3.915, -3.885, brassMat, false);
  }
  // 引き手（真鍮の棒。各戸の合わせ目の近くに、暖簾の下・腰の高さ）
  for (const x of [-0.12, 0.12]) {
    box(s, x - 0.012, x + 0.012, 0.74, 0.92, -3.868, -3.848, brassMat, false);
    for (const y of [0.77, 0.89]) box(s, x - 0.008, x + 0.008, y - 0.008, y + 0.008, -3.9, -3.868, brassMat, false);
  }

  // おしながき（入口の右の壁。位置は以前のまま）
  box(s, 1.46, 2.94, 0.85, 2.05, -3.97, -3.92, woodMat);
  const menu = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.16),
    new THREE.MeshStandardMaterial({ map: menuTex(), roughness: 0.7 }));
  menu.position.set(2.2, 1.45, -3.9);
  s.add(menu);

  // 置き看板（本日の定食）。A 型。歩道の入口の右寄り。頂点（蝶番）は z = -3.1、高さ 0.92
  const boardMat = new THREE.MeshStandardMaterial({ map: boardTex(), roughness: 0.8, side: THREE.DoubleSide });
  const boardBack = new THREE.MeshStandardMaterial({ color: WOOD, roughness: 0.85, side: THREE.DoubleSide });
  const bx = -2.3, zh = -3.1, hy = 0.92, half = 0.475, tilt = 0.2;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.62, half * 2), boardMat);
  front.rotation.x = -tilt;
  front.position.set(bx, hy - half * Math.cos(tilt), zh + half * Math.sin(tilt));
  const back = new THREE.Mesh(new THREE.PlaneGeometry(0.62, half * 2), boardBack);
  back.rotation.x = tilt;
  back.position.set(bx, hy - half * Math.cos(tilt), zh - half * Math.sin(tilt));
  front.castShadow = back.castShadow = true;
  s.add(front, back);

  // 2階の漆喰の汚れ（正面）：左右の窓の敷居の下の雨筋、上の角から流れる筋、ひび割れ二本
  frontStain(s, 11, -3.0, 3.42, 0.3, 0.36);     // 左の窓の敷居の下（バルコニーの左）
  frontStain(s, 12, 4.45, 3.68, 0.24, 0.76);    // 右の窓の敷居の下（花の箱の右）
  frontStain(s, 13, -5.2, 5.1, 0.28, 1.5);      // 左の上の角から下へ
  frontCrack(s, -5.7, 5.0, 0.5, -1.25);
  frontCrack(s, 0.7, 5.3, 0.42, 0.9);
  frontCrack(s, 0.9, 5.05, 0.2, -0.5);          // 上のひびから分かれる細い枝
}

// 店の横の面（道の奥から見える側）の1階。dir = -1 は左（x = -6.3）、+1 は右（x = 6.3）。
// buildShop の block（当たり判定と内側の壁）は残し、その外側に重ねて見た目を作る。
// 漆喰の下地、木の腰板と帯と角の板、雨戸（縦の板）、小さな格子窓、低い灰色のガスメーター、2本目の雨樋。
// 2階の面には、引き違いの格子窓・雨戸付きの小窓・雨樋の線・物干し竿を足す（面そのものは変えない）。
// 2階の窓には石の敷居（壁から 6 cm）を付ける。窓A は巻き取り雨戸の箱、窓B は半分閉じた雨戸、
// 窓C は雨戸なしの小窓で花の箱をつるす。
// 当たり判定には入れない（footprint と collider は変えない）。
export function buildShopSide(world, dir) {
  const s = world.scene;
  const xFace = 6.3 * dir;
  const X = off => xFace + dir * off;                         // 壁の外側へ off だけ出た x
  const slab = (a, b, y0, y1, z0, z1, mat, shadow = true) =>
    box(s, Math.min(X(a), X(b)), Math.max(X(a), X(b)), y0, y1, z0, z1, mat, shadow);

  const plasterMat = new THREE.MeshStandardMaterial({ map: plaster([3, 1]), color: 0xefe6d2, roughness: 0.9 });
  const woodMat = new THREE.MeshStandardMaterial({ color: WOOD, roughness: 0.85 });
  const frameMat = new THREE.MeshStandardMaterial({ color: FRAME, roughness: 0.7 });
  const steelMat = new THREE.MeshStandardMaterial({ color: STEEL, roughness: 0.45, metalness: 0.7 });
  const winGlassMat = new THREE.MeshStandardMaterial({ color: 0x2a3a48, roughness: 0.1, metalness: 0.4 });
  const shutterMat = new THREE.MeshStandardMaterial({ map: shutterTex(), roughness: 0.85 });
  const slatMat = new THREE.MeshStandardMaterial({ color: 0x3d2a1a, roughness: 0.9 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb8b2a4, roughness: 0.9 });   // 敷居の石（薄い灰の石）

  // 下地（漆喰）と、角の木の板
  slab(0, 0.03, 0, 3.0, -14, -4, plasterMat);
  slab(0, 0.07, 0, 3.2, -4.12, -3.9, woodMat);
  slab(0, 0.07, 0, 3.2, -14.1, -13.9, woodMat);
  // 腰板と、2階との境の木の帯
  slab(0.03, 0.07, 0, 0.45, -14, -4, woodMat);
  slab(0.03, 0.07, 2.9, 3.2, -14, -4, woodMat);

  // 雨戸（縦の板を並べた大きな一枚。枠は木）
  const sz0 = -12.8, sz1 = -10.0, sy0 = 0.45, sy1 = 2.85;
  slab(0.07, 0.09, sy0, sy1, sz0, sz1, shutterMat);
  for (let z = sz0 + 0.2; z < sz1 - 0.1; z += 0.22) slab(0.09, 0.1, sy0 + 0.05, sy1 - 0.05, z - 0.01, z + 0.01, slatMat, false);
  slab(0.07, 0.12, sy1, sy1 + 0.06, sz0 - 0.06, sz1 + 0.06, woodMat);
  slab(0.07, 0.12, sy0 - 0.06, sy0, sz0 - 0.06, sz1 + 0.06, woodMat);
  slab(0.07, 0.12, sy0, sy1, sz0 - 0.06, sz0, woodMat);
  slab(0.07, 0.12, sy0, sy1, sz1, sz1 + 0.06, woodMat);
  slab(0.07, 0.12, sy0, sy1, sz0 + 1.35, sz0 + 1.4, woodMat, false); // 戸の合わせ目

  // 小さな格子窓（1階。上の窓の真下）
  const wz0 = -8.4, wz1 = -7.0, wy0 = 1.1, wy1 = 2.2;
  slab(0.07, 0.09, wy0, wy1, wz0, wz1, winGlassMat, false);
  slab(0.07, 0.13, wy1, wy1 + 0.06, wz0 - 0.06, wz1 + 0.06, frameMat);
  slab(0.07, 0.13, wy0 - 0.06, wy0, wz0 - 0.06, wz1 + 0.06, frameMat);
  slab(0.07, 0.13, wy0, wy1, wz0 - 0.06, wz0, frameMat);
  slab(0.07, 0.13, wy0, wy1, wz1, wz1 + 0.06, frameMat);
  for (let z = wz0 + 0.45; z < wz1 - 0.1; z += 0.45) slab(0.09, 0.13, wy0, wy1, z - 0.02, z + 0.02, frameMat, false);
  slab(0.09, 0.13, (wy0 + wy1) / 2 - 0.02, (wy0 + wy1) / 2 + 0.02, wz0, wz1, frameMat, false);

  // ガスメーター：低い位置の短い濃い灰色の箱。上は丸く、壁へ細い管が入る（看板に見えない大きさ）
  const meterMat = new THREE.MeshStandardMaterial({ color: 0x4a4e52, roughness: 0.5, metalness: 0.6 });
  slab(0.07, 0.17, 0.3, 0.6, -6.0, -5.6, meterMat);                 // 箱の本体
  // 丸い天：壁と直角の円柱（軸は x 方向）。下半分は箱の中に隠れる
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 16), meterMat);
  top.rotation.z = Math.PI / 2;
  top.position.set(xFace + dir * 0.12, 0.6, -5.8);
  s.add(top);
  slab(-0.03, 0.08, 0.44, 0.48, -5.84, -5.76, steelMat, false);      // 壁へ入る管（壁の中から箱まで）

  // 2階の側面（漆喰の面の上に、大きさの違う窓を3つ、雨樋、小さな物干し）
  // 窓A：引き違いの格子窓（大きい）。窓B：雨戸付きの小窓。既存の窓（z = -8）はそのまま
  const az0 = -12.9, az1 = -11.0, ay0 = 3.95, ay1 = 5.25;
  slab(0, 0.07, ay0 - 0.07, ay1 + 0.07, az0 - 0.07, az1 + 0.07, frameMat);
  slab(0.07, 0.08, ay0, ay1, az0, az1, winGlassMat, false);
  slab(0.08, 0.12, ay0, ay1, (az0 + az1) / 2 - 0.03, (az0 + az1) / 2 + 0.03, frameMat, false); // 引き違いの合わせ目
  slab(0.08, 0.12, ay1 + 0.04, ay1 + 0.08, az0 - 0.1, az1 + 0.1, woodMat);                      // 上の敷居（レール）
  for (let z = az0 + 0.45; z < az1 - 0.1; z += 0.45) slab(0.08, 0.11, ay0, ay1, z - 0.02, z + 0.02, frameMat, false);
  for (let y = ay0 + 0.45; y < ay1 - 0.1; y += 0.45) slab(0.08, 0.11, y - 0.02, y + 0.02, az0, az1, frameMat, false);
  // 窓A の上：雨戸の巻き取り箱（木の箱と、巻いた板の筋）。窓Aは雨戸を閉めていない
  slab(0, 0.13, ay1 + 0.08, ay1 + 0.26, az0 - 0.14, az1 + 0.14, woodMat);
  for (const y of [ay1 + 0.12, ay1 + 0.18, ay1 + 0.23]) slab(0.13, 0.14, y - 0.01, y + 0.01, az0 - 0.12, az1 + 0.12, slatMat, false);
  // 窓A の下の石の出窓の敷居（壁から 6 cm）
  slab(0, 0.06, ay0 - 0.13, ay0 - 0.07, az0 - 0.12, az1 + 0.12, stoneMat);

  const bz0 = -6.7, bz1 = -5.8, by0 = 4.25, by1 = 4.85;
  slab(0, 0.06, by0 - 0.06, by1 + 0.06, bz0 - 0.06, bz1 + 0.06, frameMat);
  slab(0.06, 0.07, by0, by1, bz0, bz1, winGlassMat, false);
  slab(0.07, 0.1, by0 - 0.03, by1 + 0.03, bz0 - 0.02, bz0 + 0.42, shutterMat); // 雨戸（半分だけ閉じている）
  for (let z = bz0 + 0.14; z < bz0 + 0.4; z += 0.14) slab(0.1, 0.11, by0, by1, z - 0.01, z + 0.01, slatMat, false);
  // 窓B の敷居（壁から 6 cm）
  slab(0, 0.06, by0 - 0.13, by0 - 0.07, bz0 - 0.12, bz1 + 0.12, stoneMat);

  // 窓C：雨戸なしの小さな枠つき窓。下に花の箱をつるす（窓A・B とは別の大きさ。壁の空いた所に置く）
  const cz0 = -5.5, cz1 = -4.8, cy0 = 4.05, cy1 = 4.8;
  slab(0, 0.06, cy0 - 0.07, cy1 + 0.07, cz0 - 0.07, cz1 + 0.07, frameMat);
  slab(0.06, 0.07, cy0, cy1, cz0, cz1, winGlassMat, false);
  slab(0.07, 0.1, (cy0 + cy1) / 2 - 0.02, (cy0 + cy1) / 2 + 0.02, cz0, cz1, frameMat, false); // 横桟
  slab(0.07, 0.1, cy0, cy1, (cz0 + cz1) / 2 - 0.02, (cz0 + cz1) / 2 + 0.02, frameMat, false); // 縦桟
  slab(0, 0.06, cy0 - 0.13, cy0 - 0.07, cz0 - 0.12, cz1 + 0.12, stoneMat);                     // 敷居（壁から 6 cm）
  // 花の箱：敷居の下から二本の鉄の腕で吊る。箱の上に葉と花
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f6b35, roughness: 0.9 });
  slab(0.02, 0.12, 3.6, 3.72, cz0 + 0.05, cz1 - 0.05, boxMat);                                  // 花の箱
  slab(0.04, 0.12, 3.72, 3.76, cz0 + 0.05, cz1 - 0.05, leafMat, false);                          // 土と葉
  slab(0.02, 0.06, cy0 - 0.2, cy0 - 0.13, cz0 + 0.12, cz0 + 0.14, steelMat, false);               // 腕
  slab(0.02, 0.06, cy0 - 0.2, cy0 - 0.13, cz1 - 0.14, cz1 - 0.12, steelMat, false);
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xc2435a, roughness: 0.8 });
  const flowerMat2 = new THREE.MeshStandardMaterial({ color: 0xe8a0b0, roughness: 0.8 });
  const fz = [cz0 + 0.13, cz0 + 0.27, cz0 + 0.41, cz0 + 0.55];
  fz.forEach((z, i) => {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), i % 2 ? flowerMat2 : flowerMat);
    f.position.set(xFace + dir * 0.08, 3.8 + (i % 2) * 0.02, z);
    s.add(f);
  });

  // 雨樋の線（軒の下。上の角の縦の樋と繋がる）
  slab(0, 0.1, 5.92, 6.02, -13.9, -4.1, steelMat);

  // 物干し竿：壁から腕木で出した横棒と、そこに掛かる布二枚
  const poleZ0 = -10.6, poleZ1 = -9.2;
  slab(0.48, 0.52, 4.6, 4.64, poleZ0, poleZ1, woodMat);
  slab(0, 0.5, 4.6, 4.64, poleZ0 - 0.02, poleZ0 + 0.02, steelMat, false);
  slab(0, 0.5, 4.6, 4.64, poleZ1 - 0.02, poleZ1 + 0.02, steelMat, false);
  slab(0.48, 0.49, 3.95, 4.56, -10.5, -10.1, new THREE.MeshStandardMaterial({ color: 0x5d6f86, roughness: 0.9 }), false);
  slab(0.48, 0.49, 3.95, 4.56, -9.9, -9.5, new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.9 }), false);

  // 2本目の雨樋（奥の角。上の雨樋と同じ作り）
  slab(0, 0.1, 0.45, 6.1, -13.55, -13.45, steelMat);

  // 2階の横の面の汚れ：各窓の敷居の下の雨筋（窓A・窓B・窓の下の大きい窓）と、ひび二本
  sideStain(s, dir, 21, -8.0, 3.45, 0.3, 0.5);
  sideStain(s, dir, 22, -6.2, 3.7, 0.26, 0.8);
  sideStain(s, dir, 23, -11.6, 3.5, 0.3, 0.6);
  sideCrack(s, dir, -13.4, 4.9, 0.6, 0.25);
  sideCrack(s, dir, -9.6, 5.45, 0.45, -0.4);
}
