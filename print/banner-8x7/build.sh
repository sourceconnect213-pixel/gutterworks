#!/usr/bin/env bash
# Builds the 8 ft x 7 ft banner: full PNG + JPG, a layered PSD and a vector PDF.
# Run from this folder after `photos/` holds the (AI-upscaled) photos.
set -euo pipefail
cd "$(dirname "$0")"
OUT=out; mkdir -p "$OUT" "$OUT/layers"
SCALE=10   # 960x840 CSS px x10 = 9600x8400 px = 100 DPI at 96 x 84 inches

node render.js $SCALE "$OUT/AD-Engineering-banner-8x7ft.png"          # 100 DPI, base for the PSD
node render.js 15 "$OUT/AD-Engineering-banner-8x7ft-150dpi.png"        # 150 DPI print image
for L in ceiling gutter band labels footer; do
  node render.js $SCALE "$OUT/layers/$L.png" "$L"
done
node pdf.js "$OUT/AD-Engineering-banner-8x7ft.pdf"

python3 make_psd.py "$OUT"
convert "$OUT/AD-Engineering-banner-8x7ft-150dpi.png" -quality 95 -units PixelsPerInch -density 150 "$OUT/AD-Engineering-banner-8x7ft-150dpi.jpg"
ls -la "$OUT"
