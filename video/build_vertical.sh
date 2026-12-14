#!/usr/bin/env bash
# Vertical (1080x1920) version: the animated explainer on top, the presenter
# clip below. The clip loops for the whole video; the presenter's voice plays
# on the first pass, with the music ducked under it, then the music carries on.
#
# Usage: ./build_vertical.sh <presenter_clip.mp4> [output.mp4]
set -euo pipefail
cd "$(dirname "$0")"

CLIP=$1
OUT=${2:-ai-explainer-vertical.mp4}
EXPLAINER=ai-automation-augmentation-agency.mp4
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$EXPLAINER")
VOICE=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$CLIP")

# Layout (px)
TOP_Y=170          # explainer: 1080x608 at this y
CLIP_Y=800         # presenter: fills from here to the bottom
CLIP_H=$((1920 - CLIP_Y))

# 1. frame graphics (header, divider, label) as one transparent PNG
node - "$WORK/frame.png" "$TOP_Y" "$CLIP_Y" <<'EOF'
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const [out, topY, clipY] = [process.argv[2], +process.argv[3], +process.argv[4]];
  const b = await chromium.launch(); const p = await b.newPage();
  await p.setContent('<canvas id="c" width="1080" height="1920"></canvas>');
  const data = await p.evaluate(async ([topY, clipY]) => {
    await document.fonts.ready;
    const F = 'Inter, "DejaVu Sans", Arial, sans-serif';
    const c = document.getElementById('c').getContext('2d');
    const rr = (x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    // header
    c.textAlign = 'center';
    c.font = `700 28px ${F}`; c.fillStyle = '#94a3b8'; c.fillText('THE THREE PILLARS OF AI', 540, 72);
    const parts = [['Automation', '#38bdf8'], [' · ', '#64748b'], ['Augmentation', '#f59e0b'], [' · ', '#64748b'], ['Agency', '#a78bfa']];
    c.font = `800 50px ${F}`; c.textAlign = 'left';
    let w = parts.reduce((s, [t]) => s + c.measureText(t).width, 0), x = 540 - w / 2;
    for (const [t, col] of parts) { c.fillStyle = col; c.fillText(t, x, 136); x += c.measureText(t).width; }
    // gradient divider between the two panels
    const g = c.createLinearGradient(0, 0, 1080, 0);
    g.addColorStop(0, '#38bdf8'); g.addColorStop(.5, '#f59e0b'); g.addColorStop(1, '#a78bfa');
    c.fillStyle = g; c.fillRect(60, (topY + 608 + clipY) / 2 - 2, 960, 4);
    // presenter label
    c.fillStyle = 'rgba(11,17,32,0.82)'; rr(40, 1920 - 120, 220, 64, 32); c.fill();
    c.fillStyle = '#ef4444'; c.beginPath(); c.arc(80, 1920 - 88, 11, 0, 7); c.fill();
    c.font = `700 30px ${F}`; c.fillStyle = '#e2e8f0'; c.fillText('Your guide', 104, 1920 - 77);
    return document.getElementById('c').toDataURL('image/png');
  }, [topY, clipY]);
  fs.writeFileSync(out, Buffer.from(data.split(',')[1], 'base64')); await b.close();
})();
EOF

# 2. music (same scene-timed track as the explainer)
python3 music.py "$WORK/music.wav"

# 3. compose
ffmpeg -v error -y \
  -i "$EXPLAINER" -stream_loop -1 -i "$CLIP" -loop 1 -i "$WORK/frame.png" -i "$CLIP" -i "$WORK/music.wav" \
  -filter_complex "
  color=c=0x0b1120:s=1080x1920:r=30[bg];
  [0:v]scale=1080:608,setsar=1[top];
  [1:v]fps=30,eq=brightness=0.03:contrast=1.05,setsar=1,split[p1][p2];
  [p1]scale=1080:-2,crop=1080:$CLIP_H,gblur=sigma=28,eq=brightness=-0.12[pbg];
  [p2]scale=-2:$CLIP_H[pfg];
  [pbg][pfg]overlay=(W-w)/2:0[pres];
  [bg][top]overlay=0:$TOP_Y:shortest=1[v1];
  [v1][pres]overlay=0:$CLIP_Y[v2];
  [v2][2:v]overlay,trim=duration=$DUR,format=yuv420p[v];
  [3:a]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100,afade=t=out:st=$(python3 -c "print($VOICE - 0.4)"):d=0.4[voice];
  [4:a]volume='if(lt(t,$VOICE),0.4,min(1,0.4+0.6*(t-$VOICE)))':eval=frame[mus];
  [voice][mus]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95,atrim=duration=$DUR[a]" \
  -map '[v]' -map '[a]' -c:v libx264 -crf 20 -preset medium -c:a aac -b:a 192k -movflags +faststart "$OUT"

echo "wrote $OUT ($(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT")s)"
