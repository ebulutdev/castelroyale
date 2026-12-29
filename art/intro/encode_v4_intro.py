"""
Vowguard V4 — Mathematically Invisible Loop Blender + 4K UHD / Full HD Mastering Pipeline.
Takes 300 rendered Cycles/OptiX frames (0..287 main + 288..299 0.5s overlap tail),
cosine-blends the 12 overlap frames smoothly onto frames 0..11 in gamma-linear light so the
loop boundary is 100% invisible (zero camera/lighting/soldier/particle pop!), then encodes:
  1. art/renders/vowguard_intro_4k.mp4       (3840x2160 4K UHD master, 24fps, 12.0s)
  2. client/assets/video/intro_battle.mp4    (1920x1080 Full HD seamless web loop, +faststart)
  3. client/assets/video/intro_poster.webp   (1920x1080 crisp instant hero poster)
  4. 8-panel verification storyboard         (extracted from FINAL encoded web video)
"""
import math
import os
import shutil
import subprocess
import sys
import numpy as np
from PIL import Image, ImageDraw

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
RAW_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(REPO, 'art', '_tmp', 'intro_v4', 'frames')
STORYBOARD_OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(REPO, 'art', '_tmp', 'intro_v4', 'storyboard_v4.png')

LOOP_DIR = os.path.join(os.path.dirname(RAW_DIR), 'frames_looped')
OUT_4K = os.path.join(REPO, 'art', 'renders', 'vowguard_intro_4k.mp4')
OUT_WEB = os.path.join(REPO, 'client', 'assets', 'video', 'intro_battle.mp4')
OUT_POSTER = os.path.join(REPO, 'client', 'assets', 'video', 'intro_poster.webp')

os.makedirs(LOOP_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_4K), exist_ok=True)
os.makedirs(os.path.dirname(OUT_WEB), exist_ok=True)
os.makedirs(os.path.dirname(STORYBOARD_OUT), exist_ok=True)

MAIN_N = 288
OVERLAP_N = 12
FPS = 24
EXT = 'jpg' if os.path.exists(os.path.join(RAW_DIR, 'frame_0000.jpg')) else 'png'


def build_invisible_loop():
    """Cosine cross-fades frames 288..299 onto frames 0..11 in linear RGB for a 100% undetectable loop seam."""
    print(f'[loop] assembling {MAIN_N} seamless frames with {OVERLAP_N}-frame linear cosine cross-fade...', flush=True)
    for f in range(MAIN_N):
        src_main = os.path.join(RAW_DIR, f'frame_{f:04d}.{EXT}')
        dst = os.path.join(LOOP_DIR, f'frame_{f:04d}.{EXT}')
        if f < OVERLAP_N:
            src_ov = os.path.join(RAW_DIR, f'frame_{MAIN_N + f:04d}.{EXT}')
            if os.path.exists(src_ov):
                # Smooth cosine weight: frame 0 gets 98% tail -> frame 11 gets 98% head -> zero visible seam!
                w = 0.5 * (1.0 - math.cos(math.pi * (f + 0.5) / OVERLAP_N))
                im0 = np.asarray(Image.open(src_main).convert('RGB'), dtype=np.float32) / 255.0
                im1 = np.asarray(Image.open(src_ov).convert('RGB'), dtype=np.float32) / 255.0
                # Blend in linear light (gamma 2.2) so explosions/highlights stay vivid with zero muddy gray dip!
                lin = (im1 ** 2.2) * (1.0 - w) + (im0 ** 2.2) * w
                out_u8 = np.clip((lin ** (1.0 / 2.2)) * 255.0 + 0.5, 0, 255).astype(np.uint8)
                Image.fromarray(out_u8).save(dst, quality=98)
                continue
        shutil.copy2(src_main, dst)
    print('[loop] invisible seam sequence ready!', flush=True)


def run(cmd, desc):
    print(f'[encode] {desc}...', flush=True)
    subprocess.run(cmd, check=True)


