# Komutan Gözü (birinci şahıs) varlık dışa aktarıcısı — ortak parçalar.
# Oyunun Blender kaynaklarını (art/build_assets.py) aynı ad alanına yükler; mesh'leri istemcinin
# okuduğu tek dosyalık ikili pakete (.kfp) yazar.
#
# Paket: 'KFP1' | u32 json uzunluğu | json | (4'e hizalı) ham diziler. json.arrays[ad] = [dtype, bayt konumu, eleman sayısı]
import os, sys, json, struct, math, time

_HERE = os.path.dirname(os.path.abspath(__file__))
_ART = os.path.dirname(_HERE)
_src = open(os.path.join(_ART, 'build_assets.py'), encoding='utf-8').read().rstrip()
assert _src.endswith('\nmain()'), 'build_assets.py beklenen main() çağrısıyla bitmiyor'
__file__ = os.path.join(_ART, 'build_assets.py')
SURFACE_DETAIL = False      # köşeye pişirilen renkte dokuma/çizik leke olur (build_assets.py → NEW_LOOK)
exec(compile(_src[:-len('main()')], __file__, 'exec'))

FP_OUT = os.path.join(OUT, 'fp')
os.makedirs(FP_OUT, exist_ok=True)


class Pack:
    def __init__(self):
        self.meta, self.arr, self.blob = {}, {}, bytearray()

    def put(self, name, a):
        a = np.ascontiguousarray(a)
        while len(self.blob) % 4:
            self.blob.append(0)
        code = {'float32': 'f4', 'uint32': 'u4', 'uint16': 'u2', 'int16': 'i2', 'uint8': 'u1', 'int8': 'i1'}[a.dtype.name]
        self.arr[name] = [code, len(self.blob), int(a.size)]
        self.blob += a.tobytes()

    def save(self, fname):
        j = json.dumps({**self.meta, 'arrays': self.arr}, separators=(',', ':')).encode()
        j += b' ' * (-(8 + len(j)) % 4)
        p = os.path.join(FP_OUT, fname)
        with open(p, 'wb') as fh:
            fh.write(b'KFP1' + struct.pack('<I', len(j)) + j + bytes(self.blob))
        print(f'[fp] {fname}: {os.path.getsize(p) / 1e6:.2f} MB')


# malzeme adı → (metal, pürüz). Renk, malzemenin Base Color düğümünden pişirilir.
MR = [('mail', 0.8, 0.5), ('steel', 0.92, 0.32), ('gold', 0.95, 0.3), ('trim', 0.9, 0.38), ('iron', 0.8, 0.5), ('metal', 0.85, 0.42),
      ('gem', 0.1, 0.1), ('eye', 0.0, 0.15), ('leather', 0.0, 0.6), ('hoof', 0.0, 0.5), ('coat', 0.0, 0.6), ('cape', 0.0, 0.85),
      ('cloth', 0.0, 0.85), ('lining', 0.0, 0.85)]
GLOW = ('glow', 'flame', 'emit', 'ember', 'lava', 'rune', 'window')


def mat_props(name):
    n = name.lower()
    m, r = 0.0, 0.82
    for k, a, b in MR:
        if k in n:
            m, r = a, b
            break
    return m, r, any(k in n for k in GLOW)


