# Godot 4 版（一膳食堂）

Godot 4.x（GDScript）で再構築した `ryouri-game` です。
データ（108 料理・96 食材・12 作物・定数）は `shared/data/` から `tools/export_shared_data.mjs` 経由で `godot/data/` に同期されます。

## 起動方法

1. Godot 4.4 以降（この環境の `editor_doc_cache-4.7.res` から 4.7 も可）で `godot/project.godot` を開く
2. 再生（F5）で一人称の一膳食堂が起動します

## 操作

| キー | 操作 |
|---|---|
| W A S D | 移動 |
| マウス | 視点 |
| E | 近くの対象を操作（注文ボード・コンロ・PC通販・電話・車・畑） |
| T | 30分待つ |
| Esc | パネルを閉じる／カーソル解除 |

## 構成

- `scripts/game_data.gd`: Autoload（`data/*.json` 読込）
- `scripts/game_state.gd`: Autoload（時間・注文・調理・提供・通販・車・固定費）
- `scripts/cooking_sim.gd`: 調理物理（温度・水分・焦げ・塩・出来スコア）
- `scripts/farm_sim.gd`: 畑（12区画・天気・翌日予報・水／肥料3段階）
- `scripts/customer_sim.gd`: 客の要望・文句・口コミ・来店係数
- `scripts/player.gd`: 一人称プレイヤー
- `scripts/shop_world.gd`: 3D ワールド（`models/*.glb` を置くと自動読込）
- `scripts/hud.gd`: HUD と各操作パネル
- `scenes/main.tscn`: メインシーン

## 既存 Blender GLB 資産の流用

`src/assets/models/*.glb` を `godot/models/` にコピーすると、`shop_world.gd` の `_try_load_optional_glb` から読み込めます。
