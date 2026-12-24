// 手で掴んで動かす（docs/game-design.md 13.4）
// 物の状態はこのファイルだけで持つ。物の position は「底の中心」。当たりは軸にそろえた箱で簡単に扱う。
import * as THREE from 'three';

const REACH = 2.2;          // 手が届く距離（目から）
const GRAVITY = 9.8;
const GROUND_Y = 0;         // 屋外の地面
const SKIN = 0xe3ac86;

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });

function part(group, geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

// ---- 物の形（原点は底の中心） ----
// r: 当たりの半径、h: 高さ、top: 上に物を置いたときの高さ、grip: 手で持つ点
export const MAKERS = {
  tomato() {
    const g = new THREE.Group();
    part(g, new THREE.SphereGeometry(0.055, 18, 14), mat(0xd2321f, { roughness: 0.35 }), 0, 0.05).scale.y = 0.9;
    part(g, new THREE.ConeGeometry(0.025, 0.018, 5), mat(0x3f7d2b), 0, 0.105);
    return { g, label: 'トマト', r: 0.055, h: 0.11 };
  },
  onion() {
    const g = new THREE.Group();
    part(g, new THREE.SphereGeometry(0.058, 18, 14), mat(0xc98a3c), 0, 0.055).scale.y = 0.95;
    part(g, new THREE.ConeGeometry(0.018, 0.04, 8), mat(0xa86c2c), 0, 0.12);
    return { g, label: '玉ねぎ', r: 0.058, h: 0.13 };
  },
  carrot() {
    const g = new THREE.Group();
    part(g, new THREE.CylinderGeometry(0.035, 0.012, 0.2, 12), mat(0xe8751a), 0, 0.035, 0).rotation.x = Math.PI / 2;
    part(g, new THREE.CylinderGeometry(0.012, 0.018, 0.05, 6), mat(0x4c8f2f), 0, 0.035, 0.12).rotation.x = Math.PI / 2;
    return { g, label: 'にんじん', r: 0.09, h: 0.07 };
  },
  potato() {
    const g = new THREE.Group();
    part(g, new THREE.SphereGeometry(0.05, 14, 10), mat(0xb99a5b, { roughness: 0.9 }), 0, 0.042).scale.set(1.3, 0.85, 1);
    return { g, label: 'じゃがいも', r: 0.06, h: 0.085 };
  },
  pot() {
    const g = new THREE.Group();
    const steel = mat(0xb8bec4, { metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide });
    part(g, new THREE.CylinderGeometry(0.14, 0.13, 0.15, 28, 1, true), steel, 0, 0.075);
    part(g, new THREE.CylinderGeometry(0.13, 0.13, 0.012, 28), steel, 0, 0.006);
    part(g, new THREE.TorusGeometry(0.14, 0.008, 8, 32), steel, 0, 0.15).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) part(g, new THREE.BoxGeometry(0.045, 0.018, 0.08), mat(0x222222), s * 0.16, 0.12);
    return { g, label: '鍋', r: 0.17, h: 0.16, top: 0.015, grip: [0.16, 0.08, 0] };
  },
  pan() {
    const g = new THREE.Group();
    const iron = mat(0x34363a, { metalness: 0.6, roughness: 0.45, side: THREE.DoubleSide });
    part(g, new THREE.CylinderGeometry(0.14, 0.115, 0.045, 28, 1, true), iron, 0, 0.0225);
    part(g, new THREE.CylinderGeometry(0.115, 0.115, 0.01, 28), iron, 0, 0.005);
    // 柄は手前（+z）へ
    part(g, new THREE.BoxGeometry(0.035, 0.022, 0.18), mat(0x5a3a22), 0, 0.038, 0.225);
    return { g, label: 'フライパン', r: 0.14, h: 0.05, top: 0.012, grip: [0, 0.028, 0.27] };
  },
  plate() {
    const g = new THREE.Group();
    const china = mat(0xf4f1ea, { roughness: 0.25, side: THREE.DoubleSide });
    const profile = [[0.001, 0.008], [0.08, 0.008], [0.125, 0.025], [0.12, 0.028], [0.078, 0.014], [0.001, 0.014]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    part(g, new THREE.LatheGeometry(profile, 32), china);
    part(g, new THREE.CylinderGeometry(0.07, 0.07, 0.008, 28), china, 0, 0.004);
    part(g, new THREE.TorusGeometry(0.11, 0.003, 6, 40), mat(0x2b5c8a), 0, 0.023).rotation.x = Math.PI / 2;
    return { g, label: '皿', r: 0.125, h: 0.03, top: 0.014, grip: [0, -0.012, 0.1] };
  },
  knife() {
    const g = new THREE.Group();
    part(g, new THREE.BoxGeometry(0.04, 0.004, 0.17), mat(0xd9dee3, { metalness: 0.8, roughness: 0.25 }), 0, 0.01, -0.06);
    part(g, new THREE.BoxGeometry(0.028, 0.02, 0.11), mat(0x4a2f1c), 0, 0.01, 0.075);
    return { g, label: '包丁', r: 0.09, h: 0.022, grip: [0, 0.01, 0.08] };
  },
};

// 最初に置く場所 [種類, x, 台の高さ, z, 向き]。厨房のカウンター（上面 1.0）、卓上コンロ（上面 1.06）、客席
// 食材は冷蔵庫から取り出す（src/cooking3d.js）
const LAYOUT = [
  ['plate', -3.3, 1.0, -7.75, 0],
  ['plate', -3.3, 1.0, -8.05, 0],
  ['plate', -3.65, 1.0, -7.9, 0],
  ['pan', -3.42, 1.06, -10.3, Math.PI / 2],
  ['pot', -3.42, 1.06, -10.88, 0],
  ['knife', -3.3, 1.0, -11.6, 0],
  ['plate', 2.0, 0.8, -8.0, 0],
];

function makeHand() {
  const g = new THREE.Group();
  const skin = mat(SKIN, { roughness: 0.75 });
  // 原点が「持つ点」。手のひらはその下、指は向こう側へ回り込む。+z が手首側
  part(g, new THREE.SphereGeometry(0.045, 16, 12), skin, 0, -0.022, 0.012).scale.set(1, 0.42, 1.15);
  for (let i = 0; i < 4; i++) {
    const x = -0.03 + i * 0.02;
    part(g, new THREE.CapsuleGeometry(0.0095, 0.045, 4, 8), skin, x, -0.022, -0.045).rotation.x = Math.PI / 2 - 0.15;
    part(g, new THREE.CapsuleGeometry(0.009, 0.022, 4, 8), skin, x, -0.004, -0.072).rotation.x = 0.35;
  }
  const thumb = part(g, new THREE.CapsuleGeometry(0.011, 0.045, 4, 8), skin, -0.048, -0.008, -0.002);
  thumb.rotation.set(Math.PI / 2 - 0.5, 0.35, 0);
  // 手首・腕・袖
  const arm = (r0, r1, len, material, from) => {
    const dir = new THREE.Vector3(0.45, -0.45, 0.77).normalize();
    const m = part(g, new THREE.CylinderGeometry(r1, r0, len, 14), material);
    m.position.copy(dir).multiplyScalar(from + len / 2).add(new THREE.Vector3(0, -0.022, 0.03));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  };
  arm(0.038, 0.029, 0.16, skin, 0);
  arm(0.056, 0.045, 0.4, mat(0xf2f2ee, { roughness: 0.9 }), 0.14);
  g.visible = false;
  return g;
}

// 動かない物（壁・家具・台）の箱を集める
function collectSolids(world) {
  const scene = world.scene;
  scene.updateMatrixWorld(true);
  const moving = new Set(world.walkers.map(w => w.mesh));
  const solids = [];
  const walk = o => {
    if (moving.has(o) || !o.visible) return;
    const type = o.geometry?.type;
    if (o.isMesh && !o.isInstancedMesh && (type === 'BoxGeometry' || type === 'CylinderGeometry')) {
      solids.push(new THREE.Box3().setFromObject(o));
    }
    o.children.forEach(walk);
  };
  walk(scene);
  // 同じ大きさの箱がない当たり判定（高さが分からない物）は、壁として扱う
  const near = (a, b) => Math.abs(a - b) < 0.05;
  for (const c of world.colliders) {
    const known = solids.some(b => near(b.min.x, c.minX) && near(b.max.x, c.maxX) && near(b.min.z, c.minZ) && near(b.max.z, c.maxZ));
    if (!known) solids.push(new THREE.Box3(new THREE.Vector3(c.minX, 0, c.minZ), new THREE.Vector3(c.maxX, 3, c.maxZ)));
  }
  return solids;
}

export class Grab {
  constructor(world) {
    this.world = world;
    this.camera = world.camera;
    this.solids = collectSolids(world);
    this.ray = new THREE.Ray();
    this.held = null;
    this.hover = null;
    this.spot = null;        // 持っているとき、置ける場所
    this.yaw = 0;

    this.look = null;        // 画面の中央で見ている物（持っている物は除く）
    this.items = [];
    for (const [kind, x, y, z, ry] of LAYOUT) this.add(kind, MAKERS[kind](), x, y, z, ry);

    this.hand = makeHand();
    world.scene.add(this.hand);

    // 置く場所の目印
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    world.scene.add(this.marker);

    // 画面中央の点（どれを見ているかの目安）
    this.dot = document.createElement('div');
    this.dot.style.cssText = 'position:fixed;left:50%;top:50%;width:5px;height:5px;margin:-3px 0 0 -3px;border-radius:50%;background:#fff;box-shadow:0 0 3px #000;pointer-events:none;display:none';
    document.body.appendChild(this.dot);
  }

  // 物を増やす。def は MAKERS と同じ形
  add(kind, def, x = 0, y = 0, z = 0, ry = 0) {
    def.g.position.set(x, y, z);
    def.g.rotation.y = ry;
    this.world.scene.add(def.g);
    const it = { kind, mesh: def.g, label: def.label, r: def.r, h: def.h, top: def.top ?? def.h,
      grip: new THREE.Vector3(...(def.grip ?? [0, 0, 0])), falling: false, vy: 0 };
    this.items.push(it);
    return it;
  }

  remove(it) {
    this.world.scene.remove(it.mesh);
    this.items.splice(this.items.indexOf(it), 1);
    if (this.held === it) { this.held = null; this.spot = null; }
    if (this.hover === it) this.hover = null;
    if (this.look === it) this.look = null;
    this.wake();
  }

  // 手に持たせる
  take(it) {
    this.highlight(null);
    this.held = it;
    it.falling = false;
  }

  // 持っている物を、指定の場所に置く
  putAt(it, x, y, z) {
    it.mesh.position.set(x, y, z);
    it.mesh.scale.setScalar(1);
    it.mesh.rotation.set(0, 0, 0);
    if (this.held === it) { this.held = null; this.spot = null; }
  }

  // ---- 当たり ----
  itemBox(it, height = it.h) {
    const p = it.mesh.position;
    return new THREE.Box3(new THREE.Vector3(p.x - it.r, p.y, p.z - it.r), new THREE.Vector3(p.x + it.r, p.y + height, p.z + it.r));
  }

  // 自分以外の、当たる箱（壁・家具・置いてある他の物）
  obstacles(self) {
    const list = this.solids.slice();
    for (const it of this.items) if (it !== self && it !== this.held && !it.falling) list.push(this.itemBox(it, it.top));
    return list;
  }

  // 底の中心が (x,y,z) のとき、重なっている箱
  overlap(it, x, y, z, list) {
    const e = 0.004;
    return list.find(b => x + it.r > b.min.x + e && x - it.r < b.max.x - e &&
      z + it.r > b.min.z + e && z - it.r < b.max.z - e && y + it.h > b.min.y + e && y < b.max.y - e);
  }

  rayBoxes(list, maxDist) {
    let best = null;
    const p = new THREE.Vector3();
    for (const b of list) {
      if (b.containsPoint(this.ray.origin) || !this.ray.intersectBox(b, p)) continue;
      const d = p.distanceTo(this.ray.origin);
      if (d <= maxDist && (!best || d < best.dist)) best = { dist: d, point: p.clone(), box: b };
    }
    return best;
  }

  // 見ている物（手が届き、壁や台に隠れていない物）
  lookedItem() {
    const wall = this.rayBoxes(this.solids, REACH)?.dist ?? REACH;
    const hits = [];
    const p = new THREE.Vector3();
    for (const it of this.items) {
      if (it === this.held) continue;
      const b = this.itemBox(it).expandByScalar(0.025);
      if (!this.ray.intersectBox(b, p)) continue;
      const dist = p.distanceTo(this.ray.origin);
      if (dist <= Math.min(REACH, wall + 0.06)) hits.push({ it, dist });
    }
    if (!hits.length) return null;
    const near = Math.min(...hits.map(h => h.dist));
    // 鍋や皿の中の小さい物を先に選べるようにする
    return hits.filter(h => h.dist < near + 0.2).sort((a, b) => a.it.r - b.it.r)[0].it;
  }

  // 持っている物を置ける場所（見ている面の上）。置けないときは null
  findSpot(it) {
    const list = this.obstacles(it);
    const hit = this.rayBoxes(list, REACH);
    let point = hit?.point;
    if (hit) {
      if (point.y < hit.box.max.y - 0.005 || this.ray.direction.y >= 0) return null;   // 上の面ではない
    } else {
      if (this.ray.direction.y >= -0.05) return null;
      const t = (GROUND_Y - this.ray.origin.y) / this.ray.direction.y;
      if (t > REACH) return null;
      point = this.ray.at(t, new THREE.Vector3());
    }
    const y = point.y;
    let { x, z } = point;
    // 壁や隣の物にめり込むなら、横へ押し出す
    for (let i = 0; i < 4; i++) {
      const b = this.overlap(it, x, y, z, list);
      if (!b) return new THREE.Vector3(x, y, z);
      const moves = [[b.min.x - it.r - x, 0], [b.max.x + it.r - x, 0], [0, b.min.z - it.r - z], [0, b.max.z + it.r - z]];
      const [dx, dz] = moves.sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1]))[0];
      x += dx; z += dz;
    }
    return null;
  }

  // ---- 操作 ----
  // 左クリック：掴む／置く
  click() {
    if (!this.held) {
      if (!this.hover) return;
      this.held = this.hover;
      this.held.falling = false;
      this.highlight(null);
      this.wake();             // 上に乗っていた物は落ちる
    } else if (this.spot) {
      const it = this.held;
      it.mesh.position.copy(this.spot);
      it.mesh.scale.setScalar(1);
      it.mesh.rotation.set(0, this.yaw, 0);
      this.held = null;
      this.spot = null;
    }
  }

  // G：手を離して落とす
  drop(player) {
    const it = this.held;
    if (!it) return;
    const list = this.obstacles(it);
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const y = 1.2;
    let x = player.x, z = player.z;
    // 体の位置から前へ少しずつ出し、壁や台の手前で止める
    for (let d = 0.02; d <= 0.55; d += 0.02) {
      const nx = player.x + fx * d, nz = player.z + fz * d;
      if (this.overlap(it, nx, y, nz, list)) break;
      x = nx; z = nz;
    }
    it.mesh.position.set(x, y, z);
    it.mesh.scale.setScalar(1);
    it.mesh.rotation.set(0, player.yaw, 0);
    it.falling = true;
    it.vy = 0;
    this.held = null;
    this.spot = null;
  }

  wake() {
    for (const it of this.items) if (it !== this.held) { it.falling = true; it.vy = 0; }
  }

  fall(dt) {
    // 低い物から順に着地させると、積んだ物の順番が崩れない
    const falling = this.items.filter(it => it.falling && it !== this.held)
      .sort((a, b) => a.mesh.position.y - b.mesh.position.y);
    for (const it of falling) {
      const p = it.mesh.position;
      it.vy -= GRAVITY * dt;
      const next = p.y + it.vy * dt;
      let floor = GROUND_Y, support = null;
      for (const b of this.obstacles(it)) {
        if (p.x + it.r <= b.min.x || p.x - it.r >= b.max.x || p.z + it.r <= b.min.z || p.z - it.r >= b.max.z) continue;
        if (b.max.y <= p.y + 0.01 && b.max.y > floor) { floor = b.max.y; support = b; }
      }
      if (next > floor) { p.y = next; continue; }
      p.y = floor;
      it.falling = false;
      it.vy = 0;
      // 台の端にかかったら、中心が台の上に来るように寄せる
      if (support) {
        const x = THREE.MathUtils.clamp(p.x, support.min.x, support.max.x);
        const z = THREE.MathUtils.clamp(p.z, support.min.z, support.max.z);
        if (!this.overlap(it, x, p.y, z, this.obstacles(it))) { p.x = x; p.z = z; }
      }
    }
  }

  highlight(it) {
    if (this.hover === it) return;
    const tint = (item, v) => item?.mesh.traverse(o => { if (o.isMesh) o.material.emissive?.setScalar(v); });
    tint(this.hover, 0);
    this.hover = it;
    tint(it, 0.018);
  }

  // ---- 毎フレーム ----
  // active：歩き回っている間だけ true（パネル・包丁の画面では false）。cutting：包丁の画面
  update(dt, { active, locked, cutting, board }) {
    this.fall(dt);
    // 包丁の画面では、まな板のまわりの物を隠す
    for (const it of this.items) {
      it.mesh.visible = !(cutting && Math.hypot(it.mesh.position.x - board.x, it.mesh.position.z - board.z) < 0.6);
    }
    this.camera.updateMatrixWorld();
    this.ray.origin.setFromMatrixPosition(this.camera.matrixWorld);
    this.camera.getWorldDirection(this.ray.direction);
    this.dot.style.display = active && locked ? 'block' : 'none';

    const it = this.held;
    this.spot = null;
    this.look = active ? this.lookedItem() : null;
    this.highlight(!it ? this.look : null);
    this.marker.visible = false;
    this.hand.visible = false;
    if (!it) return;
    it.mesh.visible = !cutting;
    if (cutting) return;

    this.yaw = this.camera.rotation.y;
    if (active) this.spot = this.findSpot(it);
    if (this.spot) {
      this.marker.position.copy(this.spot).y += 0.004;
      this.marker.scale.setScalar(Math.max(0.07, it.r + 0.015));
      this.marker.visible = true;
    }

    // 目の前の右下に持つ。大きい物ほど少し遠く
    const hold = new THREE.Vector3(0.14 + it.r * 0.4, -0.13 - it.h * 0.5, -(0.46 + it.r * 1.1 + it.grip.z))
      .applyMatrix4(this.camera.matrixWorld);
    // 壁や台の向こうに出るときは、手前に縮める
    const dir = hold.clone().sub(this.ray.origin);
    const len = dir.length();
    const ray = this.ray.direction.clone();
    this.ray.direction.copy(dir.normalize());
    const wall = this.rayBoxes(this.solids, len + it.r);
    this.ray.direction.copy(ray);
    let scale = 1;
    if (wall) {
      // 縮めた分だけ小さくすると、画面上の見え方は変わらず、めり込まない
      scale = Math.max(0.25, (wall.dist - 0.02) / (len + it.r));
      hold.copy(this.ray.origin).addScaledVector(dir, len * scale);
    }
    it.mesh.position.copy(hold);
    it.mesh.rotation.set(0, this.yaw, 0);
    it.mesh.scale.setScalar(scale);
    this.hand.visible = true;
    this.hand.scale.setScalar(scale * 1.2);
    this.hand.rotation.set(0, this.yaw, 0);
    this.hand.position.copy(it.grip).multiplyScalar(scale).applyEuler(this.hand.rotation).add(hold);
  }

  // 画面下の案内
  prompt() {
    if (this.held) {
      return this.spot ? `クリック：${this.held.label}を置く　G：落とす` : `${this.held.label}を持っている　G：落とす`;
    }
    return this.hover ? `クリック：${this.hover.label}を掴む` : '';
  }
}
