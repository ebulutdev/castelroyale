# Açılış filmi v5 — oyuncular: oyunun ayrıntılı asker ve at modellerini bir kez kurar, tek ağ + düz iskelet hâlinde kitaplığa yazar.
#   blender -b -P art/intro/v5/kisiler.py -- [ad …]      → %LOCALAPPDATA%/Temp/intro_v5/kisi/<ad>.blend      ad verilmezse hepsi
# İskelet düzdür: her kemik kendi eklem yerinde durur, matrix_basis = T(−j) · S · T(j). S matrisleri binek.matrisler() / asker.coz() ile gelir (film5.py).
import bpy, os, sys, time
import numpy as np
BURA = os.path.dirname(os.path.abspath(__file__)); KOK = os.path.abspath(os.path.join(BURA, '..', '..', '..'))
sys.path.insert(0, os.path.join(KOK, 'art', 'gorsel'))
CIK = os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'intro_v5', 'kisi')          # büyük geçici dosyalar OneDrive dışında
# ad: (tür, takım, vox, başlık 1 A · 2 B · 4 C, gövde 1 üstlük · 2 öteki, silah 1 kılıç · 2 balta · 4 topuz, kalkan 1 düz · 2 yuvarlak · 4 damla)
OYUNCU = {
    'kahraman': ('commander', 'mavi', .0024), 'atli_mavi': ('knight', 'mavi', .0036), 'atli_kirmizi': ('knight', 'kirmizi', .0036),
    'mavi_a': ('soldier', 'mavi', .0034, 1, 1, 1, 4), 'mavi_b': ('soldier', 'mavi', .0034, 4, 2, 2, 2), 'mavi_c': ('paladin', 'mavi', .0030, 1, 1, 1, 1), 'mavi_d': ('paladin', 'mavi', .0034, 2, 1, 4, 4),
    'kir_a': ('soldier', 'kirmizi', .0034, 1, 1, 1, 4), 'kir_b': ('soldier', 'kirmizi', .0034, 2, 2, 2, 2), 'kir_c': ('paladin', 'kirmizi', .0030, 2, 1, 1, 1), 'kir_d': ('paladin', 'kirmizi', .0034, 1, 2, 4, 2)}


def gorunur(tur, k, bas, gov, sil, kal):
    """Parça bu donanımda takılı mı"""
    if k.startswith(('mb_', 'mc_')): return bool(bas & (2 if k[1] == 'b' else 4))
    if k.startswith(('kubbe', 'astar', 'alinlik', 'kusak', 'burunluk', 'enselik', 'cene_kayis', 'siper', 'mil', 'altkusak', 'tug', 'tac')) or (k.startswith('per') and k[3:].isdigit()): return bool(bas & 1)
    if k == 'baslik': return tur == 'soldier' or bas != 1
    if k == 'ustluk': return bool(gov & 1)
    if k.startswith('by_') or k == 'gogus' : return bool(gov & 2) or (k == 'gogus' and tur == 'commander')
    if k in ('namlu', 'balcak', 'kabza', 'topuz'): return bool(sil & 1)
    if k.startswith('balta'): return bool(sil & 2)
    if k.startswith('gurz'): return bool(sil & 4)
    if k.startswith('ky_'): return bool(kal & 2)
    if k.startswith('kd_'): return bool(kal & 4)
    if k in ('kalkan', 'cember') or (k.startswith('kp') and k[2:].isdigit()): return bool(kal & 1)
    if k.startswith('bas_') and tur == 'paladin': return False          # kapalı miğfer: yüz hiç görünmez
    return True


def kur(ad):
    import asker as K, binek as BN, piyade as PY
    tur, renk, vox, *cesit = OYUNCU[ad]; t0 = time.time(); kol = bpy.data.collections.new(ad); bpy.context.scene.collection.children.link(kol)
    if ad == 'kahraman': sys.path.insert(0, BURA); import bacak; bacak.takla(BN)          # yakın çekim: ayrıntılı bacak, toynak ve tüy
    if tur in ('knight', 'commander'): T = BN.kur(tur, kol, renk, vox=vox); ob = [o for o in kol.objects if o.type == 'MESH' and o not in (T.b.N.get('flama'),)]
    else:
        snf, ay = PY.TUR[tur]; a = snf(tur, kol, takim=renk, vox=vox, bas_vox=.0015, sac=False, **ay); a.uyluk_incelt(); ob = [o for k, o in a.N.items() if o.type == 'MESH' and gorunur(tur, k, *cesit)]
    b = K.tek_ag(ob, ad, kol); b['iki_yuz'] = 1
    arm = bpy.data.armatures.new(ad + '_isk'); ao = bpy.data.objects.new(ad + '_isk', arm); kol.objects.link(ao); bpy.context.view_layer.objects.active = ao; ao.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
    yer = {**{k: K.EK[k][1] for k in K.AD}, 'pel2': (0, -.36, 1.10), 'dizgin': BN.EL0, **{k: BN.H.EKLEM[k][1] for k in BN.AAD}}
    for k in BN.KEMIK: e = arm.edit_bones.new(k); e.head = yer[k]; e.tail = np.asarray(yer[k]) + [0, .1, 0]; e.roll = 0
    bpy.ops.object.mode_set(mode='OBJECT'); sap = max(abs(np.array(q.matrix_local.to_3x3()) - np.eye(3)).max() for q in arm.bones); assert sap < 1e-5, sap
    m = b.modifiers.new('iskelet', 'ARMATURE'); m.object = ao; m.use_deform_preserve_volume = False; b.parent = None
    for p in ao.pose.bones: p.rotation_mode = 'QUATERNION'
    os.makedirs(CIK, exist_ok=True); bpy.data.libraries.write(os.path.join(CIK, ad + '.blend'), {b, ao}, compress=False)
    print('[kisi]', ad, len(ob), 'parça', len(b.data.vertices), 'köşe', len(b.data.materials), 'malzeme', round(time.time() - t0), 'sn', flush=True)


def seyrelt(ad, oran=.14, son='_u'):
    """Arka plan için seyrek kopya: <ad>_u.blend (uzak), <ad>_o.blend (hareketli orta plan)"""
    t0 = time.time(); p = os.path.join(CIK, ad + '.blend')
    with bpy.data.libraries.load(p, link=False) as (a, b): b.objects = list(a.objects)
    o = [x for x in b.objects if x.type == 'MESH'][0]; ao = [x for x in b.objects if x.type == 'ARMATURE'][0]; [bpy.context.scene.collection.objects.link(x) for x in (o, ao)]; o.modifiers.clear(); bpy.context.view_layer.objects.active = o; o.select_set(True); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = oran; m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
    m = o.modifiers.new('iskelet', 'ARMATURE'); m.object = ao; m.use_deform_preserve_volume = False; bpy.data.libraries.write(os.path.join(CIK, ad + son + '.blend'), {o, ao}, compress=False); print('[seyrek]', ad, len(o.data.vertices), round(time.time() - t0), 'sn', flush=True)


if __name__ == '__main__':
    for ad in sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [*OYUNCU, *(k + '_u' for k in OYUNCU if k != 'kahraman'), *(k + '_o' for k in ('kahraman', 'mavi_c', 'kir_c'))]:
        bpy.ops.wm.read_factory_settings(use_empty=True); seyrelt(ad[:-2], dict(_u=.14, _o=.42)[ad[-2:]], ad[-2:]) if ad[-2:] in ('_u', '_o') else kur(ad)
