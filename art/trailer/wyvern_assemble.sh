#!/bin/bash
# Kareleri + şarkının ilk 40 sn'sini birleştirir. 27.34 sn inişine alt-bas "boom", 19.9 sn'deki gölgeye hafif riser eklenir.
#   bash wyvern_assemble.sh [KARE_KLASÖRÜ]
SRC="/c/Users/pc/Downloads/Everytime We Touch_spotdown.org.mp3"
FR="${1:-$LOCALAPPDATA/Temp/wyv/kare2}"
OUT="$(cd "$(dirname "$0")" && pwd)/out/wyvern_kurtarici_v2_40sn.mp4"
N=$(ls "$FR"/[0-9][0-9][0-9][0-9].jpg | wc -l)
[ "$N" -eq 2400 ] || { echo "EKSIK KARE: $N / 2400"; exit 1; }
ffmpeg -v warning -y -framerate 60 -i "$FR/%04d.jpg" -i "$SRC" -filter_complex \
"[0:v]scale=1080:1920:flags=lanczos:in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p[v];\
[1:a]aresample=48000,atrim=0:40,asetpts=PTS-STARTPTS,afade=t=out:st=38.6:d=1.4,volume=0.9[m];\
aevalsrc='0.9*sin(2*PI*(38+30*exp(-t*6))*t)*exp(-t*2.2)':d=2.5:s=48000,aformat=channel_layouts=stereo,adelay=27341|27341,apad,atrim=0:40[b];\
anoisesrc=d=3.2:c=pink:a=0.5:r=48000,lowpass=f=900,aformat=channel_layouts=stereo,afade=t=in:st=0:d=3.2,afade=t=out:st=2.9:d=0.3,adelay=19900|19900,apad,atrim=0:40[w];\
[m][b][w]amix=inputs=3:normalize=0,alimiter=limit=0.89:level=disabled[a]" \
-map "[v]" -map "[a]" -c:v libx264 -profile:v high -crf 16 -preset slow -r 60 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
-c:a aac -b:a 256k -t 40 -movflags +faststart "$OUT" && echo "DONE $OUT"
