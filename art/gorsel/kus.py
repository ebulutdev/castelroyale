"""Kuşbakışı bina resimleri: komutan gözündekiyle aynı model (kale.py), haritanın kendi güneşi ve gölge yönüyle.
Koşturma: blender -b --factory-startup -P art/gorsel/kus.py -- adlar=tower_1,def_archer cikti=<klasör> [--quality=high]"""
import os, sys, json, time, math
_B = os.path.dirname(os.path.abspath(__file__)); _A = os.path.dirname(_B); sys.path[:0] = [_B, os.path.join(_A, 'world')]
AR = dict(x.split('=', 1) for x in sys.argv[sys.argv.index('--') + 1:] if '=' in x and not x.startswith('--'))
_src = open(os.path.join(_A, 'build_assets.py'), encoding='utf-8').read().rstrip(); __file__ = os.path.join(_A, 'build_assets.py')
exec(compile(_src[:-len('main()')], __file__, 'exec'))
import kale, orgu as Q, cevre as CV, kurt, kamp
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
    parca = ad in CV.PARCA; don = (KURT_YON if ad in ('k_totem', 'k_les', 'k_kemik') else 0.0) if parca else KURT_YON if ad in kurt.BUYUK else don; Y = kamp.kur(ad, col, 'mavi', don=don) if ad.startswith('kamp') else CV.kur(ad, col, don=don) if parca else (kurt if ad in kurt.BUYUK else kale).kur(ad, col, 'mavi', don=don, zemin=yer, govde=not yer, **q); yol = os.path.join(klasor, AD.get(ad, ad) + ('_yer' if yer else '') + '.png')
    if not yer: isiklar(Y, col, don); nobetciler(ad, col, don)
    nokta = AR.get('nokta') == '1'          # resim çizilmez, yalnız bağlantı noktaları yenilenir
    info = render_view(yol, [col], (0.0, 0.0, 0.0), k=2.0, pad=14, emit_normal=True, render=not nokta)
    if AR.get('kar', '1') == '1' and not nokta:          # aynı sahne bembeyaz: kar katmanının ışığı ve gölgesi buradan, örtüsü normal haritasından (kus_paket.py)
        vl = bpy.context.view_layer; vl.material_override = kar_mal(); render_view(yol[:-4] + '_beyaz.png', [col], (0.0, 0.0, 0.0), k=2.0, pad=14, emit_normal=True); vl.material_override = None
    r = math.radians(don); c, s = math.cos(r), math.sin(r); ek = lambda p: (lambda x, y, z: [round(float((y - x) * 48.0), 2), round(float((x + y) * 48.0 * math.sin(ELEV) - z * PPU1 * math.cos(ELEV)), 2)])(p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2])
    nk = {'ates': [ek(a[:3]) + ([round(float(a[3]), 2)] if len(a) > 3 else []) for a in getattr(Y, 'ates', [])], 'baca': ek(Y.baca) if getattr(Y, 'baca', None) else None, 'tepe': ek((0, 0, getattr(Y, 'tepe', 1.2))), 'govde': ek((0, 0, getattr(Y, 'govde', 1.0)))}
    drop_coll(col); info['ad'] = os.path.basename(yol)[:-4]; return info, nk


if __name__ == '__main__' or AR.get('adlar'):
    setup_scene(); render_profile('world'); Q.pencere_isigi(24.0); K = AR['cikti']; os.makedirs(K, exist_ok=True); D_ = {}
    for ad in [a + e for a in AR['adlar'].split(',') for e in (('',) if a.startswith(('wall', 'kamp')) or a in CV.PARCA else ('', '#yer'))]: t = time.time(); D_[ad] = ciz_kus(ad.split('#')[0], K, ad.endswith('#yer')); print('ÇİZİLDİ', ad, '%.1f sn' % (time.time() - t), D_[ad], flush=True)
    p = os.path.join(K, 'kus.json'); E_ = json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}; E_.update(D_); json.dump(E_, open(p, 'w', encoding='utf-8'), ensure_ascii=False)
