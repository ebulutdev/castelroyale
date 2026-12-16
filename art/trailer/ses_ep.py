# Dört hikâyenin ses tablosu. audio.py --ep=N bunu kullanır. T: birlik zamanı (çarpışmalar), u: müzik birimi.
import os, re
import numpy as np
FILES = {1: 'episodes.py', 2: 'ep2_gatekeeper.py', 3: 'ep3_mercy.py', 4: 'ep4_messenger.py'}


def build(ep, A):
    """A: audio modülünün adları"""
    Bus, R, fr, SR = A['Bus'], A['R'], A['fr'], A['SR']
    clang, thud, shield_hit, bow, whoosh, hoof, blast, filt, env, noise_ = (A[k] for k in 'clang thud shield_hit bow whoosh hoof blast filt env noise_'.split())
    src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), FILES[ep]), encoding='utf-8').read()
    an = np.array(eval(re.search(r'Episode\((\[.*?\])\)', src).group(1)), float)      # saat tek yerden okunur
    U = lambda T: float(np.interp(T, an[:, 1], an[:, 0]))
    b = Bus()

    def hit(T, g=.6, f=None, p=None):
        p = R.uniform(-.4, .4) if p is None else p
        b.put(clang(f or R.uniform(1200, 2100), .32), U(T), g, p)
        b.put(thud(R.uniform(75, 110), .14), U(T), g * 1.1, p)

    def battle(a, z, g, step=10, n=3):
        for u in np.arange(a, z, step):
            for k in range(n):
                q, p = g * R.uniform(.3, .8), R.uniform(-.95, .95)
                b.put(clang(R.uniform(1150, 2500), R.uniform(.08, .22)), u + R.uniform(0, 5) * (k > 0), q, p)
                b.put(thud(R.uniform(80, 130)), u + R.uniform(0, 5) * (k > 0), q * .7, p)

    def horses(a, z, g, step=1.25, pan=0.0, w=.6, fi=8, fo=12):
        for u in np.arange(a, z, step):
            b.put(hoof(), u + R.uniform(-.25, .25), g * min(1, (u - a) / fi, (z - u) / fo) * R.uniform(.6, 1), float(np.clip(pan + R.uniform(-w, w), -1, 1)))

    def steps(a, z, g, step, w=.8):
        for u in np.arange(a, z, step):
            b.put(filt(noise_(fr(2)), 120, 1100) * env(fr(2), .001, .02), u + R.uniform(-.2, .2), g * R.uniform(.5, 1), R.uniform(-w, w))

    def heart(a, n=3):
        for k in range(n):
            b.put(thud(48, .12), a + 10 * k, .45)
            b.put(thud(44, .10), a + 10 * k + 2.6, .27)

    def roar(a, z, g, peak=.35):
        """Kalabalık uğultusu: titreşen gırtlak kaynakları + ünlü süzgeçleri."""
        n = fr(z - a)
        t, x = np.arange(n) / SR, np.zeros(n)
        for _ in range(26):
            f0 = R.uniform(95, 210) * (1 + .06 * np.sin(2 * np.pi * R.uniform(.5, 2.5) * t + R.uniform(0, 6)))
            x += ((np.cumsum(f0) / SR + R.random()) % 1 - .5) * (.6 + .4 * np.sin(2 * np.pi * R.uniform(1, 4) * t + R.uniform(0, 6)))
        x = filt(x, 480, 900) + .5 * filt(x, 1000, 1500) + .06 * filt(noise_(n), 700, 3000) * 8
        v = np.arange(n) / n
        b.put(x / (np.abs(x).max() + 1e-9) * np.where(v < peak, (v / peak) ** 1.5, ((1 - v) / (1 - peak)) ** 1.2), a, g)

    def wind(a, z, g):
        n = fr(z - a)
        v = np.arange(n) / n
        b.put(filt(noise_(n), 250, 700) * np.sin(np.pi * v) * (.7 + .3 * np.sin(2 * np.pi * 3 * v)), a, g)

    if ep == 1:
        for T in (10, 30, 50):
            hit(T)
        b.put(thud(62, .25), U(70), 1.2); b.put(shield_hit(), U(70), .6)                    # dize düşer
        for k in range(5):                                                                  # celladın ağır adımları
            b.put(thud(58, .12), 144 + 11 * k, .35, .15)
        b.put(whoosh(26, 500, 2600, .6, 1.6), 206, .22)
        heart(250)
        b.put(whoosh(18, 800, 3000, .97, 2.2), 262, .42, -.3)                               # kurtaran ok
        b.put(shield_hit(), 280, 1.5); b.put(clang(1480, .5), 280, .6, .3); b.put(thud(60, .25), 280, 1.1)
        horses(272, 330, .40); horses(298, 365, .42, pan=-.5, w=.4); horses(328, 400, .42, pan=.5, w=.4); horses(395, 440, .18)
        for u in (290, 300, 310, 320, 330, 340, 350, 360, 370, 380):
            b.put(shield_hit(), u, .42, R.uniform(-.8, .8)); b.put(thud(70, .2), u, .6, R.uniform(-.8, .8))
        roar(296, 400, .20)
        for T in (370, 390, 410, 430, 450, 470, 490):
            hit(T, .85 if T == 370 else .6)
        battle(450, 585, .28)
        roar(585, 640, .45, .3)
    elif ep == 2:
        steps(2, 105, .30, 1.6); roar(0, 70, .10)
        for k in range(5):
            b.put(thud(62, .1), 76 + 12 * k, .28)                                           # tek adamın adımları
        for k in range(8):                                                                  # ordunun ayak sesi
            b.put(thud(50, .16), 170 + 10 * k, .30 + .02 * k); steps(170 + 10 * k, 172 + 10 * k, .3, .4)
        heart(250)
        for k in range(10):
            b.put(bow(), 280 + k * .35, .45, -.8 + .18 * k)
        for k in range(30):
            b.put(whoosh(R.uniform(10, 20), 900, 3600, .6, 2), 280 + R.uniform(0, 26), .10, R.uniform(-1, 1))
        for u in (320, 330, 340):
            b.put(shield_hit(), u, .8, R.uniform(-.5, .5)); b.put(blast()[:SR], u, .5, R.uniform(-.5, .5))
        for T in (320, 340, 360, 400, 420, 440, 460, 480):
            hit(T, .65)
        b.put(whoosh(20, 300, 1300, .85, 2), U(380) - 18, .4); hit(380, .95, 1320); b.put(shield_hit(), U(380), .8)
        roar(430, 520, .42, .25); steps(425, 480, .3, 1.2)                                  # halk kapıdan çıkar
        battle(450, 560, .30)
        n = fr(330)
        crk = np.zeros(n)                                                                   # ateş çıtırtısı
        for _ in range(420):
            k = int(R.uniform(0, n - 600)); crk[k:k + 500] += R.uniform(.2, 1) * env(500, .0003, .002) * noise_(500)
        b.put(filt(crk, 1500, 6000), 322, .28)
        roar(580, 640, .48, .35)
    elif ep == 3:
        horses(-12, 48, .40, 1.5, w=.3); horses(44, 82, .46, 1.5, w=.4, fo=3)
        hit(40, .8, 1500, 0.0)
        hit(80, 1.1, 1250, 0.0); b.put(shield_hit(), 80, 1.2); b.put(thud(58, .3), 82, 1.2)
        wind(85, 250, .10); steps(130, 222, .22, 8.0, .3)
        heart(225, 5)
        b.put(whoosh(14, 400, 1800, .9, 2), 266, .4)
        hit(252, 1.3, 1480, 0.0); b.put(clang(2050, .6), 280, .5, .3)
        for T, g in ((270, .7), (290, .7), (310, .75), (330, 1.0)):
            hit(T, g)
        b.put(whoosh(16, 500, 2400, .4, 1.4), U(330) + 1, .25, .4)                          # kılıç havada döner
        b.put(whoosh(12, 260, 1200, .9, 2), 428, .5)
        b.put(thud(50, .35), 440, 1.6); b.put(clang(900, .8), 440, .7); b.put(shield_hit(), 440, .6)
        b.put(clang(1700, .25), U(392), .22, .5)                                            # kendi kılıcını bırakır
        wind(450, 560, .12)
        roar(545, 640, .60, .45)
        for k in range(26):
            b.put(clang(R.uniform(1500, 2800), .12), 556 + R.uniform(0, 34), .12, R.uniform(-1, 1))
    else:
        wind(0, 300, .16)
        horses(-10, 168, .40, 1.45, w=.35); horses(0, 190, .20, .8, w=1.0)
        for k in range(14):
            u = 12 + k * 9
            b.put(whoosh(9, 900, 3600, .85, 2), u - 9, .22, R.uniform(-.9, .9)); b.put(thud(120, .05), u, .3)
        b.put(shield_hit(), 60, .9, .4); b.put(thud(60, .25), 70, .7, .4)                   # yol arkadaşı düşer
        heart(250)
        horses(232, 280, .22, .9, w=1.0, fi=45, fo=2)                                       # tepenin ardından gelen uğultu
        n = fr(34)                                                                          # boru
        t = np.arange(n) / SR
        f = 146.8 * (1 + .004 * np.sin(2 * np.pi * 5 * t)) * np.where(t < .28, 1, 1.498)
        ph = np.cumsum(f) / SR
        hn = sum(np.sin(2 * np.pi * ph * k) / k ** 1.1 for k in range(1, 9))
        b.put(filt(hn, None, 1500) * np.minimum(t / .06, 1) * np.minimum((t[-1] - t) / .4, 1), 280, .34, .1)
        b.put(thud(50, .35), 280, 1.3)
        horses(280, 450, .46, .7, w=1.0); roar(284, 395, .36, .4)
        for T in range(330, 430, 10):
            hit(T, .75 if T > 330 else 1.0)
            if T % 20 == 10:
                b.put(shield_hit(), U(T), .6, R.uniform(-.6, .6))
        battle(440, 540, .28); horses(440, 560, .26, 1.0, w=1.0)
        wind(540, 640, .10)
        roar(570, 640, .50, .45)
    return b.x
