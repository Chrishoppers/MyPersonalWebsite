#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
PACKFLOW · Aurora Warehouse — procedural sound design for 智能包装分拣模拟
=========================================================================
Synthesises the 11 UI / game sound effects for the pack-sort feature entirely
from math (numpy + stdlib wave, no samples, no network, no scipy needed).
The 8 core cues (rounds 1-2) are unchanged; the last 3 are the AI dispatch
"突发事件" (sudden event) cues added in round 3.

Outputs (44.1 kHz, 16-bit PCM WAV, deterministic):
    wwwroot/pack-sort/audio/connect.wav         device linked / channel online
    wwwroot/pack-sort/audio/scan_ok.wav         barcode scan accepted
    wwwroot/pack-sort/audio/scan_error.wav      bad barcode / rejected scan
    wwwroot/pack-sort/audio/label_ok.wav        label pressed on box + sparkle
    wwwroot/pack-sort/audio/order_complete.wav  order packed — ka-ching reward
    wwwroot/pack-sort/audio/deduction.wav       money lost — sub drop + clank
    wwwroot/pack-sort/audio/settlement.wav      end-of-round fanfare
    wwwroot/pack-sort/audio/click.wav           soft UI tap
    wwwroot/pack-sort/audio/event_alert.wav     AI dispatch event triggered — tense alert cue
    wwwroot/pack-sort/audio/event_bonus.wav     AI dispatch event bonus credited — coin/chime rise
    wwwroot/pack-sort/audio/event_fail.wav      AI dispatch event expired / failed — soft let-down

Quality controls (enforced by `verify_all`):
    * every file is valid RIFF/WAVE, 44100 Hz, 16-bit, mono or stereo as designed
    * peak in the -2 .. -5 dBFS window (never above -1 dBFS, nothing clips)
    * first and last samples are exactly zero; cosine fade-in >= 2 ms
      (short transients 1.2-2 ms) and fade-out 30-400 ms
    * TPDF dither + rounding to int16, DC removed, sub-22 Hz rumble filtered out
    * no NaN/Inf before writing; every duration inside its target window
    * stereo cues are RMS-balanced (L/R within 0.05 dB); the two densest
      impacts (order_complete, deduction) pass through a look-ahead limiter
      before peak normalisation so their sustained body stays full

Usage:
    python scripts/pack-sort/generate_audio.py              # synth + verify + PNGs
    python scripts/pack-sort/generate_audio.py --verify-only # only inspect existing WAVs
    python scripts/pack-sort/generate_audio.py --skip-png    # synth + verify, no images

The script is deterministic: running it twice produces byte-identical WAV files.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
import wave
from pathlib import Path

import numpy as np

# ----------------------------------------------------------------------------
#  Constants / paths
# ----------------------------------------------------------------------------
SR = 44100
TWO_PI = 2.0 * math.pi
MASTER_SEED = 20261227

HERE = Path(__file__).resolve().parent          # .../scripts/pack-sort
ROOT = HERE.parents[1]                          # .../1  (ASP.NET site root)
AUDIO_DIR = ROOT / "wwwroot" / "pack-sort" / "audio"
CHECK_DIR = HERE / "_audio_check"
REPORT_PATH = CHECK_DIR / "report.json"
WAVE_PNG = CHECK_DIR / "waveforms.png"
SPEC_PNG = CHECK_DIR / "spectra.png"

FILES = [
    "connect.wav",
    "scan_ok.wav",
    "scan_error.wav",
    "label_ok.wav",
    "order_complete.wav",
    "deduction.wav",
    "settlement.wav",
    "click.wav",
    "event_alert.wav",
    "event_bonus.wav",
    "event_fail.wav",
]

#: Verification contract per sound.  `dur` is inclusive in seconds; `peak` is
#: dBFS; `ch` is required channel count (0 = either).
SPECS = {
    "connect.wav":        {"dur": (1.10, 1.40), "ch": 2, "peak": (-4.3, -2.4), "rms": (-20.0, -15.0), "desc": "device linked · rising chime + air + pad"},
    "scan_ok.wav":        {"dur": (0.28, 0.42), "ch": 1, "peak": (-4.7, -3.4), "rms": (-19.0, -15.5), "desc": "barcode accepted · crisp 2.76 kHz beep"},
    "scan_error.wav":     {"dur": (0.50, 0.70), "ch": 1, "peak": (-4.4, -3.2), "rms": (-13.0, -8.8),  "desc": "rejected · two descending low-mid buzz pulses"},
    "label_ok.wav":       {"dur": (0.42, 0.55), "ch": 2, "peak": (-4.2, -2.6), "rms": (-19.5, -14.0), "desc": "label applied · paper slap + C6-E6-G6 bells"},
    "order_complete.wav": {"dur": (1.50, 1.90), "ch": 2, "peak": (-3.2, -1.8), "rms": (-20.0, -15.5), "desc": "order packed · ka-ching coin arpeggio + thump"},
    "deduction.wav":      {"dur": (0.55, 0.75), "ch": 2, "peak": (-4.0, -2.4), "rms": (-18.0, -13.0), "desc": "money lost · 154→69 Hz sub drop + muted clank"},
    "settlement.wav":     {"dur": (2.80, 3.60), "ch": 2, "peak": (-3.6, -2.0), "rms": (-18.5, -13.5), "desc": "settlement fanfare · Cmaj7-Fmaj7-Gadd9-Cmaj9"},
    "click.wav":          {"dur": (0.06, 0.10), "ch": 1, "peak": (-6.0, -3.4), "rms": (-24.0, -18.0), "desc": "soft UI tap / tick", "head_1ms_max": -6.0},
    "event_alert.wav":    {"dur": (0.80, 1.40), "ch": 2, "peak": (-4.0, -2.4), "rms": (-19.5, -14.5), "desc": "AI dispatch event alert · tense A-minor di-di-DAA pulse + throb pad"},
    "event_bonus.wav":    {"dur": (0.80, 1.60), "ch": 2, "peak": (-3.8, -2.2), "rms": (-19.5, -14.5), "desc": "AI dispatch event bonus · F-major crystal rise + coin-rain tinkles"},
    "event_fail.wav":     {"dur": (0.50, 1.00), "ch": 2, "peak": (-4.5, -2.8), "rms": (-21.0, -15.8), "desc": "AI dispatch event expired · soft E5-C5-A4 let-down chime + falling breath"},
}

#: Master chain shared by every cue (see `finalize`): DC removal -> 22 Hz
#: subsonic high-pass -> stereo RMS balance trim -> optional look-ahead limiter
#: -> stereo balance trim again -> raised-cosine fades -> peak normalise ->
#: TPDF dither -> int16 (first/last sample forced to exact zero).
#:
#: Human-readable design notes (also written to _audio_check/report.json).
DESIGN = {
    "connect.wav": (
        "Warm D-add9 pad (D3 A3 D4 E4 F#4 A4, detuned L/R pairs, slow LFO + air) under a rising "
        "chime D5→A5→D6 (+ whisper-quiet A6) with stereo-detuned bell partials, a soft 106→84 Hz "
        "'link' sub thump, and an airy 360→3800 Hz whoosh swelling to ~0.32 s; 1.15 s hall IR "
        "(rt60 1.04, wet 0.215), 7.6 kHz high shelf -1.4 dB, 260 Hz +1 dB body lift."
    ),
    "scan_ok.wav": (
        "Retail scanner confirmation: 2760 Hz sine core with a 1.2 % activation scoop, 2 ms attack and "
        "two-stage decay (85 % slow 82 ms + 15 % fast 22 ms), lower harmonic body at 1380/920 Hz, "
        "quiet 2nd/3rd upper partials, 2.2 ms band-limited noise tick, 4.5 kHz high shelf -2.5 dB "
        "and 10.8 kHz smooth low-pass. Mono, dry."
    ),
    "scan_error.wav": (
        "Two descending buzzer pulses: 236→212 Hz then 198→176 Hz (71 ms gap). Each is a saw+square "
        "harmonic stack (odd square + 0.35/k saw, sub-octave 0.38, +2 % detuned companion 0.17) "
        "low-passed at 1.75 kHz, with a 720 Hz presence peak, softly tanh-saturated (1.15), a 31 Hz "
        "growl + 33 Hz roughness, band-limited grit and a 94 Hz thump under each onset; "
        "6 kHz shelf -4 dB, 9.5 kHz low-pass."
    ),
    "label_ok.wav": (
        "Paper slap: band-limited noise burst (0.95-5.6 kHz, 0.8 ms attack, 11.5 ms decay) with "
        "decorrelated stereo sides, cardboard body noise (160-900 Hz) + 188→118 Hz thud, a softer "
        "second press 30 ms later and a tiny paper flutter tail. Then a bright C6→E6→G6 (+C7) bell "
        "arpeggio (detuned stereo pairs) and C8/E8/G7 sparkle pings into a 0.60 s room IR "
        "(rt60 0.56, wet 0.145), 7.2 kHz shelf -2.0 dB."
    ),
    "order_complete.wav": (
        "Ka-ching: coin-mechanism clack + inharmonic pings (3140/4650/5890 Hz), 108→56 Hz thump, "
        "bright C6→E6→G6→C7 coin-bell arpeggio with inharmonic partials, a shimmering high answer "
        "(E7 C7 G7) and C8/G7/E8/C8 sparkle pings, Cmaj(add9) pad underneath, 5.2-12.5 kHz tremolo "
        "(7.5 Hz) shimmer bed and a rising 260→5200 Hz whoosh into a 1.30 s plate IR (rt60 1.12, "
        "wet 0.26); 7.8 kHz shelf -1.5 dB, look-ahead limiter (ceiling 62 %, 65 ms release), "
        "peak -2.2 dBFS; 2.5 ms fade-in / 340 ms fade-out."
    ),
    "deduction.wav": (
        "154→69 Hz exponential sub drop (sine + 2nd harmonic + soft tanh) doubled by an 8-harmonic "
        "low-passed saw layer (1.05 kHz) so it reads on small speakers; dark 3-voice stereo swell "
        "sliding down a tone (196→175 / 175→156 / 131→117 Hz, 1.05 kHz LP); 100→56 Hz thud; three "
        "muted inharmonic metallic clanks (448 Hz series, 8 partials, LP 4.8 kHz, 900-5000 Hz tick, "
        "panned L→R→centre, 117 ms apart) into a 0.62 s dark room IR (wet 0.20); 4.6 kHz shelf "
        "-2 dB, look-ahead limiter (ceiling 58 %, 55 ms release), peak -2.5 dBFS."
    ),
    "settlement.wav": (
        "Lush Cmaj7 → Fmaj7 → Gadd9 → Cmaj9 pad progression (6-7 voices per chord, detuned pairs, "
        "air + LFO) over warm bass roots, bell melody E5 G5 B5 C6 | A5 C6 E6 | D6 B5 G5 | "
        "E6 G6 C7 D6, a 350→6500 Hz swell into the last chord, high tremolo shimmer bed, "
        "C8/G7/E8/C8/D8/G8 sparkle pings on the climax, and a 1.50 s hall IR (rt60 1.45, wet 0.25), "
        "7.9 kHz shelf -1.5 dB, 190 Hz +1.4 dB body lift, 5 ms fade-in / 400 ms fade-out."
    ),
    "click.wav": (
        "Soft UI tap: 1.7-5.2 kHz noise tick (~2.8 ms), 1550 Hz + 775 Hz damped tonal blip and a "
        "tiny 180 Hz body thump, 7.5 kHz low-pass + 4 kHz high shelf -3 dB so it reads as a soft "
        "tactile 'tock', not a hard click; 1.2 ms fade-in / 30 ms fade-out, peak -4.0 dBFS. Mono."
    ),
    "event_alert.wav": (
        "Round-3 AI dispatch 'event triggered' cue, tense but never harsh: throbbing A-minor pad "
        "(A2 E3 A3 C4, 7.2 Hz throb, 1.04 s, gain 0.36) + five soft descending heartbeat sub pulses "
        "(84→60 Hz on 0.21 s beats, fading out) + urgent 'di-di-DAA' motif — two staccato A5 "
        "dispatch-synth pings (0.030 / 0.128 s, panned left/right) landing on a held C6 with soft "
        "E6 and A4 body (0.232 s), reedy ALERT_PARTIALS, stereo-detuned pairs + 520→4600 Hz uplink "
        "whoosh swelling under the hit + 3.2-9 kHz tremolo 'radar' shimmer tail (0.22-0.88 s) + "
        "quiet band-limited countdown ticks (0.455-0.875 s); 1.05 s hall IR (rt60 0.95, wet 0.205), "
        "7 kHz shelf -2.2 dB, 300 Hz +1 dB body lift, look-ahead limiter (ceiling 0.80, 70 ms "
        "release, +1.3 dB glue), peak -2.8 dBFS, 3.5 ms fade-in / 220 ms fade-out."
    ),
    "event_bonus.wav": (
        "Round-3 AI dispatch 'event reward credited' cue, deliberately different from "
        "order_complete (no register clack, no 108→56 Hz thump, F major not C, faster and lighter): "
        "light Fmaj9 pad (F3 A3 C4 E4 G4) + soft F2 bass root + two tiny inharmonic coin-tray "
        "'tinks' (3.26 kHz series) + fast rising crystal arpeggio F5→A5→C6→F6→A6→C7 (glassy SPARK_BELL "
        "partials, 0.040-0.366 s) + high F6/A6/C7 'confirmed' answer (0.47-0.58 s) + eight-ping "
        "coin-rain tinkle cascade (3.7-6.4 kHz inharmonic metal with tiny noise ticks, "
        "0.485-0.985 s) + C8/A7/D8/C8 crystal sparkle pings + 6-13.5 kHz tremolo shimmer bed + "
        "700→6500 Hz rising air lift; 1.12 s hall IR (rt60 1.00, wet 0.235), 8 kHz shelf -1.4 dB, "
        "300 Hz +0.8 dB, gentle look-ahead limiter (ceiling 0.90, 70 ms release), peak -2.6 dBFS, "
        "2.5 ms fade-in / 290 ms fade-out."
    ),
    "event_fail.wav": (
        "Round-3 AI dispatch 'event expired / not completed' cue — a soft let-down, NOT a deduction "
        "thud: dark warm A-minor pad (A2 E3 A3 C4, bright 0.72) + gentle descending mellow chime "
        "E5→C5→A4 with a soft A3 root (9 ms attacks, SOFT_PARTIALS, 4.6 kHz air roll-off) + a last "
        "quiet dimming C6/E6 chime at 0.47 s (soft 6.4 kHz air) + 2.6-7 kHz 'light dimming' air "
        "band + breathy air sigh sliding down 2400→380 Hz + soft slow-attack 110→98 Hz warm "
        "'exhale' (no click, no clank, nothing heavier than 110 Hz); 0.88 s room IR (rt60 0.86, "
        "wet 0.215, bright 0.85), 5.2 kHz shelf -2.2 dB, 9.5 kHz low-pass, 230 Hz +0.9 dB, "
        "peak -4.2 dBFS, 4.5 ms fade-in / 230 ms fade-out."
    ),
}


