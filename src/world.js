import * as THREE from 'three';
import { CROPS } from './data/crops.js';
import { PLOT_COUNT } from './game/farm.js';
import { CutView } from './cutting3d.js';
import { buildCity } from './city.js';
import { buildDistricts } from './districts.js';
import { buildRural } from './rural.js';
import { dressStreet } from './streetdress.js';
import { buildShopExterior, buildShopSide } from './shopfront.js';
import { applyLook } from './look.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createPerson } from './people.js';
import housesLayout from './assets/models/street_houses.json';
import alleysLayout from './assets/models/street_alleys.json';

export const BOARD_CENTER = { x: -4.3, z: -12.2 };

export const SHOP_SPAWN = { x: 0, z: -9 };

// 夜の点光源 [x, y, z, 基準 intensity, distance]。配置は docs/reference/night-light-r21.md、数値は R23 で 22:00 の見え方を見て調整した。
// 街灯 2（city.js の lamp 列の南側、灯の下）、ガソリンスタンドの庇、自分の店の店先、コンビニ、スーパー 2。
const NIGHT_LIGHTS = [
  [0.25, 5.0, 6.0, 60, 14],      // 街灯 S0（店の前）
  [-23.75, 5.0, 5.85, 60, 14],   // 街灯 S-24（ガソリンスタンドの横）
  [-22, 2.4, 7.5, 20, 8],        // ガソリンスタンドの庇の下
  [0, 2.6, -3.2, 16, 9],         // 自分の店の店先（正面の外、庇の下。店の正面と歩道を照らす）
  [-71.5, 3.3, -10, 16, 10],     // コンビニ
  [-84, 4.2, 28.4, 24, 16],      // スーパー（西）
  [-70, 4.2, 28.4, 24, 16],      // スーパー（東）
];

// 夜の明るさの係数（0〜1）。0:00〜5:00 は 1、5:00〜6:00 に 0 へ、18:00〜19:00 に 1 へ。
function nightFactor(minute) {
  const h = (((minute % 1440) + 1440) % 1440) / 60;
  return h < 5 ? 1 : h < 6 ? 1 - (h - 5) : h < 18 ? 0 : h < 19 ? h - 18 : 1;
}
export const FARM_ORIGIN = { x: 300, z: 0 };
export const FARM_SPAWN = { x: 300, z: 10 };

const rand = (a, b) => a + Math.random() * (b - a);

// 通行人の発生点（家の玄関と路地の入口）。人はここから出て歩道を歩き、同じ所へ戻って消える。
const SPAWN_OFFSET = 0.8;                                  // 玄関・路地の奥へ 0.8 m（発生点は 1 m 以内）
// 歩道と車道の z（streetdress.js の WALK_N / WALK_S / ROAD_N / ROAD_S と同じ数）
const SIDEWALK_N = [-4.5, -1.5];                           // 北の歩道（店の前、3.0 m）。縁石は -1.5..-1.3
const SIDEWALK_S = [6.0, 9.0];                             // 南の歩道（3.0 m）。縁石は 5.8..6.0
const CARRIAGEWAY = [-1.05, 5.55];                         // 車道（側溝の間、約 6.6 m）
const LANE_MARGIN = 0.5;                                   // 歩く帯は歩道の縁から 0.5 m 内側
const WALK_LANE = {                                        // 歩道の中で歩く帯：北 -4.0..-2.0、南 6.5..8.5
  N: [SIDEWALK_N[0] + LANE_MARGIN, SIDEWALK_N[1] - LANE_MARGIN],
  S: [SIDEWALK_S[0] + LANE_MARGIN, SIDEWALK_S[1] - LANE_MARGIN],
};
const EXIT_Z = { N: -4.0, S: 8.0 };                        // 発生点から歩道に出る z（どちらも歩く帯の中）
const MAX_STROLL_RETRY = 20;                               // 散歩の行き先の探し直しの上限。超えたら発生点へ戻る
const STALL_SEC = 15;                                      // この秒数、ほとんど動けなければ（道がない）その場で消す
const MOUTH_Z = { N: -4.5, S: 9.0 };                       // 店の列の前の線（路地の入口）
const EXIT_SHIFT = [0, -0.6, 0.6, -1.2, 1.2];              // 出口を横へずらす候補（歩道の小物を避ける）
const WALKER_COUNT = 28;                                   // 通行人の人数（街が空に見えないように、10 人から 20 人、R20 で 28 人に増やす）
const SPAWN_GAP = 3;                                       // 発生点から 3 m 以内に歩いている通行人がいれば、その発生点は使わない（固まらないように）

