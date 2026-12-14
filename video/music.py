"""Generate an original background track for the explainer video.

Calm lo-fi progression (Cmaj7 - Am7 - Fmaj7 - G6) at 96 BPM whose layers
follow the video's scenes. Writes a 16-bit stereo WAV.

    python3 music.py out.wav [intro_seconds]

With intro_seconds, the track starts with that many seconds of a quiet pad
(to sit under a presenter talking), then the scene-timed arrangement.
"""
import sys
import wave

import numpy as np

SR = 44100
INTRO = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0
DUR = 69.0 + INTRO
BPM = 96
BEAT = 60 / BPM
BAR = 4 * BEAT
N = int(SR * DUR)
t_all = np.arange(N) / SR

CHORDS = [  # MIDI notes
    [48, 52, 55, 59],  # Cmaj7
    [45, 48, 52, 55],  # Am7
    [41, 45, 48, 52],  # Fmaj7
    [43, 47, 50, 52],  # G6
]
ROOTS = [36, 33, 29, 31]


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def ramp(t, a, b):
    """0 before a, 1 after b, smooth in between."""
    x = np.clip((t - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)


def add(buf, start, sig):
    i = int(start * SR)
    if i >= N:
        return
    sig = sig[: N - i]
    buf[i : i + len(sig)] += sig


def tone(freq, length, harmonics=((1, 1.0),), attack=0.01, decay=1.0, detune=0.0):
    t = np.arange(int(length * SR)) / SR
    s = np.zeros_like(t)
    for h, amp in harmonics:
        s += amp * np.sin(2 * np.pi * freq * h * (1 + detune) * t)
    env = np.minimum(1, t / attack) * np.exp(-t / decay)
    return s * env


def echo(x, taps=((0.31, 0.32), (0.47, 0.2), (0.78, 0.12), (1.1, 0.07))):
    y = x.copy()
    for d, g in taps:
        k = int(d * SR)
        y[k:] += g * x[:-k]
    return y


pad = np.zeros(N)
arp = np.zeros(N)
bass = np.zeros(N)
drums = np.zeros(N)
rng = np.random.default_rng(7)

nbars = int(np.ceil(DUR / BAR)) + 1
for b in range(nbars):
    t0 = b * BAR
    chord = CHORDS[b % 4]
    # pad: soft, slightly detuned, long attack/release overlapping the next bar
    for m in chord:
        for det in (-0.003, 0.003):
            s = tone(hz(m), BAR + 1.5, ((1, 1), (2, .25), (3, .08)), attack=0.8, decay=6, detune=det)
            s *= np.minimum(1, (BAR + 1.5 - np.arange(len(s)) / SR) / 1.5)  # release
            add(pad, t0, s * 0.05)
    # arpeggio: 8th notes up an octave, a gentle pattern over the chord tones
    pattern = [0, 1, 2, 3, 2, 1, 2, 3]
    for k, idx in enumerate(pattern):
        m = chord[idx] + 24 if k % 4 != 3 else chord[idx] + 12
        add(arp, t0 + k * BEAT / 2, tone(hz(m), 1.2, ((1, 1), (2, .3), (4, .05)), attack=0.004, decay=0.28) * 0.09)
    # bass: root on beats 1 and 3 (with a passing fifth on beat 4)
    r = ROOTS[b % 4]
    for beat, note, ln in ((0, r, 2 * BEAT), (2, r, BEAT), (3, r + 7, BEAT)):
        add(bass, t0 + beat * BEAT, tone(hz(note), ln, ((1, 1), (2, .35), (3, .1)), attack=0.01, decay=0.6) * 0.22)
    # drums: soft kick on 1 & 3, hats on off-beats, light snare-ish click on 2 & 4
    for beat in range(4):
        bt = t0 + beat * BEAT
        if beat in (0, 2):
            tt = np.arange(int(0.35 * SR)) / SR
            f = 45 + 75 * np.exp(-tt / 0.04)
            add(drums, bt, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt / 0.12) * 0.5)
        else:
            tt = np.arange(int(0.18 * SR)) / SR
            nz = rng.standard_normal(len(tt))
            nz = np.diff(nz, prepend=0)  # brighten
            add(drums, bt, nz * np.exp(-tt / 0.05) * 0.06)
        tt = np.arange(int(0.06 * SR)) / SR
        nz = np.diff(np.diff(rng.standard_normal(len(tt)), prepend=0), prepend=0)
        add(drums, bt + BEAT / 2, nz * np.exp(-tt / 0.015) * 0.035)

# Scene-driven arrangement (scene times match explainer.html, after the intro)
t = t_all - INTRO
duck = 1.0 - 0.6 * (1 - ramp(t, -1.0, 0.5)) if INTRO else 1.0  # quiet under the voice
pad_lvl = (1.0 - 0.25 * ramp(t, 20, 22)) * duck
arp_lvl = ramp(t, 5.5, 7.5) * (1 - 0.3 * ramp(t, 62, 64))
bass_lvl = ramp(t, 20.5, 22.5) * (1 - ramp(t, 62.5, 64))
drum_lvl = ramp(t, 20.5, 22) * (0.75 + 0.25 * ramp(t, 35, 37)) * (1 - ramp(t, 62.5, 63.5))
master = ramp(t_all, 0, 2.0) * (1 - ramp(t_all, DUR - 4.5, DUR - 0.2))

arp_wet = echo(arp)
mono = pad * pad_lvl + bass * bass_lvl + drums * drum_lvl

# simple stereo: arp echoes ping-pong a little, pad slightly widened
left = mono + arp_lvl * (arp + 0.6 * (arp_wet - arp)) + 0.15 * np.roll(pad, int(0.011 * SR)) * pad_lvl
right = mono + arp_lvl * (arp + 0.9 * (arp_wet - arp)) + 0.15 * np.roll(pad, int(0.017 * SR)) * pad_lvl
stereo = np.stack([left, right], axis=1) * master[:, None]

# soft clip, then normalise to about -3 dBFS peak
stereo = np.tanh(stereo * 1.2)
stereo *= 0.7 / np.max(np.abs(stereo))

out = sys.argv[1] if len(sys.argv) > 1 else "music.wav"
with wave.open(out, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((stereo * 32767).astype("<i2").tobytes())
print("wrote", out)
