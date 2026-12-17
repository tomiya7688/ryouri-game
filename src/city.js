// 街の見た目。参考：東京の下町の商店街（谷中・高円寺あたりの低層の店舗兼住宅）。
// 建物は Blender の GLB（buildings3d.js）。ここは街路樹、街灯、電柱と電線、駐車車両などを置く。
import * as THREE from 'three';
import { awningTex, plaster, dressParkingLot, ROAD_N, ROAD_S } from './streetdress.js';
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

// 駐車場の白線（ベイ）の位置。北の西側（x -62..-40、z -14..-5）に 4 台分。道には入らない
const LOT = { x0: -62, x1: -40, z0: -14, z1: -5 };
const BAY_X = [-56, -53.5, -51, -48.5, -46];
const BAY_TOP = -13, BAY_BOT = -6;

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
  addUtilityPoles(world, 7.4, [-40, 0, 20, 40]);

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

  // 駐車場（西側・北の空き地）：アスファルトの床と白線（4 ベイ）。道路には入らない
  dressParkingLot(world, LOT.x0, LOT.x1, LOT.z0, LOT.z1, BAY_X, BAY_TOP, BAY_BOT);
  // 駐車場の中の 2 台（ベイの中心。長さは z 方向、道の向きと直角）
  for (const bx of [-54.75, -49.75]) {
    const car = world.makeCar(bx < -52 ? 0xc0392b : 0x2e86c1);
    car.position.set(bx, 0, -9.5);
  }
}