# ============================================================================
#  Small DSP toolkit (numpy only)
# ============================================================================
def dba(db: float) -> float:
    """Decibels (amplitude) -> linear gain."""
    return 10.0 ** (db / 20.0)


def lin2db(x) -> np.ndarray:
    return 20.0 * np.log10(np.maximum(np.asarray(x, dtype=float), 1e-12))


def rng_for(seed: int) -> np.random.Generator:
    """Deterministic generator, namespaced by the master seed."""
    return np.random.default_rng([MASTER_SEED, int(seed)])


def smoothstep(x):
    """Raised-cosine 0→1 ramp for x in [0, 1] (clips outside)."""
    x = np.clip(np.asarray(x, dtype=float), 0.0, 1.0)
    return 0.5 - 0.5 * np.cos(np.pi * x)


def beta_env(p, a: float, b: float):
    """Smooth hump 0→1→0 on p∈[0,1]; peaks at p = a/(a+b)."""
    p = np.clip(np.asarray(p, dtype=float), 0.0, 1.0)
    e = (p ** a) * ((1.0 - p) ** b)
    return e / (float(e.max()) + 1e-12)


_PITCH_CLASS = {
    "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5,
    "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11,
}


def hz(note: str) -> float:
    """Equal-tempered frequency for a note name such as 'C6' or 'F#4' (A4=440)."""
    name, octave = note[:-1], int(note[-1])
    midi = 12 * (octave + 1) + _PITCH_CLASS[name]
    return 440.0 * 2.0 ** ((midi - 69) / 12.0)


def tvec(n: int) -> np.ndarray:
    return np.arange(n, dtype=float) / SR


def exp_glide(f0: float, f1: float, n: int) -> np.ndarray:
    """Exponential frequency glide from f0 to f1 across n samples."""
    p = np.linspace(0.0, 1.0, n)
    return f0 * (f1 / f0) ** p


def glide_phase(freq) -> np.ndarray:
    """Phase (radians) obtained by integrating an instantaneous frequency array."""
    f = np.asarray(freq, dtype=float)
    return TWO_PI * (np.cumsum(f) - f[0]) / SR


# ---------------------------------------------------------------- FFT filters
def _apply_gain(x: np.ndarray, gain_fn) -> np.ndarray:
    """Zero-phase frequency-domain filter: multiply the spectrum by gain_fn(f)."""
    x = np.asarray(x, dtype=float)
    n = x.shape[-1]
    f = np.fft.rfftfreq(n, 1.0 / SR)
    g = gain_fn(f)
    spec = np.fft.rfft(x, axis=-1)
    return np.fft.irfft(spec * g, n=n, axis=-1)


def fft_bandpass(x, lo: float, hi: float, order: int = 2):
    def g(f):
        fs = np.maximum(f, 1e-3)
        hp = 1.0 / np.sqrt(1.0 + (lo / fs) ** (2 * order))
        lp = 1.0 / np.sqrt(1.0 + (fs / hi) ** (2 * order))
        return hp * lp
    return _apply_gain(x, g)


def fft_lowpass(x, fc: float, order: int = 2):
    return _apply_gain(x, lambda f: 1.0 / np.sqrt(1.0 + (f / fc) ** (2 * order)))


def fft_highpass(x, fc: float, order: int = 2):
    return _apply_gain(x, lambda f: 1.0 / np.sqrt(1.0 + (fc / np.maximum(f, 1e-3)) ** (2 * order)))


def fft_peak(x, fc: float, gain_db: float, width_oct: float = 0.8):
    """Gentle bell-shaped peaking EQ (log-frequency Gaussian bump)."""
    def g(f):
        fs = np.maximum(f, 1e-3)
        bump = np.exp(-0.5 * (np.log2(fs / fc) / width_oct) ** 2)
        return 10.0 ** (gain_db * bump / 20.0)
    return _apply_gain(x, g)


def fft_shelf(x, fc: float, gain_db: float, kind: str = "high", width: float = 0.6):
    """Smooth high/low shelf (sigmoid in log-frequency)."""
    def g(f):
        fs = np.maximum(f, 1e-3)
        s = 1.0 / (1.0 + np.exp(-np.log2(fs / fc) / width))
        w = s if kind == "high" else 1.0 - s
        return 10.0 ** (gain_db * w / 20.0)
    return _apply_gain(x, g)


# ------------------------------------------------------------ source generators
def stereo_bell(freq: float, dur: float, tau: float, attack: float = 0.003,
                partials=None, detune_cents: float = 2.4, width: float = 1.0,
                air: float = 7500.0) -> np.ndarray:
    """Stereo bell/chime: centre tone + slightly detuned L/R copies (chorus width).

    Returns float array shaped (2, n), peak-normalised to 1.0.
    """
    partials = BELL_PARTIALS if partials is None else partials
    mid = bell_tone(freq, dur, tau, attack, partials, air)
    lft = bell_tone(freq * 2.0 ** (-detune_cents / 1200.0), dur, tau, attack, partials, air)
    rgt = bell_tone(freq * 2.0 ** (+detune_cents / 1200.0), dur, tau, attack, partials, air)
    m = min(len(mid), len(lft), len(rgt))
    mid, lft, rgt = mid[:m], lft[:m], rgt[:m]
    out = np.stack([
        0.72 * mid + 0.54 * width * lft,
        0.72 * mid + 0.54 * width * rgt,
    ])
    pk = float(np.max(np.abs(out)))
    return out / pk if pk > 0 else out


def bell_tone(freq: float, dur: float, tau: float, attack: float = 0.002,
              partials=None, air: float = 7500.0, release: float | None = None) -> np.ndarray:
    """Mono bell / chime / ping voice: additive partials with per-partial decay."""
    partials = BELL_PARTIALS if partials is None else partials
    n = int(round(dur * SR))
    if n < 8:
        raise ValueError("bell_tone duration too short")
    t = tvec(n)
    rel = min(0.12, dur * 0.35) if release is None else release
    out = np.zeros(n)
    for ratio, amp, tscale in partials:
        f = freq * ratio
        if f >= 0.45 * SR:
            continue
        roll = 1.0 / (1.0 + (f / air) ** 4)          # keep extreme highs smooth
        out += amp * roll * np.exp(-t / (tau * tscale)) * np.sin(TWO_PI * f * t)
    out *= smoothstep(t / attack) * smoothstep((dur - t) / rel)
    pk = float(np.max(np.abs(out)))
    return out / pk if pk > 0 else out


def pad_chord(freqs, dur: float, attack: float = 0.2, release: float = 0.4,
              seed: int = 0, detune_cents: float = 4.5, bright: float = 1.0,
              air: float = 0.0, lfo: float = 0.10) -> np.ndarray:
    """Warm stereo pad chord.  Each note = 4 detuned additive voices (2 per side),
    slow vibrato, soft harmonic roll-off, slow amplitude drift, optional air noise.
    Returns (2, n) peak-normalised to 1.0."""
    n = int(round(dur * SR))
    t = tvec(n)
    rng = rng_for(seed)
    out = np.zeros((2, n))
    for f0 in freqs:
        for ch in range(2):
            sig = np.zeros(n)
            for d in (-detune_cents, detune_cents * 0.92):
                fc = f0 * 2.0 ** ((d + rng.uniform(-1.3, 1.3)) / 1200.0)
                vib_rate = rng.uniform(0.20, 0.55)
                vib_depth = rng.uniform(0.0010, 0.0024)
                f_inst = fc * (1.0 + vib_depth * np.sin(TWO_PI * vib_rate * t + rng.uniform(0.0, TWO_PI)))
                ph = glide_phase(f_inst) + rng.uniform(0.0, TWO_PI)
                for k, a in enumerate(PAD_HARMONICS, start=1):
                    fk = k * fc
                    if fk > 6500.0:
                        break
                    ak = a * (bright ** (k - 1)) / (1.0 + (fk / 2300.0) ** 2)
                    sig += ak * np.sin(k * ph + rng.uniform(0.0, 0.5))
            rate = rng.uniform(0.16, 0.55)
            sig *= 1.0 + lfo * np.sin(TWO_PI * rate * t + rng.uniform(0.0, TWO_PI))
            out[ch] += sig
    env = smoothstep(t / attack) * smoothstep((dur - t) / release)
    out *= env[None, :]
    rms = math.sqrt(float(np.mean(out ** 2))) + 1e-12
    out /= rms
    if air > 0.0:
        w = rng_for(seed + 7919).standard_normal((2, n))
        w = fft_bandpass(w, 450.0, 2600.0, order=1)
        w *= env[None, :]
        w /= math.sqrt(float(np.mean(w ** 2))) + 1e-12
        out = out + air * w
    pk = float(np.max(np.abs(out))) + 1e-12
    return out / pk


def bass_tone(freq: float, dur: float, attack: float = 0.035, release: float = 0.35,
              lp: float = 480.0, harm=(1.0, 0.45, 0.24, 0.10, 0.05)) -> np.ndarray:
    """Warm mono bass root with upper harmonics so it reads on small speakers."""
    n = int(round(dur * SR))
    t = tvec(n)
    sig = np.zeros(n)
    for k, a in enumerate(harm, start=1):
        sig += a * np.sin(TWO_PI * k * freq * t + 0.12 * k)
    sig = fft_lowpass(sig, lp, 2)
    sig *= smoothstep(t / attack) * smoothstep((dur - t) / release)
    pk = float(np.max(np.abs(sig))) + 1e-12
    return sig / pk


def swept_noise(dur: float, f_start: float, f_end: float, seed: int,
                width_oct: float = 0.62, curve: float = 1.0, n_bands: int = 11,
                lo_lim: float = 140.0, hi_lim: float = 15500.0,
                tilt: float = 0.10) -> np.ndarray:
    """Airy stereo whoosh: white noise split into log-spaced bands, with a
    partition-of-unity time-varying mix that moves the emphasis f_start→f_end.
    Returns (2, n) RMS-normalised to 1.0 (multiply by an envelope + gain)."""
    n = int(round(dur * SR))
    t = tvec(n)
    p = np.clip(t / max(dur, 1e-9), 0.0, 1.0)
    fc = f_start * (f_end / f_start) ** (p ** curve)
    logfc = np.log2(np.clip(fc, lo_lim, hi_lim))
    edges = np.geomspace(lo_lim, hi_lim, n_bands + 1)
    centers = np.sqrt(edges[:-1] * edges[1:])
    logc = np.log2(centers)
    rng = rng_for(seed)
    f = np.fft.rfftfreq(n, 1.0 / SR)
    lf = np.log2(np.maximum(f, 1.0))
    W = np.exp(-0.5 * ((lf[:, None] - logc[None, :]) / 0.52) ** 2)
    W = W / np.maximum(W.sum(axis=1, keepdims=True), 1e-12)
    G = np.exp(-0.5 * ((logfc[:, None] - logc[None, :]) / width_oct) ** 2)
    G = G / np.maximum(G.sum(axis=1, keepdims=True), 1e-12)
    out = np.zeros((2, n))
    for ch in range(2):
        w = rng.standard_normal(n)
        spec = np.fft.rfft(w)
        acc = np.zeros(n)
        for i in range(n_bands):
            band = np.fft.irfft(spec * W[:, i], n=n)
            acc += band * G[:, i] * (centers[i] / 1000.0) ** tilt
        out[ch] = acc
    out /= math.sqrt(float(np.mean(out ** 2))) + 1e-12
    return out


def noise_burst(seed: int, lo: float, hi: float, attack: float, tau: float,
                dur: float = 0.18, order: int = 2, shape: float = 0.025) -> np.ndarray:
    """Band-limited filtered-noise burst with fast attack + exponential decay.
    Peak-normalised mono array of length dur."""
    r = rng_for(seed)
    n = int(round(dur * SR))
    tt = tvec(n)
    w = fft_bandpass(r.standard_normal(n), lo, hi, order)
    w *= smoothstep(tt / attack) * np.exp(-tt / tau) * smoothstep((dur - tt) / shape)
    pk = float(np.max(np.abs(w))) + 1e-12
    return w / pk


# ------------------------------------------------------------------- reverb IR
def make_ir(seed: int, dur: float = 1.2, rt60: float = 1.1, predelay: float = 0.018,
            early: float = 0.45, tail_lo: float = 180.0, bright: float = 1.0) -> np.ndarray:
    """Synthetic stereo impulse response: decorrelated decaying noise split into
    three bands (highs decay faster), a few early reflections, predelay, and
    unit energy per channel.  Convolution is done in the frequency domain."""
    rng = rng_for(seed)
    n = int(round(dur * SR))
    t = tvec(n)
    tau = rt60 / math.log(1000.0)
    ir = np.zeros((2, n))
    for ch in range(2):
        w = rng.standard_normal(n)
        b_lo = fft_bandpass(w, tail_lo, 1100.0, order=2)
        b_mid = fft_bandpass(w, 1100.0, 3400.0, order=2)
        b_hi = fft_bandpass(w, 3400.0, 11500.0, order=2)
        tail = (b_lo * np.exp(-t / tau)
                + 0.85 * b_mid * np.exp(-t / (tau * 0.62))
                + 0.55 * bright * b_hi * np.exp(-t / (tau * 0.34)))
        tail *= smoothstep(t / 0.004) * smoothstep((dur - t) / 0.10)
        tail /= math.sqrt(float(np.sum(tail ** 2))) + 1e-12
        sig = tail
        if early > 0.0:
            es = np.zeros(n)
            for _ in range(8):
                d = rng.uniform(0.007, 0.050)
                idx = min(n - 1, int(d * SR))
                es[idx] += (rng.uniform(0.55, 1.0)
                            * (1.0 if rng.random() < 0.5 else -1.0)
                            * math.exp(-d / 0.030))
            es = fft_bandpass(es, 380.0, 7000.0, order=1)
            es *= np.clip((n - 1 - np.arange(n)) / (0.003 * SR), 0.0, 1.0)
            es /= math.sqrt(float(np.sum(es ** 2))) + 1e-12
            sig = sig + early * es
        ir[ch] = sig
    ir /= math.sqrt(float(np.mean(np.sum(ir ** 2, axis=-1)))) + 1e-12
    pd = int(round(predelay * SR))
    if pd > 0:
        ir = np.concatenate([np.zeros((2, pd)), ir[:, :n - pd]], axis=-1)
    return ir


