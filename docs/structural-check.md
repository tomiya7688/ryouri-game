# 建物の構造チェック（幾何学的な健全性）

`tools/blender/check_structure.py` は、街の建物（GLB の `b<番号>_...` の部品）を検査する。
実行は Blender の中で行う。

```
blender -b --factory-startup --python tools/blender/check_structure.py -- <street_buildings.glb> [<street_layout.json>]
```

`street_layout.json` を省くと、GLB と同じフォルダの `street_layout.json` を読む（階数に使う）。
FAIL が 1 つでもあれば終了コードは 1 になる。

## このスクリプトが示すこと（幾何学的な健全性）

検査は GLB に書き出された形そのものを読む（Blender の作成時の状態ではない）。
部品どうしの接触は「各軸で範囲が 1 mm 以内に重なる」で判定する（軸平行の箱どうしの近似）。

| 検査 | 示すこと | 判定の基準 |
|---|---|---|
| (a) 接地 | 建物の基部（1 階の `b<番号>_lower`）の最も低い点が地面（y = 0）にある | 最低の y が ±1 mm 以内 |
| (b) 浮いている部品がない | 建物の部品が、すべて地面と接触の連なりでつながっている | 接触の連なりごとに、地面（y ≤ 1 mm）に触れる部品があること |
| (c) 屋根と壁の連続 | 屋根の部品が、壁の範囲と軒（0.6 m）の中にあり、壁につながっている。壁に接する部品は壁の上端以下 | 範囲の外、壁につながらない、壁の上端より上で壁に接する、のいずれも無いこと |
| (d) 階高 | 各階の高さが 2.4 m 以上 | 1 階は基部の高さ、2 階以上は（壁の上端 − 1 階）÷（階数 − 1）。階数は `street_layout.json` |
| (e) 張り出しの高さ | 庇と看板の最も低い点が、歩道（y = 0）から 2.5 m 以上 | 材質の名前（庇の布、金属のひさし、看板、看板の縁）で選ぶ |

補足：

- (b) は「接触の連なり」で見る。部品どうしが触れていても、どれも地面につながらなければ浮いていると判定する。
- (c) の「壁」は建物の本体（`b<番号>_body_*`）。屋根の部品は本体の範囲（x・z）を軒 0.6 m まで広げた中に入ること。
- (e) の対象は、材質の名前で選ぶ。歩道に置く立て看板（地面に立つ物）は、庇や看板ではないので対象外。

## このスクリプトが示さないこと

- 有限要素法や荷重の解析（風、地震、積雪、人の荷重）はしない。
- 材料の強さ（コンクリート、木、鉄の強度）は扱わない。壁の厚みは外皮の 0.2 m だけで、鉄筋や躯体の中身は作らない。
- 基礎の設計（地盤、杭、基礎の深さ）はしない。
- 接触の強さは見ない。「触れている」は、接着や固定の強さを示さない。
- 部品の取り付け方（ボルト、ほぞ、溶接）は作っていないので、確認できない。
- 接触の判定は軸平行の範囲による近似。斜めに離れた 2 つの箱を、接触と判定することがある。ただし、このモデルの部品はすべて軸平行の箱なので、実際の誤りは起きにくい。
- 階高は、壁の上端と階数から求める（床の厚みは別に作っていない）。
- 2 階建て店舗兼住宅（`s2_` の部品、`build_shophouse2`）は街の GLB に入っていないので、検査の対象外。
- 側面の窓や雨樋などは、(b) の対象に含まれる（浮いていないかは見る）。

## 実行結果（この変更の時点）

GLB：`src/assets/models/street_buildings.glb`（`build_street.py` で書き出したもの。`street_layout.json` とバイト一致を確認）

- 建物 31 棟、検査 155 件：**PASS 155 / FAIL 0**
- 終了コード 0