// R21 で足した発生点。玄関の面を 1 m ずらした所（店の前の家、東端と西端の家の玄関の両脇）と、路地の入口の左右 0.6 m。
// どれも玄関の前 1.2 m が空いていて（frontClear）、出口へ歩ける道（EXIT_SHIFT の中で通る候補）があり、当たり判定の中にない点だけ。
const EXTRA_SPAWNS = [
  { x: 60.7, z: -9.25, side: 'N', kind: 'door', door: { x: 61.5, z: -9.25, dx: -1, dz: 0 } },
  { x: 60.7, z: -7.25, side: 'N', kind: 'door', door: { x: 61.5, z: -7.25, dx: -1, dz: 0 } },
  { x: -11.25, z: -3.7, side: 'N', kind: 'door', door: { x: -11.25, z: -4.5, dx: 0, dz: 1 } },
  { x: -8.25, z: -3.7, side: 'N', kind: 'door', door: { x: -8.25, z: -4.5, dx: 0, dz: 1 } },
  { x: -7.25, z: -3.7, side: 'N', kind: 'door', door: { x: -7.25, z: -4.5, dx: 0, dz: 1 } },
  { x: -61.2, z: 11.75, side: 'S', kind: 'door', door: { x: -62, z: 11.75, dx: 1, dz: 0 } },
  { x: -61.2, z: 13.75, side: 'S', kind: 'door', door: { x: -62, z: 13.75, dx: 1, dz: 0 } },
  { x: 60.7, z: 11.75, side: 'S', kind: 'door', door: { x: 61.5, z: 11.75, dx: -1, dz: 0 } },
  { x: 60.7, z: 13.75, side: 'S', kind: 'door', door: { x: 61.5, z: 13.75, dx: -1, dz: 0 } },
  { x: 42.202, z: -5.3, side: 'N', kind: 'alley', door: null },
  { x: 43.402, z: -5.3, side: 'N', kind: 'alley', door: null },
  { x: -30.779, z: 9.8, side: 'S', kind: 'alley', door: null },
  { x: -29.579, z: 9.8, side: 'S', kind: 'alley', door: null },
  { x: -17.513, z: 9.8, side: 'S', kind: 'alley', door: null },
  { x: -16.313, z: 9.8, side: 'S', kind: 'alley', door: null },
  { x: 2.459, z: 9.8, side: 'S', kind: 'alley', door: null },
  { x: 20.301, z: 9.8, side: 'S', kind: 'alley', door: null },
  { x: 21.502, z: 9.8, side: 'S', kind: 'alley', door: null },
];

function spawnAt(x, z, side, kind, door = null) {
  return { x, z, side, kind, door, exit: { x, z: EXIT_Z[side] } };
}

// 発生点の一覧。玄関は家の箱のいちばん近い面から外へ、路地の入口は路地の奥へ置く
export function buildSpawnPoints() {
  const pts = [];
  for (const h of housesLayout) {
    const ex = h.entrance.x, ez = h.entrance.z;
    const faces = [
      { d: Math.abs(ex - h.x0), dx: -1, dz: 0 },
      { d: Math.abs(ex - (h.x0 + h.w)), dx: 1, dz: 0 },
      { d: Math.abs(ez - h.z0), dx: 0, dz: -1 },
      { d: Math.abs(ez - (h.z0 + h.d)), dx: 0, dz: 1 },
    ];
    const f = faces.reduce((a, b) => (b.d < a.d ? b : a));
    const side = ez < 0 ? 'N' : 'S';
    // door：玄関の点と外へ向く向き（玄関の前 1.2 m を調べるため）
    pts.push(spawnAt(ex + f.dx * SPAWN_OFFSET, ez + f.dz * SPAWN_OFFSET, side, 'door',
      { x: ex, z: ez, dx: f.dx, dz: f.dz }));
  }
  for (const a of alleysLayout) {
    const side = a.z_side === 'north' ? 'N' : 'S';
    const xc = (a.x0 + a.x1) / 2;
    const z = side === 'N' ? MOUTH_Z.N - SPAWN_OFFSET : MOUTH_Z.S + SPAWN_OFFSET;
    pts.push(spawnAt(xc, z, side, 'alley'));
  }
  for (const e of EXTRA_SPAWNS) pts.push(spawnAt(e.x, e.z, e.side, e.kind, e.door));
  return pts;
}


