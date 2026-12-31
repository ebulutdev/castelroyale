# Kahraman birlikleri (sprite hattı): her kahraman kendi model kütüphanesinden kurulur ve unit_table()'a eklenir.
# Yeni kahraman eklemek: HEROES sözlüğüne bir satır (model modülü yolu, varyantlar, ölçek, animasyon seti) ekle.
# (art/units_anim.py bu dosyayı roster.py'den sonra, render.py'den önce aynı ad alanına yükler)
#
#   blender -b -P art/build_assets.py -- units --only=commander
#
# Konvansiyonlar (diğer birliklerle aynı): model +y'ye bakar; Pose.rot ile eklem x>0 → öne/yukarı (at gövdesinde burun
# yukarı), bel x<0 → öne eğil, x>0 → geriye. Kahraman modelleri metre ölçeğinde kurulur, kökte HERO_SCALE ile küçültülür.

import importlib.util as _ilu

_HERO_MODS = {}

def _hero_module(rel_path):
    """Kahraman model kütüphanesini (bpy kullanan saf Python modülü) ayrı ad alanında yükler."""
    if rel_path not in _HERO_MODS:
        full = os.path.join(ROOT, rel_path)
        spec = _ilu.spec_from_file_location('hero_' + os.path.splitext(os.path.basename(full))[0], full)
        mod = _ilu.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _HERO_MODS[rel_path] = mod
    return _HERO_MODS[rel_path]

def mk_hero(rel_path, variant, scale):
    def build(coll):
        mod = _hero_module(rel_path)
        root, J = mod.build(coll, variant)
        root.parent = MIRROR
        root.scale = (scale, scale, scale)
        return root, J
    return build

# ================================================================ Baş Komutan animasyonları (at + mızraklı binici)
CMD_LEGS = (('f', 'l'), ('f', 'r'), ('b', 'l'), ('b', 'r'))

def _cmd_leg(P, key, side, swing, lift):
    P.rot('h_' + key + side, x=swing)
    # Ön diz: toynak geriye katlanır · arka topuk: incik öne gelir
    P.rot('hk_' + key + side, x=-lift if key == 'f' else lift * 0.7)

def _cmd_gait(P, t, phases, amp, lift):
    for (key, side) in CMD_LEGS:
        a = 2 * math.pi * (t + phases[key + side])
        _cmd_leg(P, key, side, amp * math.sin(a), lift * max(0.0, math.cos(a)))

def _cmd_rider(P, lean=0.0, lance=0.0, arm=0.0, head=0.0):
    P.rot('r_spine', x=lean)
    P.rot('r_shR', x=arm)
    P.rot('r_wrR', x=lance)
    P.rot('r_head', z=head)

def cmd_idle(P, f, n):
    t = f / n
    ph = 2 * math.pi * t
    P.loc('hbody', z=0.006 * math.sin(ph), rel=True)
    P.rot('hneck', x=0.04 * math.sin(ph))
    P.rot('hhead', x=-0.05 + 0.05 * math.sin(ph + 1.0), z=0.08 * math.sin(ph))
    P.rot('htail', z=0.22 * math.sin(ph), x=0.05)
    P.rot('h_br', x=-0.06)
    P.rot('hk_br', x=0.30)          # bir arka ayağını dinlendirir
    P.rot('r_cape', x=0.03 * math.sin(ph + 0.5))
    _cmd_rider(P, lean=0.01 * math.sin(ph), lance=0.03 * math.sin(ph + 0.4), head=0.12 * math.sin(ph))

CMD_WALK_PH = {'bl': 0.0, 'fl': 0.25, 'br': 0.5, 'fr': 0.75}       # 4 vuruşlu adım
CMD_RUN_PH = {'bl': 0.0, 'br': 0.09, 'fl': 0.46, 'fr': 0.56}       # dörtnal