def convolve(x: np.ndarray, ir: np.ndarray) -> np.ndarray:
    """Per-channel FFT convolution of stereo x with stereo ir (full length)."""
    n = x.shape[-1]
    m = ir.shape[-1]
    size = 1 << int(math.ceil(math.log2(n + m - 1)))
    X = np.fft.rfft(x, size, axis=-1)
    H = np.fft.rfft(ir, size, axis=-1)
    return np.fft.irfft(X * H, size, axis=-1)[..., : n + m - 1]


# ------------------------------------------------------------------ mix + master
class Mix:
    """Tiny stereo/mono mix bus with constant-power panning and a reverb send."""

    def __init__(self, dur: float, channels: int = 2):
        self.dur = float(dur)
        self.n = int(round(dur * SR))
        self.ch = int(channels)
        self.dry = np.zeros((self.ch, self.n))
        self.send = np.zeros((self.ch, self.n))

    def add(self, sig, t0: float = 0.0, gain: float = 1.0, pan: float = 0.0,
            send: float = 0.0) -> None:
        start = int(round(t0 * SR))
        if start < 0:
            raise ValueError("negative start time")
        sig = np.asarray(sig, dtype=float)
        if self.ch == 1:
            if sig.ndim == 2:
                sig = sig.mean(axis=0)
            st = sig[None, :]
        else:
            if sig.ndim == 1:
                ang = (pan + 1.0) * math.pi / 4.0
                st = np.stack([sig * math.cos(ang), sig * math.sin(ang)])
            else:
                ang = (pan + 1.0) * math.pi / 4.0
                st = np.stack([sig[0] * math.sqrt(2.0) * math.cos(ang),
                               sig[1] * math.sqrt(2.0) * math.sin(ang)])
        m = min(st.shape[-1], self.n - start)
        if m <= 0:
            return
        self.dry[:, start:start + m] += st[:, :m] * gain
        if send != 0.0:
            self.send[:, start:start + m] += st[:, :m] * gain * send

    def render(self, ir=None, wet: float = 0.0) -> np.ndarray:
        out = self.dry.copy()
        if ir is not None and wet != 0.0:
            ws = convolve(self.send, ir)
            m = min(out.shape[-1], ws.shape[-1])
            out[:, :m] += wet * ws[:, :m]
        return out


def soft_limit(x, ceiling_frac: float = 0.72, lookahead_ms: float = 3.0,
               release_ms: float = 55.0, attack_ms: float = 2.0) -> np.ndarray:
    """Stereo-linked look-ahead peak limiter ("glue").

    Only the loudest few milliseconds above ``ceiling_frac * peak`` are turned
    down, with a smooth look-ahead attack ramp and a one-pole release, so a
    single transient spike does not dictate the loudness of the whole cue after
    peak normalisation.  The gain can never exceed the required target, so the
    limited signal never passes the ceiling.  Transparent for the 2-4 dB of
    gain reduction used here.
    """
    x = np.asarray(x, dtype=float)
    if x.ndim == 1:
        x = x[None, :]
    n = x.shape[-1]
    peak = float(np.max(np.abs(x)))
    if peak <= 0.0 or ceiling_frac >= 1.0:
        return x
    ceiling = ceiling_frac * peak
    pk = np.max(np.abs(x), axis=0)
    need = np.minimum(1.0, ceiling / np.maximum(pk, 1e-12))
    if float(need.min()) >= 0.9999:
        return x
    look = max(2, int(round(lookahead_ms * 1e-3 * SR)))
    # look-ahead: start attenuating one look-ahead window before the peak arrives
    target = need.copy()
    for k in range(1, look):
        target[:-k] = np.minimum(target[:-k], need[k:])
    # one-pole release after the peak (never exceeds the required target gain)
    a = math.exp(-1.0 / (release_ms * 1e-3 * SR))
    g = np.empty(n)
    prev = 1.0
    for i in range(n):
        t = float(target[i])
        if t < prev:
            prev = t
        else:
            prev = a * prev + (1.0 - a) * t
        if prev > t:
            prev = t
        g[i] = prev
    # round the attack edge with a short Hann kernel; never exceed target
    wlen = max(3, int(round(attack_ms * 1e-3 * SR)) | 1)
    ker = np.hanning(wlen + 2)[1:-1]
    ker /= ker.sum()
    # Edge-pad before smoothing: plain mode="same" treats the outside as zeros
    # and would halve the gain over the first/last half-window (a hidden 1 ms
    # fade at both ends of the file).
    pad = len(ker) // 2
    sm = np.convolve(np.pad(g, (pad, pad), mode="edge"), ker, mode="valid")
    g = np.minimum(g, sm)
    return x * g[None, :]


def stereo_balance(y, target_db: float = 0.0, max_trim_db: float = 2.5) -> np.ndarray:
    """Mastering balance trim: scale L and R so their whole-file RMS difference
    (L − R) equals ``target_db``.  Random pad/whoosh/reverb energy and panned
    layers can leave a cue leaning to one side; this restores a centred image
    without flattening the intentional left/right movement of the layers."""
    y = np.asarray(y, dtype=float)
    if y.ndim != 2 or y.shape[0] != 2:
        return y
    rl = math.sqrt(float(np.mean(y[0] ** 2)))
    rr = math.sqrt(float(np.mean(y[1] ** 2)))
    if rl < 1e-12 or rr < 1e-12:
        return y
    diff = 20.0 * math.log10(rl / rr)
    trim = max(-max_trim_db, min(max_trim_db, 0.5 * (target_db - diff)))
    g = 10.0 ** (trim / 20.0)
    out = y.copy()
    out[0] *= g
    out[1] /= g
    return out


def finalize(x, peak_db: float = -3.0, fade_in_ms: float = 3.0, fade_out_ms: float = 80.0,
             highpass_hz: float = 22.0, limiter: float | None = None,
             limiter_release_ms: float = 55.0, balance_db: float | None = 0.0) -> np.ndarray:
    """Master chain: DC removal → subsonic HPF → stereo balance trim → optional
    look-ahead limiter ("glue") → stereo balance trim → cosine fades → peak
    normalise.  Guarantees the first and last samples are exactly zero and that
    the stereo image is centred (set ``balance_db=None`` to skip the trim).

    The balance trim runs twice on purpose: the first pass centres the image
    *before* the limiter so the limiter's ceiling is measured against the real
    peak, and the second pass compensates the tiny (< 0.5 dB) RMS drift that
    the shared time-varying gain introduces between channels.  Trimming only
    after the limiter would boost the peak when the peak channel is the
    quieter one, and the following peak normalisation would silently cancel
    most of the limiter's loudness gain."""
    x = np.asarray(x, dtype=float)
    if x.ndim == 1:
        x = x[None, :]
    n = x.shape[-1]
    if not np.isfinite(x).all():
        raise FloatingPointError("non-finite sample in synthesis buffer")
    x = x - x.mean(axis=-1, keepdims=True)
    if highpass_hz:
        x = fft_highpass(x, highpass_hz, order=2)
    x = x - x.mean(axis=-1, keepdims=True)
    stereo = (x.shape[0] == 2) and (balance_db is not None)
    if stereo:
        x = stereo_balance(x, balance_db)
    if limiter is not None:
        x = soft_limit(x, ceiling_frac=limiter, release_ms=limiter_release_ms)
    if stereo:
        x = stereo_balance(x, balance_db)
    fi = max(2, int(round(fade_in_ms * 1e-3 * SR)))
    fo = max(2, int(round(fade_out_ms * 1e-3 * SR)))
    if fi + fo >= n:
        raise ValueError("fades longer than sound")
    a_in = 0.5 - 0.5 * np.cos(np.pi * np.arange(fi) / (fi - 1))
    a_out = 0.5 - 0.5 * np.cos(np.pi * np.arange(fo - 1, -1, -1) / (fo - 1))
    win = np.ones(n)
    win[:fi] *= a_in
    win[n - fo:] *= a_out
    x = x * win[None, :]
    x[:, 0] = 0.0
    x[:, -1] = 0.0
    pk = float(np.max(np.abs(x)))
    if pk <= 0:
        raise ValueError("silent buffer")
    x = x * (dba(peak_db) / pk)
    if not np.isfinite(x).all():
        raise FloatingPointError("non-finite sample after normalisation")
    return x


# ============================================================================
#  Shared timbre tables
# ============================================================================
#: Warm chime/bell partials: (frequency ratio, amplitude, decay-time scale)
BELL_PARTIALS = (
    (1.000, 1.000, 1.00),
    (2.000, 0.260, 0.55),
    (2.756, 0.090, 0.40),
    (4.070, 0.048, 0.28),
    (5.404, 0.024, 0.19),
    (6.800, 0.010, 0.14),
)

#: Brighter glockenspiel-like bell for sparkle layers.
SPARK_BELL = (
    (1.000, 1.000, 1.00),
    (2.000, 0.200, 0.58),
    (3.000, 0.085, 0.42),
    (4.150, 0.050, 0.30),
    (5.430, 0.022, 0.20),
)

#: Coin/"ka-ching" bell: a touch more upper shimmer + inharmonic metal.
COIN_PARTIALS = (
    (1.000, 1.000, 1.00),
    (2.000, 0.330, 0.62),
    (2.756, 0.130, 0.44),
    (4.000, 0.075, 0.32),
    (5.404, 0.040, 0.22),
    (6.800, 0.018, 0.15),
)

#: Round-3 event_alert "dispatch synth": reedy, hollow odd+even harmonics with
#: a quick bite — urgent and control-room-like, clearly not a mellow bell.
ALERT_PARTIALS = (
    (1.000, 1.000, 1.00),
    (2.000, 0.320, 0.66),
    (3.000, 0.200, 0.50),
    (4.000, 0.095, 0.36),
    (5.000, 0.050, 0.26),
    (6.000, 0.024, 0.18),
)

#: Round-3 event_fail "felt chime": round fundamental, only a breath of upper
#: harmonics — soft, dark, apologetic rather than bright.
SOFT_PARTIALS = (
    (1.000, 1.000, 1.00),
    (2.000, 0.170, 0.62),
    (3.000, 0.060, 0.42),
    (4.000, 0.020, 0.28),
    (5.000, 0.006, 0.18),
)

#: Pad harmonic series (1st..5th), already low-pass tilted in pad_chord.
PAD_HARMONICS = (1.0, 0.42, 0.20, 0.10, 0.045)


# ============================================================================
#  1) connect.wav — device linked / real-time channel established (stereo)
# ============================================================================
def build_connect() -> np.ndarray:
    dur = 1.30
    m = Mix(dur, channels=2)

    # (a) Warm D-add9 pad underneath — starts immediately with a slow swell.
    pad = pad_chord([hz("D3"), hz("A3"), hz("D4"), hz("E4"), hz("F#4"), hz("A4")],
                    dur=1.26, attack=0.24, release=0.54, seed=101,
                    detune_cents=4.8, bright=0.88, air=0.055, lfo=0.10)
    m.add(pad, t0=0.0, gain=0.130, send=0.85)

    # (b) Soft "link" sub thump: 106 → 84 Hz, felt more than heard.
    n = int(round(0.30 * SR))
    tt = tvec(n)
    sub = np.sin(glide_phase(exp_glide(106.0, 84.0, n)))
    sub *= smoothstep(tt / 0.010) * np.exp(-tt / 0.095) * smoothstep((0.30 - tt) / 0.05)
    sub /= float(np.max(np.abs(sub)))
    m.add(sub, t0=0.035, gain=0.135, send=0.08)

    # (c) Rising chime: D5 → A5 → D6, with a whisper of A6 at the top.
    for note, t0, gain, tau, pan, spread in [
        ("D5", 0.058, 0.415, 0.46, -0.22, 0.36),
        ("A5", 0.205, 0.445, 0.44, +0.24, 0.36),
        ("D6", 0.360, 0.395, 0.42, +0.02, 0.36),
        ("A6", 0.520, 0.085, 0.34, -0.30, 0.32),
    ]:
        ring = min(0.95, dur - t0 - 0.02)
        sig = stereo_bell(hz(note), ring, tau, attack=0.004, partials=BELL_PARTIALS,
                          detune_cents=2.2, width=spread, air=7600.0)
        m.add(sig, t0=t0, gain=gain, pan=pan, send=0.82)

    # (d) Airy rising whoosh: 360 → 3800 Hz, swelling to ~0.32 s.
    w = swept_noise(0.74, 360.0, 3800.0, seed=111, width_oct=0.62, curve=0.85, tilt=0.12)
    p = np.linspace(0.0, 1.0, w.shape[-1])
    m.add(w * beta_env(p, 1.5, 1.9)[None, :], t0=0.0, gain=0.070, send=0.55)

    # (e) Subdued little confirmation twinkle near the top.
    for note, t0, gain, tau, pan in [("G6", 0.44, 0.040, 0.22, 0.38), ("D7", 0.57, 0.030, 0.20, -0.36)]:
        ping = bell_tone(hz(note), 0.55, tau, attack=0.003,
                         partials=((1.0, 1.0, 1.0), (2.0, 0.12, 0.55)), air=9500.0)
        m.add(ping, t0=t0, gain=gain, pan=pan, send=1.0)

    ir = make_ir(seed=1201, dur=1.15, rt60=1.04, predelay=0.020, early=0.42)
    y = m.render(ir=ir, wet=0.215)
    y = fft_shelf(y, 7600.0, -1.4, "high", width=0.7)
    y = fft_peak(y, 260.0, 1.0, 0.9)
    return finalize(y, peak_db=-3.0, fade_in_ms=4.0, fade_out_ms=285.0)


