// 街の見た目。参考：東京の下町の商店街（谷中・高円寺あたりの低層の店舗兼住宅）。
// 建物は Blender の GLB（buildings3d.js）。ここは街路樹、街灯、電柱と電線、駐車車両などを置く。
import * as THREE from 'three';
import { awningTex, plaster, ROAD_N, ROAD_S } from './streetdress.js';
import { loadStreetBuildings, loadStreetProps, loadSidewalkProps } from './buildings3d.js';


const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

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

// 電線を張る電柱の列（南の歩道の外側）。柱と当たり判定は addUtilityPoles と同じ（柱の位置は変えない）。
// 腕木は道と直角（z 方向）に渡し、がいし（3本）から電線を吊る。電線は隣の柱どうしを結び、中央で約 0.3 m たるむ。
// 電線の高さは 6.7 m 以上（柱の頂部 8 m、腕木 7.2 m、電線の端 7.05 m、中央のたるみ後 6.75 m）。当たり判定は付けない。
function addDistributionLine(world, z, xs) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 1 });
  const ceramic = new THREE.MeshStandardMaterial({ color: 0xd9d4c7, roughness: 0.4 });
  const wire = new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.7 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x4a4f57, metalness: 0.5, roughness: 0.6 });
  const WIRE_Y = 7.05, ARM_Y = 7.2, SAG = 0.3, WIRE_DZ = [-0.6, 0, 0.6];

  for (const x of xs) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 8, 8), wood);
    pole.position.set(x, 4, z);
    pole.castShadow = true;
    // 腕木（道と直角。z 方向に 1.6 m）
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.6), wood);
    arm.position.set(x, ARM_Y, z);
    arm.castShadow = true;
    // がいし（3本分）
    world.scene.add(pole, arm);
    for (const dz of WIRE_DZ) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.14, 8), ceramic);
      ins.position.set(x, (WIRE_Y + ARM_Y) / 2, z + dz);
      ins.castShadow = true;
      world.scene.add(ins);
    }
    world.colliders.push({ minX: x - 0.2, maxX: x + 0.2, minZ: z - 0.2, maxZ: z + 0.2 });
  }

  // 柱の 1 本（中央の x 0）に変圧器の箱。柱の南側に付け、高さは約 5.4〜6.2 m（頭より上）
  const tx = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.4), metal);
  tx.position.set(0, 5.8, z + 0.3);
  tx.castShadow = true;
  world.scene.add(tx);

  // 電線（隣の柱どうし。各相 3 本、中央で SAG だけ下がる放物線＝懸垂線の近似）
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i], x1 = xs[i + 1];
    for (const dz of WIRE_DZ) {
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12;
        pts.push(new THREE.Vector3(x0 + (x1 - x0) * t, WIRE_Y - 4 * SAG * t * (1 - t), z + dz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.018, 4, false), wire);
      world.scene.add(tube);
    }
  }
}

// 駐車（車体の長い方向は x 軸＝道と平行。車の前後は道に沿う）
// makeCar の車体は長さ 4.2（z 方向）、幅 2.0。y 回転 90° で長さが x 方向になる。
// 当たり判定は道の方向に 4.2、幅 2.0 の箱。
function addParked(world, x, z, color) {
  const car = world.makeCar(color);
  car.rotation.y = Math.PI / 2;
  car.position.set(x, 0, z);
  world.colliders.push({ minX: x - 2.1, maxX: x + 2.1, minZ: z - 1.0, maxZ: z + 1.0 });
  return car;
}

// 駐車場（北の西側の空き地）。x -62..-40、z -14..-5。道（z -1.05 より南）と歩道（z -4.5 より南）には入らない。
// streetdress.js の草地の切り抜き（x -62..-40）と同じ範囲。
const LOT = { x0: -62, x1: -40, z0: -14, z1: -5 };
const LOT_LINE_X = [-59, -56.5, -54, -51.5, -49, -46.5, -44];   // 白線（区画の境。2.5 m 間隔、6 区画）
const LOT_TOP = -13, LOT_BOT = -6;                              // 白線の奥（北）と手前（南）
const LOT_STOP_Z = -12.25;                                      // 車止め（車の先端から 0.5 m）
// 駐車中の車（区画の中央。車体の長さは z 方向で白線と平行。空きの区画もある）
const LOT_CARS = [[-57.75, 0xecf0f1], [-52.75, 0xc0392b], [-47.75, 0x2e86c1], [-45.25, 0x7f8c8d]];

function lotAsphaltTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#4a4d52';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(20,20,22,0.35)' : 'rgba(130,132,136,0.25)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set((LOT.x1 - LOT.x0) / 4, (LOT.z1 - LOT.z0) / 4);   // 絵 1 枚 = 4 m
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// 駐車場の看板（青地に白の P と「駐車場」）。道の側（南）を向く
function lotSignTex() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = '#1f5fa8';
  g.fillRect(0, 0, 256, 192);
  g.strokeStyle = '#ffffff'; g.lineWidth = 8;
  g.strokeRect(10, 10, 236, 172);
  g.fillStyle = '#ffffff';
  g.font = 'bold 110px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('P', 128, 82);
  g.font = 'bold 34px sans-serif';
  g.fillText('駐車場', 128, 152);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 駐車場：アスファルトの床、白線（区画）、縁石、車止め、看板、駐車中の車
function buildParkingLot(world) {
  const s = world.scene;
  const cx = (LOT.x0 + LOT.x1) / 2, cz = (LOT.z0 + LOT.z1) / 2;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(LOT.x1 - LOT.x0, LOT.z1 - LOT.z0),
    new THREE.MeshStandardMaterial({ map: lotAsphaltTex(), roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0.03, cz);
  floor.receiveShadow = true;
  s.add(floor);

  // 白線と車止め・縁石は箱で作る（床の絵の線は遠くで消えるため）
  const paint = new THREE.MeshStandardMaterial({ color: 0xf2f1ea, roughness: 0.8 });
  const box = (x0, x1, y0, y1, z0, z1, mat, shadow = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.castShadow = shadow; m.receiveShadow = true;
    s.add(m);
    return m;
  };
  for (const x of LOT_LINE_X) box(x - 0.06, x + 0.06, 0.03, 0.05, LOT_TOP, LOT_BOT, paint, false);
  box(LOT_LINE_X[0] - 0.06, LOT_LINE_X[LOT_LINE_X.length - 1] + 0.06, 0.03, 0.05, LOT_TOP - 0.06, LOT_TOP + 0.06, paint, false);

  // 縁石：北・東・南（南は入口を 2 m あける）。西は街の縁石（streetdress.js）
  const curb = new THREE.MeshStandardMaterial({ color: 0xb9b6ad, roughness: 0.9 });
  box(LOT.x0, LOT.x1, 0, 0.12, LOT.z0 - 0.12, LOT.z0 + 0.02, curb);
  box(LOT.x1 - 0.02, LOT.x1 + 0.12, 0, 0.12, LOT.z0, LOT.z1, curb);
  box(LOT.x0, -43.5, 0, 0.12, LOT.z1 - 0.02, LOT.z1 + 0.12, curb);
  box(-41.5, LOT.x1, 0, 0.12, LOT.z1 - 0.02, LOT.z1 + 0.12, curb);

  // 車止め：区画ごと、車の先端の前（北）に 1 本
  for (const [bx] of LOT_CARS) box(bx - 0.7, bx + 0.7, 0, 0.12, LOT_STOP_Z - 0.1, LOT_STOP_Z + 0.1, curb);

  // 看板：青い板を支柱で立てる（板は道の側＝南を向く）
  const sx = -40.9, sz = -5.9;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.8, 8),
    new THREE.MeshStandardMaterial({ color: 0x59606a, metalness: 0.6, roughness: 0.5 }));
  pole.position.set(sx, 1.4, sz);
  pole.castShadow = true;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.8),
    new THREE.MeshStandardMaterial({ map: lotSignTex(), roughness: 0.6, side: THREE.DoubleSide }));
  board.position.set(sx, 2.4, sz + 0.04);
  s.add(pole, board);
  world.colliders.push({ minX: sx - 0.12, maxX: sx + 0.12, minZ: sz - 0.12, maxZ: sz + 0.12 });

  // 駐車中の車（車体の長さは z 方向＝白線と平行。車の中心は区画の中央 z -9.5）
  for (const [bx, color] of LOT_CARS) {
    const car = world.makeCar(color);
    car.position.set(bx, 0, -9.5);
    world.colliders.push({ minX: bx - 1.0, maxX: bx + 1.0, minZ: -11.6, maxZ: -7.4 });
  }
}