def cmd_walk(P, f, n):
    t = f / n
    _cmd_gait(P, t, CMD_WALK_PH, 0.30, 0.65)
    P.loc('hbody', z=0.018 * math.sin(4 * math.pi * t), rel=True)
    P.rot('hbody', x=0.015 * math.sin(4 * math.pi * t + 0.6))
    P.rot('hneck', x=0.06 * math.sin(4 * math.pi * t))
    P.rot('htail', z=0.15 * math.sin(2 * math.pi * t))
    P.rot('r_cape', x=0.05 + 0.03 * math.sin(4 * math.pi * t))
    _cmd_rider(P, lean=-0.02 + 0.02 * math.sin(4 * math.pi * t + 1.2), lance=0.05 * math.sin(4 * math.pi * t))

def cmd_run(P, f, n):
    t = f / n
    ph = 2 * math.pi * t
    _cmd_gait(P, t, CMD_RUN_PH, 0.60, 1.05)
    P.loc('hbody', z=0.06 * abs(math.sin(ph)) - 0.02, rel=True)
    P.rot('hbody', x=0.09 * math.sin(ph + 0.8))
    P.rot('hneck', x=-0.10 * math.sin(ph + 0.8) - 0.12)
    P.rot('hhead', x=0.10)
    P.rot('htail', x=0.35, z=0.10 * math.sin(ph))
    P.rot('r_cape', x=0.35 + 0.08 * math.sin(2 * ph))
    # Hücum: mızrak öne yatırılmış (couched), binici öne eğik
    _cmd_rider(P, lean=-0.14 - 0.04 * math.sin(ph + 2.0), lance=-0.95, arm=0.25)

def cmd_attack(P, f, n):
    t = f / n
    # 0-0.35 hazırlık (mızrak indirilir, at hafif şahlanır) · 0.35-0.55 saplama · 0.55-1 toparlanma
    if t < 0.35:
        u = smooth(t / 0.35)
        lance, arm, rear, lean = -1.25 * u, -0.25 * u, 0.10 * u, 0.06 * u
    elif t < 0.55:
        u = smooth((t - 0.35) / 0.20)
        lance, arm, rear, lean = -1.25 - 0.10 * u, -0.25 + 0.95 * u, 0.10 - 0.16 * u, 0.06 - 0.22 * u
    else:
        u = smooth((t - 0.55) / 0.45)
        lance, arm, rear, lean = -1.35 * (1 - u), 0.70 * (1 - u), -0.06 * (1 - u), -0.16 * (1 - u)
    P.rot('hbody', x=rear)
    P.rot('hneck', x=0.6 * rear)
    P.rot('h_fl', x=2.2 * max(0.0, rear))
    P.rot('h_fr', x=1.6 * max(0.0, rear))
    P.rot('hk_fl', x=-3.0 * max(0.0, rear))
    P.rot('hk_fr', x=-2.4 * max(0.0, rear))
    P.rot('htail', x=0.2, z=0.1 * math.sin(2 * math.pi * t))
    P.rot('r_cape', x=0.1 + 0.15 * max(0.0, -lean))
    _cmd_rider(P, lean=lean, lance=lance, arm=arm)

def cmd_hurt(P, f, n):
    u = math.sin(math.pi * (f + 1) / (n + 1))
    P.rot('hbody', x=0.08 * u)
    P.rot('hneck', x=0.25 * u)
    P.rot('hhead', x=0.2 * u, z=0.15 * u)
    P.rot('r_cape', x=0.08 * u)
    _cmd_rider(P, lean=0.20 * u, lance=0.15 * u, head=-0.25 * u)

def cmd_death(P, f, n):
    t = f / (n - 1)
    u = smooth(min(1.0, t * 1.15))
    # At yan yatar (yuvarlanma) ve yere çöker; bacaklar katlanır, binici eyerden sarkar, mızrak düşer
    P.rot('hbody', y=1.38 * u, x=-0.06 * u)
    P.loc('hbody', z=-0.80 * u, rel=True)
    P.rot('hneck', x=-0.35 * u, z=0.25 * u)
    P.rot('hhead', x=-0.4 * u)
    P.rot('htail', x=-0.3 * u)
    for key, side in CMD_LEGS:
        P.rot('h_' + key + side, x=(0.55 if key == 'f' else -0.45) * u)
        P.rot('hk_' + key + side, x=(-1.2 if key == 'f' else 1.0) * u)
    P.rot('r_cape', x=0.4 * u)
    _cmd_rider(P, lean=0.55 * u, lance=-1.45 * u, arm=0.5 * u, head=0.3 * u)

