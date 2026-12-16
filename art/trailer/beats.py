# Fragman zaman tablosu: müzik, kamera, birlikler ve darbeler yalnızca buradan okur (Blender'sız da import edilebilir).
# Şarkı: ELECTROSOULS 0:26.25 – 0:56.25, 128 BPM → 64 vuruş = 16 ölçü = 30.0 sn = 900 kare.
# Bütün zamanlar "birim"dir: 1 vuruş = 10 birim (1 vuruş = 14.0625 kare). Film = 640 birim; birim 640 = birim 0 (kusursuz döngü).
# Şarkının yapısı (birim): 0–80 sert · 80–250 sakin · 250–280 sessizlik · 280 DROP · 430–440 es · 440 ikinci drop · 590–600 es · 600 üçüncü
import math

FPS, BPM, BEAT = 30, 128, 10
W, H = 1080, 1920
FRAMES, END = 900, 640
DT = END / FRAMES           # bir filmin karesi kaç birim
UPS = BPM / 60 * BEAT       # saniyedeki birim: hız ve yerçekimi bununla hesaplanır
SONG_AT = 26.25             # şarkıda başlangıç saniyesi (56. vuruşun tam üstü)

DIVE = 10                   # oyun bakışından burgu dalış
COLUMN = (45, 80)           # dörtnala süvari kolunun arasından uçuş
ORBIT = (80, 160)           # şarkı sakinleşir: kulede 360°, 8 vuruş x 45°
ARCHER = (160, 200)         # okçu yakın plan, yay gerilir
RELEASE = 200               # oklar çıkar, kamera okun peşinde
BREATH = (250, 280)         # şarkı susar: ok havada ağırlaşır
DROP = 280                  # ok kalkana saplanır
BULLET = (300, 340)         # şaha kalkmış atlılar donar, 4 vuruş x 90°
CLASH = 340                 # atlıların kılıçları iner
HERO = (370, 410)           # ani yavaşlama: zıplayan kahramanın çevresinde 360°, 4 vuruş x 90°
KILL = 400                  # zıplayarak indirilen ölüm darbesi, kalkan havada döner
BLAST = 440                 # es biter, yanan gülle kuleyi yıkar
VOLLEY2 = 480               # ikinci ok yağmuru
CHARGE = 480                # yedek süvari hücuma kalkar
SPIRAL = (545, 640)         # ordunun çevresinde 315° dönerek tırmanış → oyun bakışı
SWAP = 600                  # bulutun içinde: sahne savaş öncesine (birim - 640) döner

# Birlik zamanı hızları (birim, hız). Yavaş bölümlerde kaybedilen süre hep 10'un katına tamamlanır;
# böylece her ağır çekimden sonra kılıç darbeleri yine tam vuruşa düşer.
RATES = [(0, 1.0), (RELEASE, 0.8), (BREATH[0], 0.05), (DROP, 0.85), (290, 1.0), (BULLET[0], 0.06), (330, 0.82), (CLASH, 1.0),
         (380, 0.5), (KILL, 0.12), (410, 0.44), (430, 0.0), (BLAST, 0.5), (460, 1.0), (590, 0.12)]


def unit_rate(f):
    r = 1.0
    for a, v in RATES:
        if f >= a:
            r = v
    return r


_T = [0.0]
for _f in range(END + 40):
    _T.append(round(_T[-1] + unit_rate(_f), 6))


def unit_time(f):
    """Birliklerin yaşadığı zaman. Negatif değerler savaş öncesidir."""
    if f <= 0:
        return float(f)
    i = int(f)
    return _T[i] + (f - i) * (_T[i + 1] - _T[i])


def scene_frame(f):
    """Kameranın gördüğü sahnenin zamanı: bulut geçişinden sonra döngünün başına bağlanır."""
    return f if f < SWAP else f - END


def pulse(f, k=0.42):
    """Ritimli ilerleme (vuruş cinsinden): hız vuruşta en yüksek, iki vuruş arasında en düşük."""
    b = f / BEAT
    return b + k * math.sin(2 * math.pi * b) / (2 * math.pi)


def kick(f, decay=2.2):
    """Davul tekmesi zarfı: vuruşta 1, sonra hızla söner."""
    return math.exp(-(f % BEAT) / decay)


if __name__ == '__main__':
    for _s in ('RELEASE', 'DROP', 'CLASH', 'KILL', 'BLAST', 'CHARGE'):
        print(_s, globals()[_s], 'birlik zamani', unit_time(globals()[_s]))
