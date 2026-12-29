#!/bin/bash
# Katman + ses + çekimler → son dosya. İkinci video için: V=2 bash birlestir.sh
set -e; cd "$(dirname "$0")"; D=/c/Users/pc/kule-yayin; P=/c/Users/pc/kule-ses/env/Scripts/python
read -r O T L <<< "$(node -e "import('./cekimler$V.mjs').then(m=>console.log(m.YAYIN.cikti,m.SURE,m.CEKIM.map(c=>c.ad).join(' ')))")"
$P -X utf8 ses.py & for p in 0 1 2 3; do node ust.mjs $p 4 & done; wait
HERE=$PWD; cd $D; IN=""; F=""; n=0; for c in $L; do IN="$IN -i klip$V/$c.mp4"; G=null; [ "$V$c" = 02 ] && G="eq=gamma=1.28:saturation=1.08"; [ "$V" = 2 ] && G="eq=gamma=1.08:contrast=1.04:saturation=1.07"; [ "$V" = 4 ] && G="eq=contrast=1.05:saturation=1.06"; [ "$V" = 3 ] && G="eq=contrast=1.06:saturation=1.1"; if [ "$V" = 5 ]; then case $c in 02|03|04|05|06) G="eq=contrast=1.05:gamma=1.06:saturation=1.1";; 16) G="eq=contrast=1.05:gamma=1.3:saturation=1.2";; 23|24) G="eq=contrast=1.06:gamma=1.12:saturation=1.12";; *) G="eq=contrast=1.08:gamma=1.36:saturation=1.16";; esac; fi; F="$F[$n:v]$G,setsar=1[v$n];"; n=$((n+1)); done
W=""; for i in $(seq 0 $((n-1))); do W="$W[v$i]"; done; for p in 0 1 2 3; do IN="$IN -i ust${V}_$p.mov"; done
ffmpeg -v error -y $IN -i ses$V.wav -filter_complex "$F${W}concat=n=$n:v=1:a=0[a];[$n:v][$((n+1)):v][$((n+2)):v][$((n+3)):v]concat=n=4:v=1:a=0[u];[a][u]overlay=format=auto,format=yuv420p[o]" -map "[o]" -map $((n+4)):a -r 60 -t $T -c:v h264_nvenc -preset p7 -tune hq -rc vbr -cq 20 -b:v 0 -maxrate 16M -bufsize 24M -profile:v high -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 256k -movflags +faststart "$HERE/../out/$O.mp4"
echo "$O.mp4"