def cmd_skill(P, f, n):
    """Komutan nidası: at şahlanır, mızrak göğe kalkar (istemcide 'skill' → yoksa 'attack')."""
    u = math.sin(math.pi * f / (n - 1))
    P.rot('hbody', x=0.32 * u)
    P.loc('hbody', z=0.10 * u, rel=True)
    P.rot('hneck', x=0.35 * u)
    P.rot('hhead', x=0.25 * u)
    for side in 'lr':
        P.rot('h_f' + side, x=1.4 * u + (0.2 * u if side == 'l' else 0))
        P.rot('hk_f' + side, x=-1.8 * u)
        P.rot('h_b' + side, x=-0.30 * u)
    P.rot('htail', x=-0.2 * u)
    P.rot('r_cape', x=0.3 * u)
    _cmd_rider(P, lean=-0.18 * u, lance=0.25 * u, arm=-0.3 * u)

# anim: (fonksiyon, kare sayısı, döngü mü, fps, vuruş karesi) — knight ile aynı kadans (istemci hız eşlemesi)
COMMANDER_ANIMS = {
    'idle': (cmd_idle, 8, True, 6, None),
    'walk': (cmd_walk, 16, True, 16, None),
    'run': (cmd_run, 12, True, 22, None),
    'attack': (cmd_attack, 10, True, 12, 5),
    'hurt': (cmd_hurt, 4, False, 16, None),
    'death': (cmd_death, 14, False, 12, None),
    'skill': (cmd_skill, 10, False, 12, 6),
}

# ================================================================ Baş Komutanın kuşbakışı yetenek klipleri
# Komutan gözünün paketinde (unit_commander.kfp) yalnız ortak klipler var; bu üçü aynı iskelete burada poz verir ve paket.py aynı
# ağı, dokuyu, ışığı giydirir (başka paket okunmaz). Uzaktan okunsun diye pozlar gerçekten bir tık abartılıdır.
#   slam  : at şaha kalkar, mızrak tepede bekler, ön ayaklarla birlikte yere saplanır (quake, doom)
#   throw : gövde geriye yaylanır, mızrak elden çıkar, boş el eyerin yanından yenisini çeker (spear)
#   raise : üzengide doğrulup silahını göğe kaldırır, bağırır; at başını atıp eşinir (warcry, shieldwall, rally, banner)
# Zaman ms. 'kare': çizilen anlar · 'hit': vuruş karesi · 'bekle': [ilk, son] hazırlığın bekleme kareleri (vuruş gecikince burada durulur)
# 'sira': kareler çizildiği sırada bir kez oynamıyorsa (kare, ms) dizisi
# 'at': at.py → at_coz anahtarları. 'bin': binicinin anahtarları; yönler dünya eksenindedir (x sağ, y ileri, z yukarı), at şahlanınca da öyle kalır:
#   govde: bel ve sırtın eğimi ° (− öne) · bur: burulma ° (− sağ omuz geri) · bas: başın eğimi ° · kol: omuzdan sağ ele (m)
#   miz: mızrağın yönü · sap: 1 = ucu yerdeki noktada durur · uc: elden ne kadar ileride (m) · gor: 0 = mızrak yok
#   sol: sol elin yeri (binici çerçevesi) · salik: 1 = dizgin boyunda kalır, sol el serbest
KOM_YF, KOM_YH = (.455, .095), (-.650, .095)                 # ön ve arka toynağın dinlenme yeri (y, z)
KOM_SOL = (-.060, .300, .935)                                # dizgin tutan sol el
KOM_KALIN = 2.1                                              # klipte mızrak ve flaması bu kadar kalınlaşır (boyu aynı): gerçek kalınlığı uzaktan bir pikseldir, siluet kaybolur

def _on(dy=0.0, z=.095, taban=0, bilek=0): return (KOM_YF[0] + dy, z, taban, bilek)
def _arka(dy=0.0): return (KOM_YH[0] + dy, .095, 0, 0)

