// Small helpers: page elements, server calls, formatting.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else if (k in node && typeof v !== 'string') node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export function svg(tag, props = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) node.setAttribute(k, v);
  }
  node.append(...children.flat(9).filter((c) => c !== null && c !== undefined));
  return node;
}

export class ApiError extends Error {
  constructor(message, status, body) { super(message); this.status = status; this.body = body; }
}

export async function api(path, { method = 'GET', json, body, signal } = {}) {
  const headers = { 'x-match-app': '1' };
  if (json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(json); }
  let res;
  try {
    res = await fetch('/api/' + path, { method, headers, body, signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError('No connection to the server. Check your internet and try again.', 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const d = data && data.detail;
    const text = typeof d === 'string' ? d
      : Array.isArray(d) && d[0] ? String(d[0].msg).replace(/^Value error, /, '')
      : 'The server could not do this. Try again.';
    throw new ApiError(text, res.status, data);
  }
  return data;
}

export function clock(s) {
  s = Math.max(0, Math.floor(s));
  const p = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}

// Reads "45:30" or "1:02:10" as seconds. Empty gives null, nonsense gives NaN.
export function seconds(text) {
  text = text.trim();
  if (!text) return null;
  if (!/^\d{1,3}(:\d{1,2}){0,2}$/.test(text)) return NaN;
  const parts = text.split(':').map(Number);
  return parts.length === 1 ? parts[0] * 60 : parts.reduce((a, b) => a * 60 + b, 0);
}

export const pct = (ok, total) => (total ? Math.round((100 * ok) / total) + '%' : '–');

let timer;
export function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => { t.textContent = ''; }, 4000);
}
