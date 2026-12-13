#!/usr/bin/env bash
# Converts the showcase captures into the portal pictures (1280x720, 480x270, vignette 640x360).
# The order below is the order of the Présentation sheet (captions: portail_jeux/img/photos.js).
src="${1:-/tmp/citharoedi-photos}"
dst="${2:-$HOME/Projets/jeux/portail_jeux/img/arx-citharoedi-salus-rockstarii}"
mkdir -p "$dst"
order=(4 1 7 titre 6 5 8 9 2)
for i in 0 1 2 3 4 5 6 7 8; do
  n=$((i + 1))
  convert "$src/${order[$i]}.png" -resize 1280x720! -quality 82 "$dst/$n.jpg"
  convert "$src/${order[$i]}.png" -resize 480x270! -quality 80 "$dst/v$n.jpg"
done
convert "$src/4.png" -resize 640x360! -quality 82 "$dst/vignette.jpg"
ls "$dst" | wc -l
