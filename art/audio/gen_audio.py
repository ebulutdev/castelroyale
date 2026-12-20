# Kule İttifakı — yumuşak lo-fi ortaçağ ses üreticisi
# Tüm efektler ve döngülü arka plan müziği tamamen kodla sentezlenir (numpy + scipy),
# sonra ffmpeg ile client/assets/audio/ altına sıkıştırılır.
#
#   python art/audio/gen_audio.py            # hepsini üret
#   python art/audio/gen_audio.py --only sfx # yalnız efektler
#
# Tasarım kuralları: sert tiz yok (lowpass), yumuşak atak, hafif bant doygunluğu,
# kısa oda yankısı; müzik D dorian, 76 BPM, lavta arpeji + pad + çerçeve davulu + flüt/arp ezgisi.
import argparse
import json
import os
import shutil
import subprocess
import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TMP = os.path.join(ROOT, 'art', '_tmp', 'audio')
OUT = os.path.join(ROOT, 'client', 'assets', 'audio')

NOTE_IDX = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6,
            'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}


def hz(name):
    """'D4' -> frekans (A4 = 440)."""
    n, o = name[:-1], int(name[-1])
    midi = 12 * (o + 1) + NOTE_IDX[n]
    return 440.0 * 2 ** ((midi - 69) / 12)


def secs(d):
    return np.arange(int(d * SR)) / SR


# ---------------------------------------------------------------- filtreler
def lp(x, fc, order=2):
    return sosfilt(butter(order, min(fc, SR * 0.45), 'low', fs=SR, output='sos'), x, axis=0)


def hp(x, fc, order=2):
    return sosfilt(butter(order, fc, 'high', fs=SR, output='sos'), x, axis=0)


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, min(hi, SR * 0.45)], 'band', fs=SR, output='sos'), x, axis=0)


def tape(x, drive=1.6):
    """Yumuşak bant doygunluğu (tanh)."""
    return np.tanh(drive * x) / np.tanh(drive)


def attack(n, a):
    """Yumuşak atak eğrisi (a saniye)."""
    t = np.arange(n) / SR
    return 1 - np.exp(-t / max(a, 1e-4))


def fade_out(x, d):
    n = min(len(x), int(d * SR))
    if n > 0:
        x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return x


def reverb_ir(t60=1.4, lpf=3200, seed=0, stereo=False):
    rng = np.random.default_rng(seed)
    n = int(t60 * SR)
    t = np.arange(n) / SR
    envl = np.exp(-6.9 * t / t60)
    chans = []
    for c in range(2 if stereo else 1):
        nz = rng.standard_normal(n) * envl
        nz = lp(nz, lpf) * attack(n, 0.008)
        nz /= np.sqrt(np.sum(nz ** 2)) + 1e-9
        chans.append(nz)
    return np.stack(chans, axis=1) if stereo else chans[0]


def reverb(x, mix=0.18, t60=1.3, lpf=3000, seed=1):
    ir = reverb_ir(t60, lpf, seed)
    wet = fftconvolve(x, ir)[: len(x) + len(ir) - 1]
    out = np.zeros(len(wet))
    out[: len(x)] += x * (1 - mix * 0.5)
    out += wet * mix
    return out


def place(buf, x, t, gain=1.0):
    """x sinyalini buf içine t saniyesine ekle (mono ya da stereo)."""
    i = int(round(t * SR))
    if i >= len(buf):
        return
    if i < 0:  # vuruştan önce başlayan (strum / grace) nota: baştaki kısmı kırp
        x = x[-i:]
        i = 0
        if len(x) == 0:
            return
    j = min(len(buf), i + len(x))
    buf[i:j] += x[: j - i] * gain


def pan(x, p):
    """p: -1 sol .. +1 sağ (eşit güç)."""
    a = (p + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], axis=1)


# ---------------------------------------------------------------- enstrümanlar
def pluck(freq, dur=1.6, bright=0.45, decay=1.0, pos=0.2, seed=0, body=0.25, att=0.004):
    """Lavta / arp çekişi: harmonik başına sönümlenen toplamsal sentez (yumuşak, tiz yok)."""
    rng = np.random.default_rng(seed)
    t = secs(dur)
    out = np.zeros_like(t)
    base = 1.1 * decay * (freq / 220.0) ** 0.35
    for k in range(1, 16):
        fk = k * freq * np.sqrt(1 + 0.00025 * k * k)
        if fk > 5200:
            break
        amp = abs(np.sin(np.pi * k * pos)) / k ** (1.9 - bright)
        dk = base * (1 + 0.55 * (k - 1) * (1.25 - bright))
        out += amp * np.sin(2 * np.pi * fk * t + rng.uniform(0, 6.28)) * np.exp(-dk * t)
    out *= attack(len(t), att)
    # tahta gövde tıkırtısı (çok kısa, boğuk)
    nb = int(0.03 * SR)
    thump = lp(rng.standard_normal(nb), 600) * np.exp(-np.arange(nb) / SR / 0.007)
    out[:nb] += thump * body * 0.6
    return fade_out(out / (np.max(np.abs(out)) + 1e-9), 0.05)


def bell(freq, dur=2.0, decay=1.0, bright=0.5, seed=0):
    """Yumuşak (keçe tokmaklı) çan: inharmonik kısmi sesler, yavaş atak."""
    rng = np.random.default_rng(seed)
    t = secs(dur)
    out = np.zeros_like(t)
    parts = [(1.0, 1.0, 1.0), (2.0, 0.42, 1.7), (2.76, 0.22 * bright * 2, 2.6),
             (4.07, 0.08 * bright * 2, 3.8), (0.5, 0.18, 0.8)]
    for r, a, d in parts:
        f = freq * r
        if f > 6000:
            continue
        out += a * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-1.6 * decay * d * t)
    out *= attack(len(t), 0.006)
    return fade_out(out / (np.max(np.abs(out)) + 1e-9), 0.08)


def horn(freq, dur=1.0, vib=0.004, bright=0.35, seed=0):
    """Uzak, yumuşak av borusu: az harmonikli, lowpass, yavaş atak + gecikmeli vibrato."""
    t = secs(dur)
    vibr = 1 + vib * np.sin(2 * np.pi * 4.8 * t) * np.clip((t - 0.18) / 0.3, 0, 1)
    ph = 2 * np.pi * np.cumsum(freq * vibr) / SR
    out = np.zeros_like(t)
    for k in range(1, 9):
        out += np.sin(k * ph) / k ** (2.6 - bright * 2)
    n = len(t)
    envl = attack(n, 0.07) * np.clip((dur - t) / 0.25, 0, 1)
    out = lp(out * envl, 900 + 900 * bright)
    return out / (np.max(np.abs(out)) + 1e-9)


def flute(freq, dur=1.0, seed=0, vib=0.0045):
    """Blok flüt: sinüs ağırlıklı, nefes gürültüsü, gecikmeli vibrato."""
    rng = np.random.default_rng(seed)
    t = secs(dur)
    vibr = 1 + vib * np.sin(2 * np.pi * 5.0 * t + rng.uniform(0, 6)) * np.clip((t - 0.22) / 0.35, 0, 1)
    ph = 2 * np.pi * np.cumsum(freq * vibr) / SR
    out = np.sin(ph) + 0.22 * np.sin(2 * ph) + 0.07 * np.sin(3 * ph)
    breath = bp(rng.standard_normal(len(t)), freq * 1.2, freq * 3.5) * 0.06
    envl = attack(len(t), 0.06) * np.clip((dur - t) / 0.12, 0, 1)
    out = (out + breath) * envl
    return lp(out, 3000) / (np.max(np.abs(out)) + 1e-9)


def pad(freqs, dur=4.0, att=1.2, rel=1.6, cutoff=900, seed=0):
    """Sıcak yaylı/org dokusu: hafif detune edilmiş, kalın lowpass."""
    rng = np.random.default_rng(seed)
    t = secs(dur + rel)
    out = np.zeros_like(t)
    for f in freqs:
        for det in (-0.0035, 0.0, 0.004):
            ff = f * (1 + det)
            ph = rng.uniform(0, 6.28)
            for k in range(1, 7):
                out += np.sin(2 * np.pi * ff * k * t + ph * k) / k ** 1.7
    envl = attack(len(t), att / 3) * np.clip((dur + rel - t) / rel, 0, 1)
    out = lp(out * envl, cutoff, 2)
    return out / (np.max(np.abs(out)) + 1e-9)


def frame_drum(vel=1.0, seed=0, f0=96, f1=60, dur=0.55):
    """Çerçeve davulu / bodhran: tok, düşük, yumuşak."""
    rng = np.random.default_rng(seed)
    t = secs(dur)
    f = f1 + (f0 - f1) * np.exp(-t / 0.05)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / 0.18)
    skin = lp(rng.standard_normal(len(t)), 420) * np.exp(-t / 0.035) * 0.5
    out = (body + skin) * attack(len(t), 0.002)
    return out / (np.max(np.abs(out)) + 1e-9) * vel


