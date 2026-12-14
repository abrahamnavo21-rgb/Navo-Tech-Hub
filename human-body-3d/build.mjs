// Build pipeline (all free / open-source):
//   1. eSpeak NG + MBROLA  -> narration WAV per chapter
//   2. timeline.json        -> chapter timings + subtitle timings
//   3. Three.js in headless Chromium (Playwright) -> frames, rendered in parallel
//   4. FFmpeg               -> H.264 video, synthesized ambient music, final MP4
// Usage: node build.mjs [--preview t1,t2,...] [--fps 30] [--workers 3] [--only-audio]
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { CHAPTERS, spoken } from './chapters.mjs';

const DIR = new URL('.', import.meta.url).pathname;
const OUT = join(DIR, 'out'); mkdirSync(OUT, { recursive: true });
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FPS = +arg('--fps', 30); const WORKERS = +arg('--workers', 3);
const preview = arg('--preview', null);

// ---------- 1+2. narration and timeline ----------
const dur = (f) => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString();
let t = 0; const chapters = [];
for (const [i, c] of CHAPTERS.entries()) {
  const wav = join(OUT, `vo_${String(i).padStart(2, '0')}.wav`);
  if (!existsSync(wav)) execFileSync('espeak-ng', ['-v', 'mb-us2', '-s', '138', '-p', '42', '-g', '4', '-a', '70', '-w', wav, spoken(c.text)]);
  const d = dur(wav); const lead = c.lead ?? 1.0; const tail = c.tail ?? 1.3;
  const total = lead + d + tail;
  // subtitles: split into sentences, time each by its share of characters
  const sents = c.text.match(/[^.!?]+[.!?]+/g).map((s) => s.trim());
  const chars = sents.reduce((a, s) => a + s.length + 8, 0); let s0 = t + lead;
  const sentences = sents.map((s) => { const sd = d * (s.length + 8) / chars; const r = { text: s, s: s0, e: s0 + sd }; s0 += sd; return r; });
  chapters.push({ id: c.id, num: c.num, title: c.title, color: c.color, start: t, dur: total, voStart: t + lead, wav, sentences });
  t += total;
}
const TL = { fps: FPS, total: t, chapters };
writeFileSync(join(DIR, 'timeline.json'), JSON.stringify(TL, null, 1));
console.log(`timeline: ${chapters.length} chapters, ${t.toFixed(1)} s`);
for (const c of chapters) console.log(`  ${c.id.padEnd(13)} ${c.start.toFixed(1).padStart(6)}s  +${c.dur.toFixed(1)}s`);
if (process.argv.includes('--only-audio')) { await buildAudio(); process.exit(0); }

// ---------- static server ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const p = join(DIR, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(DIR) || !existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(8123, '127.0.0.1');

async function openPage() {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error('console:', m.text()); });
  await page.goto('http://127.0.0.1:8123/scene.html');
  await page.waitForFunction('window.sceneReady === true', null, { timeout: 120000 });
  return { browser, page };
}

// ---------- preview stills ----------
if (preview) {
  const { browser, page } = await openPage();
  for (const s of preview.split(',')) {
    const ts = +s; const t0 = Date.now();
    await page.evaluate((x) => window.renderAt(x), ts);
    await page.screenshot({ path: join(OUT, `preview_${s}.png`) });
    console.log(`preview ${s}s in ${Date.now() - t0} ms`);
  }
  await browser.close(); server.close(); process.exit(0);
}

// ---------- 3. render frames in parallel ----------
const N = Math.ceil(TL.total * FPS);
const t0 = Date.now(); let done = 0;
async function worker(w) {
  const a = Math.floor(N * w / WORKERS), b = Math.floor(N * (w + 1) / WORKERS);
  const { browser, page } = await openPage();
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', String(FPS), join(OUT, `seg_${w}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = a; f < b; f++) {
    await page.evaluate((x) => window.renderAt(x), f / FPS);
    const buf = await page.screenshot({ type: 'jpeg', quality: 92 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (++done % 150 === 0) { const el = (Date.now() - t0) / 1000; console.log(`frames ${done}/${N}  ${(done / el).toFixed(1)} fps  eta ${((N - done) / (done / el) / 60).toFixed(1)} min`); }
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); await browser.close();
}
await Promise.all(Array.from({ length: WORKERS }, (_, w) => worker(w)));
server.close();
writeFileSync(join(OUT, 'segs.txt'), Array.from({ length: WORKERS }, (_, w) => `file 'seg_${w}.mp4'`).join('\n'));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(OUT, 'segs.txt'), '-c', 'copy', join(OUT, 'video_silent.mp4')]);
console.log(`rendered ${N} frames in ${((Date.now() - t0) / 60000).toFixed(1)} min`);

// ---------- 4. audio + mux ----------
await buildAudio();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(OUT, 'video_silent.mp4'), '-i', join(OUT, 'audio.m4a'), '-c:v', 'copy', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', join(OUT, 'inside-the-human-body-3d.mp4')]);
console.log('done ->', join(OUT, 'inside-the-human-body-3d.mp4'));

async function buildAudio() {
  // Soft ambient pad synthesized with FFmpeg (A minor add9 chord, slow swell) — no licensed music needed.
  const T = TL.total.toFixed(2);
  const pad = `0.06*sin(2*PI*110*t)*(0.6+0.4*sin(2*PI*t/9))+0.045*sin(2*PI*164.81*t)*(0.6+0.4*sin(2*PI*t/11+1))+0.04*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*t/7+2))+0.03*sin(2*PI*261.63*t)*(0.5+0.5*sin(2*PI*t/13+3))+0.025*sin(2*PI*329.63*t)*(0.5+0.5*sin(2*PI*t/10+4))+0.018*sin(2*PI*493.88*t)*(0.5+0.5*sin(2*PI*t/15+5))`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `aevalsrc='${pad}':s=44100:d=${T}`,
    '-af', `lowpass=f=1800,aecho=0.8:0.7:120|260:0.35|0.25,afade=t=in:d=3,afade=t=out:st=${(TL.total - 4).toFixed(2)}:d=4,volume=0.55`, '-ac', '2', join(OUT, 'music.wav')]);
  const inputs = []; const filt = [];
  TL.chapters.forEach((c, i) => { inputs.push('-i', c.wav); filt.push(`[${i + 1}:a]aresample=44100,highpass=f=80,acompressor=threshold=-18dB:ratio=3,volume=1.6,adelay=${Math.round(c.voStart * 1000)}|${Math.round(c.voStart * 1000)},apad[v${i}]`); });
  const vo = TL.chapters.map((_, i) => `[v${i}]`).join('');
  filt.push(`${vo}amix=inputs=${TL.chapters.length}:normalize=0:duration=longest,atrim=0:${T}[vo]`);
  filt.push(`[vo]asplit[vo1][vo2]`);
  filt.push(`[0:a][vo2]sidechaincompress=threshold=0.03:ratio=4:attack=20:release=400[mduck]`);
  filt.push(`[mduck][vo1]amix=inputs=2:normalize=0,atrim=0:${T},alimiter=limit=0.95[out]`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(OUT, 'music.wav'), ...inputs, '-filter_complex', filt.join(';'), '-map', '[out]', '-ac', '2', '-c:a', 'aac', '-b:a', '160k', join(OUT, 'audio.m4a')]);
  console.log('audio ready');
}