| 建物 | 検査 | 結果 | 数値 |
|---|---|---|---|
| b0 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[8.00,12.61] z[-14.50,-4.50] |
| b0 | (b) no floating parts | PASS | parts 1, floating 0 |
| b0 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 142; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b0 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b0 | (e) sign and awning clearance | PASS | projecting objects 4; lowest 2.590 m at (8.05,-3.65) |
| b1 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[12.61,19.32] z[-14.50,-4.50] |
| b1 | (b) no floating parts | PASS | parts 3, floating 0 |
| b1 | (c) wall-roof continuity | PASS | wall top 6.70 m; roof faces 346; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b1 | (d) storey height | PASS | 2 storeys; ground 3.10 m; upper pitch 3.60 m; minimum 3.10 m (limit 2.4) |
| b1 | (e) sign and awning clearance | PASS | projecting objects 2; lowest 3.200 m at (12.76,-4.55) |
| b2 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[19.32,24.26] z[-14.50,-4.50] |
| b2 | (b) no floating parts | PASS | parts 2, floating 0 |
| b2 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 140; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b2 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b2 | (e) sign and awning clearance | PASS | projecting objects 6; lowest 2.520 m at (19.37,-3.63) |
| b3 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[24.26,29.42] z[-14.50,-4.50] |
| b3 | (b) no floating parts | PASS | parts 3, floating 0 |
| b3 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 22; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b3 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b3 | (e) sign and awning clearance | PASS | projecting objects 4; lowest 2.590 m at (24.31,-3.65) |
| b4 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[29.42,34.85] z[-14.50,-4.50] |
| b4 | (b) no floating parts | PASS | parts 2, floating 0 |
| b4 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 154; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b4 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b4 | (e) sign and awning clearance | PASS | projecting objects 6; lowest 2.520 m at (31.49,-3.63) |
| b5 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[34.85,40.23] z[-14.50,-4.50] |
| b5 | (b) no floating parts | PASS | parts 3, floating 0 |
| b5 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 44; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b5 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b5 | (e) sign and awning clearance | PASS | projecting objects 3; lowest 3.200 m at (35.00,-4.55) |
| b6 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[40.23,46.35] z[-14.50,-4.50] |
| b6 | (b) no floating parts | PASS | parts 1, floating 0 |
| b6 | (c) wall-roof continuity | PASS | wall top 12.90 m; roof faces 238; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b6 | (d) storey height | PASS | 4 storeys; ground 3.10 m; upper pitch 3.27 m; minimum 3.10 m (limit 2.4) |
| b6 | (e) sign and awning clearance | PASS | projecting objects 6; lowest 2.520 m at (40.28,-3.63) |
| b7 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[46.35,51.33] z[-14.50,-4.50] |
| b7 | (b) no floating parts | PASS | parts 1, floating 0 |
| b7 | (c) wall-roof continuity | PASS | wall top 6.70 m; roof faces 32; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b7 | (d) storey height | PASS | 2 storeys; ground 3.10 m; upper pitch 3.60 m; minimum 3.10 m (limit 2.4) |
| b7 | (e) sign and awning clearance | PASS | projecting objects 4; lowest 2.590 m at (46.40,-3.65) |
| b8 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[51.33,57.97] z[-14.50,-4.50] |
| b8 | (b) no floating parts | PASS | parts 3, floating 0 |
| b8 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 22; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b8 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b8 | (e) sign and awning clearance | PASS | projecting objects 3; lowest 3.200 m at (51.48,-4.55) |
| b9 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[57.97,60.00] z[-14.50,-4.50] |
| b9 | (b) no floating parts | PASS | parts 1, floating 0 |
| b9 | (c) wall-roof continuity | PASS | wall top 12.90 m; roof faces 34; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b9 | (d) storey height | PASS | 4 storeys; ground 3.10 m; upper pitch 3.27 m; minimum 3.10 m (limit 2.4) |
| b9 | (e) sign and awning clearance | PASS | projecting objects 4; lowest 2.590 m at (58.02,-3.65) |
| b10 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[-60.00,-53.60] z[9.00,19.00] |
| b10 | (b) no floating parts | PASS | parts 2, floating 0 |
| b10 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 322; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b10 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b10 | (e) sign and awning clearance | PASS | projecting objects 6; lowest 2.520 m at (-59.95,8.13) |
| b11 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[-53.60,-49.06] z[9.00,19.00] |
| b11 | (b) no floating parts | PASS | parts 2, floating 0 |
| b11 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 130; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b11 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b11 | (e) sign and awning clearance | PASS | projecting objects 6; lowest 2.520 m at (-52.51,8.13) |
| b12 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[-49.06,-42.75] z[9.00,19.00] |
| b12 | (b) no floating parts | PASS | parts 2, floating 0 |
| b12 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 22; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b12 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b12 | (e) sign and awning clearance | PASS | projecting objects 3; lowest 3.200 m at (-48.91,8.70) |
| b13 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[-42.75,-35.90] z[9.00,19.00] |
| b13 | (b) no floating parts | PASS | parts 1, floating 0 |
| b13 | (c) wall-roof continuity | PASS | wall top 12.90 m; roof faces 236; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b13 | (d) storey height | PASS | 4 storeys; ground 3.10 m; upper pitch 3.27 m; minimum 3.10 m (limit 2.4) |
| b13 | (e) sign and awning clearance | PASS | projecting objects 4; lowest 2.590 m at (-42.70,8.15) |
| b14 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[-35.90,-31.32] z[9.00,19.00] |
| b14 | (b) no floating parts | PASS | parts 2, floating 0 |
| b14 | (c) wall-roof continuity | PASS | wall top 12.90 m; roof faces 32; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b14 | (d) storey height | PASS | 4 storeys; ground 3.10 m; upper pitch 3.27 m; minimum 3.10 m (limit 2.4) |
| b14 | (e) sign and awning clearance | PASS | projecting objects 7; lowest 2.520 m at (-35.40,8.13) |
| b15 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[-31.32,-26.60] z[9.00,19.00] |
| b15 | (b) no floating parts | PASS | parts 1, floating 0 |
| b15 | (c) wall-roof continuity | PASS | wall top 12.90 m; roof faces 130; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b15 | (d) storey height | PASS | 4 storeys; ground 3.10 m; upper pitch 3.27 m; minimum 3.10 m (limit 2.4) |
| b15 | (e) sign and awning clearance | PASS | projecting objects 3; lowest 2.590 m at (-31.27,8.15) |
| b16 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[-26.60,-19.94] z[9.00,19.00] |
| b16 | (b) no floating parts | PASS | parts 2, floating 0 |
| b16 | (c) wall-roof continuity | PASS | wall top 6.70 m; roof faces 190; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b16 | (d) storey height | PASS | 2 storeys; ground 3.10 m; upper pitch 3.60 m; minimum 3.10 m (limit 2.4) |
| b16 | (e) sign and awning clearance | PASS | projecting objects 6; lowest 2.520 m at (-26.55,8.13) |
| b17 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[-19.94,-13.96] z[9.00,19.00] |
| b17 | (b) no floating parts | PASS | parts 3, floating 0 |
| b17 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 22; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b17 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b17 | (e) sign and awning clearance | PASS | projecting objects 4; lowest 2.590 m at (-19.89,8.15) |
| b18 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[-13.96,-9.22] z[9.00,19.00] |
| b18 | (b) no floating parts | PASS | parts 2, floating 0 |
| b18 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 130; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b18 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b18 | (e) sign and awning clearance | PASS | projecting objects 5; lowest 2.520 m at (-12.38,8.13) |
| b19 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[-9.22,-2.24] z[9.00,19.00] |
| b19 | (b) no floating parts | PASS | parts 2, floating 0 |
| b19 | (c) wall-roof continuity | PASS | wall top 6.70 m; roof faces 356; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b19 | (d) storey height | PASS | 2 storeys; ground 3.10 m; upper pitch 3.60 m; minimum 3.10 m (limit 2.4) |
| b19 | (e) sign and awning clearance | PASS | projecting objects 6; lowest 2.520 m at (-9.17,8.13) |
| b20 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[-2.24,3.75] z[9.00,19.00] |
| b20 | (b) no floating parts | PASS | parts 3, floating 0 |
| b20 | (c) wall-roof continuity | PASS | wall top 12.90 m; roof faces 164; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b20 | (d) storey height | PASS | 4 storeys; ground 3.10 m; upper pitch 3.27 m; minimum 3.10 m (limit 2.4) |
| b20 | (e) sign and awning clearance | PASS | projecting objects 3; lowest 3.200 m at (-2.09,8.70) |
| b21 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[3.75,9.41] z[9.00,19.00] |
| b21 | (b) no floating parts | PASS | parts 1, floating 0 |
| b21 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 296; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b21 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b21 | (e) sign and awning clearance | PASS | projecting objects 4; lowest 2.590 m at (3.80,8.15) |
| b22 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[9.41,14.17] z[9.00,19.00] |
| b22 | (b) no floating parts | PASS | parts 1, floating 0 |
| b22 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 188; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b22 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b22 | (e) sign and awning clearance | PASS | projecting objects 5; lowest 2.520 m at (9.46,8.13) |
| b23 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[14.17,20.97] z[9.00,19.00] |
| b23 | (b) no floating parts | PASS | parts 1, floating 0 |
| b23 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 250; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b23 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b23 | (e) sign and awning clearance | PASS | projecting objects 5; lowest 2.590 m at (14.22,8.15) |
| b24 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[20.97,27.35] z[9.00,19.00] |
| b24 | (b) no floating parts | PASS | parts 2, floating 0 |
| b24 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 188; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b24 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b24 | (e) sign and awning clearance | PASS | projecting objects 6; lowest 2.520 m at (21.99,8.13) |
| b25 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[27.35,33.98] z[9.00,19.00] |
| b25 | (b) no floating parts | PASS | parts 2, floating 0 |
| b25 | (c) wall-roof continuity | PASS | wall top 12.90 m; roof faces 34; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b25 | (d) storey height | PASS | 4 storeys; ground 3.10 m; upper pitch 3.27 m; minimum 3.10 m (limit 2.4) |
| b25 | (e) sign and awning clearance | PASS | projecting objects 6; lowest 2.520 m at (27.40,8.13) |
| b26 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[33.98,38.98] z[9.00,19.00] |
| b26 | (b) no floating parts | PASS | parts 1, floating 0 |
| b26 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 262; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b26 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b26 | (e) sign and awning clearance | PASS | projecting objects 4; lowest 2.590 m at (34.03,8.15) |
| b27 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[38.98,45.56] z[9.00,19.00] |
| b27 | (b) no floating parts | PASS | parts 3, floating 0 |
| b27 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 238; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b27 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b27 | (e) sign and awning clearance | PASS | projecting objects 3; lowest 3.200 m at (39.13,8.70) |
| b28 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[45.56,51.96] z[9.00,19.00] |
| b28 | (b) no floating parts | PASS | parts 2, floating 0 |
| b28 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 250; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b28 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b28 | (e) sign and awning clearance | PASS | projecting objects 6; lowest 2.520 m at (46.35,8.13) |
| b29 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[51.96,58.64] z[9.00,19.00] |
| b29 | (b) no floating parts | PASS | parts 3, floating 0 |
| b29 | (c) wall-roof continuity | PASS | wall top 6.70 m; roof faces 44; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b29 | (d) storey height | PASS | 2 storeys; ground 3.10 m; upper pitch 3.60 m; minimum 3.10 m (limit 2.4) |
| b29 | (e) sign and awning clearance | PASS | projecting objects 1; lowest 3.200 m at (52.11,8.70) |
| b30 | (a) ground contact | PASS | lowest y of base = 0.0000 m; footprint x[58.64,60.00] z[9.00,19.00] |
| b30 | (b) no floating parts | PASS | parts 1, floating 0 |
| b30 | (c) wall-roof continuity | PASS | wall top 9.80 m; roof faces 82; outside footprint+0.6 m 0; not joined to wall 0; touching wall above its top 0 |
| b30 | (d) storey height | PASS | 3 storeys; ground 3.10 m; upper pitch 3.35 m; minimum 3.10 m (limit 2.4) |
| b30 | (e) sign and awning clearance | PASS | projecting objects 7; lowest 2.520 m at (59.13,8.13) |

