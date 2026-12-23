// 街の外の遠くの町並み（far_town.glb）。作り方と配置は far_town.json（箱の一覧。140 棟）。
// far_town.json の 140 棟は、遊べる範囲と重なる 6 棟を除いたもの。段のある 10 棟は、体の箱（y0 なし）に、
// 段の箱（y0 あり）を 1 つずつ足すので、JSON の項目は計 150 個。GLB と JSON は tools/blender/build_far_town.py が作る。
// 遊べる範囲の外（東 x>=72、西 x<=-72、北 z>=36、南 z<=-36）に置く。
// 当たり判定は足さない（遠くへは歩いて行けないため）。霧は world.js の設定のまま。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import farTownUrl from './assets/models/far_town.glb';

export function loadFarTown(world) {
  new GLTFLoader().load(farTownUrl, gltf => {
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
    });
    world.scene.add(gltf.scene);
  }, undefined, err => console.error('遠くの町並みの読み込みに失敗', err));
}
