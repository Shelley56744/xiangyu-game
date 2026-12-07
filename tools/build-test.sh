#!/bin/zsh
# 用法：zsh tools/build-test.sh [tools/hud-check.html]
# 產生 test.html：在 index.html 的 /*TESTHOOK*/ 插入 tools/testhook.js（window.__G 測試掛鉤），
# 有給腳本的話再接到 </body> 前。test.html 已列在 .gitignore，不會推上 GitHub。
set -e
R=${0:a:h:h}
python3 - "$R" "$1" <<'PY'
import sys
r, h = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else '')
s = open(r + '/index.html', encoding='utf8').read()
assert '/*TESTHOOK*/' in s
s = s.replace('/*TESTHOOK*/', open(r + '/tools/testhook.js', encoding='utf8').read(), 1)
if h:
    s = s.replace('</body>', open(h, encoding='utf8').read() + '\n</body>', 1)
open(r + '/test.html', 'w', encoding='utf8').write(s)
PY
echo "test.html ready"
