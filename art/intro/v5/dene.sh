#!/bin/sh
# Açılış filmi v5 — deneme kareleri: sh art/intro/v5/dene.sh <en> <örnek> <çekim:kare,kare> …   → %LOCALAPPDATA%/Temp/intro_v5/t1
en=$1; or=$2; shift 2; cd "$(dirname "$0")/../../.."; T="$(cygpath -m "$LOCALAPPDATA")/Temp/intro_v5"
for a in "$@"; do sh art/intro/v5/ciz.sh "${a%%:*}" --liste="${a#*:}" --en="$en" --ornek="$or" --sure=165 --cik="$T/t1"; done
