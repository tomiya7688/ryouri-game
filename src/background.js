// 街の遠くの背景：地面の遠くの濃淡と、遠くの町並み（低い箱の列）。
// 当たり判定は付けない（world.colliders に入れない）。置く場所は街の外だけ：
//   北の帯 z -56..-40（店の裏・家の列 z -23.5 より奥。店の屋根より高く見える距離）、
//   南の帯 z 40..54（南の家の列 z 28 より奥）、地面の濃淡は街の外の北・南・西。
//   車道・歩道・店・家・路地の帯・農場の手前には置かない。
// 建物は箱と三角の屋根だけ（頂点色、1 帯で 1 メッシュ）。影は落とさない。霧（world.scene.fog）で遠くほど空の色になる。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

// 町並みの帯（x の範囲と z の範囲）。z は北が負
const BANDS = [
  { z0: -56, z1: -40, x0: -96, x1: 76 },   // 北（店の裏・家の列の奥。魚市場 x 88 より西）
  { z0: 40, z1: 54, x0: -96, x1: 84 },     // 南（南の家の列 z 28、西の店 z 34.4 より奥）
];

// 壁の色（くすんだ色）と屋根の色
const WALLS = [0xd8d1c2, 0xcdc4b2, 0xbdb6a8, 0xa9a59c, 0xc6b49a, 0x9ea6a8, 0xb9a88f, 0xd5cdbd];
const ROOFS = [0x5a5f66, 0x6d5d4f, 0x4c5659, 0x7a6f66];

// 幾何を、merge できる形にそろえる（非インデックス、位置と法線と色だけ）
function prep(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.hasAttribute('uv')) g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const c = new THREE.Color(hex);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// 直方体（座標の最小と最大）
function boxGeo(x0, x1, y0, y1, z0, z1, hex) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return prep(g, hex);
}

// 切妻屋根（棟は z 方向）：断面は三角、長さは奥行き。底は y0、棟は y0 + h
function gableGeo(x0, x1, y0, z0, z1, h, hex) {
  const mx = (x0 + x1) / 2, yt = y0 + h;
  const v = [
    // 前後の妻面（三角）
    x0, y0, z0, x1, y0, z0, mx, yt, z0,
    x1, y0, z1, x0, y0, z1, mx, yt, z1,
    // 両側の屋根面
    x0, y0, z0, x0, y0, z1, mx, yt, z1,
    x0, y0, z0, mx, yt, z1, mx, yt, z0,
    x1, y0, z0, mx, yt, z0, mx, yt, z1,
    x1, y0, z0, mx, yt, z1, x1, y0, z1,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return prep(g, hex);
}

// 1 棟：箱の体、平らな屋根に小さい塔屋、または切妻の屋根
function building(x0, x1, z0, z1, parts) {
  const w = x1 - x0;
  const h = Math.random() < 0.25 ? rnd(14, 30) : rnd(6, 13);   // 高い棟は少なく
  parts.push(boxGeo(x0, x1, 0, h, z0, z1, pick(WALLS)));
  if (Math.random() < 0.4) {
    parts.push(gableGeo(x0 - 0.1, x1 + 0.1, h, z0, z1, rnd(2, 4), pick(ROOFS)));
  } else {
    parts.push(boxGeo(x0 + w * 0.25, x0 + w * 0.7, h, h + 1.6, z0 + 1, z1 - 1, pick(ROOFS)));
  }
}

// 帯の町並み：x 方向に箱を並べ、間に隙間を空ける。1 帯 = 1 メッシュ
function bandMesh(band) {
  const parts = [];
  let x = band.x0 + rnd(0, 3);
  while (x < band.x1 - 4) {
    const w = Math.min(rnd(6, 12), band.x1 - x);   // 帯の端では切って、帯の外へ出さない
    const z0 = band.z0 + rnd(0, 3), z1 = band.z1 - rnd(0, 3);
    building(x, x + w, z0, z1, parts);
    x += w + rnd(0.8, 3.5);
  }
  const merged = mergeGeometries(parts, false);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true, side: THREE.DoubleSide });
  const m = new THREE.Mesh(merged, mat);
  m.name = 'background-skyline';
  m.castShadow = false; m.receiveShadow = false;
  return m;
}

// 遠くの地面の濃淡：草の上に、大きくて薄い色の円を置く（絵は増やさない。円 1 つは 18 三角）
const PATCH_COLORS = [0x5f7a45, 0x7d8a52, 0x8a8465, 0x566b4d, 0x9aa08a, 0x6e7d5a];
function groundPatch(world, x, z, r, color, opacity) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 18),
    new THREE.MeshStandardMaterial({
      color, transparent: true, opacity, depthWrite: false, roughness: 1,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, -0.015, z);
  m.name = 'background-ground';
  world.scene.add(m);
}

export function dressBackground(world) {
  // 地面の濃淡：北（z -160..-70）、南（z 60..160）、西（x -160..-100）。街の帯には入れない
  for (let i = 0; i < 9; i++) {
    groundPatch(world, rnd(-150, 150), rnd(-160, -70), rnd(20, 35), pick(PATCH_COLORS), rnd(0.12, 0.28));
  }
  for (let i = 0; i < 7; i++) {
    groundPatch(world, rnd(-150, 150), rnd(60, 160), rnd(20, 35), pick(PATCH_COLORS), rnd(0.12, 0.28));
  }
  for (let i = 0; i < 4; i++) {
    groundPatch(world, rnd(-160, -100), rnd(-60, 60), rnd(15, 30), pick(PATCH_COLORS), rnd(0.12, 0.25));
  }

  // 町並み：北と南の帯（当たり判定なし）
  for (const band of BANDS) world.scene.add(bandMesh(band));
}
