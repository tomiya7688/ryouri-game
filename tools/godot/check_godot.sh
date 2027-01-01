#!/usr/bin/env bash
# Godot 版の検証ゲート（作業の完了前に必ず通す）。
# 使い方: GODOT=/path/to/Godot tools/godot/check_godot.sh
# 1) import の解析エラー 2) 300 フレーム起動の ERROR 3) godot/tests/*_test.gd がすべて RESULT: OK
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
for t in "$ROOT"/godot/tests/*_test.gd; do
	n="$(basename "$t")"
	timeout 250 "$G" --headless --path "$ROOT/godot" -s "res://tests/$n" >"$LOG.$n" 2>&1
	if ! grep -q "RESULT: OK" "$LOG.$n" || grep -q "SCRIPT ERROR" "$LOG.$n"; then
		grep -A2 "FAIL\|RESULT\|SCRIPT ERROR" "$LOG.$n" | head -30; echo "NG: $n（ログ: $LOG.$n）"; exit 1
	fi
	echo "OK: $n（$(grep -c '^PASS' "$LOG.$n") 項目）"
done
echo "OK: 全部通過"
