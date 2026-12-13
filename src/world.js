import * as THREE from 'three';
import { CROPS } from './data/crops.js';
import { PLOT_COUNT } from './game/farm.js';
import { CutView } from './cutting3d.js';
import { buildCity } from './city.js';
import { buildDistricts } from './districts.js';
import { buildRural } from './rural.js';
import { dressStreet } from './streetdress.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const BOARD_CENTER = { x: -4.3, z: -12.2 };

export const SHOP_SPAWN = { x: 0, z: -9 };
export const FARM_ORIGIN = { x: 300, z: 0 };
export const FARM_SPAWN = { x: 300, z: 10 };

const SKIN = [0xf1c7a5, 0xe0a97d, 0xc68642, 0x8d5524, 0xffdbb4];
const HAIR = [0x1d1a17, 0x4b2e1f, 0x8a5a2b, 0xc9b28a, 0x6b6b6b, 0xe6e6e6];
const CLOTH = [0xc0392b, 0x2e86c1, 0x27ae60, 0xf39c12, 0x8e44ad, 0x34495e, 0xecf0f1, 0x16a085, 0xd35400];

const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

// 人（来店客・通行人）の見た目をランダムに作る
export function createPerson() {
  const g = new THREE.Group();
  const height = rand(0.92, 1.06);
  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
  const shirt = pick(CLOTH), pants = pick([0x2c3e50, 0x34495e, 0x7f8c8d, 0x1c1c1c, 0x6d4c41]);
  const skin = pick(SKIN), hair = pick(HAIR);
  const female = Math.random() < 0.5;

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, 0.2), mat(pants));
  const legR = legL.clone();
  legL.position.set(-0.12, 0.42, 0); legR.position.set(0.12, 0.42, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(female ? 0.42 : 0.48, 0.7, 0.26), mat(shirt));
  torso.position.set(0, 1.2, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), mat(skin));
  head.position.set(0, 1.74, 0);
  g.add(legL, legR, torso, head);

  const hairStyle = Math.floor(Math.random() * 4);
  if (hairStyle === 0) { // 短髪
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(hair));
    h.position.set(0, 1.78, -0.01); g.add(h);
  } else if (hairStyle === 1) { // 長髪
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.2), mat(hair));
    h.position.set(0, 1.6, -0.1); g.add(h);
  } else if (hairStyle === 2) { // 帽子
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.12, 16), mat(pick(CLOTH)));
    h.position.set(0, 1.88, 0); g.add(h);
  } // 3: スキンヘッド
  g.scale.setScalar(height);
  g.userData.height = height;
  return g;
}

