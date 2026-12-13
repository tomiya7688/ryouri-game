// player's restaurant (一膳食堂) exterior. Matches the shotengai style in tools/blender/build_street.py:
// plaster upper floor with framed windows, tiled roof with eave, illuminated fascia sign,
// striped awning, wooden kick band, noren at the entrance, glass shop front, and a menu board.
// Visual only: nothing here adds to world.colliders, so the entrance stays walkable.
// Front face of the shop is z = -4 (street side is +z).
import * as THREE from 'three';
import { plaster, roofTile } from './textures.js';

const WOOD = 0x553b29;
const FRAME = 0xf0ece2;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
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
    g.fillStyle = '#8e1b16'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5e110d'; g.fillRect(0, h - 16, w, 16);   // 裾の濃い縁
    g.fillStyle = '#fff8ec'; g.font = 'bold 150px "Noto Sans JP", "Hiragino Sans", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(char, w / 2, h / 2 - 8);
  });
}

// おしながき（黒板風の木の札）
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

// 一膳食堂の看板（光る帯。emissive で夜道でも明るく見える）
function signTex() {
  return canvasTex(768, 120, (g, w, h) => {
    g.fillStyle = '#3a2212'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d4aa5c'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#f6e3a4'; g.font = 'bold 84px "Noto Sans JP", "Hiragino Sans", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('一膳食堂', w / 2, h / 2 + 4);
  });
}

export function buildShopExterior(world) {
  const s = world.scene;
  const plasterMat = new THREE.MeshStandardMaterial({ map: plaster([2, 2]), color: 0xf6f1e4, roughness: 0.9 });
  const woodMat = new THREE.MeshStandardMaterial({ color: WOOD, roughness: 0.85 });
  const frameMat = new THREE.MeshStandardMaterial({ color: FRAME, roughness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xaed3e6, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, depthWrite: false });
  const winGlassMat = new THREE.MeshStandardMaterial({ color: 0x2a3a48, roughness: 0.1, metalness: 0.4 });
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTile([4, 4]), color: 0x8a8f94, roughness: 0.8, side: THREE.DoubleSide });
  const awningMat = new THREE.MeshStandardMaterial({
    map: canvasTex(256, 64, (g, w, h) => {
      const n = 16, sw = w / n;
      for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#f3ead8' : '#b32419'; g.fillRect(i * sw, 0, sw, h); }
    }), roughness: 0.85,
  });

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
  // 軒先の板（目立つ軒）
  box(s, -6.6, 6.6, 6.1, 6.25, -3.25, -3.0, roofMat);

  // 2階の窓（枠・ガラス・窓台）
  for (const cx of [-3.4, 3.4]) {
    const w = 1.5, y0 = 3.9, y1 = 5.1;
    box(s, cx - w / 2 - 0.08, cx + w / 2 + 0.08, y0 - 0.08, y1 + 0.08, -4.0, -3.92, frameMat);
    box(s, cx - w / 2, cx + w / 2, y0, y1, -3.92, -3.88, winGlassMat);
    box(s, cx - w / 2 - 0.15, cx + w / 2 + 0.15, y0 - 0.14, y0 - 0.06, -4.0, -3.7, frameMat);
  }

  // 1階の腰板（木）
  box(s, -6.3, -1.0, 0, 0.45, -4.0, -3.96, woodMat);
  box(s, 1.0, 6.3, 0, 0.45, -4.0, -3.96, woodMat);

  // 日よけ（縞の庇）
  box(s, -6.4, 6.4, 2.2, 2.4, -4.0, -3.15, awningMat);

  // 看板（光る帯）
  const signMap = signTex();
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.7), new THREE.MeshStandardMaterial({
    map: signMap, emissiveMap: signMap, emissive: 0xffcf70, emissiveIntensity: 0.55, roughness: 0.5,
  }));
  sign.position.set(0, 2.8, -3.9);
  s.add(sign);

  // 入口のガラス戸（2枚）と戸の枠。ガラスは見た目だけで、入口は歩ける
  const glassL = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.1, 0.03), glassMat);
  glassL.position.set(-0.52, 1.05, -3.97);
  const glassR = glassL.clone();
  glassR.position.set(0.52, 1.05, -3.97);
  s.add(glassL, glassR);
  for (const x of [-1.0, 0.0, 1.0]) box(s, x - 0.03, x + 0.03, 0, 2.12, -4.0, -3.9, frameMat, false);

  // 暖簾（入口の上から下がる。二つに割れた赤い布）
  const norenW = 0.9, norenH = 0.79, norenY = 1.725;
  for (const [cx, ch] of [[-0.5, '食'], [0.5, '堂']]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(norenW, norenH),
      new THREE.MeshStandardMaterial({ map: norenTex(ch), roughness: 0.95, side: THREE.DoubleSide }));
    m.position.set(cx, norenY, -3.86);
    s.add(m);
  }
  box(s, -1.0, 1.0, 2.1, 2.14, -3.88, -3.84, woodMat, false);   // 暖簾の竿

  // おしながき（入口の右の壁）
  box(s, 1.46, 2.94, 0.85, 2.05, -3.97, -3.92, woodMat);
  const menu = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.16),
    new THREE.MeshStandardMaterial({ map: menuTex(), roughness: 0.7 }));
  menu.position.set(2.2, 1.45, -3.9);
  s.add(menu);
}
