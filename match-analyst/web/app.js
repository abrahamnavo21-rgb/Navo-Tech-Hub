// Pages: sign in, list of matches, upload, setup, progress, results.
import { api, clock, el, toast } from './lib.js';
import { resultsView } from './results.js';
import { setupView } from './setup.js';

const main = document.getElementById('main'), account = document.getElementById('account');
const PIECE = 8 * 1024 * 1024;
let me = null, turn = 0, uploading = null;

const show = (...nodes) => main.replaceChildren(...nodes.flat().filter(Boolean));
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

function header() {
  account.replaceChildren(...(me ? [el('a', { href: '#/account' }, me.email), el('button', { class: 'slim', type: 'button', onclick: async () => { await api('logout', { method: 'POST' }); me = null; go('#/'); header(); } }, 'Sign out')] : []));
}

function submit(button, error, work) {
  return async (e) => {
    e.preventDefault();
    if (!e.target.reportValidity()) return;
    button.disabled = true; error.textContent = '';
    try { await work(); } catch (err) { error.textContent = err.message; }
    button.disabled = false;
  };
}

function signIn() {
  let fresh = false;
  const email = el('input', { type: 'email', required: true, autocomplete: 'email', maxlength: '200' });
  const password = el('input', { type: 'password', required: true, autocomplete: 'current-password', maxlength: '200' });
  const error = el('p', { class: 'error', role: 'alert' }), button = el('button', { class: 'main' }), title = el('h2'), swap = el('button', { type: 'button', class: 'link', onclick: () => { fresh = !fresh; label(); } });
  const hint = el('span', { class: 'small muted' }, 'At least 10 characters.');
  function label() {
    title.textContent = fresh ? 'Create an account' : 'Sign in';
    button.textContent = title.textContent;
    swap.textContent = fresh ? 'I already have an account' : 'Create an account';
    password.autocomplete = fresh ? 'new-password' : 'current-password';
    hint.hidden = !fresh; error.textContent = '';
  }
  label();
  show(el('div', { class: 'narrow' },
    el('h1', {}, 'See what your match video shows'),
    el('p', { class: 'muted' }, 'Upload a match and get player movement, passes, defensive weaknesses, tactical mistakes, a training plan and a PDF report.'),
    el('form', { class: 'panel stack', onsubmit: submit(button, error, async () => {
      me = await api(fresh ? 'signup' : 'login', { method: 'POST', json: { email: email.value, password: password.value } });
      header(); route();
    }) }, title, el('label', {}, 'Email', email), el('label', {}, 'Password', password, hint), error, button, el('div', {}, swap))));
}

const WORD = { uploading: 'Upload not finished', setup: 'Needs setup', queued: 'Waiting', running: 'Analysing', ready: 'Ready', failed: 'Could not be analysed' };

async function home() {
  const mine = ++turn;
  const list = await api('matches');
  if (mine !== turn) return;
  const remove = async (m) => {
    if (!confirm(`Delete ${m.ours} v ${m.theirs}? The video and all results are erased for good.`)) return;
    if (uploading && uploading.id === m.id) uploading.stop.abort();
    try { await api(`matches/${m.id}`, { method: 'DELETE' }); toast('Match deleted.'); } catch (e) { toast(e.message); }
    home();
  };
  const sample = el('button', { type: 'button', onclick: async () => { sample.disabled = true; try { go('#/match/' + (await api('sample', { method: 'POST' })).id); } catch (e) { toast(e.message); sample.disabled = false; } } }, 'Try a sample match');
  show(el('div', { class: 'row between', style: 'margin-bottom:18px' }, el('h1', {}, 'Your matches'), el('div', { class: 'row' }, sample, el('a', { class: 'button main', href: '#/new' }, 'Upload a match'))),
    el('section', { class: 'panel' }, list.length ? list.map((m) => el('div', { class: 'match' },
      el('a', { href: '#/match/' + m.id }, `${m.ours} v ${m.theirs}`),
      el('div', { class: 'row' }, m.sample ? null : el('span', { class: 'small' }, WORD[m.status] + (m.status === 'running' ? ` ${Math.round(m.progress * 100)}%` : '')),
        el('button', { type: 'button', class: 'slim', 'aria-label': `Delete ${m.ours} v ${m.theirs}`, onclick: () => remove(m) }, 'Delete')),
      el('span', { class: 'small muted' }, m.sample ? 'Sample with invented data' : m.played + (m.seconds ? ` · ${clock(m.seconds)}` : ''))))
      : el('p', { style: 'margin:0' }, 'No matches yet. Upload your first video, or open the sample to see what you will get.')));
}

