# Kareleri başlıklı bir ızgarada birleştirir. Girdi (stdin, json): { cikti, sutun, kare: [[başlık, yol]…], en: 1920 }
import sys, json, os
from PIL import Image, ImageDraw, ImageFont, ImageOps
sys.stdin.reconfigure(encoding='utf-8'); sys.stdout.reconfigure(encoding='utf-8')
J = json.load(sys.stdin); n, en, ara = J['sutun'], J.get('en', 1920), 6
W = (en - ara * (n - 1)) // n
yazi = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', max(15, min(22, W // 26)))
kare = [(b, Image.open(y).convert('RGB')) for b, y in J['kare']]
oran = J.get('oran') or kare[-1][1].width / kare[-1][1].height; H = round(W / oran)
sat = -(-len(kare) // n); P = Image.new('RGB', (en, sat * H + ara * (sat - 1)), (14, 14, 15)); d = ImageDraw.Draw(P)
for i, (b, g) in enumerate(kare):
    x, y = (i % n) * (W + ara), (i // n) * (H + ara)
    P.paste(ImageOps.fit(g, (W, H), Image.LANCZOS), (x, y))
    if b:
        k = d.textbbox((0, 0), b, font=yazi); d.rectangle((x, y + H - k[3] - 12, x + k[2] + 20, y + H), fill=(14, 14, 15)); d.text((x + 10, y + H - k[3] - 7), b, font=yazi, fill=(236, 232, 224))
os.makedirs(os.path.dirname(J['cikti']), exist_ok=True); P.save(J['cikti'], quality=90)
print(f"[pano] {os.path.basename(J['cikti'])} {P.width}x{P.height} {os.path.getsize(J['cikti']) // 1024} KB")