KOM_KLIP = {
    'slam': dict(sure=1180, kare=(130, 250, 340, 440, 500, 535, 570, 640, 770, 930, 1090), hit=6, bekle=(2, 3),
        saplanma=(.42, 2.42),                                # mızrağın yere girdiği yer (x, y; at çerçevesi)
        at=[(0, {}),
            (70, dict(yer=(0, -.05, -.06), egim=-3, b1=-10, b2=-5, kafa=8)),
            (160, dict(yer=(0, -.11, -.13), egim=3, arka=9, b1=4, b2=2, kafa=-6, kuy=6, FR=_on(), FL=_on())),
            (250, dict(yer=(0, -.18, .02), egim=27, b1=2, kafa=-14, kuy=38, FR=(.66, .78, -45, -60), FL=(.56, .60, -55, -75), HR=_arka(), HL=_arka())),
            (340, dict(yer=(0, -.250, .115), egim=49, arka=5, b1=6, b2=4, kafa=-22, kuy=64, kuyY=6, FR=(.92, 1.96, -16, -26), FL=(.46, 1.46, -72, -92), HR=_arka(.03), HL=_arka(-.03))),
            (440, dict(yer=(0, -.240, .130), egim=54, b1=9, kafa=-26, kuy=70, kuyY=-6, FR=(.48, 1.56, -72, -92), FL=(.90, 2.02, -14, -24))),
            (500, dict(yer=(0, -.110, .070), egim=30, arka=2, b1=2, kafa=-10, FR=(.92, 1.14, -14, -20), FL=(.86, 1.22, -12, -18), kuy=52, kuyY=0)),
            (535, dict(yer=(0, -.010, -.010), egim=11, b1=-6, kafa=4, FR=(.74, .42, -4, -6), FL=(.66, .46, -4, -6))),
            (570, dict(yer=(0, .060, -.110), egim=-7, arka=0, b1=-18, b2=-10, kafa=16, FR=_on(.16), FL=_on(.02), kuy=42)),
            (640, dict(yer=(0, .070, -.185), egim=-9, b1=-26, b2=-14, kafa=24, kuy=26, FR=_on(.16), FL=_on(.02))),
            (770, dict(yer=(0, .030, -.055), egim=-3, b1=-6, b2=-3, kafa=2, kuy=6, FR=_on(.16), FL=_on(.02))),
            (930, dict(yer=(0, .000, -.030), egim=0, b1=-3, kafa=-4, FR=(.52, .22, -30, -36), FL=_on())),
            (1180, dict(yer=(0, 0, 0), b1=-3, b2=-2, kafa=2, kuy=4, FR=_on(), FL=_on(), HR=_arka(), HL=_arka()))],
        bin=[(0, dict(govde=-4, bur=0, bas=0, kol=(.215, .14, -.33), miz=(.03, .12, 1), sap=0, uc=0, gor=1, sol=KOM_SOL, salik=0, kalca=(0, 0, 0), cape=(2, 0, 0), pel2=(0, 0, 0))),
            (70, dict(govde=-10, kol=(.22, .20, -.36), miz=(.03, .30, .95))),
            (160, dict(govde=-6, bur=-8, kol=(.22, .10, .02), miz=(.05, .34, .94), bas=4)),
            (250, dict(govde=4, bur=-14, kol=(.20, -.02, .40), miz=(.06, .42, .91), kalca=(0, .02, .03), cape=(14, 0, 0))),
            (340, dict(govde=10, bur=-20, bas=6, kol=(.14, -.14, .50), miz=(.06, .30, .95), kalca=(0, .04, .06), cape=(26, 0, 0), pel2=(14, 0, 0))),
            (440, dict(govde=14, bur=-22, bas=4, kol=(.14, -.20, .49), miz=(.06, .16, .98), cape=(30, 0, 0), pel2=(18, 0, 0))),
            (500, dict(govde=-10, bur=-4, bas=0, kol=(.14, .22, .44), miz=(.06, .86, .50), cape=(10, 0, 0), sap=0)),
            (535, dict(govde=-28, bur=8, kol=(.12, .44, .16), miz=(.05, .97, -.22), sap=0)),
            (570, dict(govde=-44, bur=16, bas=-12, kol=(.10, .43, -.25), miz=(.04, .75, -.66), sap=1, kalca=(0, .05, .05), cape=(40, 0, 0), pel2=(26, 0, 0))),
            (640, dict(govde=-52, bur=18, bas=-14, kol=(.10, .40, -.32), kalca=(0, .05, -.01), cape=(52, 0, 0), pel2=(38, 0, 0), sap=1)),
            (770, dict(govde=-34, bur=12, bas=-4, kol=(.12, .42, -.24), miz=(.04, .75, -.66), sap=1, kalca=(0, .02, .01), cape=(14, 0, 0), pel2=(4, 0, 0))),
            (930, dict(govde=-14, bur=2, bas=2, kol=(.20, .30, -.22), miz=(.05, .80, .60), sap=0, cape=(4, 0, 0))),
            (1180, dict(govde=-4, bur=0, bas=0, kol=(.215, .14, -.33), miz=(.03, .12, 1), kalca=(0, 0, 0), cape=(2, 0, 0), pel2=(0, 0, 0)))]),
    'throw': dict(sure=960, kare=(50, 130, 220, 262, 300, 370, 480, 690, 830), hit=4, bekle=(2, 2),
        at=[(0, {}),
            (50, dict(yer=(0, -.03, -.03), egim=1, b1=2, kafa=-2)),
            (130, dict(yer=(0, -.09, -.06), egim=7, arka=5, b1=8, b2=4, kafa=-10, FR=_on(), FL=_on())),
            (220, dict(yer=(0, -.15, -.01), egim=17, arka=6, b1=12, b2=7, kafa=-18, yanb=8, kuy=26, FR=(.62, .58, -58, -76), FL=(.50, .34, -46, -58), HR=_arka(), HL=_arka())),
            (262, dict(yer=(0, -.03, -.02), egim=8, FR=(.76, .40, -20, -26), FL=(.60, .26, -20, -24), b1=2, kafa=-6)),
            (300, dict(yer=(0, .10, -.08), egim=-4, arka=0, b1=-12, b2=-7, kafa=10, yanb=10, kuy=34, FR=_on(.20), FL=_on(.04))),
            (370, dict(yer=(0, .13, -.12), egim=-6, b1=-18, b2=-9, kafa=16, FR=_on(.20), FL=_on(.04))),
            (460, dict(yer=(0, .10, -.08), egim=-4, b1=-10, kafa=8, kuy=16, FR=_on(.20), FL=_on(.04))),
            (590, dict(yer=(0, .04, -.03), egim=-1, b1=-4, b2=-2, kafa=2, yanb=0)),
            (960, dict(yer=(0, 0, 0), egim=0, b1=-3, b2=-2, kafa=2, kuy=4, FR=_on(), FL=_on(), HR=_arka(), HL=_arka()))],
        bin=[(0, dict(govde=-4, bur=0, bas=0, kol=(.215, .14, -.33), miz=(.03, .12, 1), sap=0, uc=0, gor=1, sol=KOM_SOL, salik=0, kalca=(0, 0, 0), cape=(2, 0, 0), pel2=(0, 0, 0))),
            (50, dict(govde=0, bur=-10, kol=(.26, .02, -.10), miz=(.04, .50, .86))),
            (130, dict(govde=8, bur=-26, bas=2, kol=(.30, -.26, .10), miz=(.02, .95, .30), sol=(-.14, .52, 1.26), salik=1)),
            (220, dict(govde=20, bur=-46, bas=4, kol=(.26, -.44, .16), miz=(-.02, .98, .20), sol=(-.10, .60, 1.46), kalca=(0, -.02, .04), cape=(-4, 0, 0), pel2=(-6, 0, 0))),
            (262, dict(govde=-8, bur=-4, kol=(.22, .10, .46), miz=(-.02, .99, .10), uc=0, sol=(-.28, .36, 1.20))),
            (300, dict(govde=-34, bur=30, bas=-6, kol=(.04, .52, .10), miz=(-.03, .99, -.08), uc=.95, gor=1, sol=(-.46, .00, 1.00), kalca=(0, .06, .07), cape=(34, 0, -8), pel2=(16, 0, 0))),
            (302, dict(gor=0)),
            (370, dict(govde=-48, bur=44, bas=-8, kol=(-.12, .44, -.26), cape=(46, 0, -12), pel2=(30, 0, 0))),
            (460, dict(govde=-38, bur=34, bas=0, kol=(-.04, .36, -.36), cape=(24, 0, -6), pel2=(6, 0, 0), sol=(-.36, .12, 1.00))),
            (590, dict(govde=-10, bur=-12, bas=2, kol=(.26, -.22, -.40), sol=KOM_SOL, salik=0, cape=(6, 0, 0))),
            (598, dict(gor=0)), (600, dict(gor=1, uc=0, miz=(.16, -.86, .48))),
            (700, dict(govde=-4, bur=-14, kol=(.30, -.16, -.22), miz=(.14, -.52, .84))),
            (830, dict(govde=-4, bur=-4, kol=(.24, .06, -.24), miz=(.06, -.08, 1), cape=(3, 0, 0))),
            (960, dict(bur=0, bas=0, kol=(.215, .14, -.33), miz=(.03, .12, 1), kalca=(0, 0, 0), cape=(2, 0, 0), pel2=(0, 0, 0)))]),
    'raise': dict(sure=1100, kare=(60, 130, 190, 270, 380, 490, 860, 990), hit=2, bekle=(1, 1),
        sira=((0, 70), (1, 60), (2, 90), (3, 130), (4, 110), (5, 120), (4, 110), (3, 170), (6, 130), (7, 110)),      # (kare, ms): selamlama iki kez, aynı karelerle
        at=[(0, {}),
            (60, dict(yer=(0, -.02, -.05), egim=-2, b1=-14, b2=-7, kafa=10)),
            (130, dict(yer=(0, -.06, -.03), egim=4, arka=4, b1=10, b2=6, kafa=0, FR=_on(), FL=_on())),
            (190, dict(yer=(0, -.13, .02), egim=19, arka=5, b1=21, b2=12, kafa=4, kuy=34, FR=(.76, .98, -58, -78), FL=_on(.02), HR=_arka(), HL=_arka())),
            (270, dict(yer=(0, -.13, .02), egim=20, b1=24, b2=14, kafa=8, yanb=7, FR=(.86, 1.12, -44, -62), FL=_on(.02))),
            (380, dict(yer=(0, -.02, -.03), egim=3, b1=14, b2=8, kafa=-4, yanb=9, kuyY=14, FR=_on(.22), FL=_on(.02))),
            (490, dict(yer=(0, -.10, .01), egim=15, b1=20, b2=12, kafa=6, yanb=-4, FR=(.74, .82, -60, -80), FL=_on(.02), kuyY=-8)),
            (860, dict(yer=(0, 0, -.02), egim=1, b1=3, b2=2, kafa=0, FR=_on(.06), FL=_on(), kuyY=0, kuy=10)),
            (1100, dict(yer=(0, 0, 0), egim=0, arka=0, b1=-3, b2=-2, kafa=2, kuy=4, FR=_on(), HR=_arka(), HL=_arka()))],
        bin=[(0, dict(govde=-4, bur=0, bas=0, kol=(.215, .14, -.33), miz=(.03, .12, 1), sap=0, uc=0, gor=1, sol=KOM_SOL, salik=0, kalca=(0, 0, 0), cape=(2, 0, 0), pel2=(0, 0, 0))),
            (60, dict(govde=-18, bas=-8, kol=(.20, .24, -.30), miz=(.06, .40, .92), kalca=(0, 0, -.02))),
            (130, dict(govde=2, bur=-8, bas=6, kol=(.26, .12, .22), miz=(.14, .26, .95), sol=(-.36, .32, 1.16), salik=1, kalca=(0, .02, .05))),
            (190, dict(govde=16, bur=-16, bas=20, kol=(.17, -.02, .52), miz=(.30, .02, .95), sol=(-.62, .08, 1.40), kalca=(0, .04, .11), cape=(16, 0, 0), pel2=(8, 0, 0))),
            (270, dict(govde=19, bur=-18, bas=26, kol=(.18, -.05, .52), miz=(.36, -.06, .93), sol=(-.66, .04, 1.46), kalca=(0, .04, .12), cape=(22, 0, 0), pel2=(12, 0, 0))),
            (380, dict(govde=8, bur=-10, bas=16, kol=(.24, .02, .34), miz=(.22, .08, .97), sol=(-.60, .10, 1.30), kalca=(0, .03, .07), cape=(8, 0, 0))),
            (490, dict(govde=17, bur=-17, bas=24, kol=(.17, -.03, .52), miz=(.34, -.02, .94), sol=(-.65, .05, 1.44), kalca=(0, .04, .11), cape=(18, 0, 0))),
            (860, dict(govde=0, bur=-4, bas=4, kol=(.25, .14, .02), miz=(.10, .14, .98), sol=(-.24, .28, 1.05), salik=0, kalca=(0, 0, .02), cape=(4, 0, 0), pel2=(0, 0, 0))),
            (1100, dict(govde=-4, bur=0, bas=0, kol=(.215, .14, -.33), miz=(.03, .12, 1), sol=KOM_SOL, kalca=(0, 0, 0), cape=(2, 0, 0)))]),
}