def hand_tap(vel=1.0, seed=0):
    """Avuçla deriye hafif vuruş."""
    rng = np.random.default_rng(seed)
    t = secs(0.16)
    nz = bp(rng.standard_normal(len(t)), 500, 2200) * np.exp(-t / 0.028)
    tone_ = np.sin(2 * np.pi * 240 * t) * np.exp(-t / 0.05) * 0.6
    out = (nz + tone_) * attack(len(t), 0.0015)
    return out / (np.max(np.abs(out)) + 1e-9) * vel


def shaker(vel=1.0, seed=0):
    rng = np.random.default_rng(seed)
    t = secs(0.12)
    nz = bp(rng.standard_normal(len(t)), 2500, 6000) * attack(len(t), 0.012) * np.exp(-t / 0.035)
    return nz / (np.max(np.abs(nz)) + 1e-9) * vel


def wood(freq=520, dur=0.12, seed=0, soft=1.0):
    """Tahta tok sesi (tokmak / masa): kısa rezonans + boğuk tık."""
    rng = np.random.default_rng(seed)
    t = secs(dur)
    out = (np.sin(2 * np.pi * freq * t) * np.exp(-t / (0.025 * soft))
           + 0.5 * np.sin(2 * np.pi * freq * 2.3 * t) * np.exp(-t / (0.012 * soft)))
    nz = lp(rng.standard_normal(len(t)), 1500) * np.exp(-t / 0.006) * 0.35
    out = (out + nz) * attack(len(t), 0.0015)
    return out / (np.max(np.abs(out)) + 1e-9)


def noise(dur, lo, hi, seed=0):
    rng = np.random.default_rng(seed)
    return bp(rng.standard_normal(int(dur * SR)), lo, hi)


# ---------------------------------------------------------------- efektler
def mix_to(d):
    return np.zeros(int(d * SR))


def finish_sfx(x, peak=0.5, cutoff=5200, rv=0.14, t60=0.9, drive=1.3, seed=3):
    x = reverb(x, mix=rv, t60=t60, lpf=2800, seed=seed) if rv > 0 else x
    x = lp(x, cutoff, 2)
    x = hp(x, 45, 2)
    x = x / (np.max(np.abs(x)) + 1e-9)
    x = tape(x * 0.9, drive)
    # sondaki sessizliği kes
    thr = 10 ** (-60 / 20)
    nz = np.nonzero(np.abs(x) > thr)[0]
    if len(nz):
        x = x[: nz[-1] + int(0.02 * SR)]
    x = fade_out(x, 0.03)
    return x / (np.max(np.abs(x)) + 1e-9) * peak


def sfx_click(v):
    b = mix_to(0.3)
    place(b, wood(470 + 35 * v, 0.1, seed=v, soft=0.8), 0)
    return finish_sfx(b, peak=0.42, cutoff=3800, rv=0.08, seed=v)


def sfx_cardOpen(v):
    b = mix_to(0.6)
    rust = noise(0.28, 700, 2600, seed=10 + v)
    rust *= np.sin(np.linspace(0, np.pi, len(rust))) ** 2
    rust *= 0.65 + 0.35 * np.sin(np.linspace(0, 40, len(rust)))
    place(b, rust, 0, 0.35)
    place(b, pluck(hz('A4'), 0.5, bright=0.35, seed=v), 0.06, 0.55)
    return finish_sfx(b, peak=0.4, cutoff=4200, seed=v)


def sfx_select(v):
    b = mix_to(0.8)
    pairs = [('D5', 'A5'), ('A4', 'E5'), ('F4', 'C5')]
    a, c = pairs[v % len(pairs)]
    place(b, pluck(hz(a), 0.6, bright=0.4, seed=v, body=0.1), 0, 0.6)
    place(b, pluck(hz(c), 0.6, bright=0.35, seed=v + 5, body=0.05), 0.045, 0.45)
    return finish_sfx(b, peak=0.4, cutoff=4500, rv=0.16, seed=v)


def sfx_order(v):
    b = mix_to(0.8)
    place(b, wood(300 + 20 * v, 0.14, seed=v), 0, 0.7)
    place(b, pluck(hz(['D3', 'A2'][v % 2]), 0.7, bright=0.4, seed=v), 0.01, 0.7)
    place(b, pluck(hz(['A3', 'E3'][v % 2]), 0.6, bright=0.35, seed=v + 3), 0.09, 0.5)
    return finish_sfx(b, peak=0.45, cutoff=3800, seed=v)


def sfx_build(v):
    b = mix_to(1.4)
    place(b, frame_drum(1.0, seed=v, f0=140, f1=85, dur=0.3), 0, 0.6)
    place(b, wood(260, 0.14, seed=v + 1), 0.0, 0.6)
    place(b, wood(240, 0.14, seed=v + 2), 0.17, 0.45)
    for i, n in enumerate(['D3', 'A3', 'D4', 'F#4']):
        place(b, pluck(hz(n), 1.1, bright=0.4, seed=v * 7 + i), 0.24 + i * 0.035, 0.45)
    return finish_sfx(b, peak=0.5, cutoff=4200, rv=0.18, seed=v)


def sfx_upgrade(v):
    b = mix_to(2.0)
    for i, n in enumerate(['D4', 'F#4', 'A4', 'D5']):
        place(b, pluck(hz(n), 1.2, bright=0.45, seed=v * 5 + i), i * 0.085, 0.55)
    place(b, bell(hz('A5'), 1.6, decay=0.9, bright=0.3, seed=v), 0.34, 0.28)
    place(b, bell(hz('D6'), 1.4, decay=1.0, bright=0.25, seed=v + 1), 0.42, 0.18)
    return finish_sfx(b, peak=0.5, cutoff=5200, rv=0.24, t60=1.4, seed=v)


def sfx_towerTap(v):
    b = mix_to(0.6)
    place(b, wood(210, 0.16, seed=v), 0, 0.8)
    place(b, pluck(hz('A3'), 0.5, bright=0.35, seed=v), 0.015, 0.5)
    return finish_sfx(b, peak=0.4, cutoff=3500, seed=v)


def sfx_deny(v):
    b = mix_to(0.9)
    place(b, pluck(hz('A2'), 0.5, bright=0.2, decay=3.0, seed=v, body=0.4), 0, 0.8)
    place(b, pluck(hz('F2'), 0.6, bright=0.2, decay=3.0, seed=v + 1, body=0.4), 0.13, 0.8)
    return finish_sfx(b, peak=0.4, cutoff=2200, rv=0.08, seed=v)


def sfx_attack(v):
    b = mix_to(1.8)
    place(b, frame_drum(1.0, seed=v), 0, 0.9)
    place(b, frame_drum(0.7, seed=v + 1), 0.2, 0.8)
    h = horn(hz('D3'), 0.95, bright=0.3, seed=v)
    place(b, h, 0.04, 0.5)
    place(b, horn(hz('A3'), 0.75, bright=0.25, seed=v + 2), 0.18, 0.28)
    return finish_sfx(b, peak=0.5, cutoff=2600, rv=0.26, t60=1.6, seed=v)


def sfx_horn(v):
    b = mix_to(3.0)
    place(b, horn(hz('A2'), 0.7, bright=0.3), 0, 0.55)
    place(b, horn(hz('D3'), 1.5, bright=0.3), 0.6, 0.6)
    place(b, horn(hz('A3'), 1.3, bright=0.25), 0.62, 0.25)
    place(b, frame_drum(0.9, seed=4), 0.6, 0.7)
    return finish_sfx(b, peak=0.5, cutoff=2600, rv=0.3, t60=1.8, seed=v)


def sfx_reveal(v):
    b = mix_to(2.0)
    air = noise(0.9, 300, 1400, seed=v) * np.sin(np.linspace(0, np.pi, int(0.9 * SR))) ** 2
    place(b, air, 0, 0.2)
    for i, n in enumerate(['A4', 'D5', 'E5']):
        place(b, bell(hz(n), 1.4, decay=1.1, bright=0.25, seed=v + i), 0.05 + i * 0.11, 0.35)
    return finish_sfx(b, peak=0.4, cutoff=4800, rv=0.28, t60=1.6, seed=v)


def sfx_coin(v):
    b = mix_to(0.8)
    f = [hz('A5'), hz('B5')][v % 2]
    place(b, bell(f, 0.6, decay=2.2, bright=0.2, seed=v), 0, 0.6)
    place(b, bell(f * 1.5, 0.5, decay=2.6, bright=0.15, seed=v + 1), 0.05, 0.3)
    return finish_sfx(b, peak=0.3, cutoff=5200, rv=0.12, seed=v)


