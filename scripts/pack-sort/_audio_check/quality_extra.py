#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Extra mix-quality checks on the written WAVs (read back with stdlib wave).

Prints, per file: peak time, L/R RMS balance and correlation, band-split RMS
(<250 Hz, 250-1k, 1k-4k, 4k-12k, >1k), 50 ms RMS profile and the time by which
the 10 ms RMS envelope has fallen 20/30 dB below its maximum.

Usage:  python -B scripts/pack-sort/_audio_check/quality_extra.py
"""
from __future__ import annotations

import sys
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
AUDIO_DIR = ROOT / "wwwroot" / "pack-sort" / "audio"
sys.path.insert(0, str(HERE.parent))
import generate_audio as ga  # noqa: E402


def read_wav(path: Path):
    with wave.open(str(path), "rb") as w:
        ch, sw, sr, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
        raw = w.readframes(n)
    assert sw == 2
    x = np.frombuffer(raw, dtype="<i2").astype(float).reshape(-1, ch).T / 32768.0
    return x, sr


def db(v) -> float:
    return 20.0 * float(np.log10(max(float(v), 1e-12)))


def rms(a) -> float:
    return float(np.sqrt(np.mean(np.square(a))))


def main() -> int:
    ok = True
    for name in ga.FILES:
        path = AUDIO_DIR / name
        y, sr = read_wav(path)
        ch, n = y.shape
        mono = y.mean(axis=0)
        dur = n / sr
        spec = np.abs(np.fft.rfft(mono * np.hanning(n))) ** 2
        f = np.fft.rfftfreq(n, 1.0 / sr)
        tot = spec.sum() + 1e-30
        cen = float((f * spec).sum() / tot)
        c, s = np.unravel_index(int(np.argmax(np.abs(y))), y.shape)
        print(f"\n{name}  {dur:.3f}s  {ch}ch  peak {db(np.abs(y).max()):.2f} dBFS @ {s / sr:.4f}s (ch {c})  "
              f"RMS(ch) {db(rms(y)):.2f}  centroid {cen:.0f} Hz")
        if ch == 2:
            l, r = rms(y[0]), rms(y[1])
            corr = float(np.corrcoef(y[0], y[1])[0, 1])
            bal = db(l) - db(r)
            print(f"    L {db(l):.2f} dBFS  R {db(r):.2f} dBFS  balance(L-R) {bal:+.2f} dB  corr {corr:.3f}")
            if abs(bal) > 0.1:
                ok = False
        for lo_f, hi_f, tag in [(22.0, 250.0, "lo<250"), (250.0, 1000.0, "250-1k"), (1000.0, 4000.0, "1k-4k"),
                                (4000.0, 12000.0, "4k-12k"), (1000.0, 20000.0, ">1k")]:
            band = ga.fft_bandpass(mono, lo_f, hi_f, order=2)
            print(f"    {tag:<7} RMS {db(rms(band)):7.2f} dBFS  peak {db(np.abs(band).max()):7.2f} dBFS")
        w10 = int(0.010 * sr)
        env = np.sqrt(np.convolve(mono ** 2, np.ones(w10) / w10, mode="same"))
        pk = float(env.max())
        idx = np.flatnonzero(np.abs(mono) > 0.02 * float(np.abs(mono).max()))
        print(f"    onset (>2% peak) {1000 * idx[0] / sr:.1f} ms   last >2% {1000 * idx[-1] / sr:.0f} ms   "
              f"t(-20 dB) {np.flatnonzero(env > pk * 0.1)[-1] / sr:.3f}s   t(-30 dB) {np.flatnonzero(env > pk * 0.0316)[-1] / sr:.3f}s")
        win = int(0.05 * sr)
        vals = [db(rms(y[:, i * win:(i + 1) * win])) for i in range(n // win)]
        print("    50ms RMS: " + " ".join(f"{v:.1f}" for v in vals))
        nz = np.flatnonzero(np.abs(y).max(axis=0) > 0)
        print(f"    first/last non-zero sample: {nz[0]} / {nz[-1]} of {n - 1}   (edge samples zero: {bool(np.all(y[:, 0] == 0) and np.all(y[:, -1] == 0))})")
    print("\nbalance check:", "OK (all stereo cues within +/-0.1 dB)" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