def principled(m):
    return next((n for n in m.node_tree.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled'), None) if m and m.use_nodes else None


def emit_basecolor(mats):
    """Malzemeleri Base Color'ı ışıma olarak yayacak şekilde geçici bağlar (EMIT pişirme için). Geri alma fonksiyonu döner."""
    undo = []
    for m in {x for x in mats if x and x.use_nodes}:
        nt = m.node_tree
        outn = next((n for n in nt.nodes if n.bl_idname == 'ShaderNodeOutputMaterial' and n.is_active_output), None)
        bs = principled(m)
        if not outn:
            continue
        old = outn.inputs['Surface'].links[0].from_socket if outn.inputs['Surface'].links else None
        disp = outn.inputs['Displacement'].links[0].from_socket if outn.inputs['Displacement'].links else None
        em = nt.nodes.new('ShaderNodeEmission')
        if bs:
            s = bs.inputs['Base Color']
            if s.links:
                nt.links.new(s.links[0].from_socket, em.inputs[0])
            else:
                em.inputs[0].default_value = s.default_value
            # kendinden ışıyan malzeme (alev, pencere): ışıma rengi baz rengin yerine geçer
            es = bs.inputs.get('Emission Strength')
            ec = bs.inputs.get('Emission Color')
            if es is not None and not es.links and es.default_value > 0.05 and ec is not None:
                if ec.links:
                    nt.links.new(ec.links[0].from_socket, em.inputs[0])
                else:
                    c = ec.default_value
                    if em.inputs[0].links:
                        nt.links.remove(em.inputs[0].links[0])
                    em.inputs[0].default_value = c
        else:
            e0 = next((n for n in nt.nodes if n.bl_idname == 'ShaderNodeEmission' and n is not em), None)
            if e0:
                if e0.inputs[0].links:
                    nt.links.new(e0.inputs[0].links[0].from_socket, em.inputs[0])
                else:
                    em.inputs[0].default_value = e0.inputs[0].default_value
        nt.links.new(em.outputs[0], outn.inputs['Surface'])
        undo.append((nt, outn, old, em, disp))

    def restore():
        for nt, outn, old, em, _ in undo:
            if old is not None:
                nt.links.new(old, outn.inputs['Surface'])
            nt.nodes.remove(em)
    return restore


def tri_count(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def to_mesh_object(o, coll, name, M, dg):
    """Değerlendirilmiş (modifier'lı) mesh'in M ile dönüştürülmüş kopyası; aynalı dönüşümde yüz yönü düzeltilir."""
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
    me.name = name
    me.transform(M)
    if M.determinant() < 0:
        me.flip_normals()
    if not me.materials:
        me.materials.append(MAT['plain'])
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
        a = o.data.color_attributes.get('Col')
        if a:
            o.data.color_attributes.active_color = a
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    return ob


def weld(ob, dist):
    """Aynı yerdeki köşeleri birleştirir (MB her yüz grubunu ayrı köşelerle ekler; birleşmeden sadeleştirme işlemez)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bm.to_mesh(ob.data)
    bm.free()


def decimate(ob, target):
    for _ in range(3):
        n = tri_count(ob.data)
        if n <= target * 1.15:
            break
        md = ob.modifiers.new('dec', 'DECIMATE')
        md.ratio = target / n
        md.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='dec')
    return ob


TEAM_REF = [TEAM['blue'][k] for k in ('cloth', 'roof', 'paint')]


def is_team(col):
    """Takım rengi mi? Mavi baskın, doygun renkler (kumaş, kiremit, boya) sahibin rengine boyanır."""
    r, g, b = col[..., 0], col[..., 1], col[..., 2]
    return (b > 0.045) & (b > r * 1.7) & (b > g * 1.45)


def loops_to_arrays(me, col, extra=None):
    """Köşe (loop) verisini tekilleştirip indeksli dizilere çevirir. col: [loop, 3] doğrusal renk; extra: [loop, k] uint8."""
    me.calc_loop_triangles()
    nl = len(me.loops)
    vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
    P = co.reshape(-1, 3)[vi]
    N = np.empty(nl * 3, np.float32)
    me.corner_normals.foreach_get('vector', N)
    N = N.reshape(-1, 3)
    T = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', T)
    qn = np.clip(np.round(N * 127), -127, 127).astype(np.int8)
    srgb = np.where(col <= 0.0031308, col * 12.92, 1.055 * np.power(np.maximum(col, 1e-6), 1 / 2.4) - 0.055)
    qc = np.clip(np.round(srgb * 255), 0, 255).astype(np.uint8)
    key = np.concatenate([np.round(P * 4096).astype(np.int32), qn.astype(np.int32), qc.astype(np.int32)] + ([extra.astype(np.int32)] if extra is not None else []), axis=1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return P[first], qn[first], qc[first], (extra[first] if extra is not None else None), inv.ravel()[T].astype(np.uint32), first


def world_to_three(ob):
    """Blender dünyası (X = oyun gy, Y = oyun gx) → istemci 3B: X ekran sağı, Y yukarı, Z ekran aşağısı (metre)."""
    k = 1 / SQ2
    ob.data.transform(Matrix(((-k, k, 0, 0), (0, 0, 1, 0), (k, k, 0, 0), (0, 0, 0, 1))))


def bake_colors(ob):
    """Prosedürel malzemelerin baz rengini köşe rengine pişirir → [loop, 3]"""
    me = ob.data
    ca = me.color_attributes.new('Bake', 'FLOAT_COLOR', 'CORNER')
    me.color_attributes.active_color = ca
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    restore = emit_basecolor([s.material for s in ob.material_slots])
    sc.cycles.samples = 8
    sc.render.bake.target = 'VERTEX_COLORS'
    out = np.zeros(len(me.loops) * 4, np.float32)
    for _ in range(3):                  # yeni birleştirilmiş nesnede ilk pişirme sessizce siyah dönebiliyor
        bpy.context.view_layer.update()
        bpy.ops.object.bake(type='EMIT')
        me.color_attributes['Bake'].data.foreach_get('color', out)
        if out.reshape(-1, 4)[:, :3].max() > 0:
            break
    else:
        raise RuntimeError(f'{ob.name}: köşe rengi pişirilemedi')
    restore()
    return out.reshape(-1, 4)[:, :3]
