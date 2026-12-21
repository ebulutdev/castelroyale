"""Instagram'a reel yükler.

python marketing/ig_paylas.py medusa             yalnız kontrol eder, hiçbir şey göndermez
python marketing/ig_paylas.py medusa --paylas    GERÇEKTEN yayınlar

Anahtar projedeki .env dosyasından okunur (git'e girmez): IG_ACCESS_TOKEN=...
"""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HESAP = '17841415991568505'
ADI = 'byblitzmedia'
VIDEO = {'medusa': ('art/trailer/out/instagram_medusa_54sn.mp4', 'medusa_son_direnis_54sn.mp4', 41000)}     # dosya, açıklama başlığı, kapak (ms)


def ayar():
    e = {}
    p = os.path.join(KOK, '.env')
    if os.path.exists(p):
        for s in open(p, encoding='utf-8-sig'):
            if '=' in s and not s.lstrip().startswith('#'):
                a, b = s.split('=', 1)
                e[a.strip()] = b.strip().strip('"\'')
    return e


def aciklama(baslik):
    m = open(os.path.join(KOK, 'marketing/instagram_metinleri.md'), encoding='utf-8').read()
    return re.search(re.escape(baslik) + r'\s*```\n(.*?)\n```', m, re.S)[1]


def istek(url, token, veri=None, yontem=None, basliklar=None, sure=60):
    h = {'Authorization': f'Bearer {token}', **(basliklar or {})}
    if isinstance(veri, dict):
        veri = urllib.parse.urlencode(veri).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, veri, h, method=yontem), timeout=sure) as r:
            return json.load(r)
    except urllib.error.HTTPError as x:
        sys.exit('Instagram hatası: ' + x.read().decode('utf-8', 'replace').replace(token, '***')[:600])


ad = sys.argv[1] if len(sys.argv) > 1 else ''
if ad not in VIDEO:
    sys.exit('Video adı gerekli: ' + ', '.join(VIDEO))
yol, baslik, kapak = VIDEO[ad]
yol = os.path.join(KOK, yol)
metin, boy = aciklama(baslik), os.path.getsize(yol)
print(f'Video: {yol} ({boy / 1e6:.0f} MB)\nKapak: {kapak / 1000:.0f}. saniye\nAçıklama ({len(metin)} karakter):\n{metin}\n')
e = ayar()
tok = e.get('IG_ACCESS_TOKEN', '')
if not tok:
    sys.exit('.env içinde IG_ACCESS_TOKEN yok; hiçbir şey gönderilmedi.')
API = 'https://graph.instagram.com/' + e.get('GRAPH_API_VERSION', 'v25.0')
ben = istek(API + '/me?fields=user_id,username', tok)
if str(ben.get('user_id')) != HESAP or ben.get('username') != ADI:
    sys.exit(f'Anahtar başka bir hesaba ait ({ben.get("username")}); durduruldu.')
print('Hesap doğru: @' + ben['username'])
if '--paylas' not in sys.argv:
    sys.exit('Yalnız kontrol edildi, hiçbir şey gönderilmedi.')

k = istek(f'{API}/{HESAP}/media', tok, dict(media_type='REELS', upload_type='resumable', caption=metin, thumb_offset=kapak, share_to_feed='true'))
uri = k.get('uri') or f'https://rupload.facebook.com/ig-api-upload/{API.rsplit("/", 1)[1]}/{k["id"]}'
assert urllib.parse.urlparse(uri).hostname == 'rupload.facebook.com', uri
print('Yükleniyor…', flush=True)
with open(yol, 'rb') as f:
    print(istek(uri, tok, f.read(), 'POST', {'Authorization': f'OAuth {tok}', 'offset': '0', 'file_size': str(boy), 'Content-Type': 'application/octet-stream'}, 900))
for _ in range(60):
    d = istek(f'{API}/{k["id"]}?fields=status_code,status', tok)
    print(d.get('status_code'), flush=True)
    if d.get('status_code') == 'FINISHED':
        break
    if d.get('status_code') in ('ERROR', 'EXPIRED'):
        sys.exit(str(d))
    time.sleep(10)
else:
    sys.exit('Instagram videoyu 10 dakikada işleyemedi; yayınlanmadı.')
y = istek(f'{API}/{HESAP}/media_publish', tok, dict(creation_id=k['id']))
print('YAYINLANDI', istek(f'{API}/{y["id"]}?fields=permalink', tok).get('permalink'))
