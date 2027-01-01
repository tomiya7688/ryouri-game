#!/usr/bin/env bash
# Godot 版の検証ゲート（作業の完了前に必ず通す）。
# 使い方: GODOT=/path/to/Godot tools/godot/check_godot.sh
# 1) import 2) 300 フレーム headless 起動。ERROR / SCRIPT ERROR が 1 件でもあれば失敗。
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
G="${GODOT:-}"
if [ -z "$G" ] || [ ! -x "$G" ]; then echo "GODOT に Godot 4.4 の実行ファイルを指定してください"; exit 2; fi
LOG="${TMPDIR:-/tmp}/godot-check-$$.log"
# import の進捗表示の既知の ERROR（tasks.has / progress dialog）は無視し、解析エラーだけを見る
timeout 240 "$G" --headless --path "$ROOT/godot" --import >"$LOG.import" 2>&1
if grep -E "Parse Error|Failed to load script|Compile Error" "$LOG.import" >/dev/null; then grep -E "Parse Error|Failed to load script|Compile Error" "$LOG.import" | sort | uniq -c; echo "NG: import で解析エラー（ログ: $LOG.import）"; exit 1; fi
timeout 120 "$G" --headless --path "$ROOT/godot" --quit-after 300 >"$LOG" 2>&1
if grep -q "ERROR" "$LOG"; then grep "ERROR" "$LOG" | sort | uniq -c; echo "NG: 起動時にエラー（ログ: $LOG）"; exit 1; fi
# 1 日の試験（注文 → 通販 → 調理 → 提供）。RESULT: OK 以外は失敗
timeout 200 "$G" --headless --path "$ROOT/godot" -s res://tests/play_day_test.gd >"$LOG.day" 2>&1
if ! grep -q "RESULT: OK" "$LOG.day"; then grep "FAIL\|RESULT\|ERROR" "$LOG.day" | head -20; echo "NG: 1 日の試験（ログ: $LOG.day）"; exit 1; fi
# 畑の試験（種 → 植える → 水・肥料 → 収穫 → 出荷）
timeout 200 "$G" --headless --path "$ROOT/godot" -s res://tests/farm_test.gd >"$LOG.farm" 2>&1
if ! grep -q "RESULT: OK" "$LOG.farm"; then grep "FAIL\|RESULT\|ERROR" "$LOG.farm" | head -20; echo "NG: 畑の試験（ログ: $LOG.farm）"; exit 1; fi
echo "OK: エラーなし（起動 300 フレーム）・1 日の試験 OK・畑の試験 OK"
