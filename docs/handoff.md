# 引き継ぎ（最新の状態。引き継ぐたびに書き直す）

## ユーザーの依頼（未完）

- 「アプリの完成を目指して効率的な開発をしてください。既存の手順やルールが非効率的ならばそっちをその都度変えながら進めてください」
- 直近の不満: 「見た目が相変わらずしょうもないからもっと全然新しいゲームって感じにして」（画風を作り直した。反応はまだ無い）
- 「使用量消費ペースがえぐいのでキャッシュ読み込み量が増大してきたら新しい会話に引き継ぐ」（CLAUDE.md のルール）

## 決まっていること

- 完成の対象は `godot/`（Godot 4.4）。ルートの `src/`（Three.js 版）は参考のみ。
- 変更は作業ブランチ `ccr-bcd75b57-8sedmo` と `main` の両方へ push する（ユーザー指示「Mainに順次反映しながら」）。強制 push はしない。PR は頼まれたときだけ。
- 画風は絵本調の夕暮れの小料理屋（docs/decisions.md）。未決定の事項は自分で決めて表に記録する。
- 返事は日本語で短く。まだ確かめていないことは正直に書く。
- サブエージェントの割合などは `.claude/workflow.md`。共有ファイルをまたぐ作業は一人で続けて行う（docs/backlog.md）。

## 今の状態

- 遊べる流れ: 注文 → 値付け → 通販（まとめ買い）→ 量る・切る・煮る・盛る → 客の提供と反応 → 1 日の報告、保存と読み込み。
- 軽トラで離れた畑へ行く。次にやることを画面に表示。効果音と曲は起動時に合成（音は未確認）。
- 鍋・食材を手で掴んで調理できる（コンロに置く→持ち上げる→皿へ盛る、食材をまな板へ）。
- ガソリンスタンド・魚市場・直売所は屋根・看板・商品つきに作り直した（コンビニ・スーパー・競合店は装飾済み）。
- 完成の条件 1〜8 は実装済み（docs/backlog.md の表）。食材と種は冷蔵庫・蔵から手荷物に取り出して使う。買った物・収穫・通販（配達の人が入口に届けに来る）は手荷物になり自分でしまう（ユーザー指示。物が勝手に移動する作りにしない。今後の機能も同じ考えで作る）。
- 検証ゲートは 6 本の試験が全部 OK。人が通しで遊んだことはない。

## 次の順

1. ユーザーが遊んだ感想（操作の手触り・音量・お金の釣り合い・見た目）をもらって直す（感想はまだ無い）

## 道具の準備（新しいコンテナで必要）

- 撮影は `--fixed-fps 60` を付け、待つ間は `RenderingServer.render_loop_enabled = false` にすると速い。

- Godot 4.4: `https://github.com/godotengine/godot/releases/download/4.4-stable/Godot_v4.4-stable_linux.x86_64.zip` を作業用フォルダに展開し、`GODOT=<実行ファイル> tools/godot/check_godot.sh`。
- 撮影: `apt-get install -y mesa-vulkan-drivers` の後、`xvfb-run -a -s "-screen 0 1280x720x24" $GODOT --path godot -s res://tests/zz_shot.gd`（撮影用の一時スクリプト。`_test.gd` で終わる名前にしない。終わったら消す）。
- `-s` の試験では自動読み込み名を直接書けない。`await process_frame` の後に `root.get_node("/root/GameState")`。
- 店のモデル: `bash tools/blender/ensure_blender.sh` の後、`blender -b --factory-startup --python tools/blender/build_shop.py -- godot/assets`。