function newMatch() {
  const d = new Date();
  const today = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const f = { ours: el('input', { required: true, maxlength: '60' }), theirs: el('input', { required: true, maxlength: '60' }), played: el('input', { type: 'date', required: true, value: today, max: today }), file: el('input', { type: 'file', required: true, accept: 'video/*,.mkv,.mov,.mp4,.avi' }) };
  const right = el('input', { type: 'checkbox', required: true });
  const error = el('p', { class: 'error', role: 'alert' }), button = el('button', { class: 'main' }, 'Upload');
  show(el('h1', {}, 'Upload a match'), el('div', { class: 'two' },
    el('form', { class: 'panel stack', onsubmit: submit(button, error, async () => {
      const file = f.file.files[0];
      const m = await api('matches', { method: 'POST', json: { ours: f.ours.value, theirs: f.theirs.value, played: f.played.value, bytes: file.size } });
      send(m, file);
      go('#/match/' + m.id);
    }) }, el('label', {}, 'Your team', f.ours), el('label', {}, 'Opponent', f.theirs), el('label', {}, 'Date played', f.played), el('label', {}, 'Match video', f.file),
    el('label', { class: 'check' }, right, 'I may use this video, and the players (or their parents) know it is analysed.'), error, button),
    el('section', { class: 'panel' }, el('h2', {}, 'Which videos work best'), el('ul', {},
      el('li', {}, 'Filmed from high up near the halfway line, from one place'), el('li', {}, 'Wide enough to show most players and some pitch lines'),
      el('li', {}, '1080p or better; the ball gets lost below that'), el('li', {}, 'The camera may turn and zoom, but should not walk along the pitch'), el('li', {}, 'Teams in clearly different shirts')),
    el('p', { class: 'muted' }, 'TV footage with replays and close-ups gives fewer results, because those parts are skipped.'))));
}

// Sends the video in pieces, so a dropped connection costs seconds and not the whole upload.
async function send(m, file) {
  const stop = new AbortController();
  const job = { id: m.id, sent: m.received, size: file.size, error: '', stop, file };
  uploading = job;
  let fails = 0;
  while (job.sent < file.size && !stop.signal.aborted) {
    try {
      const r = await api(`matches/${m.id}/video?offset=${job.sent}`, { method: 'PUT', body: file.slice(job.sent, job.sent + PIECE), signal: stop.signal });
      job.sent = r.received; fails = 0; job.error = '';
    } catch (e) {
      if (stop.signal.aborted) return;
      if (e.status === 409 && e.body && Number.isInteger(e.body.received)) { job.sent = e.body.received; continue; }
      if ((e.status && e.status < 500 && e.status !== 409) || ++fails > 30) { job.error = e.message; job.dead = true; return; }
      job.error = 'Connection lost. Trying again…';
      await new Promise((r) => setTimeout(r, Math.min(15000, 1000 * fails)));
    }
  }
  if (stop.signal.aborted) return;
  try { await api(`matches/${m.id}/video/done`, { method: 'POST' }); job.done = true; } catch (e) { job.error = e.message; job.dead = true; }
}

function uploadPage(m) {
  const mine = turn;
  const bar = el('progress', { max: 1, value: 0, 'aria-label': 'Upload progress' }), text = el('p', { class: 'muted' }), error = el('p', { class: 'error', role: 'alert' });
  const mb = (n) => (n / 1e6).toFixed(n < 1e8 ? 1 : 0);
  const pick = el('input', { type: 'file', accept: 'video/*,.mkv,.mov,.mp4,.avi', onchange: () => {
    const file = pick.files[0];
    if (!file) return;
    if (file.size !== m.bytes) { error.textContent = 'This is a different file. Choose the same video as before.'; return; }
    send(m, file); route();
  } });
  const live = uploading && uploading.id === m.id && !uploading.dead;
  show(el('h1', {}, `${m.ours} v ${m.theirs}`), el('section', { class: 'panel' }, el('h2', {}, live ? 'Uploading' : 'Upload not finished'), bar, text, error,
    live ? el('p', { class: 'small muted' }, 'Keep this page open until the upload is finished.')
      : el('label', {}, 'Choose the same video again to continue where it stopped', pick)));
  const tick = () => {
    if (mine !== turn) return;
    const job = uploading && uploading.id === m.id ? uploading : null;
    const sent = job ? job.sent : m.received;
    bar.value = sent / m.bytes;
    text.textContent = sent >= m.bytes ? 'Checking the video…' : `${mb(sent)} of ${mb(m.bytes)} MB`;
    if (job && job.error) error.textContent = job.error; else if (live) error.textContent = '';
    if (job && job.done) { uploading = null; route(); return; }
    if (live && !job.dead) setTimeout(tick, 400);
  };
  tick();
}

