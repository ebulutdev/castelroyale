# Açılış filmi v5 — kareleri panoda birleştirir: python art/intro/v5/pano.py <çıktı.jpg> <sütun> <en> <resim …>
import sys, cv2, numpy as np
o, s, en, *G = sys.argv[1:]; s, en = int(s), int(en); a = [cv2.resize(cv2.imread(g), (en, en * 9 // 16), interpolation=cv2.INTER_AREA) for g in G]
while len(a) % s: a.append(np.zeros_like(a[0]))
cv2.imwrite(o, np.vstack([np.hstack(a[i:i + s]) for i in range(0, len(a), s)]), [cv2.IMWRITE_JPEG_QUALITY, 90])
