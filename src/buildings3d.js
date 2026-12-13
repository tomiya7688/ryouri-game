// 商店街の建物（Blender で作った GLB）を読み込む。
// 作り方は tools/blender/build_street.py。当たり判定は layout の箱をそのまま使う。
// 看板の文字は、Blender では描けないので、ここで fascia（看板帯）に貼る。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import glbUrl from './assets/models/street_buildings.glb';
import layout from './assets/models/street_layout.json';
import propsUrl from './assets/models/street_props.glb';
import propsLayout from './assets/models/street_props.json';

const hex = rgb => `#${rgb.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;

// 看板の文字（白抜き）の板。fascia は x0+0.2..x0+w-0.2、高さ ground+0.1..ground+0.75
function signPlane(b) {
  const h = b.floors * 3.3 + 0.6;
  const ground = h * 1.2 / (b.floors + 0.6);
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = hex(b.signColor);
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 4;
  g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.fillStyle = '#ffffff';
  g.font = 'bold 60px "Noto Sans JP", "Hiragino Sans", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(b.sign, c.width / 2, c.height / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(b.w - 0.6, 0.6),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  const s = b.front === '+z' ? 1 : -1;
  const zf = b.front === '+z' ? b.z0 + b.d : b.z0;
  plane.position.set(b.x0 + b.w / 2, ground + 0.42, zf + s * 0.34);
  if (s < 0) plane.rotation.y = Math.PI;
  return plane;
}

export function loadStreetBuildings(world) {
  for (const b of layout) {
    world.colliders.push({ minX: b.x0, maxX: b.x0 + b.w, minZ: b.z0, maxZ: b.z0 + b.d });
  }
  new GLTFLoader().load(glbUrl, gltf => {
    gltf.scene.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    world.scene.add(gltf.scene);
    for (const b of layout) world.scene.add(signPlane(b));
  }, undefined, err => console.error('建物の読み込みに失敗', err));
}

// 街路樹・植木鉢・野菜の箱（tools/blender/build_props.py）
export function loadStreetProps(world) {
  for (const c of propsLayout.colliders) world.colliders.push(c);
  new GLTFLoader().load(propsUrl, gltf => {
    gltf.scene.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    world.scene.add(gltf.scene);
  }, undefined, err => console.error('小物の読み込みに失敗', err));
}
