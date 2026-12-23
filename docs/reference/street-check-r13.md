# 街の再撮影チェック（R13）

対象: main `4049c17`（スーパーとコンビニを店らしい外観にする）

撮影条件: 1024x576、Playwright chromium（swiftshader）、requestAnimationFrame 停止、`window.__dbg` 付きの撮影用ビルド（scratchpad のみ、`src/main.js` は戻して `__dbg` 0 件を確認済み）、`state.now = 720`。

## 画像

- overview（0, 1.6, 2.25 / yaw π/4）: `/tmp/claude-0/s/637450660400/scratchpad/r13-recheck/overview.png`
- east（-20, 1.6, -6 / yaw -π/2）: `/tmp/claude-0/s/637450660400/scratchpad/r13-recheck/east.png`
- west（-40, 1.6, 2 / yaw π/2）: `/tmp/claude-0/s/637450660400/scratchpad/r13-recheck/west.png`
- supermarket（-70, 1.6, 4 / yaw π/2）: `/tmp/claude-0/s/637450660400/scratchpad/r13-recheck/supermarket.png`

## チェックリスト

判定は画像を実際に見た結果。見えていない項目は unverified とした。

| 項目 | 判定 | 理由（画像） |
|---|---|---|
| 街が街になっているか | OK（overview, supermarket）/ NG（east, west） | overview と supermarket は店が並び道路がある。east は手前の白い箱で視界の大半が塞がり、west は芝生の谷間に白いビルが並ぶだけで道路も店も見えない。 |
| 車道に看板がないか | OK（overview, supermarket）/ unverified（east, west） | overview の看板（本日の定食・本日休業）は歩道側にあり、車道にはない。west は車道が映っていない。 |
| 車の向き | unverified | overview の赤い車は側面が見え、進行方向が判別できない。他の車は小さすぎて判定できない。 |
| 駐車場 | unverified | supermarket の右端に色違いの車が並ぶが、駐車場として区画されているか判別できない。スーパーの駐車場全体は映っていない。 |
| 歩道の広さ | OK（overview, supermarket） | overview と supermarket で、車道との間に人が通れる幅の歩道が続いている。 |
| タイルの目地 | OK（overview, supermarket） | overview と supermarket の歩道に、格子状の目地が見える。 |
| 自転車の接地 | unverified | overview の街灯付近に小さな自転車らしい影があるが、接地しているかは解像度上判定できない。 |
| 窓 | OK（overview） | overview の店と住宅に格子窓・窓枠が描かれている。 |
| 人の質 | unverified | 4 枚とも人は大きく映っていない。 |
| 木 | OK（east, supermarket） | east の歩道に植え込みと細い木（右寄り）、supermarket の右に植え込みの低木がある。枝ぶりの良し悪しは小さくて判定しきれない。 |
| 白い箱 | NG（east, west） | east では手前の無窓の白い箱が視界の中央を塞ぐ。west は窓も装飾もない白い壁がそのまま手前に立つ。 |
| 店の区別 | OK（overview, supermarket） | overview は食堂（赤い看板）・青い看板などが違う見た目。supermarket は林堂（緑）、山田商店（紺）、別の赤い看板で色が分かれる。 |
| スーパーの正面 | unverified | supermarket 画像にはスーパーの正面が映っていない（手前は林堂・山田商店など別の店）。 |
| 家の存在と玄関 | OK（overview）/ NG（east） | overview の中央に玄関のある住宅がある。east の白い箱には玄関が見えない。 |

## 集計

- OK: 歩道の広さ、タイルの目地、窓、木、店の区別、街が街になっているか（overview, supermarket）、車道の看板（overview, supermarket）、家の玄関（overview）
- NG: 白い箱（east, west）、街が街になっているか（east, west）、家の玄関（east）
- unverified: 車の向き、駐車場、自転車の接地、人の質、スーパーの正面、車道の看板（east, west）

## エラー

- console.error: 0 件
- pageerror: 0 件

## 所見

- east と west の撮影位置は、建物の壁面を真正面に見る位置になっている。白い箱の問題は、この位置の見え方で出ている。
- スーパーの正面は、今回の撮影位置（-70, 1.6, 4 / yaw π/2）からは映らない。正面を撮るには別の位置が要る。