# ============================================================================
#  2) scan_ok.wav — crisp retail barcode-scanner confirmation (mono)
# ============================================================================
def build_scan_ok() -> np.ndarray:
    dur = 0.36
    n = int(round(dur * SR))
    t = tvec(n)

    # Core tone: 2760 Hz with a tiny 1.2 % "activation scoop" settling in ~6 ms.
    f_inst = 2760.0 * (1.0 - 0.012 * np.exp(-t / 0.006))
    ph = glide_phase(f_inst)

    # Two-stage decay: firm, sustained body with a quick initial release edge,
    # then a clean singing tail.  (Fuller than a bare ping -> confident "accepted".)
    env = smoothstep(t / 0.0020) * (0.85 * np.exp(-t / 0.082) + 0.15 * np.exp(-t / 0.022))

    core = np.sin(ph) * env
    # Tiny lower harmonics give the beep a solid, non-piercing body.
    low1 = 0.175 * np.sin(0.5 * ph + 0.35) * smoothstep(t / 0.0020) * np.exp(-t / 0.085)
    low2 = 0.056 * np.sin(ph / 3.0 + 0.70) * smoothstep(t / 0.0022) * np.exp(-t / 0.075)
    # Quiet upper partials: crisp edge only at the attack, gone quickly.
    hi2 = 0.070 * np.sin(2.0 * ph) * smoothstep(t / 0.0012) * np.exp(-t / 0.040)
    hi3 = 0.038 * np.sin(3.0 * ph) * smoothstep(t / 0.0010) * np.exp(-t / 0.024)
    tone = core + low1 + low2 + hi2 + hi3
    tone /= float(np.max(np.abs(tone)))

    # Soft, band-limited click at the very onset (scanner "tick").
    r = rng_for(201)
    click = fft_bandpass(r.standard_normal(n), 1800.0, 7500.0, order=2)
    click *= smoothstep(t / 0.0006) * np.exp(-t / 0.0022)
    click /= float(np.max(np.abs(click)))

    sig = 0.93 * tone + 0.075 * click
    sig = fft_shelf(sig, 4500.0, -2.5, "high", width=0.8)   # tame 5.5 k / 8.3 k
    sig = fft_lowpass(sig, 10800.0, order=2)
    sig = fft_highpass(sig, 180.0, order=2)
    return finalize(sig[None, :], peak_db=-4.0, fade_in_ms=2.0, fade_out_ms=70.0)


# ============================================================================
#  3) scan_error.wav — unmistakable double descending error buzzer (mono)
# ============================================================================
def _buzz_pulse(dur: float, f_start: float, f_end: float, seed: int,
                rough: float = 0.065, detune: float = 0.020) -> np.ndarray:
    """One growling low-mid buzz pulse (saw+square hybrid, LP 1.75 kHz, soft tanh)."""
    n = int(round(dur * SR))
    t = tvec(n)

    # Descending pitch with a small 31 Hz growl wobble.
    f = exp_glide(f_start, f_end, n) * (1.0 + 0.006 * np.sin(TWO_PI * 31.0 * t + 0.3))
    ph = glide_phase(f)

    # Harmonic stack: square-dominant, band-limited by summation.
    raw = np.zeros(n)
    for k in range(1, 26):
        if k * f_start > 5200.0:
            break
        a_saw = 0.35 / k
        a_sq = (1.00 / k) if (k % 2 == 1) else 0.0
        raw += (a_saw + a_sq) * np.sin(k * ph + 0.15 * k)

    # Slightly detuned companion (+2 %) -> slow beating, analogue-buzzer anxiety.
    ph2 = glide_phase(f * (1.0 + detune))
    raw2 = np.zeros(n)
    for k in range(1, 10):
        raw2 += (1.0 / k) * np.sin(k * ph2 + 0.2 * k)
    raw += 0.17 * raw2
    # Sub-octave reinforcement for weight on full-range speakers.
    raw += 0.38 * np.sin(0.5 * ph)

    raw = fft_highpass(raw, 95.0, order=2)
    raw = fft_peak(raw, 720.0, 1.8, 0.7)
    raw = fft_lowpass(raw, 1750.0, order=2)            # buzzy, never piercing
    raw /= float(np.max(np.abs(raw)))
    raw = np.tanh(1.15 * raw) / math.tanh(1.15)         # rounded saturation, no hard clip

    # Envelope: 8 ms attack, firm body, 30 ms release, light 33 Hz roughness.
    env = smoothstep(t / 0.008) * smoothstep((dur - t) / 0.030)
    env *= 1.0 + rough * np.sin(TWO_PI * 33.0 * t + 0.6)

    # Subtle band-limited grit noise (adds "machine" texture, not hiss).
    r = rng_for(seed)
    grit = fft_bandpass(r.standard_normal(n), 500.0, 3000.0, order=1)
    grit *= smoothstep(t / 0.006) * smoothstep((dur - t) / 0.030)
    grit /= float(np.max(np.abs(grit))) + 1e-12

    sig = raw * env + 0.095 * grit
    pk = float(np.max(np.abs(sig))) + 1e-12
    return sig / pk


def build_scan_error() -> np.ndarray:
    dur = 0.66
    m = Mix(dur, channels=1)

    # Pulse A: 236 → 212 Hz (0.012 – 0.274 s)
    a = _buzz_pulse(0.262, 236.0, 212.0, seed=311)
    m.add(a, t0=0.012, gain=0.88)

    # A tiny thump under each pulse onset so the buzz has tactile weight.
    for t0, gain in [(0.012, 0.10), (0.345, 0.11)]:
        n = int(round(0.09 * SR))
        tt = tvec(n)
        th = np.sin(TWO_PI * 94.0 * tt + 0.1) * smoothstep(tt / 0.004) * np.exp(-tt / 0.028)
        th *= smoothstep((0.09 - tt) / 0.03)
        th /= float(np.max(np.abs(th)))
        m.add(th, t0=t0, gain=gain)

    # Pulse B: 198 → 176 Hz (0.345 – 0.613 s), a touch louder & lower -> "denied".
    b = _buzz_pulse(0.268, 198.0, 176.0, seed=312)
    m.add(b, t0=0.345, gain=0.97)

    y = m.render()
    y = fft_shelf(y, 6000.0, -4.0, "high", width=0.7)
    y = fft_lowpass(y, 9500.0, order=2)
    return finalize(y, peak_db=-3.8, fade_in_ms=3.0, fade_out_ms=45.0)


# ============================================================================
#  4) label_ok.wav — label pressed on box + bright sparkle (stereo)
# ============================================================================
def build_label_ok() -> np.ndarray:
    dur = 0.50
    m = Mix(dur, channels=2)

    # (a) Paper slap: 0.95–5.6 kHz noise burst, 0.8 ms attack, ~11 ms decay.
    #     Common core + decorrelated side noise => wide but centred impact.
    t0 = 0.012
    paper_core = noise_burst(411, 950.0, 5600.0, 0.0008, 0.0115, dur=0.18, shape=0.025)
    paper_side = noise_burst(412, 1400.0, 6800.0, 0.0010, 0.0095, dur=0.16, shape=0.025)
    k = min(len(paper_core), len(paper_side))
    paper = np.stack([0.80 * paper_core[:k] + 0.42 * paper_side[:k],
                      0.80 * paper_core[:k] - 0.42 * paper_side[:k]])
    paper *= 0.62 / float(np.max(np.abs(paper)))
    m.add(paper, t0=t0, gain=0.80, send=0.30)

    # (b) Cardboard body: low noise band + 188→118 Hz thud.
    body = noise_burst(413, 160.0, 900.0, 0.0012, 0.024, dur=0.16, shape=0.03)
    m.add(body, t0=t0, gain=0.36, pan=-0.04, send=0.10)
    n = int(round(0.16 * SR))
    tt = tvec(n)
    thud = np.sin(glide_phase(exp_glide(188.0, 118.0, n)))
    thud *= smoothstep(tt / 0.0012) * np.exp(-tt / 0.028) * smoothstep((0.16 - tt) / 0.03)
    thud /= float(np.max(np.abs(thud)))
    m.add(thud, t0=t0, gain=0.40, pan=0.0, send=0.02)

    # (c) Softer second "press" 30 ms later (hand smoothing the label).
    press = noise_burst(414, 700.0, 4200.0, 0.0012, 0.0085, dur=0.10, shape=0.02)
    m.add(press, t0=t0 + 0.030, gain=0.28, pan=0.06, send=0.25)
    n2 = int(round(0.10 * SR))
    tt2 = tvec(n2)
    thud2 = np.sin(glide_phase(exp_glide(150.0, 112.0, n2)))
    thud2 *= smoothstep(tt2 / 0.0015) * np.exp(-tt2 / 0.016) * smoothstep((0.10 - tt2) / 0.02)
    thud2 /= float(np.max(np.abs(thud2)))
    m.add(thud2, t0=t0 + 0.030, gain=0.16, pan=0.04, send=0.02)

    # (d) Tiny paper flutter tail.
    flut = noise_burst(415, 2300.0, 7500.0, 0.006, 0.030, dur=0.14, shape=0.04)
    m.add(flut, t0=t0 + 0.050, gain=0.052, pan=0.18, send=0.40)

    # (e) Bright bell arpeggio: C6 → E6 → G6 (+ soft C7 answer).
    for note, tt0, gain, tau, pan in [
        ("C6", 0.076, 0.34, 0.135, -0.32),
        ("E6", 0.140, 0.36, 0.140, +0.14),
        ("G6", 0.205, 0.40, 0.155, +0.36),
        ("C7", 0.268, 0.17, 0.130, -0.16),
    ]:
        ring = min(0.36, dur - tt0 - 0.01)
        sig = stereo_bell(hz(note), ring, tau, attack=0.0022, partials=SPARK_BELL,
                          detune_cents=2.0, width=0.46, air=8500.0)
        m.add(sig, t0=tt0, gain=gain, pan=pan, send=0.90)

    # (f) Crystal sparkle pings.
    for note, tt0, gain, tau, pan in [("C8", 0.235, 0.040, 0.070, 0.42),
                                      ("E8", 0.292, 0.034, 0.060, -0.38),
                                      ("G7", 0.332, 0.032, 0.085, 0.22)]:
        ping = bell_tone(hz(note), 0.20, tau, attack=0.002,
                         partials=((1.0, 1.0, 1.0), (2.0, 0.10, 0.55)), air=10500.0)
        m.add(ping, t0=tt0, gain=gain, pan=pan, send=1.0)

    ir = make_ir(seed=1401, dur=0.60, rt60=0.56, predelay=0.014, early=0.50)
    y = m.render(ir=ir, wet=0.145)
    y = fft_shelf(y, 7200.0, -2.0, "high", width=0.7)
    return finalize(y, peak_db=-3.3, fade_in_ms=2.0, fade_out_ms=95.0)


# ============================================================================
#  5) order_complete.wav — celebratory layered "ka-ching" (stereo)
# ============================================================================
def build_order_complete() -> np.ndarray:
    dur = 1.74
    m = Mix(dur, channels=2)

    # (a) Warm Cmaj (add9) pad underneath, for a produced "reward" bed.
    pad = pad_chord([hz("C3"), hz("G3"), hz("C4"), hz("E4"), hz("G4"), hz("D5")],
                    dur=1.64, attack=0.10, release=0.92, seed=501,
                    detune_cents=4.4, bright=0.92, air=0.05, lfo=0.09)
    m.add(pad, t0=0.0, gain=0.215, send=0.85)

    # (b) Coin-mechanism "clack": short band-limited noise + inharmonic metal pings.
    t0 = 0.004
    clack = noise_burst(511, 1300.0, 5200.0, 0.0008, 0.0045, dur=0.07, shape=0.02)
    m.add(clack, t0=t0, gain=0.15, pan=0.12, send=0.55)
    n = int(round(0.07 * SR))
    tt = tvec(n)
    for fq, gg, pp, tau in [(3140.0, 0.062, 0.28, 0.022),
                            (4650.0, 0.045, -0.24, 0.018),
                            (5890.0, 0.026, 0.10, 0.013)]:
        ping = np.sin(TWO_PI * fq * tt + 0.2) * smoothstep(tt / 0.0008) * np.exp(-tt / tau)
        ping *= smoothstep((0.07 - tt) / 0.02)
        ping /= float(np.max(np.abs(ping)))
        m.add(ping, t0=0.008, gain=gg, pan=pp, send=0.9)

    # (c) Warm low thump/whoosh: 108 → 56 Hz, with 2nd harmonic for small speakers.
    n = int(round(0.38 * SR))
    tt = tvec(n)
    f = exp_glide(108.0, 56.0, n)
    ph = glide_phase(f)
    thump = (np.sin(ph) + 0.24 * np.sin(2.0 * ph + 0.25) * np.exp(-tt / 0.055))
    thump *= smoothstep(tt / 0.006) * np.exp(-tt / 0.105) * smoothstep((0.38 - tt) / 0.06)
    thump = np.tanh(1.3 * thump / float(np.max(np.abs(thump))))
    thump /= float(np.max(np.abs(thump)))
    m.add(thump, t0=0.006, gain=0.225, send=0.06)

    # (d) Bright coin/bell arpeggio C6 → E6 → G6 → C7 ("ka-ching!").
    for note, tt0, gain, tau, pan in [
        ("C6", 0.022, 0.350, 0.260, -0.32),
        ("E6", 0.084, 0.385, 0.270, +0.22),
        ("G6", 0.146, 0.430, 0.300, -0.10),
        ("C7", 0.218, 0.500, 0.600, +0.12),
    ]:
        ring = min(0.86, dur - tt0 - 0.02)
        sig = stereo_bell(hz(note), ring, tau, attack=0.0025, partials=COIN_PARTIALS,
                          detune_cents=2.4, width=0.42, air=9000.0)
        m.add(sig, t0=tt0, gain=gain, pan=pan, send=0.85)

    # (e) Shimmering high answer: E7 → C7 → G7, slightly out of phase with the main
    #     arpeggio, like coins settling into the tray.
    for note, tt0, gain, tau, pan in [
        ("E7", 0.400, 0.150, 0.40, -0.38),
        ("C7", 0.470, 0.190, 0.48, +0.36),
        ("G7", 0.545, 0.110, 0.36, -0.05),
    ]:
        ring = min(0.74, dur - tt0 - 0.02)
        sig = stereo_bell(hz(note), ring, tau, attack=0.003, partials=SPARK_BELL,
                          detune_cents=2.0, width=0.46, air=9500.0)
        m.add(sig, t0=tt0, gain=gain, pan=pan, send=1.0)

    # (f) Crystal sparkle pings dancing across the stereo field.
    for note, tt0, gain, tau, pan in [("C8", 0.560, 0.065, 0.130, 0.42),
                                      ("G7", 0.635, 0.056, 0.150, -0.40),
                                      ("E8", 0.715, 0.050, 0.120, 0.26),
                                      ("C8", 0.810, 0.040, 0.140, -0.30)]:
        ping = bell_tone(hz(note), 0.42, tau, attack=0.002,
                         partials=((1.0, 1.0, 1.0), (2.0, 0.10, 0.55)), air=11000.0)
        m.add(ping, t0=tt0, gain=gain, pan=pan, send=1.0)

    # (g) Tremolo shimmer bed: 5.2–12.5 kHz noise, soft swell + 7.5 Hz sparkle.
    n = int(round(1.34 * SR))
    tt = tvec(n)
    r = rng_for(521)
    sh = fft_bandpass(r.standard_normal((2, n)), 5200.0, 12500.0, order=2)
    env = smoothstep(tt / 0.10) * np.exp(-tt / 0.50) * smoothstep((1.34 - tt) / 0.30)
    trem = 1.0 + 0.35 * np.sin(TWO_PI * 7.5 * tt + 0.4)
    sh *= (env * trem)[None, :]
    sh /= math.sqrt(float(np.mean(sh ** 2))) + 1e-12
    m.add(sh, t0=0.06, gain=0.046, send=0.65)

    # (h) Airy rising whoosh into the reward: 260 → 5200 Hz, peak ~0.27 s.
    w = swept_noise(0.72, 260.0, 5200.0, seed=531, width_oct=0.60, curve=0.80, tilt=0.10)
    p = np.linspace(0.0, 1.0, w.shape[-1])
    m.add(w * beta_env(p, 1.3, 1.9)[None, :], t0=0.0, gain=0.062, send=0.60)

    ir = make_ir(seed=1501, dur=1.30, rt60=1.12, predelay=0.020, early=0.42)
    y = m.render(ir=ir, wet=0.26)
    y = fft_shelf(y, 7800.0, -1.5, "high", width=0.7)
    y = fft_peak(y, 240.0, 1.0, 0.9)
    # Look-ahead limiter (≈4 dB on the C7 onset spike) so the sustained "ka-ching"
    # body sits at a competitive loudness instead of being held down by one peak.
    return finalize(y, peak_db=-2.2, fade_in_ms=2.5, fade_out_ms=340.0,
                    limiter=0.62, limiter_release_ms=65.0)


