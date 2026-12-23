# R18: 道路の暗い楕円の原因調査

## 結論

道路の暗い楕円は **影ではない**。`castShadow=true` のどのメッシュも原因ではない。
原因は **道路の補修の絵（`road_patch.png`）を重ねる透明な面**。この絵の中の暗い楕円（油のしみ）が、
ページを読むたびに変わる乱数の位置ずれ（UV のオフセット）で、道路のどこかに出る。

## 根拠

- 対象の視点：`(0, 1.6, 2.25)`、yaw `pi/4`、pitch 0、時刻 720（12:00）。Math.random を seed 2 で固定（再現性を確認、差分 0 px）。
- シーン全体：メッシュ 5086、そのうち `castShadow=true` が 4401。視点の近く（中心が 14 m 以内、底が y<0.5）は約 390。
- 全部の `castShadow` を false にして撮ると、暗い楕円は残る（影はなくなる）。よって影の原因ではない。
- 近くの `castShadow` だけを false にしても楕円は残る（`hideall`）。
- 道路の補修の面（y=0.033 の透明な面 1 枚）だけを非表示にすると、楕円と、その他の補修の薄い斑点が消える（`patchoff`、差分は楕円の周りだけ）。
- seed 5 では、同じ場所に楕円がない（出る位置が変わる）。

## ソース

- `src/streetdress.js:303`：`flatPlane(world, -62, 62, ROAD_N, ROAD_S, 0.033, overlayMat(fileTex(roadPatchUrl, [4, ROAD_LEN / 9.2])));`
  - 固定の位置（y=0.033、道路の上に寝かせた面）。`castShadow` は付いていない（`flatPlane` は `receiveShadow` だけ）。
- `src/streetdress.js:43`：`fileTex(url, rep, off = [Math.random(), Math.random()])`。
  - 既定のオフセットが **ページ読み込みごとの乱数**。これが「ある読み込みでだけ出る」原因。
- 絵：`src/assets/tex/road_patch.png`（2048×608、灰色の楕円の油じみと斑点、白い縦の継ぎ目）。

## 撮影

作業用の複製（HEAD の `git archive`、`src/main.js` の末尾に `window.__dbg` を追加、scratchpad のみ）で撮った。
- `shots/base-2.png`：seed 2 の基準（楕円あり）
- `shots/hideall-2.png`：近くの castShadow を全部非表示（楕円あり）
- `shots/allhide-2.png`：全 castShadow 非表示（楕円あり）
- `shots/patchoff-2.png`：補修の面を非表示（楕円なし）
- `shots/seed5-compare.png`：seed 5 の上下比較（楕円の位置が変わる）
（すべて `/tmp/claude-0/s/637450660400/scratchpad/r18-shadow/` 配下）

## 除外したもの

- 影を落とす箱・円柱（街路樹、車、人、電柱、植木鉢、自販機など）：全部非表示にしても楕円は消えない。
- 小物の接地の影（`src/look.js` の `addPropContacts`、`addBuildingContacts`）：歩道の上にだけ置かれ、車道にはない。
- マンホール（`streetdress.js` の `CircleGeometry`）：楕円の位置とは一致しない。

## 見つからなかった・残り

- エラー：撮影中の `pageerror` と `console.error` は 0 件。
- 修正はしていない（調査のみ）。直すなら、`fileTex` の既定の乱数オフセットを補修の絵に使わない、または補修の絵の位置を固定にする案がある。
