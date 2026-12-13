#!/usr/bin/env bash
# Blender と、glTF 書き出しに必要な numpy を、無ければ入れる。
# 使い方: bash tools/blender/ensure_blender.sh
set -euo pipefail

if ! command -v blender >/dev/null 2>&1; then
  echo "Blender が無いので apt で入れます"
  sudo -n apt-get update >/dev/null
  sudo -n apt-get install -y blender
fi
if ! python3 -c "import numpy" >/dev/null 2>&1; then
  echo "numpy が無いので入れます"
  sudo -n apt-get install -y python3-numpy
fi
blender --version | head -1
python3 -c "import numpy; print('numpy', numpy.__version__)"