export class World {
  constructor(container) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9fd3ff);
    this.scene.fog = new THREE.Fog(0x9fd3ff, 30, 150);   // 遠くの道を薄く霞ませる（色は時刻ごとに空と揃える）

    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 600);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight);
    // 影と陰影：柔らかい影、ACES のトーンマップ、周囲の映り込み（IBL）
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;

    this.hemi = new THREE.HemisphereLight(0xbfd9ff, 0x5a5040, 0.8);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sun.position.set(40, 60, 30);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    // 影の範囲はプレイヤーの周りだけ（followSun で追いかける）
    this.sun.shadow.camera.left = -24; this.sun.shadow.camera.right = 24;
    this.sun.shadow.camera.top = 24; this.sun.shadow.camera.bottom = -24;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 150;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;     // 影の縁をぼかす
    this.scene.add(this.hemi, this.sun, this.sun.target);

    // 夜の局所的な明かり（点光源 7 本・本数は固定。docs/reference/night-light-r21.md）
    // 本数を変えるとシェーダーが作り直されるので、起動時に作って intensity だけを setTimeOfDay で変える。
    // 影は落とさない（castShadow = false）。visible と add/remove は使わない。
    this.nightLights = NIGHT_LIGHTS.map(([x, y, z, intensity, distance]) => {
      const l = new THREE.PointLight(0xffd9a0, 0, distance, 2);
      l.position.set(x, y, z);
      l.castShadow = false;
      l.userData.baseIntensity = intensity;
      this.scene.add(l);
      return l;
    });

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
    this.buildWalkers(WALKER_COUNT);
    applyLook(this);   // 接地の影・壁の汚れ・庇の退色（src/look.js）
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

    // ガソリンスタンド（店の前の道、西側）。車道（z -1.05..5.55）には入れず、南の歩道（z 6..9）の上に置く。
    // 見た目と当たり判定は同じ位置にそろえる。
    this.block(-27, -17, 0, 0.3, 6, 9, 0xe8e8e8, { collide: false, shadow: false });   // 給油の床
    // 屋根の柱：南の端（z 8.5）の2本だけ。北側（z 6.5）の柱は歩道の通路に立つので置かない。
    // 柱の位置ごとに 0.2 m の当たり判定（柱の足元だけが歩けない場所）
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.9 });
    for (const px of [-25.8, -18.2]) {
      const pz = 8.5;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.5, 0.2), canopyMat);
      post.position.set(px, 1.25, pz); post.castShadow = true; this.scene.add(post);
      this.colliders.push({ minX: px - 0.1, maxX: px + 0.1, minZ: pz - 0.1, maxZ: pz + 0.1 });
    }
    // 庇の屋根は頭の上（高さ 2.5 m 以上）。北側は柱なしで張り出す。歩けない場所ではないので当たり判定は付けない
    const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.2, 2.2), canopyMat);
    canopyRoof.position.set(-22, 2.6, 7.5); canopyRoof.castShadow = true; this.scene.add(canopyRoof);
    // 給油機（2基）：見た目の箱と同じ位置に当たり判定を付ける。南の建物の壁（z 9）に寄せ、
    // 北側（操作点 (-21, 6.5) の側）を通路として空ける
    this.block(-24.8, -19.2, 0.3, 0.9, 7.7, 8.2, 0xcc2222);      // 給油機 1
    this.block(-24.8, -19.2, 0.3, 0.9, 8.5, 9.0, 0xcc2222);      // 給油機 2
    this.interact('gas', 'shop', -21, 6.5, 'ガソリンスタンド（給油）');

    // 車（店の前）
    this.car = this.makeCar(0xc0392b);
    this.car.position.set(-12, 0, 1);
    this.car.rotation.y = Math.PI / 2;   // 車体の長さを道（x 方向）に合わせる（parked 車と同じ向き）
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
    // 店の外観（看板・暖簾・ガラス戸・屋根など）。店名は shopfront.js の signTex で変える
    buildShopExterior(this);
    // 横の面の1階の見た目（当たり判定は上の block のまま。外側に重ねるだけ）
    buildShopSide(this, -1);
    buildShopSide(this, 1);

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

  // 通行人は最初は隠れていて、少し後から発生点（玄関・路地の入口）に1人ずつ現れる。人数は今までどおり n
  buildWalkers(n) {
    this.spawnPoints = buildSpawnPoints();
    for (let i = 0; i < n; i++) {
      const p = createPerson();
      p.visible = false;
      this.scene.add(p);
      this.walkers.push({
        mesh: p, speed: rand(0.8, 1.6), stage: 'wait', wait: rand(0, 6),
        home: null, path: [], tripsLeft: 0, idle: 0, retry: 0, still: 0, lastX: 0, lastZ: 0,
      });
    }
  }

  // 発生点を1つ選ぶ。玄関から歩道の出口までの道が当たり判定に当たらないものだけ。
  // 出口が歩道の小物（看板、自転車など）に当たるときは、出口を横へずらして通れる所を探す
  pickSpawn() {
    for (let t = 0; t < 30; t++) {
      const s = this.spawnPoints[Math.floor(Math.random() * this.spawnPoints.length)];
      if (s.door && !this.frontClear(s.door)) continue;   // 玄関の前 1.2 m が空いていない家は使わない
      if (this.walkerNear(s)) continue;                    // 歩いている人が近くにいる発生点は使わない
      for (const dx of EXIT_SHIFT) {
        const exit = { x: s.exit.x + dx, z: s.exit.z };
        if (this.clearLine(s.x, s.z, exit.x, exit.z)) return { ...s, exit };
      }
    }
    return null;
  }

  // 発生点の近く（SPAWN_GAP m 以内）に、今歩いている通行人がいるか
  walkerNear(p) {
    return this.walkers.some(o => o.mesh.visible && Math.hypot(o.mesh.position.x - p.x, o.mesh.position.z - p.z) < SPAWN_GAP);
  }

  // 玄関から外へ 0.5〜1.2 m の所が、当たり判定に当たらないか
  frontClear(door) {
    for (let t = 0.5; t <= 1.2 + 1e-6; t += 0.1) {
      if (this.blocked(door.x + door.dx * t, door.z + door.dz * t)) return false;
    }
    return true;
  }

  // 歩道の上の次の行き先（今いる所から近く、道が当たり判定に当たらない点）。nearX があれば、その x の近く
  pickStroll(w, nearX) {
    const lane = WALK_LANE[w.home.side];
    const from = w.mesh.position;
    for (let t = 0; t < 30; t++) {
      const c = nearX === null ? from.x + rand(-15, 15) : nearX + rand(-4, 4);
      const x = Math.max(-60, Math.min(60, c));
      const z = rand(lane[0], lane[1]);
      if (this.clearLine(from.x, from.z, x, z)) return { x, z };
    }
    return null;
  }

  // 今いる所から目的の点へ行く経路（点の列）。直線が通れば目的の点だけ。通れなければ、歩く帯の中の
  // 中継点を 1 つ挟む（小物を迂回する）。中継点は歩く帯の縁と中ほどの z を候補にする。
  // 見つからなければ null（直線で進むと当たり判定に入るので、呼んだ側で消す）
  routeTo(w, target) {
    const from = w.mesh.position;
    if (this.clearLine(from.x, from.z, target.x, target.z)) return [target];
    const lane = WALK_LANE[w.home.side];
    const zs = [lane[0], lane[1], (lane[0] + lane[1]) / 2, lane[0] + (lane[1] - lane[0]) / 4, lane[1] - (lane[1] - lane[0]) / 4];   // 元の 2 点を先に調べ、既存の経路を変えない
    const span = Math.abs(target.x - from.x);
    const dir = Math.sign(target.x - from.x) || 1;
    for (let d = 0; d <= span + 0.5; d += 0.5) {
      const x = from.x + dir * d;
      for (const z of zs) {
        const relay = { x, z };
        if (this.clearLine(from.x, from.z, x, z) && this.clearLine(x, z, target.x, target.z)) return [relay, target];
      }
    }
    return null;
  }

  // 通行人を今の場所から消して、発生点で待たせる（道がないとき・止まったとき）
  hideWalker(w) {
    w.mesh.visible = false;
    w.stage = 'wait';
    w.wait = rand(3, 10);
    w.path = [];
    w.idle = 0;
    w.still = 0;
  }

  // 2 点を結ぶ線が歩けるか（0.1 m ごとに blocked を調べる、余白 0.4 m）
  clearLine(x0, z0, x1, z1) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (this.blocked(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, 0.4)) return false;   // 歩く人の体の余白を 0.1 m 多く取る
    }
    return true;
  }

  updateWalkers(dt) {
    for (const w of this.walkers) this.stepWalker(w, dt);
  }

  // 出現 → 路地を出る → 歩道を数回歩く → 発生点へ戻る → 消えて少し待つ（また発生点から出る）
  stepWalker(w, dt) {
    const m = w.mesh;
    if (w.stage === 'wait') {
      w.wait -= dt;
      if (w.wait > 0) return;
      const home = this.pickSpawn();
      if (!home) { w.wait = 1; return; }
      w.home = home;
      m.position.set(home.x, 0, home.z);
      m.visible = true;
      w.stage = 'out';
      w.path = [home.exit];
      w.tripsLeft = 2 + Math.floor(rand(0, 3));   // 歩道を歩く回数（2〜4）
      w.retry = 0;
      w.still = 0; w.lastX = home.x; w.lastZ = home.z;
      return;
    }
    // 止まっている時間を数える。STALL_SEC 秒ほとんど動けなければ、道がないとみなして消す
    const px = m.position.x, pz = m.position.z;
    if (Math.hypot(px - w.lastX, pz - w.lastZ) > 0.05) { w.still = 0; w.lastX = px; w.lastZ = pz; }
    else if ((w.still = (w.still || 0) + dt) > STALL_SEC) { this.hideWalker(w); return; }
    if (w.idle > 0) { w.idle -= dt; return; }
    if (w.path.length === 0) {
      if (w.stage === 'out') w.stage = 'stroll';
      if (w.stage === 'stroll') {
        if (w.tripsLeft <= 0) {
          // 今いる所から出口へ道が通れるときだけ戻る。通れないときは出口の近くまで歩いてから戻る
          if (this.clearLine(m.position.x, m.position.z, w.home.exit.x, w.home.exit.z)) {
            w.stage = 'back';
            w.path = [w.home.exit, { x: w.home.x, z: w.home.z }];
            return;
          }
          // 出口へ道が通らない。探し直しの回数が上限に届いたら、発生点へ戻って消える（経路は routeTo で迂回）
          if (++w.retry >= MAX_STROLL_RETRY) {
            const route = this.routeTo(w, w.home.exit);
            if (!route) { this.hideWalker(w); return; }   // 出口へ歩ける道がない。当たり判定の中は通らず、消す
            w.stage = 'back';
            w.path = [...route, { x: w.home.x, z: w.home.z }];
            return;
          }
          const t = this.pickStroll(w, w.home.exit.x);
          if (t) w.path = [t]; else w.idle = 1;
          return;
        }
        const t = this.pickStroll(w, null);
        if (t) { w.path = [t]; w.tripsLeft--; } else { w.idle = 1; }
        return;
      }
      if (w.stage === 'back') {       // 発生点に戻ったら消える
        this.hideWalker(w);
        return;
      }
    }
    const wp = w.path[0];
    const dx = wp.x - m.position.x, dz = wp.z - m.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.1) { w.path.shift(); return; }
    const s = Math.min(d, w.speed * dt);
    m.position.x += (dx / d) * s;
    m.position.z += (dz / d) * s;
    m.rotation.y = Math.atan2(dx, dz);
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
    // 夜の床（NIGHT）。昼（12:00）は 1 のままなので、昼の見た目は変わらない。
    const NIGHT = 0.08;
    let daylight;
    if (h < 5 || h >= 20.5) daylight = NIGHT;
    else if (h < 7) daylight = NIGHT + (h - 5) / 2 * (1 - NIGHT);
    else if (h < 18) daylight = 1;
    else daylight = 1 - (h - 18) / 2.5 * (1 - NIGHT);
    const cloud = weather === 'rain' ? 0.6 : weather === 'cloudy' ? 0.85 : 1;
    const k = daylight * cloud;
    // 0（夜）〜1（昼）。空の環境光（hemi）は夜に大きく落とし、点光源が目立つようにする。
    const dayness = (daylight - NIGHT) / (1 - NIGHT);
    this.sun.intensity = 2.2 * k;
    this.hemi.intensity = 0.8 * (0.5 + 0.5 * k) * (0.3 + 0.7 * dayness);
    this.scene.environmentIntensity = 0.35 * (0.2 + 0.8 * dayness);   // 環境光（RoomEnvironment）も夜は落とす
    const night = nightFactor(minute);
    for (const l of this.nightLights) l.intensity = l.userData.baseIntensity * night;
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
