#!/bin/bash
# Çekimleri tam çözünürlükte işle (dört iş yan yana): isle.sh 01 02 …
cd "$(dirname "$0")"; D=/c/Users/pc/kule-yayin
printf '%s\n' "$@" | xargs -P 4 -I{} bash -c "timeout 300 node oynat.mjs {} > $D/{}$V.log 2>&1"
for c in "$@"; do grep -E "HATA|kare|\[fp\]" $D/$c$V.log | grep -v "dive" | cut -c1-200; done
