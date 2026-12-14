#!/usr/bin/env bash
# Build the presenter version of the explainer:
#   presenter clip intro (with title panel)  ->  crossfade  ->  animated explainer
#   with a "Your guide" badge of the presenter in the corner, and background music.
#
# Usage: ./build_presenter.sh <presenter_clip.mp4> [output.mp4]
# Needs: ffmpeg, node with playwright, python3 with numpy. Expects explainer.html
# to have been rendered to ai-automation-augmentation-agency.mp4 already.
set -euo pipefail
cd "$(dirname "$0")"

CLIP=$1
OUT=${2:-ai-explainer-with-presenter.mp4}
EXPLAINER=ai-automation-augmentation-agency.mp4
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

FADE=0.6      # crossfade length between intro and explainer
FACE_AT=0.3   # time in the clip used for the round badge
INTRO=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$CLIP")

# 1. still graphics
ffmpeg -v error -y -ss "$FACE_AT" -i "$CLIP" -frames:v 1 -vf "crop=700:700:10:130" "$WORK/face.png"
node - "$WORK" <<'EOF'
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const dir = process.argv[2];
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + path.resolve('overlays.html'));
  const face = 'data:image/png;base64,' + fs.readFileSync(path.join(dir, 'face.png')).toString('base64');
  const out = await p.evaluate(f => window.drawAll(f), face);
  for (const [k, v] of Object.entries(out)) fs.writeFileSync(path.join(dir, k + '.png'), Buffer.from(v.split(',')[1], 'base64'));
  await b.close();
})();
EOF

# 2. music: quiet pad under the intro, then the scene-timed track
python3 music.py "$WORK/music.wav" "$(python3 -c "print($INTRO - $FADE)")"

# 3. intro: blurred clip background, tint, rounded clip, frame, title fading in
ffmpeg -v error -y -i "$CLIP" -loop 1 -i "$WORK/tint.png" -loop 1 -i "$WORK/title.png" \
  -loop 1 -i "$WORK/mask.png" -loop 1 -i "$WORK/frame.png" -filter_complex "
  [0:v]fps=30,setsar=1,split[a][b];
  [a]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,gblur=sigma=30,eq=brightness=-0.05[bg];
  [b]scale=360:640,eq=brightness=0.03:contrast=1.05:saturation=1.05,format=rgba[fg0];
  [3:v]scale=360:640,format=gray[m];
  [fg0][m]alphamerge[fg];
  [2:v]format=rgba,fade=in:st=0.8:d=1.2:alpha=1[ttl];
  [bg][1:v]overlay=shortest=1[v1];
  [v1][fg]overlay=90:40[v2];
  [v2][4:v]overlay[v3];
  [v3][ttl]overlay=shortest=1,format=yuv420p[v]" \
  -map '[v]' -map 0:a -t "$INTRO" -c:v libx264 -crf 19 -preset medium -c:a aac -ar 48000 -b:a 192k "$WORK/intro.mp4"

# 4. explainer with the badge fading in at bottom-right
ffmpeg -v error -y -i "$EXPLAINER" -loop 1 -i "$WORK/badge.png" -filter_complex "
  [1:v]format=rgba,fade=in:st=0.6:d=0.8:alpha=1[bd];
  [0:v][bd]overlay=W-w-8:H-h-10:shortest=1,format=yuv420p[v]" \
  -map '[v]' -an -c:v libx264 -crf 19 -preset medium "$WORK/main.mp4"

# 5. join with a crossfade; voice from the intro mixed over the music
OFFSET=$(python3 -c "print($INTRO - $FADE)")
ffmpeg -v error -y -i "$WORK/intro.mp4" -i "$WORK/main.mp4" -i "$WORK/music.wav" -filter_complex "
  [0:v][1:v]xfade=transition=fade:duration=$FADE:offset=$OFFSET,format=yuv420p[v];
  [0:a]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100,afade=t=out:st=$(python3 -c "print($INTRO - 0.4)"):d=0.4[voice];
  [voice][2:a]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95[a]" \
  -map '[v]' -map '[a]' -c:v libx264 -crf 19 -preset medium -c:a aac -b:a 192k -movflags +faststart "$OUT"

echo "wrote $OUT ($(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT")s)"
