#!/bin/sh
# Açılış filmi v5 — bir çekimi kilitli çizer: sh art/intro/v5/ciz.sh <çekim> [ciz5.py seçenekleri]
c=$1; shift; cd "$(dirname "$0")/../../.."; T="$(cygpath -m "$LOCALAPPDATA")/Temp/intro_v5"
exec python art/_tmp/canli/gpu_kilit.py 4 "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b "$T/cekim$c.blend" -P art/intro/v5/ciz5.py -- "$@"
