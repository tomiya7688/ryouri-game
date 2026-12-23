# 白い箱の原因（R13 の NG 項目）

対象: `docs/reference/street-check-r13.md` の「白い箱」（east, west）。
確認方法: 撮影用ビルド（`window.__dbg` を追加、scratchpad の `r14-white/dist`、`src/main.js` は戻して `__dbg` 0 件を確認）で、カメラ前方の大きいメッシュを列挙し（`world.scene` を走査、画面中央に重なるもの）、該当メッシュを `visible = false` にして同じ視点で撮り直し、差分を見た。カメラ条件は R13 と同じ（`state.now = 720`、1 フレーム描画）。

## 1. east の無窓の白い箱: 住宅 b10（street_houses.json の 10 番）

- 作るもの: 2 階建ての住宅 1 軒。GLB の部品名は `b10_lower`（1 階）、`b10_body_upper`（2 階）、玄関 `b10_door_a/b`。
- 場所と大きさ: `street_houses.json` 項目 10 の `{x0: -12, z0: -12, w: 5.5, d: 7.5, floors: 2, front: "+z", entrance: {x: -9.25, z: -4.5}}`。高さは 1 階 2.9 m、2 階の上端 5.8 m（`build_street.py:1286-1287`：`HOUSE_STOREY = 2.9`、`HOUSE_WALL_TOP = 2 × 2.9 = 5.8`）。範囲は x -12〜-6.5、z -12〜-4.5、y 0〜5.8。
- 作っている箇所:
  - 配置データ: `src/assets/models/street_houses.json`（項目 10）
  - 形を作る処理: `tools/blender/build_street.py:1436` の `build_house`。窓は `build_street.py:1466-1469` で道に面する壁（`zf`）だけに付く。
  - 読み込み: `src/buildings3d.js:120-123`（住宅の当たり判定と `housesUrl` の GLB 読み込み）。
- 白く見える理由: カメラから見えるのは西側の端の壁（x = -12、法線 -x）。この壁には窓も玄関もない。窓は道側（+z の壁）だけに付く作りなので、端の壁は無地のまま残る。
- 確認: `b10_*` を非表示にすると灰色の箱が消える（`out/east_base.png` → `out/east_hidden_b10.png`）。
- 最小の直し方: `build_house` で、x0 と x1 の端の壁にも窓を 1 階・2 階に 1 つずつ付ける（`house_window` と同じ考えで x 向きの版を足す）。書き出しを作り直して `street_houses.glb` を更新する。`street_houses.json` は変えないので、当たり判定（`buildings3d.js:120-122`）は変わらない。
  - 注意: Blender での再書き出しが必要。JS だけでは直せない。
  - 未確認: 窓を付けた後の見た目（窓の大きさ・位置）は、再書き出し後に撮って確かめていない。

## 2. west の白い壁: コンビニの躯体（districts.js）

- 作るもの: コンビニの小さな箱（1 階建て、平らな屋根）。正面（+z）に赤い看板とガラス戸。
- 場所と大きさ: x -76〜-67、z -14.5〜-5.5、高さ 4.2 m。躯体は 1 つの箱 `BoxGeometry 9 × 4.2 × 9` を中心 (-71.5, 2.1, -10) に置いたもの。
- 作っている箇所:
  - `src/districts.js:95-99` の `buildConvenience`。`x0 = -76, z0 = -14.5, w = 9, d = 9, H = 4.2` は 96 行目、躯体は 98 行目の `shopShell(...)`。
  - `src/districts.js:79-82` の `shopShell`。`vbox` で箱を置き、当たり判定を 1 つ push する（`{minX -76, maxX -67, minZ -14.5, maxZ -5.5}`）。
- 白い壁の正体: west の視点（-40, 1.6, 2）から見えるのは躯体の東側の面（x = -67、法線 +x）。この面には窓もガラスも看板もなく、無地の白い壁になる。正面の赤い看板とガラス戸は斜めに見える正面側にだけ付いている。
- 確認: 躯体（中心 (-71.5, 2.1, -10) の箱）を非表示にすると、奥のビルが手前まで見える（`out/west_cmp.png` の右側）。画素の差分は x 370〜474、y 154〜195 だけ。
- 最小の直し方: `buildConvenience` に、東の面（x = -67）に見せ物だけの `vbox` を 1 つ足す（例: 窓のガラス `vbox(world, 0.06, 1.6, 4, -66.94, 2.1, -10, 0x3b5469, 0x1c2630)`）。`vbox` は `world.colliders` を足さないので、当たり判定は変わらない。
  - 注意: 外側の面の位置は -67 なので、箱の厚さを足す場合は x = -66.94 前後に置く。実際の数値は撮影で確かめていない。

## 3. 注意

- R13 の west の説明（「芝生の谷間に白いビルが並ぶだけで道路も店も見えない」）は、R13 の `west.png` と合わない。今回の撮影（同じカメラ条件）では道路と店が見えていて、白い壁はその手前（右寄り、中央より右）にあるコンビニの東の面。R13 の文章は見直しが要る。
- `scratchpad/white-boxes.json`（前の調査）の `#eeeeee` の箱（中心 (-71.5, 2.1, -10)）は、上のコンビニの躯体と同じもの。
- 手前の白い箱の見え方は、どちらも大きさが 4 m 前後。スケールの変更は当たり判定に影響するので、見た目だけの追加を優先した。

## 撮影物（scratchpad、リポジトリには置かない）

- `/tmp/claude-0/s/637450660400/scratchpad/r14-white/out/east_base.png`、`east_hidden_b10.png`
- `/tmp/claude-0/s/637450660400/scratchpad/r14-white/out/west_base.png`、`west_hidden_conv.png`、`west_cmp.png`
- 一覧: `/tmp/claude-0/s/637450660400/scratchpad/r14-white/out/probe.json`
