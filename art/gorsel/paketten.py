# Kule İttifakı — oyundaki birlik paketini (.kfp + webp) Blender'a geri kurar: kuşbakışı çizimi ve hareket denemesi komutan gözündeki ağın aynısını kullanır.
#
#   b = Birlik('soldier', klasor, takim=(.03, .12, .42), secim=(0, 0, 0, 0))      secim: başlık, gövde, silah, kalkan çeşidi (units_mat.js'teki sıra)
#   b.kare('attack', .5)  → deri matrisleri (kemik × 3 × 4)        b.poz(M, yon=0)  → ağı o poza getirir (Blender uzayı: ön +Y, z yukarı; ölçü oyun birimi)
import bpy, os
import numpy as np
import pisir as PS

F = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.0]])          # Blender → three
TAKIM_K = 1.6
DON = {'doru': (1, 1, 1), 'al': (1.75, 1.55, 1.35), 'yagiz': (.15, .28, .55), 'kir': (2.5, 5.7, 12.4)}


def _resim(yol, veri):
    im = bpy.data.images.load(yol, check_existing=True); im.colorspace_settings.name = 'Non-Color' if veri else 'sRGB'; return im


def malzeme(ad, kok, takim, kurk=False, don=None, arti=None):
    m = bpy.data.materials.new(ad); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; bs = N['Principled BSDF']
    def tx(ek, veri): n = N.new('ShaderNodeTexImage'); n.image = _resim(f'{kok}_{ek}.webp', veri); n.interpolation = 'Cubic'; return n.outputs['Color']
    def islem(tur, a, b, **k):
        n = N.new('ShaderNodeVectorMath'); n.operation = tur
        for i, x in enumerate((a, b)): (L.new(x, n.inputs[i]) if hasattr(x, 'links') else setattr(n.inputs[i], 'default_value', x))
        return n.outputs[0]
    renk = tx('base', False)
    if don is not None:          # atın donu: 'don' özniteliği rengin pay oranıdır
        at = N.new('ShaderNodeAttribute'); at.attribute_name = 'don'; mx = N.new('ShaderNodeMix'); mx.data_type = 'VECTOR'; L.new(at.outputs['Fac'], mx.inputs['Factor']); mx.inputs[4].default_value = (1, 1, 1); mx.inputs[5].default_value = don; renk = islem('MULTIPLY', renk, mx.outputs[1])
    t = tx('team', True)
    if kurk: sp = N.new('ShaderNodeSeparateColor'); L.new(t, sp.inputs[0]); es = N.new('ShaderNodeMath'); es.operation = 'GREATER_THAN'; L.new(sp.outputs[0], es.inputs[0]); es.inputs[1].default_value = .42; L.new(es.outputs[0], bs.inputs['Alpha'])
    else: p2 = islem('MULTIPLY', t, t); renk = islem('ADD', renk, islem('MULTIPLY', p2, tuple(TAKIM_K * x for x in takim)))
    if arti: renk = islem('MULTIPLY', renk, arti)
    L.new(renk, bs.inputs['Base Color']); nm = N.new('ShaderNodeNormalMap'); L.new(tx('nrm', True), nm.inputs['Color']); L.new(nm.outputs[0], bs.inputs['Normal'])
    s = N.new('ShaderNodeSeparateColor'); L.new(tx('orm', True), s.inputs[0]); L.new(s.outputs[1], bs.inputs['Roughness']); L.new(s.outputs[2], bs.inputs['Metallic'])
    return m


class Birlik:
    def __init__(s, tur, klasor, kol=None, takim=(.030, .115, .42), secim=(0, 0, 0, 0), don='doru', ad=None, arti=None):
        klasor = os.path.abspath(klasor); s.tur = tur; m, al = PS.Paket.oku(os.path.join(klasor, f'unit_{tur}.kfp')); u = s.u = m['units'][tur]; on = f'{tur}.hi.'; s.kemik = u['bones']; B = len(s.kemik)
        P = al(on + 'pos').reshape(-1, 3) / 32767 * u['hi']['ext']; N_ = al(on + 'nrm').reshape(-1, 3) / 127; I = al(on + 'idx').reshape(-1, 3).astype(int); U = al(on + 'uv').reshape(-1, 2) / 65535
        kod = al(on + 'kod').astype(int) if on + 'kod' in m['arrays'] else np.zeros(len(P), int); g = kod >> 3; gor = (kod == 0) | ((((kod & 7) >> np.array(list(secim) + [0] * 28)[g]) & 1) == 1); I = I[gor[I[:, 0]]]
        # UV dikişinde ayrılan köşeler kaynar; normali farklı olan (keskin kenar) ayrı kalır
        an = np.concatenate([np.round(P * 20000), np.round(N_ * 12)], 1); _, ilk, ters = np.unique(an, axis=0, return_index=True, return_inverse=True); ters = ters.ravel(); Y = ters[I]; ok = (Y[:, 0] != Y[:, 1]) & (Y[:, 1] != Y[:, 2]) & (Y[:, 0] != Y[:, 2]); Y, I = Y[ok], I[ok]
        kul = np.unique(Y); yer = np.full(len(ilk), -1); yer[kul] = np.arange(len(kul)); Y = yer[Y]; ilk = ilk[kul]
        s.V = np.c_[P[ilk], np.ones(len(ilk))]; s.b = al(on + 'bnd').reshape(-1, 4)[ilk].astype(int); s.w = al(on + 'wgt').reshape(-1, 4)[ilk] / 255.0; s.anim = al(f'{tur}.anim').reshape(-1, B, 3, 4)
        me = bpy.data.meshes.new(ad or tur); me.from_pydata(PS.blend(P[ilk]).tolist(), [], Y.tolist()); me.uv_layers.new(name='UVMap').data.foreach_set('uv', U[I].astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth', np.ones(len(Y), bool))
        kurk = bool(u.get('fur')); at = u.get('at') and not kurk
        if at: me.attributes.new('don', 'FLOAT', 'POINT').data.foreach_set('value', (al(on + 'don')[ilk] / 127.0).astype(np.float32))
        me.materials.append(malzeme(f'pk_{ad or tur}', os.path.join(klasor, f'unit_{tur}'), takim, kurk, DON[don] if at else None, arti)); s.o = bpy.data.objects.new(ad or tur, me); (kol or bpy.context.scene.collection).objects.link(s.o)

    def kare(s, klip, u):
        c = s.u['clips'][klip]; f = (u % 1) * c['n'] if c['loop'] else min(max(u, 0), 1) * (c['n'] - 1); i = int(f) % c['n']; j = (i + 1) % c['n'] if c['loop'] else min(i + 1, c['n'] - 1); t = f - int(f); return s.anim[c['at'] + i] * (1 - t) + s.anim[c['at'] + j] * t

    def deri(s, M, yon=0.0):
        """→ köşeler (Blender uzayı); yon: z ekseninde dönme, radyan"""
        p = PS.blend(np.einsum('vk,vkij,vj->vi', s.w, M[s.b], s.V)); c, q = np.cos(yon), np.sin(yon); return np.stack([c * p[:, 0] - q * p[:, 1], q * p[:, 0] + c * p[:, 1], p[:, 2]], 1)

    def poz(s, M, yon=0.0): s.o.data.vertices.foreach_set('co', s.deri(M, yon).astype(np.float32).ravel()); s.o.data.update()
