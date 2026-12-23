// 包丁で切る時の 3D 表示。まな板の上に食材を置き、切った後のピースを描く。
// 座標の単位：ゲーム内の 1 単位 = 1 m。食材の寸法は cm で持つ（CM で換算）。
import * as THREE from 'three';
import { CUT_ITEMS } from './game/cutting.js';

const CM = 0.01;
export const BOARD_TOP_Y = 1.03;   // まな板の天板の高さ
const COLORS = {
  '玉ねぎ': 0xeedcae, 'ビーツ': 0x7a1f3d, 'ジャガイモ': 0xd9b77e, 'キャベツ': 0xbfe19a,
  'ニンジン': 0xf28a2e, 'トマト': 0xe2503d, 'ナス': 0x5e3d7f, '大根': 0xf6f3e8,
};
// 切った面（中身）の色。外側の皮の色（COLORS）とは別にする
const INSIDE = {
  '玉ねぎ': 0xf1ecf6, 'ビーツ': 0xb3244f, 'ジャガイモ': 0xf4ecd6, 'キャベツ': 0xd3ecaa,
  'ニンジン': 0xf9a450, 'トマト': 0xf3e2a8, 'ナス': 0xe6efc2, '大根': 0xfbfaf2,
};

export class CutView {
  constructor(scene, center) {
    this.center = center;                  // まな板の中心 {x,z}
    this.origin = { x: 0, z: 0 };          // 食材の角（ローカル座標 0,0）
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.whole = null;                     // 丸ごとの食材
    this.pieces = null;                    // 切った後のピース（頂点色つきの 1 メッシュ）
    this.H = 0;
    this.name = '';

    // 包丁は押している間だけ見せる。細く・半透明にして、真上から見たときに食材を隠さない（見た目だけ）
    this.knife = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.006, 0.16),
      new THREE.MeshStandardMaterial({
        color: 0xd7dde2, metalness: 0.9, roughness: 0.25, transparent: true, opacity: 0.55, depthWrite: false,
      })
    );
    this.knife.visible = false;
    this.group.add(this.knife);

    // 狙いの印（押していない間）。食材の手前と奥の、まな板の上に置く細い目盛り。食材の外に出すので食材は隠さない（見た目だけ）
    this.aim = new THREE.Group();
    const aimMat = new THREE.MeshBasicMaterial({ color: 0x3a3a3a, transparent: true, opacity: 0.45, depthWrite: false });
    const tickGeo = new THREE.BoxGeometry(0.003, 0.001, 0.026);
    this.aimNear = new THREE.Mesh(tickGeo, aimMat);
    this.aimFar = new THREE.Mesh(tickGeo, aimMat);
    this.aim.add(this.aimNear, this.aimFar);
    this.aim.visible = false;
    this.group.add(this.aim);
    this.L = 0;
    this.W = 0;

    this.raycaster = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_TOP_Y);
  }

  // 食材を置く
  begin(name) {
    this.end();
    const [L, W, H] = CUT_ITEMS[name];
    this.name = name;
    this.H = H;
    this.L = L;
    this.W = W;
    this.origin = { x: this.center.x - L * CM / 2, z: this.center.z - W * CM / 2 };
    const mat = new THREE.MeshStandardMaterial({ color: COLORS[name] ?? 0xcccccc, roughness: 0.6 });
    this.whole = new THREE.Mesh(new THREE.BoxGeometry(L * CM, H * CM, W * CM), mat);
    this.whole.position.set(this.origin.x + L * CM / 2, BOARD_TOP_Y + H * CM / 2, this.origin.z + W * CM / 2);
    this.whole.castShadow = true;
    this.whole.receiveShadow = true;
    this.group.add(this.whole);
    this.group.visible = true;
  }

  // 切った結果を描き直す（切り目は、ピースの間の隙間として見える）
  render(session) {
    if (this.whole) this.whole.visible = session.cuts === 0;
    if (this.pieces) {
      this.group.remove(this.pieces);
      this.pieces.geometry.dispose();
      this.pieces.material.dispose();
      this.pieces = null;
    }
    const list = session.pieces();
    const skin = new THREE.Color(COLORS[this.name] ?? 0xcccccc);
    const inside = new THREE.Color(INSIDE[this.name] ?? 0xf2f2f2);
    // ピースの間の見た目の隙間（1 cm）。各ピースを中心のまま縮めるので、隣との隙間が約 1 cm になる。
    // 薄いピースが消えないよう、幅は元の 25% を下限にする（表示だけで、物理や当たり判定は変えない）
    const GAP_CM = 1;
    const MIN_RATIO = 0.25;
    // 全ピースを 1 つの形状にまとめる（面ごとに色を変えるため）
    const pos = [], nrm = [], col = [], idx = [];
    const tmp = new THREE.BoxGeometry(1, 1, 1);     // 面の順は +x,-x,+y,-y,+z,-z（各 4 頂点）
    const tp = tmp.attributes.position, tn = tmp.attributes.normal, ti = tmp.index;
    const L = session.L, W = session.W, eps = 1e-6;
    // 真上から見たときの見え方：切った面は縦の薄い板で、真上からはほぼ見えない。
    // そこで各ピースの上面（天板）の中央に、中身の色の小さな面を入れ、周りを皮の色の縁にする。
    // 形（頂点の位置・当たり判定）は変えない。見た目だけ。
    const TOP_FACE = 2;        // BoxGeometry の面の順で +y（4 頂点ずつ）
    const INNER = 0.55;        // 中身の面の大きさ（天板の幅に対する比）
    for (const p of list) {
      const sx = Math.max(p.dx * CM - GAP_CM * CM, p.dx * CM * MIN_RATIO, 0.0005);
      const sy = this.H * CM * 0.98;
      const sz = Math.max(p.dz * CM - GAP_CM * CM, p.dz * CM * MIN_RATIO, 0.0005);
      const cx = this.origin.x + (p.x0 + p.x1) / 2 * CM;
      const cy = BOARD_TOP_Y + this.H * CM / 2;
      const cz = this.origin.z + (p.z0 + p.z1) / 2 * CM;
      // 切った面（内部の境界）は中身の色、食材の外側の面は皮の色
      const cutFace = [
        p.x1 < L - eps, p.x0 > eps, false, false, p.z1 < W - eps, p.z0 > eps,
      ];
      const base = pos.length / 3;
      for (let v = 0; v < tp.count; v++) {
        pos.push(tp.getX(v) * sx + cx, tp.getY(v) * sy + cy, tp.getZ(v) * sz + cz);
        nrm.push(tn.getX(v), tn.getY(v), tn.getZ(v));
        const c = cutFace[Math.floor(v / 4)] ? inside : skin;
        col.push(c.r, c.g, c.b);
      }
      for (let k = 0; k < ti.count; k++) {
        // 天板は下の 4 頂点（縁）と内側の 4 頂点で作り直すので、箱の天板の三角形は使わない
        if (Math.floor(ti.getX(k) / 4) === TOP_FACE) continue;
        idx.push(base + ti.getX(k));
      }
      // 天板：外周 4 頂点（皮）と内側 4 頂点（中身）。箱の天板と同じ巻き方にそろえる
      // 外周の 4 隅（上から見て反時計回り）
      const top = [[-0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0.5, -0.5]];
      const capBase = pos.length / 3;
      const yTop = BOARD_TOP_Y + this.H * CM / 2 + 0.5 * sy;
      for (const [x, z] of top) {
        pos.push(x * sx + cx, yTop, z * sz + cz);
        nrm.push(0, 1, 0);
        col.push(skin.r, skin.g, skin.b);
      }
      for (const [x, z] of top) {
        pos.push(x * INNER * sx + cx, yTop, z * INNER * sz + cz);
        nrm.push(0, 1, 0);
        col.push(inside.r, inside.g, inside.b);
      }
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        // 外周 i→j と内側 j, i の四角形（2 つの三角形）
        idx.push(capBase + i, capBase + j, capBase + 4 + j);
        idx.push(capBase + i, capBase + 4 + j, capBase + 4 + i);
      }
      idx.push(capBase + 4, capBase + 5, capBase + 6);
      idx.push(capBase + 4, capBase + 6, capBase + 7);
    }
    tmp.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.pieces = mesh;
    this.group.add(mesh);
  }

  // 画面上の位置を、食材のローカル座標（cm）に直す。まな板の上にない時は null
  localPoint(camera, clientX, clientY) {
    const ndc = new THREE.Vector2((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.plane, hit)) return null;
    return { x: (hit.x - this.origin.x) / CM, z: (hit.z - this.origin.z) / CM, wx: hit.x, wz: hit.z };
  }

  // 包丁を置く。押している間（切る動作中）だけ、少し浮かせて表示する。離している間は隠す
  // 押していない間は、狙いの印（食材の手前と奥の外側に、切る位置の x に細い目盛り）を出す
  moveKnife(p, pressed) {
    if (!p) { this.knife.visible = false; this.aim.visible = false; return; }
    if (!pressed) {
      this.knife.visible = false;
      this.placeAim(p.wx);
      return;
    }
    this.aim.visible = false;
    this.knife.visible = true;
    this.knife.position.set(p.wx, BOARD_TOP_Y + 0.05, p.wz);
    this.knife.rotation.y = 0;
  }

  placeAim(wx) {
    const zBack = this.origin.z;                 // 食材の奥の辺
    const zFront = this.origin.z + this.W * CM;  // 食材の手前の辺
    const y = BOARD_TOP_Y + 0.0015;
    this.aimFar.position.set(wx, y, zBack - 0.02);
    this.aimNear.position.set(wx, y, zFront + 0.02);
    this.aim.visible = true;
  }

  // 真上に近い角度から見る
  poseCamera(camera) {
    camera.position.set(this.center.x, BOARD_TOP_Y + 0.55, this.center.z + 0.12);
    camera.lookAt(this.center.x, BOARD_TOP_Y, this.center.z);
  }

  end() {
    this.group.visible = false;
    if (this.whole) { this.group.remove(this.whole); this.whole.geometry.dispose(); this.whole.material.dispose(); this.whole = null; }
    if (this.pieces) { this.group.remove(this.pieces); this.pieces.geometry.dispose(); this.pieces.material.dispose(); this.pieces = null; }
    this.knife.visible = false;
    this.aim.visible = false;
  }
}
