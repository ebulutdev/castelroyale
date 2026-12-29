#!/bin/bash
# Filmin tamamını paralel süreçlerle basar. Kaldığı yerden devam eder; her parça taze Blender ile başlar (bellek birikmez).
#   bash tam_render.sh [İŞÇİ=2] [ÖRNEK=32] [KLASÖR]
W=${1:-2}; SM=${2:-32}; OUT=${3:-$(cygpath -m "$LOCALAPPDATA")/Temp/wyv/kare2}; P=30
D="$(cygpath -m "$(cd "$(dirname "$0")" && pwd)")"
B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"
mkdir -p "$OUT/gunluk"
# boş RAM ve boş taahhüt (GB): bir Blender 6-7 GB RAM kullanıyor; bilgisayarı sıkıştırmamak için yer açılana dek bekle
yer_var() {
  local r v
  read r v < <(powershell -NoProfile -Command '$o=Get-CimInstance Win32_OperatingSystem; "{0} {1}" -f [int]($o.FreePhysicalMemory/1MB),[int]($o.FreeVirtualMemory/1MB)' | tr -d '\r')
  [ "${r:-0}" -ge 8 ] && [ "${v:-0}" -ge 7 ]
}
isci() {
  local tur c a b n f bos
  for tur in 1 2 3; do
    for c in $(seq 0 $((2400 / P - 1))); do
      [ $((c % W)) -eq $(($1 - 1)) ] || continue            # parçalar işçilere sabit paylaştırılır (kilit dosyası yok: Temp temizliği siliyordu)
      a=$((c * P)); b=$((a + P - 1)); n=0
      for f in $(seq -f %04g $a $b); do [ -f "$OUT/$f.jpg" ] && n=$((n + 1)); done
      [ $n -eq $P ] && continue
      bos=$(df -Pm "$OUT" | awk 'NR==2 {print $4}')
      [ "$bos" -lt 3000 ] && { echo "DISK AZ: $bos MB, duruyorum"; return 1; }
      until yer_var; do sleep 15; done
      mkdir -p "$OUT/gunluk"
      "$B" -b -P "$D/film5.py" -- --out="$OUT" --frames=$a-$b --samples=$SM --resume --kapi > "$OUT/gunluk/$tur-$c.txt" 2>&1
      echo "$(date +%T) parça $c ($a-$b) işçi $1 tur $tur: $(grep -c '^KARE' "$OUT/gunluk/$tur-$c.txt") kare, $(grep '^BITTI' "$OUT/gunluk/$tur-$c.txt" || echo HATA)"
    done
  done
}
for k in $(seq 1 $W); do (sleep $(((k - 1) * 40)); isci $k) & done
wait
N=$(ls "$OUT"/[0-9][0-9][0-9][0-9].jpg | wc -l)
echo "TOPLAM $N / 2400"
[ "$N" -eq 2400 ] || { echo "EKSIK: aynı komutla devam ettir"; exit 1; }