## 実行結果（2026-12-23）：街の建物と家の GLB

同じスクリプトを 2 つの組に対して実行した。出力の件数は、実行時の標準出力から写した。

| モデル | 台帳 | 件数 | 結果 |
|---|---|---|---|
| `src/assets/models/street_buildings.glb` | `src/assets/models/street_layout.json` | 建物 27（b19〜b26 を含む全件） | SUMMARY PASS=135 FAIL=0 |
| `src/assets/models/street_houses.glb` | `src/assets/models/street_houses.json` | 建物 13（b5〜b12 を含む全件） | SUMMARY PASS=65 FAIL=0 |

- 実行コマンド：`blender -b --factory-startup --python tools/blender/check_structure.py -- <glb> <json>`（各 1 回）。終了コードはどちらも 0。
- 標準出力には Draco に関する ERROR の行は出なかった。
- この結果が示すのは、上の「このスクリプトが示すこと」の (a)〜(e) が、この GLB の形で成り立つことだけ（幾何学的な健全性）。強さ、荷重、基礎の設計、部品の取り付けは示さない（「このスクリプトが示さないこと」を参照）。
- `far_town.glb` は、このスクリプトの対象外（スクリプトは `street_buildings.glb` の部品名 `b<番号>_...` だけを読む）。far_town 用の検査は無く、この日の実行では結果を出していない。`tools/blender/build_far_town.py` は生成のみで、検査は含まない。
