"""Kuşbakışı bina resimleri: komutan gözündekiyle aynı model (kale.py), haritanın kendi güneşi ve gölge yönüyle.
Koşturma: blender -b --factory-startup -P art/gorsel/kus.py -- adlar=tower_1,def_archer cikti=<klasör> [--quality=high]"""
import os, sys, json, time, math
_B = os.path.dirname(os.path.abspath(__file__)); _A = os.path.dirname(_B); sys.path[:0] = [_B, os.path.join(_A, 'world')]
AR = dict(x.split('=', 1) for x in sys.argv[sys.argv.index('--') + 1:] if '=' in x and not x.startswith('--'))
_src = open(os.path.join(_A, 'build_assets.py'), encoding='utf-8').read().rstrip(); __file__ = os.path.join(_A, 'build_assets.py')
exec(compile(_src[:-len('main()')], __file__, 'exec'))
import kale, orgu as Q, cevre as CV, kaya_kitapligi as kurt_ini, kamp, doga
from kfp import Kfp

# model adı → oyundaki resim adı. Ön yüz ekranda sola-aşağı bakar (oyunun +gy yüzü): modelde −Y, burada 90° döner
AD = {**{f'tower_{i}': f'tower_blue_{i}' for i in range(1, 6)}, 'def_archer': 'b_archer_blue', 'def_fire': 'b_fire_blue', 'def_double': 'b_double_blue', 'def_catapult': 'b_catapult_blue', 'wall_stone_post': 'b_stone_post', 'wall_wood_post': 'b_wood_post', 'wall_stone_burc': 'b_stone_burc', 'wall_stone_ara': 'b_stone_ara',
      **{f'wall_{m}_{k}': f'b_{m}_{y}' for m in ('stone', 'wood') for k, y in (('px', 'py'), ('nx', 'ny'), ('py', 'px'), ('ny', 'nx'))}}
YON = 90.0
AD.update({a: a.replace('_' + a[-1], f'_blue_{a[-1]}') for a in kamp.ADLAR})
AD.update(k_in='kurt_in', k_in_yikik='kurt_in_yikik', k_kapan='kurt_kapan', k_kapan_kapali='kurt_kapan_kapali')
KURT_YON = 135.0          # mağaranın ağzı ekranda doğrudan aşağı bakar


def isiklar(Y, col, don):
    """Meşale, mangal ve pencerenin duvara düşen sıcak ışığı: haritada bina uzaktan da yaşıyor görünür"""
    r = math.radians(don); c, s = math.cos(r), math.sin(r)
    for no, (p, guc, cap) in enumerate([(np.array(a[:3]) + [0, 0, .06], 9.0 if len(a) < 4 else 26.0, .05) for a in getattr(Y, 'ates', [])] + [(np.array(a[0]), 1.3 * (a[1] / .06), .03) for a in Y.isik]):
        L = bpy.data.lights.new('alev', 'POINT'); L.energy, L.color, L.shadow_soft_size = guc, (1.0, .50, .17), cap; o = bpy.data.objects.new('alev', L); o.location = (p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]); col.objects.link(o)


# kule → [(x, y, z, ön yöne göre açı, klip, an)]: platformda nöbet tutan okçular (komutan gözündeki askerin kendisi)
NOBET = {'def_archer': [(-.05, -.27, 1.59, -20, 'attack', .55)], 'def_double': [(.02, -.12, 2.27, -25, 'attack', .55), (.0, -.565, 1.18, 8, 'idle', .3)]}
_okcu = {}


def nobetciler(ad, col, don):
    for i, (x, y, z, a, kl, t) in enumerate(NOBET.get(ad, [])):
        K_ = _okcu.get('a') or _okcu.setdefault('a', Kfp('archer')); o = K_.nesne(col, f'nobet{i}'); K_.poz(o, kl, t); r = math.radians(don); o.location = (x * math.cos(r) - y * math.sin(r), x * math.sin(r) + y * math.cos(r), z); o.rotation_euler.z = r + math.radians(180 + a)


def kar_mal():
    m = bpy.data.materials.get('KI_karortu')
    if not m: m = bpy.data.materials.new('KI_karortu'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.86, .89, .94, 1); b.inputs['Roughness'].default_value = .8; b.inputs['Subsurface Weight'].default_value = .0
    return m


