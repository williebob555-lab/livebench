#!/bin/sh
# Renders the icon files from the two SVG drawings. Run after changing a drawing.
# Needs rsvg-convert (librsvg) and convert (ImageMagick).
set -eu
cd "$(dirname "$0")/../apps/desktop/build"
mkdir -p icons
for size in 16 22 24 32; do
  rsvg-convert -w "$size" -h "$size" icon-small.svg -o "icons/${size}x${size}.png"
done
for size in 48 64 96 128 256 512; do
  rsvg-convert -w "$size" -h "$size" icon.svg -o "icons/${size}x${size}.png"
done
convert icons/16x16.png icons/24x24.png icons/32x32.png icons/48x48.png icons/64x64.png \
  icons/128x128.png icons/256x256.png icon.ico
