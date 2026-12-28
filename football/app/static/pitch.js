/* Small helpers shared by every screen. */
const $ = (sel, root = document) => root.querySelector(sel);
const app = $('#app');
const COLOURS = { own: '#5b8cff', opp: '#ff9142', own_gk: '#a78bfa', opp_gk: '#f472b6', ref: '#ffc857' };

/* html`...` escapes every value, so names typed by people can never become markup. */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const raw = s => new Safe(s);
const html = (parts, ...vals) => new Safe(parts.reduce((out, p, i) => {
  const v = vals[i - 1];
  return out + (Array.isArray(v) ? v.map(x => x instanceof Safe ? x.s : esc(x)).join('') : v instanceof Safe ? v.s : esc(v)) + p;
}));
const show = (node, content) => { node.innerHTML = content.s; return node; };
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new Error('No connection to the server. Check your internet and try again.'); });
  const data = await r.json().catch(() => null);
  if (r.status === 401 && path !== '/login' && path !== '/me') { location.hash = '#/'; location.reload(); }
  if (!r.ok) {
    const d = data && data.detail;
    throw Object.assign(new Error(typeof d === 'string' ? d : 'Please check what you entered and try again.'), { status: r.status });
  }
  return data;
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4000);
}

let PITCH = null;
const loadPitch = async () => PITCH || (PITCH = await api('/pitch'));
function pitchSvg(inner = '', label = 'Football pitch') {
  const lines = PITCH.lines.map(l => `<polyline class="ln" points="${l.map(p => p.join()).join(' ')}"/>`).join('');
  return raw(`<svg class="pitch" viewBox="-3 -3 111 74" role="img" aria-label="${esc(label)}">${lines}${inner}</svg>`);
}
const dot = (p, team, r = 1.3) => `<circle cx="${+p[0]}" cy="${+p[1]}" r="${r}" fill="${COLOURS[team] || '#fff'}"/>`;