# ============================================================================
#  6) deduction.wav — money lost: sub drop + muted metallic clank (stereo)
# ============================================================================
def _clank(seed: int, base: float = 1.0, dur: float = 0.24) -> np.ndarray:
    """Muted inharmonic coin/metal clank with a short noise tick."""
    r = rng_for(seed)
    n = int(round(dur * SR))
    t = tvec(n)
    out = np.zeros(n)
    # Inharmonic 448 Hz-series partials, now with a fuller, ringier decay and a
    # fuller upper-mid/lower-treble series so the "coin" clearly reads on laptop
    # and phone speakers (the sub drop alone is inaudible there).
    partials = [(1.00, 1.00, 0.105), (1.42, 0.50, 0.085), (2.03, 0.42, 0.070),
                (2.67, 0.30, 0.052), (3.41, 0.22, 0.040), (4.20, 0.14, 0.030),
                (5.10, 0.09, 0.022), (6.15, 0.05, 0.016)]
    for idx, (ratio, amp, tau) in enumerate(partials):
        fq = 448.0 * base * ratio
        # Spread the mode phases: a real muted metal hit is excited through a
        # soft pad/tick, not an ideal impulse, so the modes must not all stack
        # in phase at t=0 (that produced a useless 3.5x spike and buried the ring).
        ph = 0.55 * ratio + 1.05 * idx
        out += amp * np.sin(TWO_PI * fq * t + ph) * np.exp(-t / tau)
    out *= smoothstep(t / 0.0030) * smoothstep((dur - t) / 0.040)
    out = fft_lowpass(out, 4800.0, order=2)
    out = fft_highpass(out, 240.0, order=2)
    out /= float(np.max(np.abs(out))) + 1e-12
    tick = fft_bandpass(r.standard_normal(n), 900.0, 5000.0, order=2)
    tick *= smoothstep(t / 0.0006) * np.exp(-t / 0.0050) * smoothstep((dur - t) / 0.02)
    tick /= float(np.max(np.abs(tick))) + 1e-12
    sig = 0.84 * out + 0.34 * tick
    return sig / float(np.max(np.abs(sig)))


def build_deduction() -> np.ndarray:
    dur = 0.68
    m = Mix(dur, channels=2)

    # (a) Descending sub drop 154 → 69 Hz over ~0.40 s (the "money leaving" gesture).
    n = int(round(0.56 * SR))
    t = tvec(n)
    f = exp_glide(154.0, 69.0, n)
    ph = glide_phase(f)
    env_sub = smoothstep(t / 0.010) * np.exp(-t / 0.200) * smoothstep((0.56 - t) / 0.09)
    sub = (np.sin(ph) + 0.22 * np.sin(2.0 * ph + 0.3) * np.exp(-t / 0.10)) * env_sub
    sub = np.tanh(1.15 * sub / float(np.max(np.abs(sub))))
    sub /= float(np.max(np.abs(sub)))
    m.add(sub, t0=0.010, gain=0.24, send=0.07)

    # (b) Low-passed saw layer on the same drop -> audible on laptop/phone speakers.
    saw = np.zeros(n)
    for k in range(1, 9):
        saw += (1.0 / k) * np.sin(k * ph + 0.1 * k) * np.exp(-t / (0.20 / max(k * 0.6, 1.0)))
    saw = fft_lowpass(saw, 1050.0, 2) * env_sub
    saw /= float(np.max(np.abs(saw))) + 1e-12
    m.add(saw, t0=0.010, gain=0.58, pan=-0.10, send=0.10)

    # (c) Dark stereo swell (3 voices per side, slightly detuned L/R) sliding down
    #     ~a tone, LP 800 Hz: the "sigh" that gives the cue obvious mid presence.
    n2 = int(round(0.58 * SR))
    t2 = tvec(n2)
    env2 = smoothstep(t2 / 0.075) * np.exp(-t2 / 0.26) * smoothstep((0.58 - t2) / 0.14)
    dark = np.zeros((2, n2))
    for ch in range(2):
        det = 2.0 ** ((-2.4, +2.4)[ch] / 1200.0)
        for f0, f1, amp, seed_ph in [(196.00, 174.61, 0.70, 0.20),
                                     (174.61, 155.56, 1.00, 0.00),
                                     (130.81, 116.54, 0.85, 0.70)]:
            p2 = glide_phase(exp_glide(f0 * det, f1 * det, n2)) + seed_ph + ch * 0.55
            for k, a in [(1, 1.0), (2, 0.52), (3, 0.32), (4, 0.18), (5, 0.10)]:
                dark[ch] += amp * a * np.sin(k * p2 + 0.2 * k)
    dark = fft_lowpass(dark, 1050.0, 2) * env2[None, :]
    dark /= float(np.max(np.abs(dark))) + 1e-12
    m.add(dark, t0=0.025, gain=0.52, send=0.28)

    # (d) Low thud 100 → 56 Hz.
    n3 = int(round(0.24 * SR))
    t3 = tvec(n3)
    thud = np.sin(glide_phase(exp_glide(100.0, 56.0, n3)))
    thud *= smoothstep(t3 / 0.003) * np.exp(-t3 / 0.055) * smoothstep((0.24 - t3) / 0.04)
    thud /= float(np.max(np.abs(thud)))
    m.add(thud, t0=0.018, gain=0.10, send=0.03)

    # (e) Muted metallic coin clank at the impact, a softer wobble 117 ms later
    #     and a faint third rattle as the coin settles.  Panned across the field.
    c1 = _clank(seed=611, base=1.00, dur=0.26)
    m.add(c1, t0=0.018, gain=1.70, pan=-0.28, send=0.42)
    c2 = _clank(seed=612, base=0.90, dur=0.23)
    m.add(c2, t0=0.135, gain=0.82, pan=0.38, send=0.55)
    c3 = _clank(seed=613, base=1.12, dur=0.18)
    m.add(c3, t0=0.238, gain=0.26, pan=0.06, send=0.60)

    ir = make_ir(seed=1601, dur=0.62, rt60=0.60, predelay=0.012, early=0.45, bright=0.70)
    y = m.render(ir=ir, wet=0.20)
    y = fft_shelf(y, 4600.0, -2.0, "high", width=0.7)    # dark, no sizzle
    # Look-ahead limiter (≈3 dB on the clank+sub onset overlap) keeps the impact
    # punchy without letting one spike bury the low-mid body.
    return finalize(y, peak_db=-2.5, fade_in_ms=3.0, fade_out_ms=115.0,
                    limiter=0.58, limiter_release_ms=55.0)


# ============================================================================
#  7) settlement.wav — end-of-round fanfare Cmaj7→Fmaj7→Gadd9→Cmaj9 (stereo)
# ============================================================================
def build_settlement() -> np.ndarray:
    dur = 3.34
    m = Mix(dur, channels=2)

    # (a) Lush pad progression, slightly overlapping so the harmony glides.
    chords = [
        # start, dur, attack, release, notes, gain, seed
        (0.000, 1.06, 0.20, 0.46, ["C3", "G3", "C4", "E4", "G4", "B4"], 0.155, 701),
        (0.800, 0.98, 0.16, 0.42, ["F3", "A3", "C4", "E4", "A4", "C5"], 0.155, 702),
        (1.580, 0.84, 0.14, 0.34, ["G3", "B3", "D4", "G4", "A4", "B4"], 0.160, 703),
        (2.200, 1.10, 0.15, 0.82, ["C3", "G3", "B3", "E4", "G4", "C5", "D5"], 0.170, 704),
    ]
    for start, d, att, rel, names, g, sd in chords:
        p = pad_chord([hz(x) for x in names], dur=d, attack=att, release=rel,
                      seed=sd, detune_cents=4.6, bright=0.95, air=0.045, lfo=0.10)
        m.add(p, t0=start, gain=g, send=0.90)

    # (b) Warm bass roots following the progression (harmonics for small speakers).
    for start, d, note, g in [(0.000, 0.96, "C2", 0.165), (0.800, 0.90, "F2", 0.150),
                              (1.580, 0.80, "G2", 0.165), (2.200, 1.08, "C2", 0.175)]:
        bt = bass_tone(hz(note), d, attack=0.035, release=0.34)
        m.add(bt, t0=start, gain=g, send=0.05)

    # (c) Plucked/bell melody: E5 G5 B5 C6 | A5 C6 E6 | D6 B5 G5 | E6 G6 C7 D6
    melody = [
        ("E5", 0.055, 0.225, 0.32, -0.20),
        ("G5", 0.285, 0.235, 0.32, +0.18),
        ("B5", 0.515, 0.250, 0.34, -0.10),
        ("C6", 0.745, 0.265, 0.36, +0.20),
        ("A5", 0.980, 0.240, 0.34, -0.18),
        ("C6", 1.200, 0.245, 0.34, +0.10),
        ("E6", 1.420, 0.275, 0.38, +0.24),
        ("D6", 1.640, 0.260, 0.36, -0.18),
        ("B5", 1.855, 0.235, 0.34, +0.18),
        ("G5", 2.050, 0.215, 0.32, -0.14),
        ("E6", 2.230, 0.290, 0.40, -0.12),
        ("G6", 2.405, 0.300, 0.42, +0.15),
        ("C7", 2.575, 0.345, 0.54, +0.06),
        ("D6", 2.770, 0.190, 0.48, -0.20),
    ]
    for note, tt0, gain, tau, pan in melody:
        ring = min(0.98, dur - tt0 - 0.02)
        sig = stereo_bell(hz(note), ring, tau, attack=0.0030, partials=BELL_PARTIALS,
                          detune_cents=2.2, width=0.40, air=8200.0)
        m.add(sig, t0=tt0, gain=gain, pan=pan, send=0.90)

    # (d) Airy swell rising into the final Cmaj9 (peaks right at the 2.2 s arrival).
    sw = swept_noise(1.06, 350.0, 6500.0, seed=731, width_oct=0.58, curve=0.90, tilt=0.10)
    pw = np.linspace(0.0, 1.0, sw.shape[-1])
    m.add(sw * beta_env(pw, 2.6, 1.6)[None, :], t0=1.50, gain=0.064, send=0.90)

    # (e) High shimmer bed (5–13 kHz) with slow tremolo, swelling into the climax.
    n = int(round(1.72 * SR))
    tt = tvec(n)
    r = rng_for(741)
    sh = fft_bandpass(r.standard_normal((2, n)), 5000.0, 13000.0, order=2)
    envsh = smoothstep(tt / 0.60) * np.exp(-np.maximum(tt - 0.60, 0.0) / 0.46) * smoothstep((1.72 - tt) / 0.40)
    trem = 1.0 + 0.30 * np.sin(TWO_PI * 6.8 * tt + 0.3) * np.sin(TWO_PI * 1.9 * tt)
    sh *= (envsh * trem)[None, :]
    sh /= math.sqrt(float(np.mean(sh ** 2))) + 1e-12
    m.add(sh, t0=1.60, gain=0.030, send=0.60)

    # (f) Sparkle pings cascading around the final chord.
    for note, tt0, gain, tau, pan in [("C8", 2.300, 0.050, 0.16, -0.42),
                                      ("G7", 2.385, 0.044, 0.18, +0.40),
                                      ("E8", 2.470, 0.046, 0.14, -0.28),
                                      ("C8", 2.560, 0.038, 0.17, +0.32),
                                      ("D8", 2.670, 0.034, 0.16, -0.34),
                                      ("G8", 2.780, 0.024, 0.15, +0.26)]:
        ping = bell_tone(hz(note), 0.55, tau, attack=0.002,
                         partials=((1.0, 1.0, 1.0), (2.0, 0.10, 0.55)), air=12000.0)
        m.add(ping, t0=tt0, gain=gain, pan=pan, send=1.15)

    ir = make_ir(seed=1701, dur=1.50, rt60=1.45, predelay=0.024, early=0.38)
    y = m.render(ir=ir, wet=0.25)
    y = fft_shelf(y, 7900.0, -1.5, "high", width=0.75)
    y = fft_peak(y, 190.0, 1.4, 0.9)
    return finalize(y, peak_db=-2.6, fade_in_ms=5.0, fade_out_ms=400.0)


# ============================================================================
#  8) click.wav — soft UI tap / tick (mono, ~80 ms)
# ============================================================================
def build_click() -> np.ndarray:
    dur = 0.080
    n = int(round(dur * SR))
    t = tvec(n)

    # Soft noise tick (1.7–5.2 kHz, ~2.8 ms decay, 0.8 ms attack).
    r = rng_for(801)
    tick = fft_bandpass(r.standard_normal(n), 1700.0, 5200.0, order=2)
    tick *= smoothstep(t / 0.0008) * np.exp(-t / 0.0028)
    tick /= float(np.max(np.abs(tick)))

    # Damped "tock" tone: 1550 Hz + 775 Hz lower body (slightly rounder decay).
    env_t = smoothstep(t / 0.0010) * np.exp(-t / 0.0105)
    tone = np.sin(TWO_PI * 1550.0 * t + 0.2) * env_t
    tone += 0.55 * np.sin(TWO_PI * 775.0 * t + 0.1) * smoothstep(t / 0.0012) * np.exp(-t / 0.0135)
    tone /= float(np.max(np.abs(tone)))

    # Tiny low body thump so the tap feels physical.
    thump = np.sin(TWO_PI * 180.0 * t) * smoothstep(t / 0.0012) * np.exp(-t / 0.015)
    thump /= float(np.max(np.abs(thump)))

    sig = 0.44 * tick + 0.74 * tone + 0.22 * thump
    sig = fft_lowpass(sig, 7500.0, order=2)
    sig = fft_highpass(sig, 140.0, order=2)
    sig = fft_shelf(sig, 4000.0, -3.0, "high", width=0.75)
    sig /= float(np.max(np.abs(sig)))
    return finalize(sig[None, :], peak_db=-4.0, fade_in_ms=1.2, fade_out_ms=30.0)


