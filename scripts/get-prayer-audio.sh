#!/usr/bin/env bash
# Downloads the recorded narration MP3s from the original Grace Prayers site into site/audio.
# Run from the repo root:  bash scripts/get-prayer-audio.sh
set -u
SRC="${1:-https://grace-prayers.pages.dev/audio}"
DIR="$(cd "$(dirname "$0")/.." && pwd)/site/audio"
ok=0; missing=()
while read -r id; do
  [ -z "$id" ] && continue
  if curl -fsSL "$SRC/$id.mp3" -o "$DIR/$id.mp3" && [ "$(wc -c < "$DIR/$id.mp3")" -ge 5000 ]; then
    ok=$((ok+1))
  else
    rm -f "$DIR/$id.mp3"; missing+=("$id")
  fi
done < "$DIR/ids.txt"
for logo in logo-navy.png logo-cream.png; do curl -fsSL "${SRC%/audio}/$logo" -o "$DIR/../$logo" || echo "Could not download $logo"; done
echo "Downloaded $ok files to $DIR (plus header logos to site/)"
[ ${#missing[@]} -gt 0 ] && echo "No audio for: ${missing[*]} (set 'Has Audio' to FALSE for these in the Sheet)"
exit 0
