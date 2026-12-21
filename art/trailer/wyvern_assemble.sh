#!/bin/bash
# Kareleri + şarkının ilk 40 sn'sini birleştirir. 27.34 sn inişine alt-bas "boom", 23.10 sn'ye hafif riser/whoosh eklenir.
SRC="/c/Users/pc/Downloads/Everytime We Touch_spotdown.org.mp3"
FR="$LOCALAPPDATA/Temp/firstgame_trailer_tmp/wyvern"
OUT="$(dirname "$0")/out/wyvern_kurtarici_40sn.mp4"
ffmpeg -y -framerate 60 -i "$FR/%04d.png" -i "$SRC" -filter_complex \
"[1:a]atrim=0:40,asetpts=PTS-STARTPTS,afade=t=out:st=38.6:d=1.4,volume=0.9[m];\
aevalsrc='0.9*sin(2*PI*(38+30*exp(-t*6))*t)*exp(-t*2.2)':d=2.5:s=48000,adelay=27341|27341,apad,atrim=0:40[b];\
anoisesrc=d=3.2:c=pink:a=0.5:r=48000,lowpass=f=900,afade=t=in:st=0:d=3.2,afade=t=out:st=2.9:d=0.3,adelay=19900|19900,apad,atrim=0:40[w];\
[m][b][w]amix=inputs=3:normalize=0,alimiter=limit=0.95[a]" \
-map 0:v -map "[a]" -c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p -r 60 -c:a aac -b:a 256k -t 40 -movflags +faststart "$OUT"
echo "DONE $OUT"