# ============================================================================
#  9) event_alert.wav — AI dispatch event triggered: tense "di-di-DAA" alert (stereo)
# ============================================================================
def build_event_alert() -> np.ndarray:
    """Round-3 突发事件 cue: urgent, amber-alert tension that never turns harsh.

    A minor colour (A2/E3/A3/C4 bed, A5→A5→C6 motif) = "attention / something is
    running".  Three ingredients carry the tension: a 7.2 Hz throbbing low pad,
    soft heartbeat sub pulses on a 0.21 s beat, and the staccato "di-di-DAA"
    dispatch motif landing on a held C6 (+E6/A4).  An uplink whoosh, radar
    shimmer and fading countdown ticks hand over to the event timer.
    """
    dur = 1.08
    m = Mix(dur, channels=2)

    # (a) Throbbing A-minor tension bed: pad ducked rhythmically at 7.2 Hz so it
    #     reads as a running engine / amber warning lamp, not as a calm chord.
    pad = pad_chord([hz("A2"), hz("E3"), hz("A3"), hz("C4")],
                    dur=1.04, attack=0.035, release=0.42, seed=2101,
                    detune_cents=5.2, bright=0.88, air=0.045, lfo=0.08)
    tp = tvec(pad.shape[-1])
    throb = 0.66 + 0.34 * (0.5 + 0.5 * np.cos(TWO_PI * 7.2 * tp - 0.6))
    m.add(pad * throb[None, :], t0=0.0, gain=0.360, send=0.80)

    # (b) Soft heartbeat pulse (84→60 Hz) on every ~0.21 s beat, fading out:
    #     urgency and weight without a heavy "deduction"-style thump.
    for t0, gain in [(0.035, 0.290), (0.245, 0.215), (0.455, 0.160),
                     (0.665, 0.115), (0.855, 0.072)]:
        n = int(round(0.17 * SR))
        tt = tvec(n)
        ph = glide_phase(exp_glide(84.0, 60.0, n))
        hb = np.sin(ph) + 0.30 * np.sin(2.0 * ph + 0.3) * np.exp(-tt / 0.045)
        hb *= smoothstep(tt / 0.006) * np.exp(-tt / 0.050) * smoothstep((0.17 - tt) / 0.06)
        hb /= float(np.max(np.abs(hb)))
        m.add(hb, t0=t0, gain=gain, send=0.06)

    # (c) Urgent dispatch motif "di-di-DAA": staccato A5, A5, then a held
    #     C6 (+ soft E6 and A4) — a minor-third lift that says "attention".
    for note, t0, ring, gain, tau, pan in [
        ("A5", 0.030, 0.34, 0.57, 0.080, -0.26),
        ("A5", 0.128, 0.34, 0.60, 0.080, +0.26),
        ("C6", 0.232, 0.82, 0.42, 0.300, 0.00),
        ("E6", 0.236, 0.80, 0.135, 0.260, +0.24),
        ("A4", 0.232, 0.82, 0.165, 0.300, -0.20),
    ]:
        sig = stereo_bell(hz(note), ring, tau, attack=0.0028, partials=ALERT_PARTIALS,
                          detune_cents=2.0, width=0.36, air=7200.0)
        m.add(sig, t0=t0, gain=gain, pan=pan, send=0.72)

    # (d) Quick airy "uplink" sweep swelling into the held chord.
    w = swept_noise(0.60, 520.0, 4600.0, seed=2111, width_oct=0.56, curve=0.82, tilt=0.08)
    p = np.linspace(0.0, 1.0, w.shape[-1])
    m.add(w * beta_env(p, 1.5, 2.1)[None, :], t0=0.0, gain=0.095, send=0.55)

    # (e) Digital "radar" shimmer tail: 3.2–9 kHz band with gentle 9 Hz tremolo,
    #     opening under the held C6 and decaying as the alert hands over.
    n = int(round(0.66 * SR))
    tt = tvec(n)
    r = rng_for(2121)
    sh = fft_bandpass(r.standard_normal((2, n)), 3200.0, 9000.0, order=2)
    env = smoothstep(tt / 0.10) * np.exp(-tt / 0.22) * smoothstep((0.66 - tt) / 0.22)
    trem = 1.0 + 0.32 * np.sin(TWO_PI * 9.0 * tt + 0.5)
    sh *= (env * trem)[None, :]
    sh /= math.sqrt(float(np.mean(sh ** 2))) + 1e-12
    m.add(sh, t0=0.22, gain=0.054, send=0.60)

    # (f) Quiet countdown "ticker" ticks after the hit — the event timer running.
    for i, t0 in enumerate([0.455, 0.560, 0.665, 0.770, 0.875]):
        tick = noise_burst(2131 + i, 1500.0, 5200.0, 0.0008, 0.0045, dur=0.05, shape=0.015)
        m.add(tick, t0=t0, gain=0.088 - 0.011 * i,
              pan=(-0.20 if i % 2 == 0 else 0.20), send=0.35)

    ir = make_ir(seed=2201, dur=1.05, rt60=0.95, predelay=0.018, early=0.42)
    y = m.render(ir=ir, wet=0.205)
    y = fft_shelf(y, 7000.0, -2.2, "high", width=0.7)      # tense, never piercing
    y = fft_peak(y, 300.0, 1.0, 0.9)
    return finalize(y, peak_db=-2.8, fade_in_ms=3.5, fade_out_ms=220.0,
                    limiter=0.80, limiter_release_ms=70.0)


# ============================================================================
#  10) event_bonus.wav — AI dispatch event reward credited: coin/chime rise (stereo)
# ============================================================================
def build_event_bonus() -> np.ndarray:
    """Round-3 突发事件 reward cue: credits rolling in, brighter and lighter than
    order_complete.

    F major (F–A–C) instead of order_complete's C major "ka-ching": no register
    clack and no heavy sub thump, just a light Fmaj9 pad, two coin-tray tinks, a
    fast glassy F5→A5→C6→F6→A6→C7 run, a high "confirmed" bloom, an eight-ping
    coin-rain cascade and a shimmer/air lift.  Distinct, positive, not cheesy.
    """
    dur = 1.22
    m = Mix(dur, channels=2)

    # (a) Light Fmaj9 pad for warmth; much lighter than order_complete's bed.
    pad = pad_chord([hz("F3"), hz("A3"), hz("C4"), hz("E4"), hz("G4")],
                    dur=1.18, attack=0.07, release=0.62, seed=3101,
                    detune_cents=4.2, bright=0.95, air=0.05, lfo=0.09)
    m.add(pad, t0=0.0, gain=0.205, send=0.85)

    # (b) Soft F2 root — a warm floor, not a thump.
    m.add(bass_tone(hz("F2"), 0.90, attack=0.025, release=0.50), t0=0.005, gain=0.175, send=0.04)

    # (c) Two tiny coin "tinks" (credits hitting the tray) before the run.
    for i, (t0, base, pan) in enumerate([(0.012, 1.00, -0.30), (0.052, 1.24, +0.28)]):
        n = int(round(0.12 * SR))
        tt = tvec(n)
        tink = np.zeros(n)
        for ratio, amp, tau in [(1.0, 1.0, 0.030), (1.52, 0.55, 0.022), (2.31, 0.32, 0.016)]:
            tink += amp * np.sin(TWO_PI * 3260.0 * base * ratio * tt + 0.4 * ratio) * np.exp(-tt / tau)
        tink *= smoothstep(tt / 0.0012) * smoothstep((0.12 - tt) / 0.03)
        tink /= float(np.max(np.abs(tink)))
        m.add(tink, t0=t0, gain=0.150, pan=pan, send=0.60)
        tick = noise_burst(3111 + i, 2400.0, 7500.0, 0.0006, 0.0040, dur=0.05, shape=0.012)
        m.add(tick, t0=t0, gain=0.078, pan=pan, send=0.35)

    # (d) Fast rising crystal arpeggio: F5 → A5 → C6 → F6 → A6 → C7.  Glassy
    #     SPARK_BELL partials, brighter and quicker than order_complete's coin bells.
    for note, t0, gain, tau, pan in [
        ("F5", 0.040, 0.300, 0.200, -0.32),
        ("A5", 0.098, 0.335, 0.220, +0.20),
        ("C6", 0.158, 0.365, 0.250, -0.14),
        ("F6", 0.222, 0.320, 0.310, +0.28),
        ("A6", 0.292, 0.285, 0.330, -0.22),
        ("C7", 0.366, 0.320, 0.440, +0.08),
    ]:
        ring = min(0.78, dur - t0 - 0.02)
        sig = stereo_bell(hz(note), ring, tau, attack=0.0022, partials=SPARK_BELL,
                          detune_cents=2.2, width=0.44, air=9500.0)
        m.add(sig, t0=t0, gain=gain, pan=pan, send=0.90)

    # (e) High "bonus confirmed" bloom: staggered F6 / A6 / C7.
    for note, t0, gain, tau, pan in [
        ("F6", 0.470, 0.165, 0.36, -0.34),
        ("A6", 0.520, 0.180, 0.40, +0.32),
        ("C7", 0.575, 0.170, 0.46, 0.00),
    ]:
        ring = min(0.62, dur - t0 - 0.02)
        sig = stereo_bell(hz(note), ring, tau, attack=0.0030, partials=SPARK_BELL,
                          detune_cents=2.0, width=0.46, air=9800.0)
        m.add(sig, t0=t0, gain=gain, pan=pan, send=1.0)

    # (f) Coin-rain tinkle cascade: short inharmonic metal pings (3.7–6.4 kHz)
    #     landing across the stereo field from 0.485 s to 0.985 s (no register clack).
    rain = [
        (0.485, 3720.0, 0.030, -0.36), (0.545, 5180.0, 0.022, 0.30),
        (0.612, 4210.0, 0.026, -0.18), (0.690, 6440.0, 0.018, 0.42),
        (0.760, 4550.0, 0.024, -0.40), (0.838, 5890.0, 0.020, 0.16),
        (0.915, 3920.0, 0.028, 0.34), (0.985, 5480.0, 0.018, -0.26),
    ]
    for i, (t0, base, tau, pan) in enumerate(rain):
        n = int(round(0.085 * SR))
        tt = tvec(n)
        c = (0.74 * np.sin(TWO_PI * base * tt) + 0.44 * np.sin(TWO_PI * base * 1.47 * tt + 0.7)
             + 0.24 * np.sin(TWO_PI * base * 2.09 * tt + 1.9)) * np.exp(-tt / tau)
        c *= smoothstep(tt / 0.0008) * smoothstep((0.085 - tt) / 0.02)
        c /= float(np.max(np.abs(c)))
        m.add(c, t0=t0, gain=0.105 * (0.94 ** i), pan=pan, send=0.85)
        if i < 6:
            tick = noise_burst(3141 + i, 2600.0, 8000.0, 0.0006, 0.0035, dur=0.04, shape=0.010)
            m.add(tick, t0=t0, gain=0.070 * (0.92 ** i), pan=-pan, send=0.40)

    # (g) Crystal sparkle pings dancing above the bloom and the coin rain.
    for note, t0, gain, tau, pan in [("C8", 0.405, 0.100, 0.110, 0.38),
                                     ("A7", 0.500, 0.088, 0.120, -0.34),
                                     ("D8", 0.615, 0.082, 0.120, 0.28),
                                     ("C8", 0.745, 0.068, 0.130, -0.26)]:
        ping = bell_tone(hz(note), 0.42, tau, attack=0.002,
                         partials=((1.0, 1.0, 1.0), (2.0, 0.10, 0.55)), air=11000.0)
        m.add(ping, t0=t0, gain=gain, pan=pan, send=1.0)

    # (h) Shimmer bed (6–13.5 kHz, 8.5 Hz tremolo) + rising 700→6500 Hz air lift.
    n = int(round(0.90 * SR))
    tt = tvec(n)
    rr = rng_for(3151)
    sh = fft_bandpass(rr.standard_normal((2, n)), 6000.0, 13500.0, order=2)
    env = smoothstep(tt / 0.14) * np.exp(-tt / 0.38) * smoothstep((0.90 - tt) / 0.30)
    trem = 1.0 + 0.35 * np.sin(TWO_PI * 8.5 * tt + 0.3)
    sh *= (env * trem)[None, :]
    sh /= math.sqrt(float(np.mean(sh ** 2))) + 1e-12
    m.add(sh, t0=0.20, gain=0.082, send=0.70)

    w = swept_noise(0.62, 700.0, 6500.0, seed=3161, width_oct=0.58, curve=0.82, tilt=0.10)
    p = np.linspace(0.0, 1.0, w.shape[-1])
    m.add(w * beta_env(p, 1.65, 1.55)[None, :], t0=0.0, gain=0.070, send=0.60)

    ir = make_ir(seed=3201, dur=1.12, rt60=1.00, predelay=0.020, early=0.42)
    y = m.render(ir=ir, wet=0.235)
    y = fft_shelf(y, 8000.0, -1.4, "high", width=0.7)
    y = fft_peak(y, 300.0, 0.8, 0.9)
    return finalize(y, peak_db=-2.6, fade_in_ms=2.5, fade_out_ms=290.0,
                    limiter=0.90, limiter_release_ms=70.0)