def ciz_kus(ad, klasor, yer=False, **q):
    """Bir binayı oyundaki ölçüde çizer; bağlantı noktalarını (ateş, baca, tepe) ekran kaydırması olarak döndürür"""
    col = new_coll('kus_' + ad); don = 0.0 if ad.startswith('wall') and ad[-2:] in kale.YON else YON
    parca = ad in CV.PARCA; don = (KURT_YON if ad in ('k_totem', 'k_les', 'k_kemik') else 0.0) if parca else KURT_YON if ad in kurt_ini.BUYUK else don; Y = kamp.kur(ad, col, 'mavi', don=don) if ad.startswith('kamp') else CV.kur(ad, col, don=don) if parca else (kurt_ini if ad in kurt_ini.BUYUK else kale).kur(ad, col, 'mavi', don=don, zemin=yer, govde=not yer, **q); yol = os.path.join(klasor, AD.get(ad, ad) + ('_yer' if yer else '') + '.png')
    if not yer: isiklar(Y, col, don); nobetciler(ad, col, don)
    nokta = AR.get('nokta') == '1'          # resim çizilmez, yalnız bağlantı noktaları yenilenir
    info = render_view(yol, [col], (0.0, 0.0, 0.0), k=2.0, pad=14, emit_normal=True, render=not nokta)
    if AR.get('kar', '1') == '1' and not nokta:          # aynı sahne bembeyaz: kar katmanının ışığı ve gölgesi buradan, örtüsü normal haritasından (kus_paket.py)
        vl = bpy.context.view_layer; vl.material_override = kar_mal(); render_view(yol[:-4] + '_beyaz.png', [col], (0.0, 0.0, 0.0), k=2.0, pad=14, emit_normal=True); vl.material_override = None
    r = math.radians(don); c, s = math.cos(r), math.sin(r); ek = lambda p: (lambda x, y, z: [round(float((y - x) * 48.0), 2), round(float((x + y) * 48.0 * math.sin(ELEV) - z * PPU1 * math.cos(ELEV)), 2)])(p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2])
    nk = {'ates': [ek(a[:3]) + ([round(float(a[3]), 2)] if len(a) > 3 else []) for a in getattr(Y, 'ates', [])], 'baca': ek(Y.baca) if getattr(Y, 'baca', None) else None, 'tepe': ek((0, 0, getattr(Y, 'tepe', 1.2))), 'govde': ek((0, 0, getattr(Y, 'govde', 1.0)))}
    drop_coll(col); info['ad'] = os.path.basename(yol)[:-4]; return info, nk


def _bir(yol, col, k, kutu=None, golge=True):
    """Resim + aynı sahnenin bembeyazı (kar katmanı için)"""
    info = render_view(yol, [col], (0.0, 0.0, 0.0), k=k, pad=10, emit_normal=True, bbox=kutu, shadow=golge); vl = bpy.context.view_layer; vl.material_override = kar_mal(); render_view(yol[:-4] + '_beyaz.png', [col], (0.0, 0.0, 0.0), k=k, pad=10, emit_normal=True, bbox=kutu, shadow=golge); vl.material_override = None
    info['ad'] = os.path.basename(yol)[:-4]; return info


def ciz_sus(klasor, turler):
    """Bölge süsleri (art/gorsel/doga.py OZEL): ayrı duran her parça ayrı resim, derinliği yanında → kus_paket.py 'sus' atlası"""
    out = {}
    for tur in turler:
        for i in range(doga.OZEL[tur][0]):
            Y = doga.ozel_yap(tur, i); Y.don = YON; P, D = doga.parcala(Y)
            for n, (Z, d) in enumerate(zip(P, D)):
                if Z is None: continue
                ad = f'{tur}_{i}_{n}'; col = new_coll('sus_' + ad); Z.bitir(col); alev = [(m, V) for m in ('kor', 'runisik') for V in Z.B.get(m, {'V': []})['V']]
                if tur == 'goblin' and any(m == 'kor' for m, _ in alev): doga._alev(col, (0, 0, .45), 60.0)
                if tur == 'rune' and alev: q = np.concatenate([V for _, V in alev]).mean(0); q = np.array([-q[1], q[0], q[2]]); doga._alev(col, tuple(q * [1.12, 1.12, 1] - [.25, 0, 0] + [0, 0, .1]), 7.0, (.25, .60, 1.0))
                t = time.time(); info = _bir(os.path.join(klasor, f'sus_{ad}.png'), col, 2.0); info['d'] = None if d is None else round(d, 2); drop_coll(col); out['sus_' + ad] = info; print('ÇİZİLDİ', ad, '%.1f sn' % (time.time() - t), info, flush=True)
    return out


