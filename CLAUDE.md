# CLAUDE.md（Claude Code 向け入口）

共通の開発・検証・ブランチ手順は [docs/workflow.md](docs/workflow.md) に従ってください。
Claude Code 固有のルール（サブエージェント分割、`isolation: worktree`、モデル割合制限、`tools/workflow/` の検査・台帳、コミット attribution）は [.claude/workflow.md](.claude/workflow.md) に閉じ込めてあります。必ず両方を読んでから作業を始めてください。

## 完成の判定（Godot 版）

- 完成の対象は `godot/`（Godot 4.4）。判定は `GODOT=<Godot 4.4 の実行ファイル> tools/godot/check_godot.sh`。
- 作業を完了と言う前に、このスクリプトが OK になっていること。解析エラー・起動時の ERROR・1 日の試験（`godot/tests/play_day_test.gd`）の失敗は、すべて NG。
- 見た目の確認は、`godot/` の起動を撮って確かめる。ゲームの機能は、試験に 1 項目ずつ追加して確かめる。

## 会話の引き継ぎ（使用量の節約。必ず守る）

- 区切り（1 つの変更を push した後、または新しい作業を始める前）ごとに、会話の大きさを確かめる。クラウドは `get_session` の `external_metadata.context_usage.used_tokens`。
- **150,000 トークンを超えたら、次の作業を始めずに新しい会話へ引き継ぐ。**
- 引き継ぎ方: `docs/handoff.md` を今の状態に書き直して push し、新しい会話を作る。最初の指示は「docs/handoff.md を読んで続ける」と未完の依頼だけにする（会話の内容を貼らない）。引き継いだ後、元の会話では作業しない。
- 新しい会話の題名: `<リポジトリ名(先頭大文字)> <Cloud|Local> <連番>`（例: `Ryouri-game Cloud 2`）。クラウドは Cloud、手元の PC は Local。番号は同じ形の既存の会話の最大 + 1。