function progressPage(m) {
  const mine = turn;
  const bar = el('progress', { max: 1, 'aria-label': 'Analysis progress' }), text = el('p', { role: 'status' }), left = el('p', { class: 'muted' });
  show(el('h1', {}, `${m.ours} v ${m.theirs}`), el('section', { class: 'panel' }, el('h2', {}, 'Analysing the video'), bar, text, left,
    el('p', { class: 'small muted' }, 'You can close this page. The analysis goes on, and the result appears under your matches.'),
    el('button', { type: 'button', onclick: async () => { await api(`matches/${m.id}/cancel`, { method: 'POST' }); route(); } }, 'Stop')));
  const tick = async () => {
    if (mine !== turn) return;
    bar.value = m.progress;
    text.textContent = m.status === 'queued' ? 'Waiting for its turn' : m.stage;
    const s = m.seconds_left;
    left.textContent = s === null ? '' : s < 90 ? 'About a minute left' : s < 5400 ? `About ${Math.round(s / 60)} minutes left` : `About ${(s / 3600).toFixed(1)} hours left`;
    await new Promise((r) => setTimeout(r, 2000));
    if (mine !== turn) return;
    try { m = await api('matches/' + m.id); } catch { tick(); return; }
    if (mine !== turn) return;
    if (m.status !== 'queued' && m.status !== 'running') route(); else tick();
  };
  tick();
}

async function matchPage(id, setup = false) {
  const mine = ++turn;
  const m = await api('matches/' + id);
  if (mine !== turn) return;
  if (m.status === 'uploading') return uploadPage(m);
  if (m.status === 'queued' || m.status === 'running') return progressPage(m);
  if (m.status === 'ready' && !setup) {
    const view = await resultsView(m, () => matchPage(id, true));
    if (mine === turn) show(view);
    return;
  }
  const view = await setupView(m, () => route());
  if (mine === turn) show(el('h1', {}, `${m.ours} v ${m.theirs}`), m.status === 'failed' ? el('p', { class: 'error', role: 'alert' }, m.error) : null, view);
}

function accountPage() {
  const password = el('input', { type: 'password', required: true, autocomplete: 'current-password' }), error = el('p', { class: 'error', role: 'alert' }), button = el('button', {}, 'Delete my account');
  show(el('h1', {}, 'Account'), el('form', { class: 'panel stack narrow', style: 'margin-left:0', onsubmit: submit(button, error, async () => {
    if (!confirm('Delete your account, all videos and all results? This cannot be undone.')) return;
    await api('me/delete', { method: 'POST', json: { password: password.value } });
    me = null; header(); go('#/');
  }) }, el('h2', {}, 'Delete account'), el('p', { class: 'muted' }, 'This erases your account, every video and every report.'), el('label', {}, 'Password', password), error, button));
}

async function route() {
  turn++;
  if (!me) { signIn(); return; }
  const [, page, id] = location.hash.split('/');
  try {
    if (page === 'new') newMatch();
    else if (page === 'account') accountPage();
    else if (page === 'match' && id) await matchPage(id);
    else await home();
  } catch (e) {
    if (e.status === 401) { me = null; header(); signIn(); return; }
    show(el('p', { class: 'error', role: 'alert' }, e.message), el('a', { href: '#/' }, 'Back to your matches'));
  }
}

addEventListener('hashchange', () => { route(); main.focus({ preventScroll: true }); scrollTo(0, 0); });
addEventListener('beforeunload', (e) => { if (uploading && !uploading.done && !uploading.dead) e.preventDefault(); });
try { me = await api('me'); } catch { me = null; }
header();
route();
