# Ortak zaman çizelgesi: kurgu, yazı ve ses aynı kesme noktalarını kullanır (24 fps, 936 kare = 39.0 sn)
FPS, N, W, H = 24, 936, 1080, 1920
SARKI_GECIKME = .072                # şarkının bas girişi (12.928) tam 13.000'e gelsin

# (ad, ilk kare, son kare) – kesmeler şarkının vuruşlarında
KESME = [
    ('dalis', 0, 31),               # oyun haritası: bulutların üstünden savaş ovasına dalış
    ('tepe', 31, 62),               # padişah ve vezir, arkadan
    ('vezir', 62, 112),             # "sence gelecekler mi?"
    ('pprofil', 112, 149),          # "Bırak gelsinler."
    ('haclipan', 149, 189),         # "Sayıları bizden çok."
    ('pon', 189, 242),              # "Onlar kazanmak istiyor..."
    ('pyakin', 242, 290),           # "...bizim ihtiyacımız var." → 12.00
    ('davul0', 290, 312),           # tokmak kalkar
    ('davulyk', 312, 322),          # 13.00 DROP: tokmak iner
    ('davul1', 322, 337),
    ('masa', 337, 417),             # sefer masası: oyunun haritası + dizilişin bilgi notu
    ('kazik', 417, 452),
    ('yaylim', 452, 482),
    ('vizor', 482, 497),
    ('hacliyak', 497, 532),
    ('sancak', 532, 562),
    ('kilic', 562, 592),
    ('sipahi', 592, 657),
    ('sovalye', 657, 722),
    ('vinc', 722, 803),             # iki ordu ortaya akar, kamera yükselir
    ('harita', 803, 936),           # yükseliş oyunun haritasında biter; son kare = ilk kare
]
K = {a: (b, c) for a, b, c in KESME}
sn = lambda ad, i=0: K[ad][i] / FPS
VURUS = [13.00, 13.42, 14.04, 14.66, 15.50, 17.37, 18.83, 20.07, 20.71, 22.16, 23.41, 24.04, 24.66, 25.50, 27.38, 27.99,
         30.08, 30.71, 32.17, 33.41, 34.04, 34.66, 35.50, 36.75, 37.38, 38.42]

# İngilizce altyazı: (metin, giriş, çıkış) – konuşmanın gerçek başlangıç/bitişine göre
ALTYAZI = [
    ('My Sultan… do you think they’ll come?', 2.12, 4.62),
    ('Let them come.', 5.00, 6.22),
    ('They outnumber us.', 6.40, 7.90),
    ('They want to win…', 8.04, 9.95),
    ('…we need to.', 10.28, 12.10),
]
# Parantezli küçük bilgi notları (yalnız kaynaklarda açıkça geçen bilgiler); 4. öğe: konum
NOT = [
    ('(Nicopolis, 25 September 1396)', .30, 2.02),
    ('(Nicopolis formation: stakes in front,\narchers behind, sipahi cavalry on the wings)', 14.20, 17.30, (300, 318)),       # haritanın üstündeki karanlık bölge
    ('(sharpened stakes, angled at horse height)', 17.44, 18.78),
    ('(crusaders: France, Burgundy, Hungary, Hospitallers…)', 20.74, 22.12),
    ('(sources: Warfare History Network,\nWorld History Encyclopedia)', 27.60, 30.00),
]