_KOM = {}

def _kom_moduller():
    """Binekli iskeletin çözücüleri (art/gorsel): komutan gözünün paketini üreten kodun aynısı"""
    if not _KOM:
        yol = os.path.join(ROOT, 'art', 'gorsel')
        if yol not in sys.path:
            sys.path.insert(0, yol)
        import asker, at, binek, hareket, klip_at
        _KOM.update(K=asker, AT=at, BN=binek, H=hareket, KA=klip_at)
        for ad, c in KOM_KLIP.items():
            _KOM[ad] = (klip_at.Iz(c['at']), hareket.Klip(c['bin'], sira={}))
    return _KOM

def kom_matris(ad, ms):
    """Klibin ms anındaki deri matrisleri (kemik × 3 × 4), unit_commander.kfp'nin biçiminde (three ekseni, oyun ölçüsü)"""
    M = _kom_moduller()
    K, AT, BN, c = M['K'], M['AT'], M['BN'], KOM_KLIP[ad]
    a, b = M[ad][0](ms), M[ad][1](ms)
    egim = a['egim']
    ters = K.don(-egim, 0, 0)                                # dünya yönü → binici çerçevesi
    g = b['govde'] - egim
    bas = b['bas'] - b['govde']
    p = dict(kalca=b['kalca'], pelvis=(.50 * g, 0, .30 * b['bur']), spine=(.27 * g, 0, .32 * b['bur']), spine2=(.23 * g, 0, .38 * b['bur']),
             neck=(.45 * bas, 0, -.45 * b['bur']), head=(.55 * bas, 0, -.50 * b['bur']), cape=b['cape'], pel2=b['pel2'],
             dirsekR=(.8, -.5, -.4), elL=b['sol'], kalkan=(-.92, .55, .05, .05, -.05, 1))
    # sağ el: omuzdan dünya ekseninde ölçülür (omuz gövdeyle gider)
    omuz = K.coz({**BN.OTURUS, **{k: v for k, v in p.items() if k != 'pel2'}, 'elR': (.40, .13, 1.40)})['shR'][:3, 3]
    p['elR'] = omuz + ters @ np.asarray(b['kol'], float)
    p['dirsekR'] = ters @ np.array((.8, -.5, -.4))
    W = AT.at_coz(a)
    kok = BN.at_ici(W) @ K._m4(None, BN.OTUR)
    el = (kok @ np.r_[p['elR'], 1])[:3]
    yon = K.birim(np.asarray(b['miz'], float))
    if b['sap'] > 0:                                         # ucu yerde: el nereye giderse gitsin aynı noktaya bakar
        yon = K.birim(yon * (1 - b['sap']) + K.birim(np.array([*c['saplanma'], -.10]) - el) * b['sap'])
    if b['gor'] > .5 or ms < c['kare'][c['hit']]:
        p['silahR'] = kok[:3, :3].T @ yon
    if b['salik'] > 0:                                       # dizgin boynun üstünde kalır
        sol = (kok @ np.r_[p['elL'], 1])[:3]
        yer = (W['b1'] @ np.r_[-.05, .02, .20, 1])[:3]
        p['dizgin'] = sol * (1 - b['salik']) + yer * b['salik']
    S = BN.matrisler(a, p)
    if b['gor'] <= .5:
        S['esyaR'] = K._m4(np.eye(3) * 1e-4, el)
    else:                                                    # bilek sınırının bıraktığı fark: mızrak istenen yöne avucun içinde döner
        eks, aci = K._aci(K._cer(yon, (1, 0, 0)) @ K._cer(S['esyaR'][:3, :3] @ K.EL_G, (1, 0, 0)).T)
        kal = float(np.interp(ms, (0, c['kare'][1], c['sure'] - 170, c['sure']), (1, KOM_KALIN, KOM_KALIN, 1)))
        S['esyaR'] = K._m4(None, el + yon * b['uc']) @ K._m4(np.eye(3) * kal + (1 - kal) * np.outer(yon, yon)) @ K._m4(K._eksen(eks, aci)) @ K._m4(None, -el) @ S['esyaR']
    F = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.0]])
    q = F @ np.stack([S[k] for k in BN.KEMIK]) @ np.linalg.inv(F)
    q[:, :3, 3] *= 1.14 / 1.75          # komutan 1,14 kat iridir: klip_yenile.py OLCEK ile aynı
    return q[:, :3, :]

