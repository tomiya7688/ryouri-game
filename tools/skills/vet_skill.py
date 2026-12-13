"""外部スキルのフォルダを静的に検査する（実行はしない）。

使い方: python3 tools/skills/vet_skill.py <スキルのフォルダ>

検査内容:
- ファイル一覧、バイナリ、隠しファイル、大きすぎるファイル
- 外部通信（curl, wget, http, socket, fetch など）
- 任意コードの実行（eval, exec, os.system, subprocess, shell=True など）
- 難読化（base64 のデコード、長い16進や文字コードの連結）
- 資格情報や環境変数へのアクセス（TOKEN, KEY, SECRET, ~/.ssh, ~/.aws など）
- 権限変更や削除（rm -rf, chmod 777, sudo など）

注意: 静的検査は見落としがあります。検出 0 件でも安全の保証にはなりません。
人が SKILL.md と全スクリプトを読むことが必須です。
"""
import os
import re
import sys

PATTERNS = {
    "外部通信": r"\b(curl|wget|Invoke-WebRequest|urllib|requests\.|http\.client|socket|fetch\(|https?://)",
    "任意コード実行": r"\b(eval|exec|os\.system|subprocess|shell\s*=\s*True|child_process|Function\()",
    "難読化": r"(base64\.b64decode|atob\(|fromCharCode|\\x[0-9a-fA-F]{2}(\\x[0-9a-fA-F]{2}){7,})",
    "資格情報・秘密": r"(TOKEN|SECRET|API_KEY|PASSWORD|\.ssh|\.aws|\.netrc|\.env\b|os\.environ|process\.env)",
    "削除・権限": r"(rm\s+-rf|chmod\s+777|sudo\b|mkfs|dd\s+if=)",
}
TEXT_EXT = {".md", ".py", ".sh", ".js", ".ts", ".json", ".txt", ".yaml", ".yml", ".html", ".css"}
MAX_BYTES = 200 * 1024


def scan(root):
    findings = []
    files = []
    for dp, dns, fns in os.walk(root):
        for fn in fns:
            path = os.path.join(dp, fn)
            rel = os.path.relpath(path, root)
            files.append(rel)
            size = os.path.getsize(path)
            ext = os.path.splitext(fn)[1].lower()
            if fn.startswith(".") and fn != ".gitkeep":
                findings.append((rel, "隠しファイル", fn))
            if size > MAX_BYTES:
                findings.append((rel, "大きすぎるファイル", f"{size} bytes"))
            if ext not in TEXT_EXT:
                findings.append((rel, "未知の種類のファイル", ext or "(拡張子なし)"))
                continue
            with open(path, encoding="utf-8", errors="replace") as f:
                text = f.read()
            for label, pat in PATTERNS.items():
                for m in re.finditer(pat, text, flags=re.IGNORECASE):
                    line = text.count("\n", 0, m.start()) + 1
                    findings.append((f"{rel}:{line}", label, m.group(0)[:60]))
    return files, findings


def main():
    if len(sys.argv) != 2 or not os.path.isdir(sys.argv[1]):
        print(__doc__)
        sys.exit(2)
    files, findings = scan(sys.argv[1])
    print(f"ファイル数: {len(files)}")
    for f in sorted(files):
        print("  -", f)
    print(f"\n検出: {len(findings)} 件")
    for where, label, what in findings:
        print(f"  [{label}] {where}: {what}")
    if not findings:
        print("（静的検査では検出なし。ただし人によるレビューは必須）")


if __name__ == "__main__":
    main()
