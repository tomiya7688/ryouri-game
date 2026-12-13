// 街の見た目。参考：東京の下町の商店街（谷中・高円寺あたりの低層の店舗兼住宅）。
// 建物は Blender の GLB（buildings3d.js）。ここは街路樹、街灯、電柱と電線、駐車車両などを置く。
import * as THREE from 'three';
import { makeTree, tileRoofTex, awningTex, plaster } from './streetdress.js';
import { loadStreetBuildings } from './buildings3d.js';


const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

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

  // 建物は Blender で作った GLB を読む（tools/blender/build_street.py）
  loadStreetBuildings(world);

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
