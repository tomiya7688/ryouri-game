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

export class CutView {
  constructor(scene, center) {
    this.center = center;                  // まな板の中心 {x,z}
    this.origin = { x: 0, z: 0 };          // 食材の角（ローカル座標 0,0）
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.whole = null;                     // 丸ごとの食材
    this.pieces = null;                    // 切った後のピース（InstancedMesh）
    this.H = 0;
    this.name = '';

    this.knife = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.008, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xd7dde2, metalness: 0.9, roughness: 0.25 })
    );
    this.knife.visible = false;
    this.group.add(this.knife);

    this.raycaster = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_TOP_Y);
    this.box = new THREE.BoxGeometry(1, 1, 1);
  }

  // 食材を置く
  begin(name) {
    this.end();
    const [L, W, H] = CUT_ITEMS[name];
    this.name = name;
    this.H = H;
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
    if (this.pieces) { this.group.remove(this.pieces); this.pieces.dispose(); this.pieces = null; }
    const list = session.pieces();
    const mat = new THREE.MeshStandardMaterial({ color: COLORS[this.name] ?? 0xcccccc, roughness: 0.6 });
    const im = new THREE.InstancedMesh(this.box, mat, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    const gap = 0.97;                     // ピースの間に隙間をあける
    list.forEach((p, i) => {
      const cx = this.origin.x + (p.x0 + p.x1) / 2 * CM;
      const cz = this.origin.z + (p.z0 + p.z1) / 2 * CM;
      const sc = new THREE.Vector3(Math.max(p.dx * CM * gap, 0.0005), this.H * CM * 0.98, Math.max(p.dz * CM * gap, 0.0005));
      m.compose(new THREE.Vector3(cx, BOARD_TOP_Y + this.H * CM / 2, cz), q, sc);
      im.setMatrixAt(i, m);
    });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = true;
    im.receiveShadow = true;
    this.pieces = im;
    this.group.add(im);
  }

  // 画面上の位置を、食材のローカル座標（cm）に直す。まな板の上にない時は null
  localPoint(camera, clientX, clientY) {
    const ndc = new THREE.Vector2((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.plane, hit)) return null;
    return { x: (hit.x - this.origin.x) / CM, z: (hit.z - this.origin.z) / CM, wx: hit.x, wz: hit.z };
  }

  // 包丁を置く（押しているかどうかで高さを変える）
  moveKnife(p, pressed) {
    if (!p) { this.knife.visible = false; return; }
    this.knife.visible = true;
    this.knife.position.set(p.wx, BOARD_TOP_Y + (pressed ? 0.012 : 0.09), p.wz);
    this.knife.rotation.y = 0;
  }

  // 真上に近い角度から見る
  poseCamera(camera) {
    camera.position.set(this.center.x, BOARD_TOP_Y + 0.55, this.center.z + 0.12);
    camera.lookAt(this.center.x, BOARD_TOP_Y, this.center.z);
  }

  end() {
    this.group.visible = false;
    if (this.whole) { this.group.remove(this.whole); this.whole.geometry.dispose(); this.whole.material.dispose(); this.whole = null; }
    if (this.pieces) { this.group.remove(this.pieces); this.pieces.material.dispose(); this.pieces.dispose(); this.pieces = null; }
    this.knife.visible = false;
  }
}