# ============================================================================
#  11) event_fail.wav — AI dispatch event expired / not completed (stereo)
# ============================================================================
def build_event_fail() -> np.ndarray:
    """Round-3 突发事件 "not completed / expired" cue: a soft let-down.

    Deliberately NOT deduction.wav: no sub drop, no metallic clank, no hard
    transient.  A dark A-minor pad catches a gentle descending mellow chime
    (E5 → C5 → A4 with a soft A3 root), a breathy air sigh slides down 2.4 kHz→
    380 Hz, and a last quiet C6/E6 "light dimming" chime fades out.  Wistful and
    polite — it says "the window closed", not "you were charged".
    """
    dur = 0.86
    m = Mix(dur, channels=2)

    # (a) Warm dark A-minor pad — an immediate soft landing (bright 0.72 = mellow).
    pad = pad_chord([hz("A2"), hz("E3"), hz("A3"), hz("C4")],
                    dur=0.82, attack=0.085, release=0.46, seed=4101,
                    detune_cents=4.6, bright=0.72, air=0.035, lfo=0.08)
    m.add(pad, t0=0.0, gain=0.150, send=0.80)

    # (b) Gentle descending "let-down" chime: E5 → C5 → A4 (+ soft A3 root).
    #     9 ms attacks and SOFT_PARTIALS keep it round and dark, not sparkly.
    for note, t0, gain, tau, pan in [
        ("E5", 0.028, 0.245, 0.165, -0.20),
        ("C5", 0.150, 0.230, 0.185, +0.18),
        ("A4", 0.290, 0.190, 0.240, 0.00),
        ("A3", 0.290, 0.105, 0.260, -0.06),
    ]:
        ring = min(0.56, dur - t0 - 0.02)
        sig = stereo_bell(hz(note), ring, tau, attack=0.009, partials=SOFT_PARTIALS,
                          detune_cents=2.0, width=0.38, air=4600.0)
        m.add(sig, t0=t0, gain=gain, pan=pan, send=0.78)

    # (c) Last quiet "dimming" chime: C6 / E6 fade in softly and evaporate.
    for note, t0, gain, tau, pan in [("C6", 0.470, 0.175, 0.210, 0.26),
                                     ("E6", 0.470, 0.112, 0.190, -0.24)]:
        ping = bell_tone(hz(note), 0.36, tau, attack=0.012, partials=SOFT_PARTIALS, air=6400.0)
        m.add(ping, t0=t0, gain=gain, pan=pan, send=1.0)

    # (d) Breath "sigh": band-passed air sliding down from 2.4 kHz to 380 Hz.
    w = swept_noise(0.66, 2400.0, 380.0, seed=4111, width_oct=0.66, curve=0.9, tilt=0.12)
    p = np.linspace(0.0, 1.0, w.shape[-1])
    m.add(w * beta_env(p, 1.2, 2.2)[None, :], t0=0.02, gain=0.090, send=0.55)

    # (d2) Soft "light dimming" air band (2.6–7 kHz): a quiet breathy shimmer
    #      that opens under the last chimes and fades with the tail.
    n = int(round(0.56 * SR))
    tt = tvec(n)
    rr = rng_for(4121)
    air = fft_bandpass(rr.standard_normal((2, n)), 2600.0, 7000.0, order=2)
    air *= (smoothstep(tt / 0.11) * np.exp(-tt / 0.20) * smoothstep((0.56 - tt) / 0.24))[None, :]
    air /= math.sqrt(float(np.mean(air ** 2))) + 1e-12
    m.add(air, t0=0.20, gain=0.028, send=0.60)

    # (e) Soft slow-attack 110→98 Hz "exhale" (60 ms attack: warmth, never a thud).
    n = int(round(0.55 * SR))
    tt = tvec(n)
    ph = glide_phase(exp_glide(110.0, 98.0, n))
    low = (np.sin(ph) + 0.35 * np.sin(2.0 * ph + 0.3))
    low *= smoothstep(tt / 0.060) * np.exp(-tt / 0.200) * smoothstep((0.55 - tt) / 0.20)
    low /= float(np.max(np.abs(low)))
    m.add(low, t0=0.015, gain=0.080, send=0.05)

    ir = make_ir(seed=4201, dur=0.88, rt60=0.86, predelay=0.016, early=0.40, bright=0.85)
    y = m.render(ir=ir, wet=0.215)
    y = fft_shelf(y, 5200.0, -2.2, "high", width=0.7)      # soft, dim, no sizzle
    y = fft_lowpass(y, 9500.0, order=2)
    y = fft_peak(y, 230.0, 0.9, 0.9)
    return finalize(y, peak_db=-4.2, fade_in_ms=4.5, fade_out_ms=230.0)


BUILDERS = {
    "connect.wav": build_connect,
    "scan_ok.wav": build_scan_ok,
    "scan_error.wav": build_scan_error,
    "label_ok.wav": build_label_ok,
    "order_complete.wav": build_order_complete,
    "deduction.wav": build_deduction,
    "settlement.wav": build_settlement,
    "click.wav": build_click,
    "event_alert.wav": build_event_alert,
    "event_bonus.wav": build_event_bonus,
    "event_fail.wav": build_event_fail,
}


# ============================================================================
#  WAV I/O
# ============================================================================
def write_wav(path: Path, x: np.ndarray, dither_seed: int) -> None:
    """Write float array (channels, n) in [-1, 1] as 16-bit PCM with TPDF dither."""
    x = np.asarray(x, dtype=float)
    if x.ndim == 1:
        x = x[None, :]
    ch, n = x.shape
    if not np.isfinite(x).all():
        raise FloatingPointError(f"{path.name}: non-finite samples")
    if float(np.max(np.abs(x))) >= 0.999:
        raise ValueError(f"{path.name}: refusing to write near-clipped float data")
    rng = rng_for(dither_seed)
    # TPDF dither of ±1 LSB (two uniform randoms), then round-half-away via np.round.
    dither = (rng.random((ch, n)) - rng.random((ch, n))) * (1.0 / 32768.0)
    y = np.round(np.clip(x + dither, -0.9999, 0.9999) * 32767.0).astype("<i2")
    # Keep the very first / last sample at exact digital silence so the file can
    # never tick on start/stop (the ±1 LSB dither on those two samples is dropped).
    y[:, 0] = 0
    y[:, -1] = 0
    raw = np.ascontiguousarray(y.T).tobytes()          # interleaved little-endian
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(ch)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(raw)


# ============================================================================
#  Verification
# ============================================================================
def analyze_wav(path: Path) -> dict:
    """Read a WAV back with the stdlib wave module and measure it with numpy."""
    size = path.stat().st_size
    with wave.open(str(path), "rb") as w:
        ch = w.getnchannels()
        sw = w.getsampwidth()
        sr = w.getframerate()
        nf = w.getnframes()
        comp = w.getcomptype()
        raw = w.readframes(nf)
    ints = np.frombuffer(raw, dtype="<i2")
    if ints.size != nf * ch:
        raise ValueError(f"{path.name}: frame count mismatch")
    ints = ints.reshape(-1, ch)
    x = ints.astype(np.float64) / 32768.0
    dur = nf / sr
    mono = x.mean(axis=1)

    peak = float(np.max(np.abs(x)))
    peak_db = 20.0 * math.log10(max(peak, 1e-12))
    rms = float(np.sqrt(np.mean(x ** 2)))
    rms_db = 20.0 * math.log10(max(rms, 1e-12))

    # Spectrum (Hann-windowed) for centroid and band-energy sanity.
    spec = np.abs(np.fft.rfft(mono * np.hanning(nf))) ** 2
    freqs = np.fft.rfftfreq(nf, 1.0 / sr)
    tot = float(spec.sum()) + 1e-30
    centroid = float((freqs * spec).sum() / tot)
    e_low = float(spec[freqs < 250.0].sum() / tot)
    e_mid = float(spec[(freqs >= 250.0) & (freqs < 4000.0)].sum() / tot)
    e_high = float(spec[freqs >= 4000.0].sum() / tot)

    # Envelope landmarks.
    absmono = np.abs(mono)
    thresh = max(peak * 0.02, 1e-4)
    onset_idx = int(np.argmax(absmono > thresh))
    onset_ms = 1000.0 * onset_idx / sr
    last_idx = int(nf - 1 - np.argmax(absmono[::-1] > 1e-4))
    tail_ms = 1000.0 * (nf - 1 - last_idx) / sr
    sigma = 0.001 * sr
    head_1ms = float(np.max(np.abs(x[: max(1, int(sigma))])))
    k2 = int(0.002 * sr)
    tail_2ms = float(np.max(np.abs(x[-k2:])))
    # Loudest 25 ms window (approximate "body" level).
    win = max(1, int(0.025 * sr))
    csum = np.cumsum(np.concatenate([[0.0], mono ** 2]))
    body_rms = math.sqrt(float(np.max((csum[win:] - csum[:-win]) / win)))

    dc = float(np.max(np.abs(x.mean(axis=0))))
    clip_count = int(np.sum(np.abs(ints.astype(np.int32)) >= 32767))
    finite_ok = bool(np.isfinite(x).all())
    if ch == 2:
        corr = float(np.corrcoef(x[:, 0], x[:, 1])[0, 1])
    else:
        corr = None

    return {
        "file": path.name,
        "size_bytes": int(size),
        "duration_s": round(dur, 4),
        "frames": int(nf),
        "channels": int(ch),
        "sample_width_bytes": int(sw),
        "sample_rate": int(sr),
        "compression": comp,
        "peak_dbfs": round(peak_db, 2),
        "rms_dbfs": round(rms_db, 2),
        "body_rms_dbfs": round(20.0 * math.log10(max(body_rms, 1e-12)), 2),
        "crest_db": round(peak_db - rms_db, 2),
        "start_amp_abs": float(abs(x[0]).max()),
        "end_amp_abs": float(abs(x[-1]).max()),
        "head_1ms_peak_dbfs": round(20.0 * math.log10(max(head_1ms, 1e-12)), 2),
        "tail_2ms_peak_dbfs": round(20.0 * math.log10(max(tail_2ms, 1e-12)), 2),
        "dc_offset": round(dc, 8),
        "clip_samples": clip_count,
        "finite": finite_ok,
        "onset_ms": round(onset_ms, 2),
        "tail_ms": round(tail_ms, 2),
        "centroid_hz": round(centroid, 1),
        "energy_low_pct": round(100.0 * e_low, 1),
        "energy_mid_pct": round(100.0 * e_mid, 1),
        "energy_high_pct": round(100.0 * e_high, 1),
        "stereo_corr": None if corr is None else round(corr, 3),
    }


def verify_all(verbose: bool = True) -> tuple[list[dict], list[str]]:
    """Verify all 8 WAVs exist and meet the contract.  Returns (rows, failures)."""
    rows: list[dict] = []
    failures: list[str] = []
    if not AUDIO_DIR.is_dir():
        return [], [f"audio directory missing: {AUDIO_DIR}"]
    present = sorted(p.name for p in AUDIO_DIR.glob("*.wav"))
    for name in FILES:
        path = AUDIO_DIR / name
        if not path.is_file():
            failures.append(f"MISSING {name}")
            continue
        try:
            m = analyze_wav(path)
        except Exception as exc:  # noqa: BLE001 - report every broken file
            failures.append(f"{name}: unreadable ({exc})")
            continue
        rows.append(m)
        spec = SPECS[name]
        dlo, dhi = spec["dur"]
        if not (dlo <= m["duration_s"] <= dhi):
            failures.append(f"{name}: duration {m['duration_s']:.3f}s outside [{dlo}, {dhi}]")
        if spec["ch"] and m["channels"] != spec["ch"]:
            failures.append(f"{name}: channels {m['channels']} != {spec['ch']}")
        if m["sample_rate"] != SR:
            failures.append(f"{name}: sample rate {m['sample_rate']} != {SR}")
        if m["sample_width_bytes"] != 2 or m["compression"] != "NONE":
            failures.append(f"{name}: not 16-bit PCM (sw={m['sample_width_bytes']}, comp={m['compression']})")
        if not m["finite"]:
            failures.append(f"{name}: non-finite samples")
        if m["clip_samples"] > 0:
            failures.append(f"{name}: {m['clip_samples']} clipped samples")
        if m["peak_dbfs"] > -1.0:
            failures.append(f"{name}: peak {m['peak_dbfs']} dBFS exceeds -1 dBFS ceiling")
        plo, phi = spec["peak"]
        if not (plo <= m["peak_dbfs"] <= phi):
            failures.append(f"{name}: peak {m['peak_dbfs']} dBFS outside target [{plo}, {phi}]")
        rlo, rhi = spec["rms"]
        if not (rlo <= m["rms_dbfs"] <= rhi):
            failures.append(f"{name}: RMS {m['rms_dbfs']} dBFS outside expected [{rlo}, {rhi}]")
        if m["start_amp_abs"] > 1e-6:
            failures.append(f"{name}: start amplitude {m['start_amp_abs']:.2e} not zero")
        if m["end_amp_abs"] > 1e-6:
            failures.append(f"{name}: end amplitude {m['end_amp_abs']:.2e} not zero")
        head_max = float(spec.get("head_1ms_max", -12.0))
        if m["head_1ms_peak_dbfs"] > head_max:
            failures.append(f"{name}: first 1 ms peaks at {m['head_1ms_peak_dbfs']} dBFS (abrupt start)")
        if m["tail_2ms_peak_dbfs"] > -30.0:
            failures.append(f"{name}: last 2 ms peaks at {m['tail_2ms_peak_dbfs']} dBFS (possible pop)")
        if m["dc_offset"] > 1e-3:
            failures.append(f"{name}: DC offset {m['dc_offset']:.2e}")
        if m["onset_ms"] > 60.0:
            failures.append(f"{name}: long lead-in silence ({m['onset_ms']} ms)")
    extras = sorted(set(present) - set(FILES))
    if extras:
        failures.append(f"unexpected extra WAV files in audio dir: {extras}")

    if verbose and rows:
        print()
        print("=" * 132)
        print("WAV VERIFICATION  (read back with stdlib wave + numpy; peak/RMS in dBFS, amplitudes in linear full-scale)")
        print("=" * 132)
        hdr = f"{'file':<19} {'dur(s)':>7} {'ch':>2} {'sr':>5} {'kbit':>6} {'peak':>7} {'RMS':>7} {'bodyRMS':>7} {'crest':>6} {'start':>8} {'end':>8} {'head1ms':>8} {'tail2ms':>8} {'onset':>6} {'centHz':>7} {'lo/mid/hi %':>15}"
        print(hdr)
        print("-" * len(hdr))
        for m in rows:
            kb = m["size_bytes"] / 1024.0
            bands = f"{m['energy_low_pct']:.0f}/{m['energy_mid_pct']:.0f}/{m['energy_high_pct']:.0f}"
            print(f"{m['file']:<19} {m['duration_s']:>7.3f} {m['channels']:>2} {m['sample_rate']:>5} {kb:>6.1f} "
                  f"{m['peak_dbfs']:>7.2f} {m['rms_dbfs']:>7.2f} {m['body_rms_dbfs']:>7.2f} {m['crest_db']:>6.2f} "
                  f"{m['start_amp_abs']:>8.1e} {m['end_amp_abs']:>8.1e} {m['head_1ms_peak_dbfs']:>8.1f} "
                  f"{m['tail_2ms_peak_dbfs']:>8.1f} {m['onset_ms']:>6.1f} {m['centroid_hz']:>7.0f} {bands:>15}")
        total = sum(m["size_bytes"] for m in rows)
        print("-" * len(hdr))
        print(f"total: {len(rows)}/{len(FILES)} files, {total/1024.0:.1f} KiB ({total/1048576.0:.3f} MiB)")
        print()
        print("file                clip  finite  dc_offset   stereo_corr  frames")
        for m in rows:
            corr = "-" if m["stereo_corr"] is None else f"{m['stereo_corr']:.3f}"
            print(f"{m['file']:<19} {m['clip_samples']:>4}  {str(m['finite']):<6}  {m['dc_offset']:.2e}   {corr:>10}  {m['frames']}")
        print()
        if failures:
            print("FAILURES:")
            for f in failures:
                print("  [FAIL] " + f)
        else:
            print(f"ALL CHECKS PASSED: {len(rows)}/{len(FILES)} WAVs valid, clean edges, no clipping, durations & levels in range.")
        print()
    return rows, failures