export function buildCity(world) {
  const s = world.scene;
  // 縁石・側溝・歩道・車道の面は streetdress.js（dressStreet）が作る。ここは中央線（破線）だけ。
  // 車道の中央（ROAD_N と ROAD_S の真ん中）
  const mid = (ROAD_N + ROAD_S) / 2;
  for (let x = -60; x < 60; x += 5) {
    world.block(x, x + 2.5, 0, 0.04, mid - 0.06, mid + 0.06, 0xf2f2ee, { collide: false, shadow: false });
  }

  // 建物は Blender で作った GLB を読む（tools/blender/build_street.py）
  loadStreetBuildings(world);

  // 街路樹・植木鉢・野菜の箱は Blender の GLB
  loadStreetProps(world);
  loadSidewalkProps(world);
  // 街灯は歩道の縁石（車道側）から 0.4 m 内側に立てる（歩道の真ん中に立たない）。
  // 南の縁石は z 6.0（歩道の北端）→ 6.4。北の縁石は z -1.5（歩道の南端）→ -1.9。
  // 当たり判定は addLamp が柱の位置に付けるので、位置と一緒に動く。
  // ガソリンスタンドの横（x -24）の街灯だけ、歩道の中（z 6.4）から縁石の上（z 5.85、歩道の北端 z 6.0 の外）へ動かす。
  // 歩道に残すと、給油機（z 7.7〜9.0）との間の歩く幅を狭めるため。柱と灯の見た目は他の街灯と同じ。
  for (let lx = -48; lx <= 48; lx += 12) addLamp(world, lx, lx === -24 ? 5.85 : 6.4);
  // 北側の街灯は店の入口の前（x -10〜10）を空ける
  for (let lx = -48; lx <= 48; lx += 12) if (Math.abs(lx) > 10) addLamp(world, lx, -1.9);

  // 電柱と電線（歩道の店の側と、向こう側）
  addUtilityPoles(world, -3.6, [-50, -30, -10, 10, 30, 50]);
  // 南の歩道の通路（z 6.0..9.0、x -30..-14）をふさぐので、x -20 の電柱は置かない。
  // 歩道の外（南は建物の壁 z 9.0、北は縁石・側溝）へ動かすと、電線（配列どうしを z 一定で結ぶ）が柱から離れるため外した。
  addDistributionLine(world, 7.4, [-40, 0, 20, 40]);

  // 自販機：南の歩道の外側の縁（z 9.0）に背を付ける。奥行き 0.8 なので z 8.2〜9.0。
  // 縁石側の点字ブロック（z 6.05〜6.35）から 1.85 m 空くので、歩く幅は 1.2 m 以上残る。
  for (const vx of [17, -9]) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.8), new THREE.MeshStandardMaterial({ color: pick([0x2e86c1, 0xc0392b, 0xecf0f1]), roughness: 0.4 }));
    v.position.set(vx, 0.9, 8.6);
    v.castShadow = true;
    s.add(v);
    world.colliders.push({ minX: vx - 0.45, maxX: vx + 0.45, minZ: 8.2, maxZ: 9.0 });
  }

  // 駐車中の車：南の車道の端（車道の南の縁から 0.5 m 内側）。車体は道と平行
  const parkZ = ROAD_S - 1.55;   // 車体の中心。z 方向の幅 2.0 で、ROAD_S - 0.55 まで
  addParked(world, -36, parkZ, 0x7f8c8d);
  addParked(world, -4, parkZ, 0xecf0f1);
  addParked(world, 14, parkZ, 0x1f3a5f);
  addParked(world, 30, parkZ, 0xa04000);

  // 駐車場（西側・北の空き地）。道路と歩道には入らない
  buildParkingLot(world);
}
