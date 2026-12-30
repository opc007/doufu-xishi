#!/usr/bin/env bash
# Rebuilds the title font with only the characters that src/ uses.
# Needs: pip install fonttools brotli
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
font="$tmp/MaShanZheng-Regular.ttf"
cat src/*.ts index.html > "$tmp/text.txt"
curl -sSfL -o "$font" https://github.com/google/fonts/raw/main/ofl/mashanzheng/MaShanZheng-Regular.ttf
python3 -m fontTools.subset "$font" \
  --text-file="$tmp/text.txt" \
  --flavor=woff2 \
  --output-file=public/fonts/ma-shan-zheng.woff2
