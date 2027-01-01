// Small helpers: page elements, server calls, dialogs, dates.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else if (k === 'value') node.value = v;
    else if (k in node && typeof v !== 'string') node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function api(path, { method = 'GET', json, body } = {}) {
  const headers = { 'x-staff-app': '1' };
  if (json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(json); }
  let res;
  try {
    res = await fetch('/api/' + path, { method, headers, body });
  } catch {
    throw new ApiError('No connection to the server. Check your internet and try again.', 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const d = data && data.detail;
    const field = Array.isArray(d) && d[0] && String(d[0].msg);
    throw new ApiError(typeof d === 'string' ? d
      : field ? (field.startsWith('Value error, ') ? field.slice(13) : `${d[0].loc.at(-1)}: ${field}`)
      : 'The server could not do this. Try again.', res.status);
  }
  return data;
}

// Runs something slow from a button: disables it, shows `busy`, and puts any problem in `error`.
export async function busy(button, text, error, work) {
  const label = button.textContent;
  button.disabled = true;
  if (text) button.textContent = text;
  error.textContent = '';
  try {
    return await work();
  } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    error.textContent = e instanceof ApiError ? e.message : 'Something went wrong. Reload the page and try again.';
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

let timer;
export function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => { t.textContent = ''; }, 4500);
}

// Opens a dialog. `fill(close)` returns its content. Closing never loses typed text by accident:
// only Cancel and Escape close it, not a click outside.
let titles = 0;
export function dialog(title, fill) {
  const id = `dialog-title-${++titles}`;
  const box = el('dialog', { 'aria-labelledby': id });
  const close = () => box.close();
  box.append(el('h2', { id }, title), fill(close));
  box.addEventListener('close', () => box.remove());
  document.body.append(box);
  box.showModal();
}

export function confirmBox(title, text, action, work) {
  dialog(title, (close) => {
    const error = el('p', { class: 'error', role: 'alert' });
    const go = el('button', { class: 'danger', type: 'button', onclick: () => busy(go, null, error, async () => { await work(); close(); }) }, action);
    return el('div', { class: 'stack' }, el('p', {}, text), error, el('div', { class: 'row' }, go, el('button', { type: 'button', onclick: close }, 'Cancel')));
  });
}

export const day = (iso) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
export const when = (seconds) => new Date(seconds * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function dueText(d) {
  if (d.days_left === null) return 'No expiry date';
  if (d.days_left < 0) return `Expired ${count(-d.days_left, 'day')} ago`;
  if (d.days_left === 0) return 'Expires today';
  return d.days_left <= 90 ? `${count(d.days_left, 'day')} left` : 'Valid';
}

// Phone photos are large. A smaller copy is enough to read and quicker to send.
export async function shrink(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 1.5e6) return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 2400 / Math.max(picture.width, picture.height));
    const canvas = el('canvas', { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
    return await new Promise((done) => canvas.toBlob((b) => done(b && b.size < file.size ? b : file), 'image/jpeg', 0.88));
  } catch {
    return file;
  }
}
