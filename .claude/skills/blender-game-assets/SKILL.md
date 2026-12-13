---
name: blender-game-assets
description: Use when creating or changing 3D街・店・小物のモデルを Blender の Python スクリプトで作り、GLB と当たり判定 JSON を書き出すとき。座標変換、スケール、書き出し、検証の手順。
---

# Blender で街のアセットを作る

このリポジトリの 3D アセットは、手で Blender を触らず `tools/blender/*.py` のスクリプトで作ります。
再現できること、差分がレビューできることが目的です。

## 手順

1. 環境を確認する: `bash tools/blender/ensure_blender.sh`（Blender 4.x と numpy が無ければ apt で入れる）
2. スクリプトを編集する（`tools/blender/build_*.py`）
3. 境界を確認する: 出力した JSON の colliders と、Blender 内の bounds を比べる（Blender 内で各オブジェクトの bound_box を print する）
4. 出力先を `src/assets/models/` にして実行する
5. `npx vite build` が通り、ヘッドレス Chromium で描画とページエラーが無いことを確認する
6. `docs/game-design.md` の 13 章の実装状況表を更新する

## 座標（重要）

- ゲーム: x 横、y 高さ、z 奥行き。
- Blender 内: Blender の X = ゲームの x、Blender の Z = ゲームの y、Blender の Y = −ゲームの z。
- glTF 書き出しで、ゲームの向きに戻ります。
- 当たり判定 JSON はゲームの座標で書きます。

## 寸法

- 1 単位 = 1 m。
- ボックスのヘルパーは「寸法」を渡します（半分ではなく全長）。過去にここで寸法が半分になる不具合がありました。書き出し前に必ず bounds を出して確認します。
- 建物の窓や庇は、壁から引っ込めて奥行きを出します（絵で代用しない）。

## テクスチャ

- `src/assets/tex/*.png` を使います（`tools/make_textures.py` で生成）。
- 色は sRGB、繰り返しは JS 側（`src/textures.js`）で設定します。

## 書き出し

- 形式: glTF 2.0 binary（`.glb`）。
- 変換: `export_yup=True`、`export_apply=True`。
- 文字（日本語の看板）は Blender で作りません。JS 側で板に貼ります（`src/buildings3d.js`）。

## デザインの参照

- 参考は実在の街（例：東京の下町の商店街）の写真や寸法を基にします。
- 「絵が単純」「安っぽい」と言われた場合は、形（奥行き・庇・配管・室外機）を増やす方向で直します。絵の描き込みだけで誤魔化しません。
- 外部の 3D スキル（例：Spi3der のモデリング系スキル）は、導入されていれば参照してよいです。ただしこのリポジトリのスクリプトが正です。

## 禁止

- 生成物（`.glb` 以外の中間ファイル、`dist/`）を Git に入れる場合は、理由を書いてからにします。
- 乱数はシードを固定します（再実行で同じ街になるように）。
