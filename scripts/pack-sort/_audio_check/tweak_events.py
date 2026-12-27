#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Dev probe for the round-3 event cues: build in memory and print diagnostics.

Usage:
    python -B scripts/pack-sort/_audio_check/tweak_events.py [event_alert.wav ...]

Nothing is written to wwwroot; this is only a tuning aid.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import generate_audio as ga  # noqa: E402


def db(x: float) -> float:
    return 20.0 * np.log10(max(float(x), 1e-12))


def rms(a: np.ndarray) -> float:
    return float(np.sqrt(np.mean(np.square(a))))


def probe(name: str) -> None:
    y = ga.BUILDERS[name]()
    ch, n = y.shape
    mono = y.mean(axis=0)
    dur = n / ga.SR
    peak = float(np.max(np.abs(y)))
    print(f"\n=== {name}  dur {dur:.3f}s  ch {ch}  peak {db(peak):.2f} dBFS  RMS(ch) {db(rms(y)):.2f}  "
          f"RMS(mono) {db(rms(mono)):.2f}  crest {db(peak) - db(rms(y)):.2f}  start/end {np.abs(y[:, 0]).max():.1e}/{np.abs(y[:, -1]).max():.1e}")
    if ch == 2:
        lr, rr = rms(y[0]), rms(y[1])
        corr = float(np.corrcoef(y[0], y[1])[0, 1])
        print(f"    L {db(lr):.2f}  R {db(rr):.2f}  bal(L-R) {db(lr) - db(rr):+.2f} dB  corr {corr:.3f}")
    spec = np.abs(np.fft.rfft(mono * np.hanning(n))) ** 2
    f = np.fft.rfftfreq(n, 1.0 / ga.SR)
    tot = spec.sum() + 1e-30
    cent = float((f * spec).sum() / tot)
    lo = spec[f < 250].sum() / tot
    mid = spec[(f >= 250) & (f < 4000)].sum() / tot
    hi = spec[f >= 4000].sum() / tot
    print(f"    centroid {cent:.0f} Hz  bands lo/mid/hi {100*lo:.0f}/{100*mid:.0f}/{100*hi:.0f} %")
    for lo_f, hi_f, tag in [(22.0, 250.0, "HP250"), (250.0, 1000.0, "250-1k"), (1000.0, 4000.0, "1k-4k"),
                            (4000.0, 12000.0, "4k-12k"), (1000.0, 20000.0, "HP1k")]:
        band = ga.fft_bandpass(mono, lo_f, hi_f, order=2)
        print(f"    band {tag:<7} RMS {db(rms(band)):7.2f} dBFS  peak {db(np.max(np.abs(band))):7.2f}", end="")
    print()
    idx = np.flatnonzero(np.abs(mono) > 0.02 * float(np.max(np.abs(mono))))
    print(f"    onset {1000.0 * idx[0] / ga.SR:.1f} ms  tail(last > 2% peak) {1000.0 * idx[-1] / ga.SR:.0f} ms")
    print(f"    head1ms peak {db(np.max(np.abs(y[:, : int(0.001 * ga.SR)]))):.1f} dBFS  tail2ms peak {db(np.max(np.abs(y[:, -int(0.002 * ga.SR):]))):.1f} dBFS")
    win = int(0.05 * ga.SR)
    nb = n // win
    vals = [db(rms(y[:, i * win:(i + 1) * win])) for i in range(nb)]
    print("    50ms RMS: " + " ".join(f"{v:.1f}" for v in vals))
    # time to fall -20 / -30 dB below the peak envelope (sustained, over 10 ms RMS)
    w10 = int(0.010 * ga.SR)
    env = np.sqrt(np.convolve(mono ** 2, np.ones(w10) / w10, mode="same"))
    pk = env.max()
    for drop in (20.0, 30.0):
        below = np.flatnonzero(env > pk * 10 ** (-drop / 20.0))
        print(f"    t(-{drop:.0f} dB) {below[-1] / ga.SR:.3f} s", end="")
    print()


if __name__ == "__main__":
    names = sys.argv[1:] or ["event_alert.wav", "event_bonus.wav", "event_fail.wav"]
    for nm in names:
        probe(nm)