def ciz_olu(klasor):
    """Savaş alanının ölüleri ve asılı adam (komutan gözündeki parçalar), sekiz yönde: sus atlasına girer. Yönler set_<harita>.json'dakiyle aynı derece"""
    import alan_harita as AH; out = {}; mal = AH.malzeme_()
    for ad in ('olu_yuzustu', 'olu_sirtustu', 'olu_yan', 'asili'):
        for i in range(8):
            col = new_coll(f'olu_{ad}_{i}')
            if ad == 'asili': AH.asili(col, i * 45.0, mal); h = AH.paket()[0]['hang']; a = math.radians(i * 45.0); d = (-h[0] * math.sin(a) + h[2] * math.cos(a)) * math.sqrt(2)
            else: AH.nesne(col, ad, AH.durus(ad, 0, 0, 0, i * 45.0), mal); d = None
            q = _bir(os.path.join(klasor, f'sus_{ad}_{i}_0.png'), col, 2.0); q['d'] = None if d is None else round(d, 2); drop_coll(col); out[f'sus_{ad}_{i}_0'] = q; print('ÇİZİLDİ', ad, i, q, flush=True)
    return out


KARE = 12
def ciz_degirmen(klasor, k=1.6):
    """Dönen değirmen: çeyrek dönüş 12 kare (dört kanat eş, döngü kesintisiz); her karede kanadın duvara ve yere düşen gölgesi de var"""
    out = {}; kutu = None; gov = new_coll('deg_g'); Y = doga.ozel_yap('degirmen', 0); Y.don = YON; Y.bitir(gov); isiklar(Y, gov, YON); K_ = []
    for n in range(KARE): c = new_coll(f'deg_k{n}'); Z = doga.Yapi(f'kanat{n}', 3); doga.degirmen_kanat(Z, n / KARE); Z.don = YON; Z.bitir(c); K_.append(c)
    show_only([gov, *K_], True); bpy.context.view_layer.update(); os_ = [o for c in [gov, *K_] for o in c.all_objects if o.type == 'MESH']; a, b = proj_bbox(os_, (0, 0, 0), True), proj_bbox(os_, (0, 0, 0), False); g = shadow_spill(b); kutu = [min(a[0], b[0] - g), max(a[1], b[1] + g), min(a[2], b[2]), max(a[3], b[3] + g)]
    for n, c in enumerate(K_):
        for o in c.objects: gov.objects.link(o)
        out[f'degirmen_{n}'] = _bir(os.path.join(klasor, f'degirmen_{n}.png'), gov, k, kutu); print('ÇİZİLDİ degirmen', n, out[f'degirmen_{n}'], flush=True)
        for o in list(c.objects): gov.objects.unlink(o)
    return out


if AR.get('sus'):
    setup_scene(); render_profile('world'); Q.pencere_isigi(24.0); K = AR['cikti']; os.makedirs(K, exist_ok=True); T_ = AR['sus'].split(','); p = os.path.join(K, 'sus.json'); E_ = json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}
    E_.update(ciz_sus(K, [t for t in T_ if t in doga.OZEL and t != 'degirmen'])); E_.update(ciz_olu(K) if 'olu' in T_ else {}); E_.update(ciz_degirmen(K) if 'degirmen' in T_ else {}); json.dump(E_, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
elif __name__ == '__main__' or AR.get('adlar'):
    setup_scene(); render_profile('world'); Q.pencere_isigi(24.0); K = AR['cikti']; os.makedirs(K, exist_ok=True); D_ = {}
    for ad in [a + e for a in AR['adlar'].split(',') for e in (('',) if a.startswith(('wall', 'kamp')) or a in CV.PARCA else ('', '#yer'))]: t = time.time(); D_[ad] = ciz_kus(ad.split('#')[0], K, ad.endswith('#yer')); print('ÇİZİLDİ', ad, '%.1f sn' % (time.time() - t), D_[ad], flush=True)
    p = os.path.join(K, 'kus.json'); E_ = json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}; E_.update(D_); json.dump(E_, open(p, 'w', encoding='utf-8'), ensure_ascii=False)