export class World {
  constructor(container) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9fd3ff);
    this.scene.fog = new THREE.Fog(0x9fd3ff, 60, 220);

    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 600);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight);
    // 影と陰影：柔らかい影、ACES のトーンマップ、周囲の映り込み（IBL）
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    container.appendChild(this.renderer.domElement);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;

    this.hemi = new THREE.HemisphereLight(0xdfefff, 0x4a5a3a, 1.0);
    this.sun = new THREE.DirectionalLight(0xfff4e0, 1.6);
    this.sun.position.set(40, 60, 30);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    // 影の範囲はプレイヤーの周りだけ（followSun で追いかける）
    this.sun.shadow.camera.left = -35; this.sun.shadow.camera.right = 35;
    this.sun.shadow.camera.top = 35; this.sun.shadow.camera.bottom = -35;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 160;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;     // 影の縁をぼかす
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.colliders = [];      // {minX,maxX,minZ,maxZ} 歩けない場所
    this.interactables = [];  // {id, loc, x, z, label}
    this.customers = new Map();
    this.plots = [];          // { soil, crop, weeds, pest }
    this.walkers = [];
    this.seats = [];

    this.buildStreet();
    buildCity(this);
    buildDistricts(this);
    buildRural(this);
    dressStreet(this);
    this.buildShop();
    this.buildFarm();
    this.buildWalkers(10);
  }

  // 直方体を作る（x0..x1, y0..y1, z0..z1）。collide=true なら歩けない場所に登録する
  block(x0, x1, y0, y1, z0, z1, color, { collide = true, shadow = true } = {}) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0),
      new THREE.MeshStandardMaterial({ color, roughness: 0.9 })
    );
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    if (collide) this.colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
    return mesh;
  }

  interact(id, loc, x, z, label) {
    this.interactables.push({ id, loc, x, z, label });
  }

  buildStreet() {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800),
      new THREE.MeshStandardMaterial({ color: 0x6fa35a, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.1;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // 歩道と車道
    // 看板
    this.block(-2.2, 2.2, 3.2, 3.8, -4.2, -4.0, 0x8b1e1e, { collide: false });

    // ガソリンスタンド（店の前の道、西側）
    this.block(-27, -17, 0, 0.3, 3, 9, 0xe8e8e8, { collide: false, shadow: false });
    this.block(-26, -18, 0, 2.6, 2.5, 3.5, 0xdddddd);            // 屋根の柱
    this.block(-24.8, -19.2, 0.3, 0.9, 4.5, 5.5, 0xcc2222);      // 給油機
    this.block(-24.8, -19.2, 0.3, 0.9, 6.5, 7.5, 0xcc2222);
    this.interact('gas', 'shop', -21, 6.5, 'ガソリンスタンド（給油）');

    // 車（店の前）
    this.car = this.makeCar(0xc0392b);
    this.car.position.set(-12, 0, 1);
    this.interact('car', 'shop', -12, -1.0, '車で畑へ（30分）');
  }

  makeCar(color) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.8, 4.2), new THREE.MeshStandardMaterial({ color }));
    body.position.set(0, 0.6, 0);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.7, 2.2), new THREE.MeshStandardMaterial({ color: 0x9fb6c8 }));
    cabin.position.set(0, 1.3, -0.2);
    g.add(body, cabin);
    for (const [x, z] of [[-1.05, 1.4], [1.05, 1.4], [-1.05, -1.4], [1.05, -1.4]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 14), new THREE.MeshStandardMaterial({ color: 0x222222 }));
      w.rotation.z = Math.PI / 2; w.position.set(x, 0.4, z); g.add(w);
    }
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(g);
    return g;
  }

  buildShop() {
    const wall = 0xf3ead8, floor = 0xb98b5e;
    this.block(-6, 6, 0, 0.03, -14, -4, floor, { collide: false, shadow: false });
    this.block(-6, 6, 3, 3.2, -14, -4, 0xffffff, { collide: false, shadow: false }); // 天井
    this.block(-6, 6, 0, 3, -14.3, -14, wall);                 // 奥の壁
    this.block(-6.3, -6, 0, 3, -14, -4, wall);                 // 左の壁
    this.block(6, 6.3, 0, 3, -14, -4, wall);                   // 右の壁
    this.block(-6.3, -1, 0, 3, -4.3, -4, wall);                // 正面（左）
    this.block(1, 6.3, 0, 3, -4.3, -4, wall);                  // 正面（右）
    this.block(-1, 1, 2.4, 3, -4.3, -4, wall, { collide: false }); // ドアの上
    // 店の看板（店名は仮。ここを変えれば店名が変わる）
    const signTex = (() => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = '#2b1d12'; g.fillRect(0, 0, 512, 128);
      g.strokeStyle = '#c9a25a'; g.lineWidth = 6; g.strokeRect(8, 8, 496, 112);
      g.fillStyle = '#e9cf8a'; g.font = 'bold 74px "Noto Sans JP", "Hiragino Sans", serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('一膳食堂', 256, 68);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.05),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 }));
    sign.position.set(0, 2.55, -3.96);
    this.scene.add(sign);

    // 厨房のカウンター
    this.block(-5.8, -3.0, 0, 1.0, -13.5, -7.5, 0x8c8c8c);
    const stove = this.block(-4.9, -4.1, 1.0, 1.08, -10.2, -8.8, 0x2b2b2b, { collide: false });
    this.stoveMesh = stove;
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.3, 18), new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.5 }));
    pot.position.set(-4.5, 1.2, -9.5); this.scene.add(pot);
    this.interact('stove', 'shop', -4.5, -7.2, 'コンロ（調理）');

    // まな板（厨房のカウンターの上。包丁で切る）
    this.block(BOARD_CENTER.x - 0.25, BOARD_CENTER.x + 0.25, 1.0, 1.03, BOARD_CENTER.z - 0.2, BOARD_CENTER.z + 0.2, 0xd2a46b, { collide: false });
    this.cut = new CutView(this.scene, BOARD_CENTER);
    this.interact('cutboard', 'shop', -2.6, -12.2, 'まな板（包丁で切る）');

    // レジ・電話
    this.block(-3.2, -1.8, 0, 1.0, -6.5, -5.5, 0x6b4a2e);
    const phone = this.block(-2.8, -2.2, 1.0, 1.12, -6.2, -5.9, 0x111111, { collide: false });
    this.phoneMesh = phone;
    this.interact('phone', 'shop', -2.5, -4.7, '電話');

    // 注文ボード（奥の壁）
    this.block(-1.6, 1.6, 1.2, 2.6, -13.95, -13.85, 0x2e7d32, { collide: false });
    this.interact('board', 'shop', 0, -12.2, '注文ボード');

    // PC（ネット注文・レシピ）
    this.block(3.5, 5.5, 0, 0.9, -13.5, -11.5, 0x7b5e3c);
    this.block(4.3, 4.7, 0.9, 1.6, -13.1, -12.9, 0x222222, { collide: false });
    this.interact('pc', 'shop', 4.5, -10.7, 'PC（ネット注文・レシピ）');

    // 客席（テーブル3つ）
    const tables = [[2.0, -8.0], [4.2, -8.0], [3.1, -10.8]];
    for (const [x, z] of tables) {
      this.block(x - 0.6, x + 0.6, 0, 0.8, z - 0.6, z + 0.6, 0x9c6b3c);
      this.seats.push({ x, z: z + 1.0 }, { x, z: z - 1.0 });
    }

    // 裏手の直売台（店の後ろ）
    this.block(-1, 1, 0, 1, -17, -16.4, 0xc49a6c);
    this.interact('stall', 'shop', 0, -15.2, '裏手の直売台');
  }

  buildFarm() {
    const o = FARM_ORIGIN;
    const soil = new THREE.Mesh(new THREE.PlaneGeometry(50, 36), new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 1 }));
    soil.rotation.x = -Math.PI / 2; soil.position.set(o.x, 0.02, o.z);
    soil.receiveShadow = true;
    this.scene.add(soil);
    // 農道
    this.block(o.x - 25, o.x + 25, 0, 0.03, o.z + 14, o.z + 18, 0xb8b09a, { collide: false, shadow: false });
    // 柵
    const fence = 0xd9c79a;
    this.block(o.x - 25, o.x + 25, 0, 0.8, o.z - 18, o.z - 17.8, fence);
    this.block(o.x - 25, o.x + 25, 0, 0.8, o.z + 12, o.z + 12.2, fence, { collide: false });
    this.block(o.x - 25, o.x - 24.8, 0, 0.8, o.z - 18, o.z + 12, fence);
    this.block(o.x + 24.8, o.x + 25, 0, 0.8, o.z - 18, o.z + 12, fence);

    // 畑の区画（4列×3行）
    const cols = [-7.5, -2.5, 2.5, 7.5];
    const rows = [-6, -1, 4];
    for (const r of rows) for (const c of cols) {
      const id = this.plots.length;
      const x = o.x + c, z = o.z + r;
      const soilBox = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 3.2), new THREE.MeshStandardMaterial({ color: 0xc8a46e, roughness: 1 }));
      soilBox.position.set(x, 0.12, z); soilBox.receiveShadow = true;
      this.scene.add(soilBox);
      const crop = new THREE.Group();
      const stalk = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshStandardMaterial({ color: 0x3e9a3e }));
      stalk.position.y = 0.6; stalk.castShadow = true;
      crop.add(stalk); crop.position.set(x, 0.25, z); this.scene.add(crop);
      const weeds = new THREE.Group();
      for (const [dx, dz] of [[-1.2, -1.2], [1.2, 1.2], [1.2, -1.2], [-1.2, 1.2]]) {
        const w = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.4, 6), new THREE.MeshStandardMaterial({ color: 0x66aa33 }));
        w.position.set(x + dx, 0.2, z + dz); weeds.add(w);
      }
      this.scene.add(weeds);
      const pest = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd62828 }));
      pest.position.set(x, 1.4, z); this.scene.add(pest);
      this.plots.push({ soil: soilBox, crop, stalk, weeds, pest, x, z });
      this.interact(`plot:${id}`, 'farm', x, z, `区画 ${id + 1}`);
    }

    // 農場の車
    this.farmCar = this.makeCar(0x2e86c1);
    this.farmCar.position.set(o.x - 2, 0, 12.5);
    this.interact('car', 'farm', o.x - 2, 9, '車で店へ戻る（30分）');
  }

  buildWalkers(n) {
    for (let i = 0; i < n; i++) {
      const p = createPerson();
      const x = rand(-18, 18), z = rand(-2, 18);
      p.position.set(x, 0, z);
      this.scene.add(p);
      this.walkers.push({ mesh: p, target: { x: rand(-18, 18), z: rand(-2, 18) }, speed: rand(0.8, 1.6) });
    }
  }

  updateWalkers(dt) {
    for (const w of this.walkers) {
      const m = w.mesh;
      const dx = w.target.x - m.position.x, dz = w.target.z - m.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.5) {
        w.target = { x: rand(-18, 18), z: rand(-2, 18) };
        continue;
      }
      const s = Math.min(d, w.speed * dt);
      m.position.x += (dx / d) * s;
      m.position.z += (dz / d) * s;
      m.rotation.y = Math.atan2(dx, dz);
    }
  }

  // 来店客（夜の来店）
  spawnCustomer(orderId) {
    if (this.customers.has(orderId)) return;
    const p = createPerson();
    const seat = this.seats[this.customers.size % Math.max(1, this.seats.length)] ?? { x: 0, z: -9 };
    p.position.set(seat.x, 0, seat.z);
    this.scene.add(p);
    this.customers.set(orderId, p);
  }

  removeCustomer(orderId) {
    const p = this.customers.get(orderId);
    if (!p) return;
    this.scene.remove(p);
    this.customers.delete(orderId);
  }

  // 天気・時刻による明るさ
  setTimeOfDay(minute, weather) {
    const h = minute / 60;
    let daylight;
    if (h < 5 || h >= 20.5) daylight = 0.15;
    else if (h < 7) daylight = 0.15 + (h - 5) / 2 * 0.85;
    else if (h < 18) daylight = 1;
    else daylight = 1 - (h - 18) / 2.5 * 0.85;
    const cloud = weather === 'rain' ? 0.6 : weather === 'cloudy' ? 0.85 : 1;
    const k = Math.max(0.12, daylight) * cloud;
    this.sun.intensity = 1.6 * k;
    this.hemi.intensity = 0.4 + 0.8 * k;
    const sky = new THREE.Color(0x9fd3ff).multiplyScalar(0.12 + 0.88 * k);
    if (weather === 'rain') sky.lerp(new THREE.Color(0x6b7680), 0.5);
    if (h >= 17 && h < 20) sky.lerp(new THREE.Color(0xf39a5b), (1 - Math.abs(h - 18.5) / 1.5) * 0.4);
    this.scene.background = sky;
    this.scene.fog.color.copy(sky);
  }

  // 畑の見た目を状態から更新
  renderPlots(plots) {
    plots.forEach((p, i) => {
      const v = this.plots[i];
      if (!v) return;
      const wet = Math.max(0, Math.min(1, p.moisture / 100));
      v.soil.material.color.setRGB(0.78 - 0.45 * wet, 0.64 - 0.44 * wet, 0.43 - 0.25 * wet);
      if (!p.crop) {
        v.crop.visible = false;
      } else {
        const c = CROPS[p.crop];
        v.crop.visible = true;
        const ratio = Math.min(1, p.growth / c.growDays);
        v.stalk.scale.setScalar(0.3 + 0.7 * ratio);
        v.stalk.material.color.set(p.health > 60 ? 0x3e9a3e : 0xb5a642);
      }
      v.weeds.visible = p.weeds > 20;
      v.pest.visible = p.pests;
    });
  }

  // 注目（プレイヤー位置から近い対象を返す）
  nearest(x, z, loc) {
    let best = null, bestD = 2.4;
    for (const it of this.interactables) {
      if (it.loc !== loc) continue;
      const d = Math.hypot(it.x - x, it.z - z);
      if (d < bestD) { bestD = d; best = it; }
    }
    return best;
  }

  // 位置 (x,z) が歩けない場所か（半径 r）
  blocked(x, z, r = 0.3) {
    for (const c of this.colliders) {
      if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) return true;
    }
    return false;
  }

  // 太陽の影の範囲を、プレイヤーの周りに合わせる
  followSun(x, z) {
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x + 40, 60, z + 30);
    this.sun.target.updateMatrixWorld();
  }

  render() { this.renderer.render(this.scene, this.camera); }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  }
}
