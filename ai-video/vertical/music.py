# Synthesizes a soft, royalty-free ambient piano-pad bed: Cmaj7 - Am7 - Fmaj7 - G6, 4 s per chord.
# Usage: python3 music.py <seconds> <out.wav>
import sys, numpy as np, soundfile as sf
SR, dur = 44100, float(sys.argv[1])
t = np.arange(int(SR * dur)) / SR
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
CHORDS = [[48, 55, 64, 71], [45, 52, 60, 67], [41, 48, 57, 64], [43, 50, 59, 64]]
out = np.zeros_like(t)
for k in range(int(dur // 4) + 1):
    s = k * 4.0; chord = CHORDS[k % 4]
    seg = (t >= s) & (t < s + 5.5); tt = t[seg] - s
    env = np.minimum(tt / 1.2, 1) * np.exp(-np.maximum(tt - 1.2, 0) / 2.2)
    for i, n in enumerate(chord):
        f = hz(n)
        tone = np.sin(2 * np.pi * f * tt) + .3 * np.sin(4 * np.pi * f * tt) + .1 * np.sin(6 * np.pi * f * tt)
        out[seg] += tone * env * (0.9 if i == 0 else 0.55)
    # gentle arpeggio pluck on top
    for j, n in enumerate([chord[2] + 12, chord[3] + 12, chord[1] + 12, chord[3] + 12]):
        ps = s + j * 1.0; m = (t >= ps) & (t < ps + 1.6); pt = t[m] - ps
        out[m] += .35 * np.sin(2 * np.pi * hz(n) * pt) * np.exp(-pt * 3.2) * np.minimum(pt / .01, 1)
out /= np.max(np.abs(out)) + 1e-9
fade = np.minimum(1, t / 2) * np.minimum(1, (dur - t) / 3)
sf.write(sys.argv[2], (out * fade * 0.8).astype(np.float32), SR)