def sfx_season(name):
    b = mix_to(3.2)
    if name == 'winter':
        place(b, pad([hz('D3'), hz('A3'), hz('E4')], 1.2, att=0.8, rel=1.4, cutoff=700), 0, 0.35)
        for i, n in enumerate(['E5', 'A5', 'D5']):
            place(b, bell(hz(n), 1.8, decay=0.8, bright=0.2, seed=i), 0.15 + i * 0.32, 0.3)
        place(b, noise(1.6, 300, 1100, seed=2) * np.sin(np.linspace(0, np.pi, int(1.6 * SR))) ** 2, 0, 0.12)
    elif name == 'spring':
        for i, n in enumerate(['D4', 'E4', 'F#4', 'A4', 'D5']):
            place(b, pluck(hz(n), 1.2, bright=0.45, seed=i), i * 0.1, 0.5)
        place(b, flute(hz('A5'), 0.8), 0.55, 0.16)
    elif name == 'summer':
        for i, n in enumerate(['D3', 'A3', 'D4', 'F#4', 'A4']):
            place(b, pluck(hz(n), 1.6, bright=0.4, seed=i), i * 0.03, 0.45)
        for i, n in enumerate(['G3', 'B3', 'D4', 'G4']):
            place(b, pluck(hz(n), 1.4, bright=0.4, seed=10 + i), 0.55 + i * 0.03, 0.4)
    else:  # autumn
        for i, n in enumerate(['A4', 'G4', 'F4', 'E4', 'D4']):
            place(b, pluck(hz(n), 1.3, bright=0.35, seed=i), i * 0.13, 0.5)
        place(b, pad([hz('D3'), hz('F3'), hz('A3')], 1.2, att=0.6, rel=1.2, cutoff=650), 0.2, 0.3)
    return finish_sfx(b, peak=0.4, cutoff=4200, rv=0.3, t60=1.8, seed=7)


def sfx_bow(v):
    b = mix_to(0.6)
    rng = np.random.default_rng(v)
    n = int(0.22 * SR)
    wh = noise(0.22, 350 + 80 * v, 1500, seed=v)
    shape = np.sin(np.linspace(0, np.pi, n)) ** 3
    place(b, wh * shape, 0.02, 0.35)
    tw = pluck(hz(['A2', 'G2', 'B2'][v % 3]) * rng.uniform(0.98, 1.02), 0.3, bright=0.15, decay=4.0, seed=v, body=0.3)
    place(b, tw, 0, 0.55)
    return finish_sfx(b, peak=0.32, cutoff=2400, rv=0.06, seed=v)


def sfx_sword(v):
    """Kılıç: sert metal yerine keçeli, kısa, boğuk 'tink' + kalkan tok sesi."""
    b = mix_to(0.6)
    rng = np.random.default_rng(v)
    f = rng.uniform(780, 980)
    t = secs(0.35)
    met = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / dd)
              for r, a, dd in [(1, 1, 0.07), (2.41, 0.4, 0.04), (3.9, 0.15, 0.025)])
    met *= attack(len(t), 0.003)
    place(b, met, 0.008, 0.25)
    place(b, wood(180 + 30 * v, 0.14, seed=v), 0, 0.75)
    return finish_sfx(b, peak=0.3, cutoff=2600, rv=0.07, seed=v)


def sfx_wolfBite(v):
    b = mix_to(0.5)
    t = secs(0.32)
    g = noise(0.32, 120, 700, seed=v) * (0.6 + 0.4 * np.sin(2 * np.pi * 28 * t))
    g *= attack(len(t), 0.02) * np.exp(-t / 0.12)
    place(b, g, 0, 0.6)
    place(b, frame_drum(0.6, seed=v, f0=120, f1=80, dur=0.25), 0.02, 0.5)
    return finish_sfx(b, peak=0.32, cutoff=1600, rv=0.06, seed=v)