# ============================================================================
#  Optional visual inspection (PIL): waveform + spectrogram montages
# ============================================================================
BG = (10, 14, 20)
PANEL = (16, 22, 31)
GRID = (38, 48, 62)
TEXT = (222, 230, 240)
MUTED = (128, 144, 160)
AMBER = (255, 179, 71)
MINT = (95, 227, 176)
RED = (255, 107, 107)


def _fonts():
    from PIL import ImageFont
    base = Path("C:/Windows/Fonts")

    def load(name, size, fallback):
        try:
            return ImageFont.truetype(str(base / name), size)
        except Exception:  # noqa: BLE001
            try:
                return ImageFont.load_default(size=size)
            except Exception:  # noqa: BLE001
                return fallback
    fb = ImageFont.load_default()
    return {
        "title": load("segoeuib.ttf", 26, fb),
        "sub": load("segoeui.ttf", 14, fb),
        "label": load("segoeuib.ttf", 16, fb),
        "small": load("segoeui.ttf", 12, fb),
        "mono": load("consola.ttf", 12, fb),
        "monob": load("consolab.ttf", 13, fb),
    }


def _read_wav_float(path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(path), "rb") as w:
        ch, sr, nf = w.getnchannels(), w.getframerate(), w.getnframes()
        raw = w.readframes(nf)
    x = np.frombuffer(raw, dtype="<i2").astype(np.float64).reshape(-1, ch) / 32768.0
    return x.T, sr  # (ch, n)


def render_waveform_png(rows: list[dict]) -> None:
    from PIL import Image, ImageDraw
    fonts = _fonts()
    W = 1500
    left, right = 226, 26
    pw = W - left - right
    header = 82
    row_h = 142
    H = header + row_h * len(rows) + 18
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.text((left, 20), "PACKFLOW · Aurora Warehouse — sound-effect waveforms", font=fonts["title"], fill=TEXT)
    d.text((left, 54), "amber = left channel (upper lane)  ·  mint = right channel (lower lane)  ·  full file duration, peak-normalised per row (scale: -3 dBFS = top)",
           font=fonts["sub"], fill=MUTED)

    for i, m in enumerate(rows):
        y0 = header + i * row_h
        d.rounded_rectangle([14, y0, W - 14, y0 + row_h - 8], radius=8, fill=PANEL)
        x, sr = _read_wav_float(AUDIO_DIR / m["file"])
        ch, n = x.shape
        scale = max(float(np.max(np.abs(x))), 1e-9)
        cx = left
        ftop, fbot = y0 + 10, y0 + 110                 # waveform frame (100 px tall)
        cy = ftop + 50
        amp = 42.0
        # stereo: two separate lanes so L and R are both visible without overdraw
        cy_l, cy_r, hh = ftop + 25, ftop + 75, 21.5

        # label block
        d.text((left - 210, y0 + 12), m["file"], font=fonts["label"], fill=TEXT)
        d.text((left - 210, y0 + 36), f"{m['duration_s']:.3f} s  ·  {m['channels']}ch  ·  {m['sample_rate']} Hz / 16-bit",
               font=fonts["small"], fill=MUTED)
        d.text((left - 210, y0 + 54), f"peak {m['peak_dbfs']:.2f} dBFS   rms {m['rms_dbfs']:.2f} dBFS",
               font=fonts["mono"], fill=AMBER)
        d.text((left - 210, y0 + 72), f"centroid {m['centroid_hz']:.0f} Hz   onset {m['onset_ms']:.1f} ms",
               font=fonts["mono"], fill=MUTED)

        # frame + zero line
        d.rectangle([left, ftop, left + pw, fbot], outline=GRID)
        if ch == 2:
            d.line([left, cy_l, left + pw, cy_l], fill=GRID)
            d.line([left, cy_r, left + pw, cy_r], fill=GRID)
            d.line([left, cy, left + pw, cy], fill=(26, 34, 46))
            d.text((left - 8, cy_l), "L", font=fonts["small"], fill=AMBER, anchor="rm")
            d.text((left - 8, cy_r), "R", font=fonts["small"], fill=MINT, anchor="rm")
        else:
            d.line([left, cy, left + pw, cy], fill=GRID)
        # vertical time ticks
        dur = m["duration_s"]
        step = 0.1 if dur <= 0.8 else (0.2 if dur <= 1.8 else 0.5)
        k = 0.0
        while k <= dur + 1e-9:
            px = left + int(round(pw * k / dur))
            d.line([px, ftop, px, ftop + 5], fill=MUTED)
            d.line([px, fbot - 5, px, fbot], fill=MUTED)
            d.text((px + 2, fbot + 4), f"{k:.1f}s", font=fonts["small"], fill=MUTED)
            k += step

        # waveform min/max columns
        cols = pw
        edges = np.linspace(0, n, cols + 1).astype(int)
        for c in range(cols):
            a, b = edges[c], max(edges[c + 1], edges[c] + 1)
            b = min(b, n)
            seg = x[:, a:b]
            if seg.size == 0:
                continue
            if ch == 2:
                l_hi = float(seg[0].max()) / scale
                l_lo = float(seg[0].min()) / scale
                r_hi = float(seg[1].max()) / scale
                r_lo = float(seg[1].min()) / scale
                # L in the upper lane, R in the lower lane (both upright)
                d.line([cx + c, cy_l - l_hi * hh, cx + c, cy_l - l_lo * hh], fill=AMBER)
                d.line([cx + c, cy_r - r_hi * hh, cx + c, cy_r - r_lo * hh], fill=MINT)
            else:
                hi = float(seg[0].max()) / scale
                lo = float(seg[0].min()) / scale
                d.line([cx + c, cy - hi * amp, cx + c, cy - lo * amp], fill=AMBER)

    CHECK_DIR.mkdir(parents=True, exist_ok=True)
    img.save(WAVE_PNG, optimize=True)


def render_spectra_png(rows: list[dict]) -> None:
    from PIL import Image, ImageDraw
    fonts = _fonts()
    W = 1500
    left, right = 226, 26
    pw = W - left - right
    header = 82
    row_h = 118
    spec_h = 94
    cols = pw
    nfft = 2048
    fmin, fmax = 60.0, 16000.0
    H = header + row_h * len(rows) + 18
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.text((left, 20), "PACKFLOW · Aurora Warehouse — spectrograms (60 Hz – 16 kHz, log frequency)", font=fonts["title"], fill=TEXT)
    d.text((left, 54), "Hann-windowed STFT (2048 pt), relative dB per row; brighter = stronger.  Vertical guides: 100 Hz · 250 Hz · 500 Hz · 1 kHz · 2 kHz · 4 kHz · 8 kHz · 16 kHz",
           font=fonts["sub"], fill=MUTED)

    # colormap stops
    stops_x = np.array([0.0, 0.30, 0.55, 0.78, 1.0])
    stops_rgb = np.array([[6, 9, 16], [22, 36, 78], [130, 62, 84], [255, 150, 48], [255, 245, 200]], dtype=float)

    def colormap(v: np.ndarray) -> np.ndarray:
        v = np.clip(v, 0.0, 1.0)
        out = np.zeros(v.shape + (3,), dtype=float)
        for c in range(3):
            out[..., c] = np.interp(v, stops_x, stops_rgb[:, c])
        return out.astype(np.uint8)

    win = np.hanning(nfft)
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    row_f = np.geomspace(fmin, fmax, spec_h)
    row_edges = np.concatenate([[fmin], np.sqrt(row_f[:-1] * row_f[1:]), [fmax]])
    lo_bins = np.searchsorted(freqs, row_edges[:-1])
    hi_bins = np.maximum(lo_bins + 1, np.searchsorted(freqs, row_edges[1:]))
    lo_bins = np.clip(lo_bins, 1, len(freqs) - 2)
    hi_bins = np.clip(hi_bins, lo_bins + 1, len(freqs))

    for i, m in enumerate(rows):
        y0 = header + i * row_h
        d.rounded_rectangle([14, y0, W - 14, y0 + row_h - 8], radius=8, fill=PANEL)
        x, sr = _read_wav_float(AUDIO_DIR / m["file"])
        mono = x.mean(axis=0)
        n = len(mono)
        padded = np.concatenate([np.zeros(nfft // 2), mono, np.zeros(nfft // 2)])
        centers = np.linspace(0, n - 1, cols).astype(int)
        spec = np.zeros((len(freqs), cols))
        for c, ctr in enumerate(centers):
            seg = padded[ctr:ctr + nfft] * win
            spec[:, c] = np.abs(np.fft.rfft(seg))
        band = np.empty((spec_h, cols))
        for r in range(spec_h):
            band[r] = spec[lo_bins[r]:hi_bins[r]].max(axis=0)
        db = 20.0 * np.log10(np.maximum(band, 1e-9))
        db -= float(np.percentile(db, 99.7))
        v = np.clip((db + 70.0) / 70.0, 0.0, 1.0)
        rgb = colormap(v)[::-1]  # high freq at top
        img.paste(Image.fromarray(rgb, "RGB"), (left, y0 + 10))

        # frame, labels
        d.rectangle([left, y0 + 10, left + pw - 1, y0 + 10 + spec_h - 1], outline=GRID)
        d.text((left - 210, y0 + 14), m["file"], font=fonts["label"], fill=TEXT)
        d.text((left - 210, y0 + 38), f"{m['duration_s']:.3f} s  ·  centroid {m['centroid_hz']:.0f} Hz",
               font=fonts["small"], fill=MUTED)
        d.text((left - 210, y0 + 56), f"low {m['energy_low_pct']:.0f}%  mid {m['energy_mid_pct']:.0f}%  high {m['energy_high_pct']:.0f}%",
               font=fonts["mono"], fill=AMBER)
        d.text((left - 210, y0 + 74), f"peak {m['peak_dbfs']:.2f} dBFS · rms {m['rms_dbfs']:.2f} dBFS",
               font=fonts["mono"], fill=MUTED)
        for gf in [100, 250, 500, 1000, 2000, 4000, 8000]:
            px = left + int(round(pw * (math.log(gf / fmin) / math.log(fmax / fmin))))
            d.line([px, y0 + 10, px, y0 + 10 + spec_h - 1], fill=(60, 70, 86))
            lab = f"{gf/1000:.0f}k" if gf >= 1000 else f"{gf}"
            d.text((px + 2, y0 + 10 + spec_h + 2), lab + " Hz", font=fonts["small"], fill=MUTED)
        # time ticks
        dur = m["duration_s"]
        step = 0.1 if dur <= 0.8 else (0.2 if dur <= 1.8 else 0.5)
        k = 0.0
        while k <= dur + 1e-9:
            px = left + int(round(pw * k / dur))
            d.line([px, y0 + 10, px, y0 + 14], fill=(240, 240, 240))
            k += step

    CHECK_DIR.mkdir(parents=True, exist_ok=True)
    img.save(SPEC_PNG, optimize=True)


# ============================================================================
#  Main
# ============================================================================
def _print_json_report(rows: list[dict], failures: list[str], elapsed: float) -> None:
    CHECK_DIR.mkdir(parents=True, exist_ok=True)
    payload = {
        "project": "PACKFLOW · Aurora Warehouse — pack-sort sound effects",
        "generator": "scripts/pack-sort/generate_audio.py",
        "engine": "pure numpy + stdlib wave (no scipy, no samples, no network)",
        "master_seed": MASTER_SEED,
        "sample_rate": SR,
        "bit_depth": 16,
        "elapsed_seconds": round(elapsed, 2),
        "all_checks_passed": len(failures) == 0,
        "failures": failures,
        "files": [],
    }
    for m in rows:
        payload["files"].append({**m, "design": DESIGN.get(m["file"], "")})
    payload["total_bytes"] = sum(m["size_bytes"] for m in rows)
    payload["total_kib"] = round(payload["total_bytes"] / 1024.0, 1)
    REPORT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def main() -> int:
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    parser = argparse.ArgumentParser(description="Synthesise PACKFLOW pack-sort sound effects")
    parser.add_argument("--verify-only", action="store_true", help="do not synthesise; verify existing WAVs")
    parser.add_argument("--skip-png", action="store_true", help="skip waveform/spectrogram PNG rendering")
    args = parser.parse_args()

    t_start = time.time()
    if not args.verify_only:
        AUDIO_DIR.mkdir(parents=True, exist_ok=True)
        print(f"Synthesising {len(BUILDERS)} sound effects -> {AUDIO_DIR}")
        for idx, name in enumerate(FILES):
            t0 = time.time()
            y = BUILDERS[name]()
            ch, n = y.shape
            write_wav(AUDIO_DIR / name, y, dither_seed=9000 + idx)
            print(f"  [{idx + 1}/{len(FILES)}] {name:<19} {n / SR:5.2f} s  {ch}ch  "
                  f"peak {20 * math.log10(float(np.max(np.abs(y)))):6.2f} dBFS  "
                  f"({time.time() - t0:.2f} s synth)")

    rows, failures = verify_all(verbose=True)
    elapsed = time.time() - t_start
    _print_json_report(rows, failures, elapsed)

    if rows and not args.skip_png:
        try:
            CHECK_DIR.mkdir(parents=True, exist_ok=True)
            render_waveform_png(rows)
            render_spectra_png(rows)
            print(f"Visual checks written: {WAVE_PNG}")
            print(f"                        {SPEC_PNG}")
        except Exception as exc:  # noqa: BLE001 - visuals are optional, never fail the build
            print(f"[warn] PNG rendering skipped: {exc}")
    print(f"Report: {REPORT_PATH}")
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
