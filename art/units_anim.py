# Birlik animasyon kütüphanesi (build_assets.py içinden exec ile yüklenir; MB, empty, TEAM, render_view ... oradan gelir)
#
# Modüler yapı:
#   0) TEÇHİZAT – gear.py: miğfer, zırh, silah, kalkan, at takımı (yeni parça = yeni fonksiyon)
#   1) İSKELET  – eklemli insan (diz, dirsek, bel, boyun) ve at (diz/topuk, boyun, baş, kuyruk) kurucuları
#   2) POZ      – Pose: tüm eklemleri dinlenme durumuna alır, isimle döndürür
#   3) HAREKET  – her animasyon bir fonksiyon: fn(P, f, n) → eklem açıları (yürüme fazları, dörtnal, ölüm, bayılma ...)
#   4) BİRLİK   – UNITS tablosu: hangi iskelet + hangi animasyonlar + kare sayısı / hız / vuruş karesi
#   5) RENDER   – her yön için ayrı sprite sayfası (ön/arka), çerçeve tüm karelerin birleşik sınırı
#
# Açı kuralları (eklemin kendi ekseninde, model +y'ye bakar):
#   kalça/omuz x>0 → ileri · diz x<0 → baldır geriye · dirsek x>0 → ön kol öne · bel x<0 → öne eğil
#   at ön diz x<0 (toynak geriye katlanır) · arka topuk x>0 (toynak öne) · at gövdesi x>0 → burun yukarı

from mathutils import Quaternion

# Parçalar art/units/ altında; sıra önemli (sonraki dosya öncekilerin tanımlarını kullanır).
UNIT_PARTS = ('core', 'gear', 'rig', 'motion_human', 'motion_horse', 'wolf', 'roster', 'heroes', 'paket', 'render')
_UNIT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.getcwd(), 'units')
for _part in UNIT_PARTS:
    _path = os.path.join(_UNIT_DIR, _part + '.py')
    exec(compile(open(_path, encoding='utf-8').read(), _path, 'exec'))
