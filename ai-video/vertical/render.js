// Renders scene.html (1080x1920) frame by frame, then mixes narration + music into ai-at-work-vertical.mp4.
// Run narration.py first (it writes narration.wav and timings.json).
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const dir = __dirname, FPS = 30;
const timings = JSON.parse(fs.readFileSync(path.join(dir, 'timings.json')));
fs.writeFileSync(path.join(dir, 'timings.js'), 'window.TIMINGS=' + JSON.stringify(timings) + ';');
execFileSync('python3', [path.join(dir, 'music.py'), String(timings.total), path.join(dir, 'music.wav')]);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  await page.goto('file://' + path.join(dir, 'scene.html') + '?frames');
  await page.evaluate(() => document.fonts.ready);
  const out = path.join(dir, 'ai-at-work-vertical.mp4');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
    '-i', path.join(dir, 'narration.wav'), '-i', path.join(dir, 'music.wav'),
    '-filter_complex', '[1:a]aresample=44100,volume=1.6[v];[2:a]volume=0.13[m];[v][m]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95[a]',
    '-map', '0:v', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '19', '-preset', 'medium', '-profile:v', 'high',
    '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const frames = Math.round(timings.total * FPS);
  for (let f = 0; f < frames; f++) {
    const data = await page.evaluate(t => { window.render(t); return document.getElementById('c').toDataURL('image/png'); }, f / FPS);
    if (!ff.stdin.write(Buffer.from(data.split(',')[1], 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
    if (f % 300 === 0) console.log(`frame ${f}/${frames}`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  await browser.close();
  console.log('done:', out);
})();