def kom_anims():
    """paket.py'nin klip satırları: (ad, kare, döngü, fps, vuruş, ilk u, son u)"""
    return {ad: (ad, len(c['kare']), False, round(1000 * len(c['kare']) / c['sure']), c['hit'], 0.0, 1.0) for ad, c in KOM_KLIP.items()}

def kom_sure(ad):
    """İstemcinin zamanlaması (scene/units.js): 'seq' oynatma sırası [kare, ms, …]; 'hold' bekleme kareleri"""
    c = KOM_KLIP[ad]
    son = (*c['kare'][1:], c['sure'])
    sira = c.get('sira') or [(i, b - a) for i, (a, b) in enumerate(zip(c['kare'], son))]
    return {'seq': [int(v) for q in sira for v in q], 'hold': list(c['bekle'])}

# ================================================================ kahraman tablosu
# ad: (model modülü, {takım: varyant}, kök ölçeği, render k, çıktı k, animasyonlar, hız)
#   Ekrandaki boy = model boyu × render k (istemci 1/çıktı k ile çizer, atlas da çıktı k/render k oranında küçültülür);
#   çıktı k yalnız atlas doku yoğunluğudur (ekran pikseli başına doku pikseli).
#   Komutan: kök ölçeği 0.72 → atı Atlı'nınkinin ~1.4 katı (haritada belirgin); çıktı k 1.3 (zoomda detay, atlas ≤ 4096).
HEROES = {
    'commander': ('art/commander/commander_model.py', {'blue': 'A_blue', 'red': 'A_red'}, 0.72, 2.0, 1.3,
                  COMMANDER_ANIMS, {'walk': round(KNIGHT_SPEED['walk'] * 1.7, 3), 'run': round(KNIGHT_SPEED['run'] * 1.7, 3)}),
}

def hero_units():
    U = {}
    ss = 2.0 if QUALITY == 'ultra' else 1.0
    for name, (path_, variants, scale, k, ko, anims, _spd) in HEROES.items():
        for team, var in variants.items():
            U[f'{name}_{team}'] = (mk_hero(path_, var, scale), anims, k * ss if ss > 1 else k, ko)
    return U

_base_unit_table = unit_table
_base_anim_speeds = anim_speeds

def unit_table():
    U = _base_unit_table()
    U.update(hero_units())
    return U

def anim_speeds(name):
    for hname, spec in HEROES.items():
        if name.startswith(hname + '_'):
            return dict(spec[6])
    return _base_anim_speeds(name)