def main():
    build_invisible_loop()
    in_pat = os.path.join(LOOP_DIR, f'frame_%04d.{EXT}')

    # 1. Master 4K UHD (3840x2160)
    vf_4k = (
        'scale=3840:2160:flags=lanczos+accurate_rnd+full_chroma_int,'
        'unsharp=5:5:0.42:3:3:0.0,'
        'eq=contrast=1.04:saturation=1.08:gamma=0.99,'
        'noise=c0s=2.2:allf=t+u,'
        'vignette=angle=PI/7,'
        'format=yuv420p'
    )
    run([
        'ffmpeg', '-y', '-framerate', str(FPS), '-i', in_pat,
        '-vf', vf_4k,
        '-c:v', 'h264_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', '17',
        '-b:v', '34M', '-maxrate', '50M', '-bufsize', '64M',
        '-movflags', '+faststart', '-an',
        OUT_4K,
    ], 'Mastering 4K UHD (3840x2160) via NVENC')

    # 2. Master Full HD Web Loop (1920x1080)
    vf_web = (
        'scale=1920:1080:flags=lanczos+accurate_rnd+full_chroma_int,'
        'unsharp=3:3:0.35:3:3:0.0,'
        'eq=contrast=1.04:saturation=1.08:gamma=0.99,'
        'noise=c0s=1.8:allf=t+u,'
        'vignette=angle=PI/7,'
        'format=yuv420p'
    )
    run([
        'ffmpeg', '-y', '-framerate', str(FPS), '-i', in_pat,
        '-vf', vf_web,
        '-c:v', 'libx264', '-preset', 'slow', '-crf', '21',
        '-maxrate', '12M', '-bufsize', '20M',
        '-profile:v', 'high', '-level', '4.1',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an',
        OUT_WEB,
    ], 'Mastering Full HD Seamless Loop (1920x1080) via x264')

    # 3. Extract instant hero poster frame
    tmp_p = os.path.join(LOOP_DIR, '_poster.png')
    run(['ffmpeg', '-y', '-ss', '0.40', '-i', OUT_WEB, '-frames:v', '1', '-q:v', '2', tmp_p], 'Extracting poster')
    Image.open(tmp_p).convert('RGB').save(OUT_POSTER, 'WEBP', quality=88, method=6)
    os.remove(tmp_p)

    # 4. Build 8-panel (4x2) verification storyboard from FINAL encoded web video!
    stamps = [
        ('0.40', '1. SUNSET ALPINE SIEGE (1150+ ARMY)'),
        ('2.10', '2. FLAMING BOULDER STRIKE'),
        ('3.25', '3. 120-BLOCK TOWER COLLAPSE'),
        ('5.35', '4. FPS CAVALRY + FLANK BLAST'),
        ('6.55', '5. WINTER NIGHT BLIZZARD WHIP-PAN'),
        ('7.42', '6. NIGHT BLIZZARD SKY SPEAR'),
        ('8.72', '7. NIGHT KIYAMET AIRBORNE RAGDOLLS'),
        ('10.65', '8. WINTER -> DAWN SEAMLESS LOOP'),
    ]
    cw, ch = 560, 315
    sheet = Image.new('RGB', (cw * 4, ch * 2), (8, 12, 18))
    draw = ImageDraw.Draw(sheet)
    for idx, (ts, label) in enumerate(stamps):
        tmp_s = os.path.join(LOOP_DIR, f'_sb_{idx}.png')
        subprocess.run([
            'ffmpeg', '-y', '-ss', ts, '-i', OUT_WEB,
            '-frames:v', '1', '-vf', f'scale={cw}:{ch}:flags=lanczos', tmp_s,
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        tile = Image.open(tmp_s).convert('RGB')
        os.remove(tmp_s)
        ox, oy = (idx % 4) * cw, (idx // 4) * ch
        sheet.paste(tile, (ox, oy))
        draw.rectangle([ox + 8, oy + ch - 28, ox + 320, oy + ch - 6], fill=(8, 12, 18))
        draw.text((ox + 14, oy + ch - 23), label, fill=(242, 210, 136))
    sheet.save(STORYBOARD_OUT)
    print(f'[encode] 4K:     {OUT_4K} ({os.path.getsize(OUT_4K)/(1024*1024):.1f} MB)', flush=True)
    print(f'[encode] WEB:    {OUT_WEB} ({os.path.getsize(OUT_WEB)/(1024*1024):.1f} MB)', flush=True)
    print(f'[encode] POSTER: {OUT_POSTER} ({os.path.getsize(OUT_POSTER)//1024} KB)', flush=True)
    print(f'[encode] SB:     {STORYBOARD_OUT}', flush=True)


if __name__ == '__main__':
    main()
