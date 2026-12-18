// Renders scene.html frame by frame and encodes ai-in-daily-workflow.mp4 with ffmpeg.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const FPS = 30;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto('file://' + path.join(__dirname, 'scene.html') + '?frames');
  const total = await page.evaluate(() => window.TOTAL);
  const out = path.join(__dirname, 'ai-in-daily-workflow.mp4');
  // Gentle synthesized pad: two soft chords alternating, faded in/out.
  const music = `aevalsrc='0.06*sin(2*PI*220*t)*(1+0.3*sin(2*PI*0.25*t))+0.05*sin(2*PI*277.18*t)+0.045*sin(2*PI*329.63*t)+0.03*sin(2*PI*110*t)':s=44100:d=${total},afade=t=in:d=2,afade=t=out:st=${total - 3}:d=3,lowpass=f=1200`;
  const ff = spawn('ffmpeg', ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
    '-f', 'lavfi', '-i', music, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'medium',
    '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const frames = total * FPS;
  for (let f = 0; f < frames; f++) {
    const data = await page.evaluate(t => { window.render(t); return document.getElementById('c').toDataURL('image/png'); }, f / FPS);
    const buf = Buffer.from(data.split(',')[1], 'base64');
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (f % 150 === 0) console.log(`frame ${f}/${frames}`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  await browser.close();
  console.log('done:', out);
})();
