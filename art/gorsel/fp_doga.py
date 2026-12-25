"""Komutan gözünün kayaları ve bölge süsleri: fp_yapi.py'nin (adlar=doga) pişirdiği struct_dg_*.kfp ağları → tek paket.
Her parçaya aynı dokuyu kullanan sade bir uzak kademe eklenir → client/assets/fp/doga_set.kfp + doga_base.webp + doga_nrm.webp
Koşturma: blender -b --factory-startup -P art/gorsel/fp_doga.py -- kaynak=<klasör> [cikti=<klasör>]"""
import os, sys, glob, shutil
_B = os.path.dirname(os.path.abspath(__file__)); _KOK = os.path.dirname(os.path.dirname(_B)); sys.path[:0] = [_B]
AR = dict(x.split('=', 1) for x in sys.argv[sys.argv.index('--') + 1:] if '=' in x)
import bpy
import numpy as np
import pisir

KAY = AR['kaynak']; CIKTI = AR.get('cikti') or os.path.join(_KOK, 'client', 'assets', 'fp')
# uzak kademenin üçgen sayısı: iri kaya ufukta da okunur, küçük parça erken kapanır
UZAK = lambda ad, n: {'dag': 420, 'kaya': 130, 'kutuk': 60, 'rune': 900, 'damar': 1100, 'goblin': 1500, 'kopru': 700, 'kuyu': 260, 'degirmen': 900, 'kanat': 320}[ad.split('_')[0]] if n > 60 else n


def uzak(P, U, I, hedef):
    """Aynı yerdeki köşeler kaynaşır (doku köşede kalır), ağ hedefe iner → köşe dizileri"""
    V, ters = np.unique(np.round(P, 5), axis=0, return_inverse=True); F = ters.ravel()[I].reshape(-1, 3); kal = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); F, L = F[kal], I.reshape(-1, 3)[kal]
    me = bpy.data.meshes.new('u'); me.from_pydata(V.tolist(), [], F.tolist()); uv = me.uv_layers.new(name='UVMap'); q = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', q)
    if len(me.polygons) != len(F): raise RuntimeError('yüz sayısı değişti')
    uv.data.foreach_set('uv', U[L.ravel()].astype(np.float32).ravel()); o = bpy.data.objects.new('u', me); bpy.context.scene.collection.objects.link(o); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1.0, hedef / len(F)); d.use_collapse_triangulate = True
    bpy.context.view_layer.update(); m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); m.calc_loop_triangles()
    lt = np.array([t.loops[:] for t in m.loop_triangles], np.int64).reshape(-1); vi = np.empty(len(m.loops), np.int32); m.loops.foreach_get('vertex_index', vi); co = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', co); co = co.reshape(-1, 3); w = np.empty(len(m.loops) * 2, np.float32); m.uv_layers[0].data.foreach_get('uv', w); w = w.reshape(-1, 2); T = vi[lt].reshape(-1, 3)
    n = np.cross(co[T[:, 1]] - co[T[:, 0]], co[T[:, 2]] - co[T[:, 0]]); N = np.zeros_like(co); [np.add.at(N, T[:, i], n) for i in range(3)]; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    bpy.data.objects.remove(o, do_unlink=True); bpy.data.meshes.remove(me); bpy.data.meshes.remove(m); v = vi[lt]; return co[v], N[v], w[lt]


def koy(pk, on, P, N, U):
    """Tekilleştirip pakete yazar"""
    ext = float(np.abs(P).max()); H = np.concatenate([np.round(P / ext * 32767), np.clip(np.round(N * 127), -127, 127), np.clip(np.round(U * 65535), 0, 65535)], 1).astype(np.int64); _, ilk, ters = np.unique(H, axis=0, return_index=True, return_inverse=True); H = H[ilk]
    s = H[:, 3:6]; s[~s.any(1)] = (0, 127, 0)
    pk.koy(f'{on}.pos', H[:, :3].astype(np.int16).ravel()); pk.koy(f'{on}.nrm', s.astype(np.int8).ravel()); pk.koy(f'{on}.uv', H[:, 6:8].astype(np.uint16).ravel()); pk.koy(f'{on}.idx', ters.ravel().astype(np.uint16)); return {'verts': len(H), 'tris': len(ters) // 3, 'ext': ext}


bpy.ops.wm.read_factory_settings(use_empty=True)
pk = pisir.Paket(); parts = {}
for yol in sorted(glob.glob(os.path.join(KAY, 'struct_dg_*.kfp'))):
    ad = os.path.basename(yol)[10:-4]; m, al = pisir.Paket.oku(yol); P = al('pos').reshape(-1, 3) / 32767 * m['ext']; N = al('nrm').reshape(-1, 3) / 127; U = al('uv').reshape(-1, 2) / 65535; I = al('idx').astype(np.int64); prt = al('prt').reshape(-1, 8); part = al('part')
    iki = prt[part, 7] > 0; J = I.reshape(-1, 3); A = np.concatenate([J.ravel(), J[iki][:, ::-1].ravel()]); arka = np.arange(len(A)) >= len(I); q = N[A].copy(); q[arka] *= -1         # tek yüzlü bez ve ot arkadan da görünür
    p = {'hi': koy(pk, f'{ad}.hi', P[A], q, U[A])}; a, b, c = uzak(P, U, I, UZAK(ad, len(I) // 3)); p['lo'] = koy(pk, f'{ad}.lo', a, b, c)
    p.update(r=round(float(np.hypot(P[:, 0], P[:, 2]).max()), 3), top=round(float(P[:, 1].max()), 3), low=round(float(P[:, 1].min()), 3)); parts[ad] = p; print(f"[doga] {ad}: {p['hi']['tris']} → {p['lo']['tris']} üçgen, r {p['r']}, tepe {p['top']}", flush=True)
pk.meta = {'parts': parts}; pk.yaz(os.path.join(CIKTI, 'doga_set.kfp')); print('[doga] paket', os.path.getsize(os.path.join(CIKTI, 'doga_set.kfp')) // 1024, 'KB')
for a, b in (('struct_doga.webp', 'doga_base.webp'), ('struct_doga_n.webp', 'doga_nrm.webp')): shutil.copyfile(os.path.join(KAY, a), os.path.join(CIKTI, b))
