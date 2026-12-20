// 街の外の遠くの町並み（far_town.glb）。作り方と配置は far_town.json（146 棟）。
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
