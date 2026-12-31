# CLAUDE.md（Claude Code 向け入口）

共通の開発・検証・ブランチ手順は [docs/workflow.md](docs/workflow.md) に従ってください。
Claude Code 固有のルール（サブエージェント分割、`isolation: worktree`、モデル割合制限、`tools/workflow/` の検査・台帳、コミット attribution）は [.claude/workflow.md](.claude/workflow.md) に閉じ込めてあります。必ず両方を読んでから作業を始めてください。

## 完成の判定（Godot 版）

- 完成の対象は `godot/`（Godot 4.4）。判定は `GODOT=<Godot 4.4 の実行ファイル> tools/godot/check_godot.sh`。
- 作業を完了と言う前に、このスクリプトが OK になっていること。解析エラー・起動時の ERROR・1 日の試験（`godot/tests/play_day_test.gd`）の失敗は、すべて NG。
- 見た目の確認は、`godot/` の起動を撮って確かめる。ゲームの機能は、試験に 1 項目ずつ追加して確かめる。
