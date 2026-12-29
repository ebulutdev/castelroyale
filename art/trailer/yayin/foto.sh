#!/bin/bash
# Seçilen çekimlerden önizleme: foto.sh 01 02 …  (dörder dörder)
D=/c/Users/pc/kule-yayin; cd "$(dirname "$0")"; n=0
for c in "$@"; do rm -f $D/foto$V/${c}_*.jpg; timeout 170 node oynat.mjs $c --foto=4 > $D/$c$V.log 2>&1 & n=$((n+1)); [ $((n%4)) = 0 ] && wait; done; wait
for c in "$@"; do grep -vE "^$|Warning|node --trace" $D/$c$V.log | cut -c1-260; L=$(ls $D/foto$V/${c}_*.jpg | sed 's/^/-i /'); ffmpeg -v error -y $L -filter_complex "hstack=4,scale=1200:-2" $D/foto$V/_$c.jpg; done