def howl(f0, f1, f2, dur, seed=0):
    t = secs(dur)
    u = t / dur
    f = np.where(u < 0.3, f0 + (f1 - f0) * (u / 0.3) ** 0.7, f1 + (f2 - f1) * ((u - 0.3) / 0.7) ** 1.5)
    f = f * (1 + 0.006 * np.sin(2 * np.pi * 5.5 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    out = np.sin(ph) + 0.25 * np.sin(2 * ph) + 0.08 * np.sin(3 * ph)
    envl = np.sin(np.pi * np.clip(u, 0, 1)) ** 0.8
    return lp(out * envl, 1400)


def sfx_wolfHowl(v):
    b = mix_to(3.0)
    place(b, howl(300, 470, 330, 1.7, seed=v), 0, 0.6)
    return finish_sfx(b, peak=0.32, cutoff=1800, rv=0.4, t60=2.0, seed=v)


def sfx_wolfPackHowl(v):
    b = mix_to(3.6)
    place(b, howl(280, 450, 320, 1.8), 0, 0.5)
    place(b, howl(330, 520, 380, 1.5), 0.45, 0.35)
    place(b, howl(250, 390, 290, 1.6), 0.8, 0.3)
    place(b, noise(2.2, 200, 800, seed=v) * np.sin(np.linspace(0, np.pi, int(2.2 * SR))) ** 2, 0, 0.08)
    return finish_sfx(b, peak=0.36, cutoff=1800, rv=0.45, t60=2.2, seed=v)


def rumble(dur, seed=0):
    t = secs(dur)
    r = lp(np.random.default_rng(seed).standard_normal(len(t)), 220, 4)
    return r * attack(len(t), 0.02) * np.exp(-t / (dur * 0.35))


def sfx_denCollapse(v):
    b = mix_to(2.6)
    place(b, rumble(1.2, seed=v), 0, 0.9)
    for i in range(4):
        place(b, wood(150 + 30 * i, 0.18, seed=i), 0.05 + i * 0.11, 0.4)
    for i, n in enumerate(['D4', 'F#4', 'A4']):
        place(b, pluck(hz(n), 1.2, bright=0.4, seed=i), 0.55 + i * 0.09, 0.4)
    return finish_sfx(b, peak=0.5, cutoff=3200, rv=0.24, t60=1.5, seed=v)


def sfx_spawn(v):
    b = mix_to(0.8)
    place(b, pluck(hz('A4'), 0.6, bright=0.4, seed=v), 0, 0.55)
    place(b, pluck(hz('D5'), 0.7, bright=0.38, seed=v + 1), 0.07, 0.5)
    return finish_sfx(b, peak=0.32, cutoff=4500, rv=0.14, seed=v)


def sfx_death(v):
    b = mix_to(0.7)
    place(b, frame_drum(1.0, seed=v, f0=110, f1=55, dur=0.4), 0, 0.7)
    place(b, noise(0.25, 150, 600, seed=v) * np.exp(-secs(0.25) / 0.07), 0.01, 0.35)
    return finish_sfx(b, peak=0.26, cutoff=1400, rv=0.06, seed=v)


def sfx_crumble(v):
    b = mix_to(1.4)
    place(b, rumble(0.9, seed=v + 20), 0, 0.8)
    for i in range(3):
        place(b, wood(170 + 40 * i, 0.16, seed=v + i), 0.03 + i * 0.09, 0.4)
    return finish_sfx(b, peak=0.38, cutoff=2000, rv=0.16, seed=v)


def sfx_victory(v):
    b = mix_to(5.0)
    place(b, pad([hz('D3'), hz('F#3'), hz('A3')], 2.6, att=0.5, rel=1.6, cutoff=900), 0, 0.3)
    for i, n in enumerate(['D4', 'F#4', 'A4', 'D5']):
        place(b, pluck(hz(n), 1.5, bright=0.45, seed=i), i * 0.12, 0.5)
    place(b, horn(hz('D4'), 0.5, bright=0.3), 0.55, 0.22)
    place(b, horn(hz('A4'), 1.6, bright=0.3), 1.05, 0.25)
    for i, n in enumerate(['D5', 'A5']):
        place(b, bell(hz(n), 2.2, decay=0.7, bright=0.25, seed=i), 1.05 + i * 0.2, 0.25)
    place(b, frame_drum(0.9, seed=2), 1.05, 0.5)
    return finish_sfx(b, peak=0.55, cutoff=4200, rv=0.3, t60=2.0, seed=v)


def sfx_defeat(v):
    b = mix_to(5.0)
    place(b, pad([hz('D3'), hz('F3'), hz('A3')], 2.8, att=0.8, rel=1.8, cutoff=700), 0, 0.32)
    for i, n in enumerate(['A4', 'F4', 'E4', 'D4']):
        place(b, pluck(hz(n), 1.6, bright=0.3, seed=i), i * 0.3, 0.5)
    place(b, flute(hz('D5'), 1.6), 1.3, 0.14)
    return finish_sfx(b, peak=0.5, cutoff=3600, rv=0.32, t60=2.2, seed=v)


SFX = {
    'click': (sfx_click, 3), 'cardOpen': (sfx_cardOpen, 2), 'select': (sfx_select, 3),
    'order': (sfx_order, 2), 'build': (sfx_build, 2), 'upgrade': (sfx_upgrade, 1),
    'towerTap': (sfx_towerTap, 2), 'deny': (sfx_deny, 1), 'attack': (sfx_attack, 2),
    'horn': (sfx_horn, 1), 'reveal': (sfx_reveal, 1), 'coin': (sfx_coin, 2),
    'bow': (sfx_bow, 3), 'sword': (sfx_sword, 4), 'wolfBite': (sfx_wolfBite, 2),
    'wolfHowl': (sfx_wolfHowl, 1), 'wolfPackHowl': (sfx_wolfPackHowl, 1),
    'denCollapse': (sfx_denCollapse, 1), 'spawn': (sfx_spawn, 2), 'death': (sfx_death, 2),
    'crumble': (sfx_crumble, 2), 'victory': (sfx_victory, 1), 'defeat': (sfx_defeat, 1),
}
SFX_LATE = {  # tanımları dosyanın sonunda (v2 savaş sesleri)
    'clash': 'sfx_clash:4', 'shield': 'sfx_shield:3', 'grunt': 'sfx_grunt:5', 'warcry': 'sfx_warcry:2',
    'volley': 'sfx_volley:3',
}
SEASONS = ['spring', 'summer', 'autumn', 'winter']


# ---------------------------------------------------------------- müzik
BPM = 76
BEAT = 60.0 / BPM
BAR = 4 * BEAT
BARS = 24
LOOP = BARS * BAR
TAIL = 5.0

# D dorian akorları (kök, akor sesleri)
CH = {
    'Dm': ['D', 'F', 'A'], 'C': ['C', 'E', 'G'], 'Am': ['A', 'C', 'E'], 'F': ['F', 'A', 'C'],
    'G': ['G', 'B', 'D'], 'Em': ['E', 'G', 'B'],
}
PROG = (['Dm', 'C', 'Dm', 'Am', 'F', 'C', 'G', 'Dm'] * 2
        + ['F', 'G', 'C', 'Am', 'F', 'G', 'Am', 'Dm'])

# B bölümü flüt ezgisi (nota, vuruş); None = sus
MEL_B = [
    [('A4', 2), ('F4', 1), ('G4', 1)], [('E4', 1.5), ('D4', 0.5), ('C4', 1), ('E4', 1)],
    [('D4', 2), ('F4', 1), ('A4', 1)], [('C5', 2), ('B4', 1), ('A4', 1)],
    [('A4', 1.5), ('G4', 0.5), ('F4', 2)], [('G4', 1), ('E4', 1), ('C4', 2)],
    [('D4', 1), ('G4', 1), ('B4', 1), ('A4', 1)], [('F4', 1), ('E4', 1), ('D4', 2)],
]
# C bölümü arp ezgisi (bir oktav yukarıda, daha akıcı)
MEL_C = [
    [('C5', 1), ('A4', 0.5), ('C5', 0.5), ('F5', 2)], [('D5', 1), ('B4', 1), ('G4', 2)],
    [('E5', 1), ('D5', 0.5), ('C5', 0.5), ('G4', 2)], [('A4', 1), ('C5', 1), ('E5', 2)],
    [('F5', 1), ('E5', 0.5), ('D5', 0.5), ('C5', 2)], [('B4', 1), ('D5', 1), ('G5', 2)],
    [('E5', 1.5), ('D5', 0.5), ('C5', 1), ('B4', 1)], [('A4', 2), (None, 2)],
]


def chord_notes(name, octave):
    out = []
    root = NOTE_IDX[CH[name][0]]
    for n in CH[name]:
        o = octave + (1 if NOTE_IDX[n] < root else 0)
        out.append(f'{n}{o}')
    return out


def render_music():
    rng = np.random.default_rng(2026)
    n = int((LOOP + TAIL) * SR)
    L = np.zeros((n, 2))

    for bi, ch in enumerate(PROG):
        t0 = bi * BAR
        sec = 0 if bi < 8 else (1 if bi < 16 else 2)
        lo = chord_notes(ch, 3)
        # pad
        p = pad([hz(x) for x in chord_notes(ch, 3)] + [hz(CH[ch][0] + '2')], BAR * 0.98,
                att=1.0, rel=1.4, cutoff=760, seed=bi)
        place(L, pan(p, -0.1), t0, 0.11)
        # bas (arp, alçak)
        root2 = CH[ch][0] + '2'
        place(L, pan(pluck(hz(root2), 2.6, bright=0.25, decay=0.6, seed=bi, body=0.3), 0), t0, 0.3)
        fifth = chord_notes(ch, 2)[2]
        place(L, pan(pluck(hz(fifth), 2.0, bright=0.25, decay=0.7, seed=bi + 50, body=0.3), 0), t0 + 2 * BEAT, 0.2)
        # lavta arpeji (sekizlikler, hafif swing + insan dokunuşu)
        ar = [lo[0], lo[2], chord_notes(ch, 4)[1], lo[2], chord_notes(ch, 4)[0], lo[2], chord_notes(ch, 4)[1], lo[2]]
        for k, nm in enumerate(ar):
            if sec == 0 and k in (5,) and bi % 2 == 1:
                continue
            tt = t0 + k * BEAT / 2 + (0.06 * BEAT if k % 2 else 0) + rng.normal(0, 0.006)
            vel = (0.95 if k % 4 == 0 else 0.7) * rng.uniform(0.85, 1.0)
            place(L, pan(pluck(hz(nm), 1.5, bright=0.42, decay=1.0, seed=bi * 8 + k), 0.28), tt, 0.2 * vel)
        # davullar
        dv = 0.55 if sec == 0 else 0.8
        place(L, pan(frame_drum(1.0, seed=bi), -0.05), t0, 0.34 * dv)
        place(L, pan(frame_drum(0.6, seed=bi + 1, f0=110, f1=72), -0.05), t0 + 1.5 * BEAT + 0.05 * BEAT, 0.2 * dv)
        place(L, pan(frame_drum(0.8, seed=bi + 2), -0.05), t0 + 2 * BEAT, 0.26 * dv)
        if sec > 0:
            for b4 in (1, 3):
                place(L, pan(hand_tap(rng.uniform(0.7, 1), seed=bi * 4 + b4), 0.2), t0 + b4 * BEAT, 0.11)
        if sec == 2:
            for k in range(8):
                place(L, pan(shaker(rng.uniform(0.5, 1) * (1 if k % 2 else 0.6), seed=bi * 8 + k), 0.35),
                      t0 + k * BEAT / 2 + (0.06 * BEAT if k % 2 else 0), 0.045)
        # ezgiler
        if sec == 1:
            tt = t0
            for nm, d in MEL_B[bi - 8]:
                if nm:
                    place(L, pan(flute(hz(nm), d * BEAT * 0.95, seed=bi), -0.25), tt, 0.15)
                tt += d * BEAT
        elif sec == 2:
            tt = t0
            for nm, d in MEL_C[bi - 16]:
                if nm:
                    place(L, pan(pluck(hz(nm), 2.2, bright=0.4, decay=0.7, seed=bi * 3, body=0.05), -0.3), tt, 0.24)
                    place(L, pan(bell(hz(nm), 1.6, decay=1.2, bright=0.15, seed=bi), -0.3), tt, 0.04)
                tt += d * BEAT

    # stereo oda yankısı
    ir = reverb_ir(2.2, 2600, seed=9, stereo=True)
    wet = np.stack([fftconvolve(L[:, c], ir[:, c])[:n] for c in range(2)], axis=1)
    L = L * 0.85 + wet * 0.32

    # döngü: kuyruğu başa sar -> kusursuz döngü
    N = int(round(LOOP * SR))
    out = L[:N].copy()
    out[: n - N] += L[N:]

    # lo-fi master: bant wow (döngüye tam oturan periyot), lowpass, doygunluk, çok hafif hışırtı
    idx = np.arange(N, dtype=np.float64)
    wow = 0.0011 * SR * np.sin(2 * np.pi * 7 * idx / N) + 0.0004 * SR * np.sin(2 * np.pi * 31 * idx / N)
    src = (idx + wow) % N
    i0 = np.floor(src).astype(int)
    fr = (src - i0)[:, None]
    out = out[i0] * (1 - fr) + out[(i0 + 1) % N] * fr
    out = lp(np.concatenate([out[-4096:], out]), 6200, 2)[4096:]  # filtre durumu döngüyle sürekli
    out = hp(np.concatenate([out[-4096:], out]), 40, 2)[4096:]
    out /= np.max(np.abs(out)) + 1e-9
    out = tape(out * 0.95, 1.4)
    hiss = lp(np.random.default_rng(5).standard_normal((N, 2)), 3500) * 0.0035
    out = out + hiss
    out /= np.max(np.abs(out)) + 1e-9
    return out * 0.7



# ================================================================ v2: savaş-strateji müziği, ortam, savaş sesleri
def loopify(L, N):
    """Uzun tamponu N örneklik kusursuz döngüye katla (kuyruk başa eklenir)."""
    out = L[:N].copy()
    extra = L[N:]
    k = 0
    while len(extra):
        m = min(N, len(extra))
        out[:m] += extra[:m]
        extra = extra[m:]
        k += 1
    return out


def loop_filter(x, fn):
    """Döngüye oturan filtre: başa son 8192 örnek eklenip süzülür (filtre durumu kesintisiz)."""
    pad = min(8192, len(x))
    return fn(np.concatenate([x[-pad:], x]))[pad:]


def sweep_bp(x, centers, q=4.0, block=256):
    """Zamanla değişen rezonanslı bant geçiren: merkez frekans eğrisi boyunca blok blok süzer (durum taşınır)."""
    from scipy.signal import sosfilt_zi  # noqa
    out = np.zeros_like(x)
    zi = None
    for i in range(0, len(x), block):
        fc = float(np.clip(centers[min(i, len(centers) - 1)], 60, SR * 0.4))
        bw = fc / q
        sos = butter(1, [max(20, fc - bw / 2), fc + bw / 2], 'band', fs=SR, output='sos')
        if zi is None or zi.shape[0] != sos.shape[0]:
            zi = np.zeros((sos.shape[0], 2))
        seg, zi = sosfilt(sos, x[i:i + block], zi=zi)
        out[i:i + block] = seg
    return out


def smooth_rand(n_samples, rate_hz, seed=0, lo=0.0, hi=1.0, periodic=True):
    """Yavaş, yumuşak rastgele eğri (kosinüs ara değerli); periodic ise döngünün başı-sonu eşleşir."""
    rng = np.random.default_rng(seed)
    dur = n_samples / SR
    k = max(2, int(dur * rate_hz))
    pts = rng.uniform(lo, hi, k)
    if periodic:
        pts = np.append(pts, pts[0])
    else:
        pts = np.append(pts, rng.uniform(lo, hi))
    x = np.linspace(0, k, n_samples, endpoint=False)
    i0 = np.floor(x).astype(int)
    fr = x - i0
    w = (1 - np.cos(np.pi * fr)) / 2
    return pts[i0] * (1 - w) + pts[i0 + 1] * w


def pink(n, seed=0):
    rng = np.random.default_rng(seed)
    w = rng.standard_normal(n)
    f = np.fft.rfft(w)
    fr = np.fft.rfftfreq(n, 1 / SR)
    fr[0] = fr[1]
    f /= np.sqrt(fr)
    x = np.fft.irfft(f, n)
    return x / (np.std(x) + 1e-9)


def strings(freq, dur, att=0.02, rel=0.15, bright=0.4, seed=0, vib=0.0035, detune=0.006):
    """Yaylı topluluğu (viyola/çello bölümü): detune edilmiş testere toplamı, lowpass, gecikmeli vibrato."""
    rng = np.random.default_rng(seed)
    t = secs(dur + rel)
    out = np.zeros_like(t)
    for v in range(4):
        det = 1 + detune * (v - 1.5) / 1.5 + rng.normal(0, 0.0007)
        vibr = 1 + vib * np.sin(2 * np.pi * (5.0 + 0.4 * v) * t + rng.uniform(0, 6)) * np.clip((t - 0.25) / 0.4, 0, 1)
        ph = 2 * np.pi * np.cumsum(freq * det * vibr) / SR + rng.uniform(0, 6)
        for k in range(1, 14):
            if freq * k > 4200:
                break
            out += np.sin(k * ph) / k ** (1.35 - 0.3 * bright)
    n = len(t)
    envl = attack(n, att) * np.clip((dur + rel - t) / max(rel, 1e-3), 0, 1)
    out = lp(out * envl, 900 + 2200 * bright, 2)
    return out / (np.max(np.abs(out)) + 1e-9)


def choir(freqs, dur, att=1.0, rel=1.5, seed=0, vowel='a'):
    """Uzak erkek korosu 'aaa / ooo': harmonikler formant zarfıyla ağırlıklandırılır."""
    FORM = {'a': [(730, 90, 1.0), (1090, 110, 0.5), (2440, 160, 0.18)],
            'o': [(570, 80, 1.0), (840, 100, 0.45), (2410, 160, 0.1)]}[vowel]
    rng = np.random.default_rng(seed)
    t = secs(dur + rel)
    out = np.zeros_like(t)
    for f in freqs:
        for v in range(3):
            ff = f * (1 + 0.004 * (v - 1))
            vibr = 1 + 0.004 * np.sin(2 * np.pi * (4.6 + 0.5 * v) * t + rng.uniform(0, 6))
            ph = 2 * np.pi * np.cumsum(ff * vibr) / SR + rng.uniform(0, 6)
            for k in range(1, 40):
                fk = ff * k
                if fk > 3600:
                    break
                g = sum(a * np.exp(-((fk - fc) / bw) ** 2 / 2) for fc, bw, a in FORM) + 0.02
                out += g * np.sin(k * ph) / k ** 0.6
    breath = lp(rng.standard_normal(len(t)), 2200) * 0.015
    envl = attack(len(t), att / 3) * np.clip((dur + rel - t) / rel, 0, 1)
    out = (out / (np.max(np.abs(out)) + 1e-9) + breath) * envl
    return lp(out, 3200) / (np.max(np.abs(out)) + 1e-9)


def war_drum(vel=1.0, seed=0, f0=78, f1=46, dur=1.1):
    """Büyük savaş davulu (taiko benzeri): derin gövde + deri + oda."""
    rng = np.random.default_rng(seed)
    t = secs(dur)
    f = f1 + (f0 - f1) * np.exp(-t / 0.06)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / 0.32) + 0.35 * np.sin(1.6 * ph) * np.exp(-t / 0.12)
    skin = lp(rng.standard_normal(len(t)), 700) * np.exp(-t / 0.03) * 0.55
    out = (body + skin) * attack(len(t), 0.002)
    return out / (np.max(np.abs(out)) + 1e-9) * vel


def snare_roll(dur, vel=1.0, seed=0, rate=14):
    """Uzak, boğuk trampet tremolosu (gerilim yükselişi için crescendo)."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    out = np.zeros(n)
    k = 0
    for i in range(int(dur * rate)):
        tt = i / rate + rng.normal(0, 0.003)
        t = secs(0.09)
        h = bp(rng.standard_normal(len(t)), 900, 3800) * np.exp(-t / 0.03) + 0.4 * np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.04)
        place(out, h * (0.35 + 0.65 * (i / (dur * rate))) * rng.uniform(0.7, 1), max(0, tt))
        k += 1
    return lp(out, 3500) / (np.max(np.abs(out)) + 1e-9) * vel


def brass(freq, dur, att=0.12, bright=0.35, seed=0):
    """Yumuşak savaş borusu bölümü (iki boru + oktav altı)."""
    a = horn(freq, dur, vib=0.003, bright=bright, seed=seed)
    b = horn(freq * 1.003, dur, vib=0.0035, bright=bright * 0.9, seed=seed + 1)
    c = horn(freq / 2, dur, vib=0.002, bright=bright * 0.7, seed=seed + 2)
    out = a + b * 0.8 + c * 0.6
    out *= attack(len(out), att)
    return out / (np.max(np.abs(out)) + 1e-9)


# ---------------------------------------------------------------- v2 müzik: hafif savaş/strateji marşı + gerilim katmanı
WBPM = 84
WBEAT = 60.0 / WBPM
WBAR = 4 * WBEAT
WBARS = 32
WLOOP = WBARS * WBAR
WCH = {'Dm': ['D', 'F', 'A'], 'Bb': ['Bb', 'D', 'F'], 'F': ['F', 'A', 'C'], 'C': ['C', 'E', 'G'],
       'Gm': ['G', 'Bb', 'D'], 'A': ['A', 'C#', 'E'], 'Am': ['A', 'C', 'E']}
WPROG = (['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Dm', 'Gm', 'A']
         + ['Dm', 'F', 'C', 'Dm', 'Bb', 'F', 'Gm', 'A']
         + ['Bb', 'C', 'Dm', 'Am', 'Bb', 'C', 'A', 'A']
         + ['Dm', 'Dm', 'Bb', 'C', 'Gm', 'Dm', 'A', 'Dm'])
# boru ezgisi (B bölümü) ve gerilim bölümü yükselen motif
WMEL_B = [[('A4', 2), ('D5', 1), ('C5', 1)], [('A4', 3), (None, 1)], [('F4', 1.5), ('G4', 0.5), ('A4', 2)], [('G4', 4)],
          [('F4', 2), ('D4', 1), ('F4', 1)], [('A4', 3), (None, 1)], [('Bb4', 2), ('A4', 1), ('G4', 1)], [('A4', 4)]]
WMEL_D = [[('D5', 2), ('C5', 1), ('A4', 1)], [('D5', 3), (None, 1)], [('F5', 2), ('E5', 1), ('D5', 1)], [('E5', 4)],
          [('D5', 2), ('Bb4', 1), ('G4', 1)], [('A4', 2), ('D5', 2)], [('C#5', 2), ('E5', 2)], [('D5', 4)]]


def wnotes(ch, octave):
    out = []
    root = NOTE_IDX[WCH[ch][0]]
    for nn in WCH[ch]:
        o = octave + (1 if NOTE_IDX[nn] < root else 0)
        out.append(f'{nn}{o}')
    return out


def _master(L, N, peak=0.7, lpf=7000):
    ir = reverb_ir(2.6, 2600, seed=11, stereo=True)
    wet = np.stack([fftconvolve(L[:, c], ir[:, c])[:len(L)] for c in range(2)], axis=1)
    L = L * 0.82 + wet * 0.36
    out = loopify(L, N)
    out = loop_filter(out, lambda z: lp(z, lpf, 2))
    out = loop_filter(out, lambda z: hp(z, 35, 2))
    out /= np.max(np.abs(out)) + 1e-9
    out = tape(out * 0.95, 1.3)
    out /= np.max(np.abs(out)) + 1e-9
    return out * peak


def render_war_music():
    """İki senkron döngü: 'main' (sakin, stratejik marş) ve 'tension' (savaşta eklenen davul/yay/boru katmanı)."""
    rng = np.random.default_rng(84)
    N = int(round(WLOOP * SR))
    n = N + int(6 * SR)
    M = np.zeros((n, 2))
    T = np.zeros((n, 2))
    for bi, ch in enumerate(WPROG):
        t0 = bi * WBAR
        sec = bi // 8                       # 0: giriş, 1: boru ezgisi, 2: yükseliş, 3: ana tema
        lo = wnotes(ch, 3)
        root2 = WCH[ch][0] + '2'
        # --- ana katman
        # çello/kontrbas ostinato: sekizlik, vurgulu (marş nabzı)
        pat = [1, 0.55, 0.75, 0.55, 0.95, 0.55, 0.75, 0.6]
        for k, vel in enumerate(pat):
            if sec == 0 and bi < 2 and k % 2:
                continue
            nm = root2 if k not in (3, 7) else wnotes(ch, 2)[2]
            place(M, pan(strings(hz(nm), WBEAT * 0.42, att=0.012, rel=0.12, bright=0.25, seed=bi * 8 + k), -0.15),
                  t0 + k * WBEAT / 2 + rng.normal(0, 0.004), 0.16 * vel)
        # yaylı/koro dokusu (uzun akor)
        chord = choir([hz(x) for x in lo], WBAR * 0.97, att=1.2, rel=1.2, seed=bi, vowel='o' if sec < 2 else 'a')
        place(M, pan(chord, 0.1), t0, 0.07 if sec == 0 else 0.09)
        # davullar: 1 ve 3'te savaş davulu, aralarda hafif deri
        dv = 0.6 if sec == 0 else 0.85
        place(M, pan(war_drum(1.0, seed=bi), -0.05), t0, 0.32 * dv)
        place(M, pan(war_drum(0.7, seed=bi + 3, f0=92, f1=58, dur=0.7), 0.05), t0 + 2 * WBEAT, 0.24 * dv)
        if sec >= 1:
            place(M, pan(frame_drum(0.6, seed=bi + 5, f0=140, f1=90, dur=0.3), 0.25), t0 + 3.5 * WBEAT, 0.12)
        # boru ezgisi
        mel = WMEL_B[bi - 8] if sec == 1 else (WMEL_D[bi - 24] if sec == 3 else None)
        if mel:
            tt = t0
            for nm, d in mel:
                if nm:
                    place(M, pan(brass(hz(nm), d * WBEAT * 0.96, seed=bi), -0.25), tt, 0.13)
                tt += d * WBEAT
        # yükseliş bölümü: yaylılar yukarı tırmanır (orta düzey gerilim)
        if sec == 2:
            for k in range(4):
                nm = wnotes(ch, 4)[k % 3]
                place(M, pan(strings(hz(nm), WBEAT * 0.9, att=0.05, rel=0.2, bright=0.45, seed=bi * 4 + k), 0.3),
                      t0 + k * WBEAT, 0.07 + 0.01 * (bi - 16))
        # --- gerilim katmanı (savaş sırasında açılır)
        for k in range(16):  # onaltılık küçük davul
            if k % 4 == 0:
                continue
            place(T, pan(frame_drum(rng.uniform(0.5, 0.9), seed=bi * 16 + k, f0=150, f1=100, dur=0.22), 0.3 if k % 2 else -0.3),
                  t0 + k * WBEAT / 4 + rng.normal(0, 0.003), 0.1)
        place(T, pan(war_drum(1.0, seed=bi + 40, f0=70, f1=40, dur=1.3), 0), t0 + 1 * WBEAT, 0.28)
        place(T, pan(war_drum(0.9, seed=bi + 41, f0=70, f1=40, dur=1.3), 0), t0 + 3 * WBEAT, 0.26)
        # yaylı tremolo (akorun üst sesleri)
        for k in range(16):
            nm = wnotes(ch, 4)[(k // 4) % 3]
            place(T, pan(strings(hz(nm), WBEAT / 4 * 0.8, att=0.006, rel=0.05, bright=0.5, seed=bi * 32 + k), 0.35),
                  t0 + k * WBEAT / 4, 0.05)
        # her 4 ölçüde bir boru vurgusu ve trampet crescendosu
        if bi % 4 == 0:
            place(T, pan(brass(hz(wnotes(ch, 3)[0]), WBEAT * 1.6, att=0.05, bright=0.5, seed=bi + 7), -0.2), t0, 0.16)
        if bi % 4 == 3:
            place(T, pan(snare_roll(WBAR, 1.0, seed=bi), 0.15), t0, 0.12)
    return _master(M, N, 0.7), _master(T, N, 0.6)


# ---------------------------------------------------------------- ortam döngüleri (mevsim)
AMB_LOOP = 48.0


def gust_env(N, rate, seed, rise=(1.2, 3.0), fall=(2.5, 6.0), lo=0.15):
    """Döngüye oturan esinti zarfı: rastgele zamanlarda hızlı kabarıp yavaş sönen dalgalar (0..1)."""
    rng = np.random.default_rng(seed)
    dur = N / SR
    env = np.full(N, lo)
    t = rng.uniform(0, 2)
    while t < dur:
        r = rng.uniform(*rise)
        f = rng.uniform(*fall)
        a = rng.uniform(0.45, 1.0)
        n = int((r + f) * SR)
        tt = np.arange(n) / SR
        shape = np.where(tt < r, (1 - np.cos(np.pi * tt / r)) / 2, np.exp(-(tt - r) / (f / 3)))
        idx = (int(t * SR) + np.arange(n)) % N          # döngü başına sarar
        env[idx] = np.maximum(env[idx], lo + (1 - lo) * a * shape)
        t += r + f * rng.uniform(0.35, 1.0) + rng.exponential(1 / rate)
    return env


def amb_wind(kind):
    """Rüzgâr: gövde uğultusu + esintiyle perdesi yükselen rezonans + yaprak hışırtısı + aralıktan ıslık.
    Esinti geldiğinde ses hem yükselir hem incelir, sağ-sol arasında gezinir; sonra yavaşça yatışır."""
    N = int(AMB_LOOP * SR)
    seed = {'soft': 1, 'warm': 2, 'gusty': 3, 'cold': 4, 'blizzard': 5}[kind]
    cfg = {
        'soft': dict(lo=240, hi=820, q=2.6, bed=520, rate=0.09, rustle=0.55, whistle=0.0, snow=0.0, level=0.55),
        'warm': dict(lo=200, hi=640, q=2.2, bed=420, rate=0.06, rustle=0.45, whistle=0.0, snow=0.0, level=0.45),
        'gusty': dict(lo=230, hi=1150, q=3.2, bed=650, rate=0.3, rustle=0.8, whistle=0.12, snow=0.0, level=0.65),
        'cold': dict(lo=320, hi=1500, q=5.0, bed=700, rate=0.12, rustle=0.0, whistle=0.5, snow=0.15, level=0.62),
        'blizzard': dict(lo=300, hi=1600, q=3.4, bed=1500, rate=0.25, rustle=0.0, whistle=0.35, snow=0.6, level=0.75),
    }[kind]
    gust = gust_env(N, cfg['rate'], seed * 7)
    panc = smooth_rand(N, 0.05, seed * 7 + 1, -0.7, 0.7)            # esintinin yönü yavaşça gezinir
    out = np.zeros((N, 2))
    for c in range(2):
        nz = pink(N, seed * 10 + c)
        side = (1 - panc) / 2 if c == 0 else (1 + panc) / 2
        gc = gust * (0.55 + 0.9 * side)
        # gövde: alçak uğultu, esintiyle kabarır
        bed = loop_filter(nz, lambda z: lp(z, cfg['bed'], 2))
        body = bed * (0.35 + 0.8 * gc)
        # rezonans: esinti hızlandıkça perde yükselir (gerçek rüzgârın 'uuu-uUU' yükselişi)
        cen = cfg['lo'] + (cfg['hi'] - cfg['lo']) * (0.15 + 0.85 * gc) * smooth_rand(N, 0.12, seed * 10 + 3 + c, 0.8, 1.1)
        res = sweep_bp(nz, cen, cfg['q']) * (0.25 + 1.1 * gc ** 1.3)
        x = body * 0.7 + res * 0.9
        if cfg['rustle'] > 0:  # yaprak/çim hışırtısı: hızlı titreşimli, esintiyle gelir
            rs = loop_filter(pink(N, seed * 10 + 40 + c), lambda z: bp(z, 1800, 5200))
            flutter = 0.55 + 0.45 * smooth_rand(N, 14, seed * 10 + 41 + c, 0, 1)
            x += rs * flutter * gc ** 1.8 * cfg['rustle'] * 0.5
        if cfg['whistle'] > 0:  # kayalık/çatı aralığından ince ıslık, yalnız sert esintide
            cw = cfg['hi'] * (1.0 + 0.7 * gc) * smooth_rand(N, 0.1, seed * 10 + 9 + c, 0.92, 1.08)
            wh = sweep_bp(pink(N, seed * 10 + 20 + c), cw, 22)
            x += wh * cfg['whistle'] * np.clip((gc - 0.45) / 0.55, 0, 1) ** 1.5 * 2.2
        if cfg['snow'] > 0:  # savrulan kar taneleri: ince kumlu hışırtı
            sn = loop_filter(pink(N, seed * 10 + 60 + c), lambda z: bp(z, 2500, 6500))
            x += sn * cfg['snow'] * (0.3 + gc) * 0.35
        out[:, c] = x
    out = loop_filter(out, lambda z: lp(z, 6500, 2))
    out = loop_filter(out, lambda z: hp(z, 40, 2))
    out /= np.max(np.abs(out)) + 1e-9
    return tape(out * 0.9, 1.15) * cfg['level']


def amb_sea():
    """Kıyıya vuran dalgalar: uzak sörf uğultusu + yaklaşan kabarma + kırılma + çakıl/köpük geri çekilmesi."""
    N = int(AMB_LOOP * SR)
    rng = np.random.default_rng(321)
    out = np.zeros((N, 2))
    for c in range(2):   # uzak, sürekli sörf yatağı
        bed = loop_filter(pink(N, 300 + c), lambda z: lp(z, 420, 2))
        out[:, c] += bed * (0.45 + 0.2 * smooth_rand(N, 0.08, 302 + c, 0, 1))
    t = rng.uniform(0, 1.5)
    while t < AMB_LOOP:
        big = rng.uniform(0.55, 1.0)
        p = rng.uniform(-0.6, 0.6)
        swell_d = rng.uniform(1.8, 2.8)
        wash_d = rng.uniform(3.0, 4.6)
        L = swell_d + wash_d
        n = int(L * SR)
        tt = np.arange(n) / SR
        w = np.zeros(n)
        # yaklaşan kabarma: alçak, yükselen
        sw = lp(rng.standard_normal(n), 380) * np.clip(tt / swell_d, 0, 1) ** 2.2 * np.clip((swell_d + 1.2 - tt) / 1.2, 0, 1)
        # dalga tepesinin kıvrılması: kırılmadan hemen önce yükselen ince hışırtı
        curl = bp(rng.standard_normal(n), 900, 3000) * np.clip((tt - (swell_d - 0.9)) / 0.9, 0, 1) ** 2 * np.clip((swell_d + 0.3 - tt) / 0.3, 0, 1)
        w += curl * 0.35
        w += sw * 0.8
        # kırılma: geniş bantlı, hızlı atak
        tb = np.clip(tt - swell_d, 0, None)
        brk = bp(rng.standard_normal(n), 250, 3800) * (tt >= swell_d) * (1 - np.exp(-tb / 0.22)) * np.exp(-tb / 1.0)
        w += brk * 1.1
        # geri çekilen köpük: tiz hışırtı, yavaşça kurur
        foam = bp(rng.standard_normal(n), 1600, 5500) * (tt >= swell_d) * (1 - np.exp(-tb / 0.3)) * np.exp(-tb / 1.8)
        w += foam * 0.45
        # çakıl tıkırtısı: geri çekilmede seyrelen küçük taneler
        nb = int(120 * big)
        for k in range(nb):
            ti = swell_d + 0.6 + rng.exponential(1.1)
            if ti >= L - 0.05:
                continue
            g = secs(0.012)
            click = np.sin(2 * np.pi * rng.uniform(1800, 4000) * g) * np.exp(-g / 0.002)
            i0 = int(ti * SR)
            w[i0:i0 + len(click)] += click[: max(0, min(len(click), n - i0))] * rng.uniform(0.03, 0.12) * np.exp(-(ti - swell_d) / 2)
        w *= np.clip((L - tt) / 1.6, 0, 1) ** 1.5        # dalganın sonu yavaşça söner (kesik yok)
        w *= big / (np.max(np.abs(w)) + 1e-9)
        st = pan(w, p)
        idx = (int(t * SR) + np.arange(n)) % N
        out[idx] += st * 0.9
        t += rng.uniform(5.0, 8.5)
    out = loop_filter(out, lambda z: lp(z, 6000, 2))
    out = loop_filter(out, lambda z: hp(z, 30, 2))
    out /= np.max(np.abs(out)) + 1e-9
    return tape(out * 0.85, 1.1) * 0.6


def amb_rain():
    """Hafif yağmur: yumuşak hışırtı yatağı + binlerce küçük boğuk damla + çatı/yaprak tıkırtısı."""
    N = int(AMB_LOOP * SR)
    rng = np.random.default_rng(77)
    out = np.zeros((N, 2))
    for c in range(2):
        bed = loop_filter(pink(N, 70 + c), lambda z: bp(z, 400, 3200))
        out[:, c] += bed * (0.55 + 0.25 * smooth_rand(N, 0.05, 71 + c, 0, 1))
    t = secs(0.03)
    for i in range(int(AMB_LOOP * 70)):
        f = rng.uniform(1400, 4200)
        d = np.sin(2 * np.pi * f * t * (1 - 0.4 * t / 0.03)) * np.exp(-t / rng.uniform(0.003, 0.008))
        pos = rng.uniform(0, AMB_LOOP)
        p = rng.uniform(-0.8, 0.8)
        g = rng.uniform(0.05, 0.25) ** 1.5
        i0 = int(pos * SR)
        j = min(N, i0 + len(d))
        out[i0:j] += pan(d[: j - i0], p) * g
    out = loop_filter(out, lambda z: lp(z, 4800, 2))
    out /= np.max(np.abs(out)) + 1e-9
    return tape(out * 0.8, 1.1) * 0.5


def amb_battle():
    """Uzak savaş uğultusu: formantlı kalabalık mırıltısı + boğuk metal şakırtı + seyrek bağırış (çok düşük, arka plan)."""
    L = 24.0
    N = int(L * SR)
    rng = np.random.default_rng(99)
    out = np.zeros((N + int(2 * SR), 2))
    # kalabalık: formant bantlarından geçmiş gürültü, düzensiz kabarma
    for c in range(2):
        nz = pink(N, 90 + c)
        crowd = sum(a * loop_filter(nz, lambda z, lo=lo, hi=hi: bp(z, lo, hi)) for lo, hi, a in
                    [(250, 520, 1.0), (600, 1100, 0.6), (1300, 2200, 0.25)])
        crowd *= 0.5 + 0.5 * smooth_rand(N, 0.6, 93 + c, 0.2, 1)
        out[:N, c] += crowd * 0.5
    for i in range(int(L * 5)):
        pos = rng.uniform(0, L)
        v = rng.integers(0, 6)
        place(out, pan(sfx_sword(int(v)) * 0.8, rng.uniform(-0.7, 0.7)), pos, rng.uniform(0.15, 0.45))
    for i in range(int(L * 0.8)):
        pos = rng.uniform(0, L)
        place(out, pan(voice_shout(int(rng.integers(0, 50)), far=True), rng.uniform(-0.6, 0.6)), pos, rng.uniform(0.12, 0.3))
    o = loopify(out, N)
    o = loop_filter(o, lambda z: lp(z, 2600, 2))
    o /= np.max(np.abs(o)) + 1e-9
    return tape(o * 0.85, 1.2) * 0.55


# ---------------------------------------------------------------- savaş sesleri: kılıç, kalkan, asker
def voice_shout(seed, far=False, kind='hah'):
    """Asker nidası / iniltisi: perde kaymalı nefesli ses + 'a/o/e' formantları (insansı ama yumuşak)."""
    rng = np.random.default_rng(seed)
    dur = rng.uniform(0.22, 0.45) if kind == 'hah' else rng.uniform(0.5, 0.9)
    t = secs(dur)
    f0 = rng.uniform(105, 165)
    contour = f0 * (1 + 0.18 * np.exp(-t / 0.08) - 0.12 * t / dur)
    ph = 2 * np.pi * np.cumsum(contour * (1 + 0.01 * rng.standard_normal(len(t)).cumsum() / 300)) / SR
    src = np.zeros_like(t)
    vowel = [(730, 1090, 2440), (570, 840, 2410), (660, 1700, 2400)][rng.integers(0, 3)]
    for k in range(1, 45):
        fk = contour.mean() * k
        if fk > 3500:
            break
        g = sum(np.exp(-((fk - fc) / 120) ** 2 / 2) * a for fc, a in zip(vowel, (1, 0.5, 0.15))) + 0.03
        src += g * np.sin(k * ph) / k ** 0.5
    breath = bp(rng.standard_normal(len(t)), 500, 2600) * 0.25
    envl = attack(len(t), 0.02) * np.clip((dur - t) / (dur * 0.6), 0, 1) ** 1.5
    out = (src / (np.max(np.abs(src)) + 1e-9) + breath) * envl
    out = lp(out, 1800 if far else 2800)
    return out / (np.max(np.abs(out)) + 1e-9)


def sfx_clash(v):
    """Kılıç-kılıç çarpışması: kısa inharmonik çelik çınlaması (tizi yumuşatılmış) + temas sürtünmesi."""
    rng = np.random.default_rng(100 + v)
    b = mix_to(0.9)
    f = rng.uniform(1100, 1700)
    t = secs(0.6)
    ring = sum(a * np.sin(2 * np.pi * f * r * t + rng.uniform(0, 6)) * np.exp(-t / dd)
               for r, a, dd in [(1, 1, 0.12), (1.47, 0.6, 0.09), (2.09, 0.35, 0.06), (2.76, 0.2, 0.04), (0.53, 0.3, 0.1)])
    ring *= attack(len(t), 0.001)
    place(b, ring, 0.004, 0.42)
    scrape = noise(0.09, 1500, 4500, seed=v) * np.exp(-secs(0.09) / 0.025)
    place(b, scrape, 0, 0.35)
    place(b, wood(260 + 40 * v, 0.1, seed=v, soft=0.8), 0, 0.3)
    return finish_sfx(b, peak=0.34, cutoff=4200, rv=0.1, t60=0.8, seed=v)


def sfx_shield(v):
    """Kalkana darbe: tok ahşap gövde + demir umbo halkası."""
    rng = np.random.default_rng(200 + v)
    b = mix_to(0.7)
    place(b, war_drum(1.0, seed=v, f0=190 + 30 * v, f1=120, dur=0.3), 0, 0.7)
    place(b, wood(300 + 50 * v, 0.18, seed=v, soft=1.4), 0.002, 0.6)
    t = secs(0.35)
    rim = sum(a * np.sin(2 * np.pi * rng.uniform(600, 800) * r * t) * np.exp(-t / dd)
              for r, a, dd in [(1, 1, 0.08), (2.3, 0.4, 0.05)])
    place(b, rim, 0.003, 0.18)
    return finish_sfx(b, peak=0.34, cutoff=2600, rv=0.08, seed=v)


def sfx_grunt(v):
    b = mix_to(0.9)
    place(b, voice_shout(300 + v, far=False, kind='hah'), 0, 1.0)
    return finish_sfx(b, peak=0.22, cutoff=2600, rv=0.1, seed=v)


def sfx_warcry(v):
    """Birliğe saldırı emri: kısa toplu 'hey!' haykırışı (birkaç ses, uzak)."""
    b = mix_to(1.4)
    rng = np.random.default_rng(400 + v)
    for k in range(5):
        place(b, pan(voice_shout(500 + v * 10 + k, far=True, kind='cry'), 0)[:, 0], rng.uniform(0, 0.08), rng.uniform(0.5, 0.9))
    return finish_sfx(b, peak=0.3, cutoff=2200, rv=0.18, t60=1.2, seed=v)


def sfx_volley(v):
    """Ok yağmuru: çok sayıda okun tek, yumuşak 'fşşş' dalgası (tek tek vın yerine) + uzak yay telleri."""
    rng = np.random.default_rng(600 + v)
    b = mix_to(1.6)
    for k in range(14):
        d = rng.uniform(0.25, 0.45)
        t = secs(d)
        f0 = rng.uniform(900, 1500)
        cen = f0 * (1.25 - 0.5 * t / d)
        w = sweep_bp(rng.standard_normal(len(t)), cen, 6) * np.sin(np.pi * t / d) ** 2
        place(b, w, rng.uniform(0, 0.35), rng.uniform(0.25, 0.5))
    for k in range(4):
        place(b, wood(rng.uniform(140, 200), 0.1, seed=v * 4 + k, soft=1.5), rng.uniform(0, 0.15), 0.12)
    return finish_sfx(b, peak=0.3, cutoff=3000, rv=0.12, seed=v)

# ---------------------------------------------------------------- yazma
def write_wav(path, x):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    wavfile.write(path, SR, (np.clip(x, -1, 1) * 32767).astype(np.int16))


def ffmpeg(args):
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y'] + args, check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', choices=['sfx', 'music', 'amb'])
    a = ap.parse_args()
    if not shutil.which('ffmpeg'):
        sys.exit('ffmpeg bulunamadı (PATH)')
    os.makedirs(os.path.join(OUT, 'sfx'), exist_ok=True)
    index_path = os.path.join(OUT, 'index.json')
    index = json.load(open(index_path, encoding='utf-8')) if os.path.exists(index_path) else {}

    if a.only in (None, 'sfx'):
        for f in os.listdir(os.path.join(OUT, 'sfx')):
            os.remove(os.path.join(OUT, 'sfx', f))
        sfx_index = {}
        jobs = [(name, fn, v) for name, (fn, cnt) in SFX.items() for v in range(cnt)]
        jobs += [('season_' + s, lambda v, s=s: sfx_season(s), 0) for s in SEASONS]
        for name, spec in SFX_LATE.items():
            fname, cnt = spec.split(':')
            jobs += [(name, globals()[fname], v) for v in range(int(cnt))]
        for name, fn, v in jobs:
            x = fn(v)
            wav = os.path.join(TMP, f'{name}_{v}.wav')
            write_wav(wav, x)
            ffmpeg(['-i', wav, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '96k',
                    os.path.join(OUT, 'sfx', f'{name}_{v}.mp3')])
            sfx_index[name] = sfx_index.get(name, 0) + 1
            print(f'  sfx {name}_{v}  {len(x) / SR:.2f}s')
        index['sfx'] = sfx_index

    def stereo_out(name, x):
        wav = os.path.join(TMP, name + '.wav')
        write_wav(wav, x)
        ffmpeg(['-i', wav, '-c:a', 'libvorbis', '-q:a', '3', os.path.join(OUT, name + '.ogg')])
        ffmpeg(['-i', wav, '-c:a', 'aac', '-b:a', '112k', os.path.join(OUT, name + '.m4a')])

    if a.only in (None, 'music'):
        print('  savaş/strateji müziği üretiliyor...')
        main_, tens = render_war_music()
        stereo_out('music_main', main_)
        stereo_out('music_tension', tens)
        index['music'] = {'main': {'loopSec': round(WLOOP, 6), 'bpm': WBPM, 'bars': WBARS},
                          'tension': {'loopSec': round(WLOOP, 6), 'syncWith': 'main'}}
        print(f'  music_main + music_tension  {WLOOP:.2f}s döngü')

    if a.only in (None, 'amb'):
        amb = {}
        for kind in ('soft', 'warm', 'gusty', 'cold', 'blizzard'):
            stereo_out(f'amb_wind_{kind}', amb_wind(kind))
            amb[f'wind_{kind}'] = AMB_LOOP
            print(f'  amb wind_{kind}')
        stereo_out('amb_sea', amb_sea())
        amb['sea'] = AMB_LOOP
        print('  amb sea')
        stereo_out('amb_rain', amb_rain())
        amb['rain'] = AMB_LOOP
        print('  amb rain')
        stereo_out('amb_battle', amb_battle())
        amb['battle'] = 24.0
        print('  amb battle')
        index['amb'] = amb

    with open(index_path, 'w', encoding='utf-8') as f:
        json.dump(index, f, ensure_ascii=False, indent=1)
    print('tamam ->', OUT)


if __name__ == '__main__':
    main()
