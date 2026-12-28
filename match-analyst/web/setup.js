// The screen where a coach marks the pitch, picks shirt colours and starts the analysis.
import { api, clock, el, seconds, svg } from './lib.js';

export async function setupView(match, onStart) {
  const old = match.setup || {};
  const size = { length: old.length || 105, width: old.width || 68 };
  const views = new Map((old.calibrations || []).map((c) => [c.t, new Map(c.points.map((p) => [p.id, p.at]))]));
  let time = views.size ? [...views.keys()][0] : Math.min(match.seconds * 0.1, 60);
  let picking = null;       // 'kit_ours' | 'kit_theirs' while choosing a colour from the picture
  let active = 'half_far';
  let fitted = null;        // projected lines for the current picture
  let marks = await loadMarks();
  let image = null, loading = 0, checking = 0;

  async function loadMarks() { return api(`landmarks?length=${size.length}&width=${size.width}`); }
  const points = () => views.get(time) || new Map();

  // ---------- picture ----------
  const canvas = el('canvas', { width: match.width, height: match.height, role: 'img', 'aria-label': 'Picture from the match video. Click to place the chosen pitch point.' });
  const status = el('p', { class: 'small', role: 'status' });
  const error = el('p', { class: 'error', role: 'alert' });
  const slider = el('input', { type: 'range', min: '0', max: String(Math.max(0, match.seconds - 1)), step: '0.2', value: String(time), 'aria-label': 'Time in the video' });
  const at = el('span', { class: 'small muted' });
  const chips = el('div', { class: 'chips' });

  function draw() {
    const c = canvas.getContext('2d');
    if (image) c.drawImage(image, 0, 0, canvas.width, canvas.height); else c.clearRect(0, 0, canvas.width, canvas.height);
    const u = canvas.width / 960;
    if (fitted) {
      c.strokeStyle = '#ff3b6b'; c.lineWidth = 2 * u;
      for (const line of fitted.lines) {
        c.beginPath();
        line.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.stroke();
      }
    }
    for (const [id, [x, y]] of points()) {
      c.strokeStyle = '#000'; c.lineWidth = 4 * u;
      c.beginPath(); c.arc(x, y, 7 * u, 0, 7); c.stroke();
      c.strokeStyle = id === active ? '#fbb315' : '#22d3ee'; c.lineWidth = 2 * u; c.stroke();
      c.fillStyle = c.strokeStyle;
      c.beginPath(); c.arc(x, y, 1.6 * u, 0, 7); c.fill();
    }
  }

  async function show(t) {
    time = t;
    slider.value = t;
    at.textContent = clock(t);
    const turn = ++loading;
    fitted = null; image = null;
    refresh();
    const img = new Image();
    img.src = `/api/matches/${match.id}/frame?t=${t}`;
    try { await img.decode(); } catch { if (turn === loading) error.textContent = 'This picture could not be loaded. Move to another moment.'; return; }
    if (turn !== loading) return;
    error.textContent = '';
    image = img;
    draw();
    check();
  }

  async function check() {
    const turn = ++checking;
    error.textContent = '';
    if (points().size < 4) { fitted = null; draw(); describe(); return; }
    try {
      const r = await api(`matches/${match.id}/calibrate`, { method: 'POST', json: { ...size, t: time, points: list(points()) } });
      if (turn !== checking) return;
      fitted = r;
    } catch (e) {
      if (turn !== checking) return;
      fitted = null;
      error.textContent = e.message;
    }
    draw(); describe();
  }
  const list = (m) => [...m].map(([id, p]) => ({ id, at: p }));

  function describe() {
    const n = points().size;
    if (picking) status.textContent = `Click the shirt of a ${picking === 'kit_ours' ? match.ours : match.theirs} player.`;
    else if (n < 4) status.textContent = `Click where you see: ${name(active)}. ${4 - n} more ${n === 3 ? 'point' : 'points'} needed.`;
    else if (fitted) {
      status.textContent = fitted.error > 1
        ? `The points are ${fitted.error} m off on average. Check "${name(fitted.worst)}".`
        : 'The red lines should lie on the pitch lines. If they do, continue. If not, move a point.';
    } else status.textContent = '';
  }
  const name = (id) => marks.points.find((p) => p.id === id).name;

  canvas.addEventListener('click', (e) => {
    if (!image) return;
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * canvas.width, y = ((e.clientY - r.top) / r.height) * canvas.height;
    if (picking) {
      const off = el('canvas', { width: 7, height: 7 });
      const c = off.getContext('2d', { willReadFrequently: true });
      const k = image.naturalWidth / canvas.width;
      c.drawImage(image, x * k - 3, y * k - 3, 7, 7, 0, 0, 7, 7);
      const d = c.getImageData(0, 0, 7, 7).data;
      const mid = [0, 1, 2].map((i) => { const v = []; for (let j = i; j < d.length; j += 4) v.push(d[j]); return v.sort((a, b) => a - b)[24]; });
      kits[picking].value = '#' + mid.map((v) => v.toString(16).padStart(2, '0')).join('');
      picking = null;
      describe();
      return;
    }
    if (!views.has(time)) views.set(time, new Map());
    const fresh = !points().has(active);
    points().set(active, [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
    if (fresh) {        // offer the nearest unmarked point next: it is probably in the picture too
      const here = marks.points.find((p) => p.id === active);
      const rest = marks.points.filter((p) => !points().has(p.id));
      rest.sort((a, b) => Math.hypot(a.x - here.x, a.y - here.y) - Math.hypot(b.x - here.x, b.y - here.y));
      if (rest[0]) active = rest[0].id;
    }
    refresh(); check();
  });

  // ---------- pitch map ----------
  const map = svg('svg', { class: 'minimap', role: 'group', 'aria-label': 'Pitch points. Choose one, then click it in the picture.' });
  function drawMap() {
    map.setAttribute('viewBox', `-4 -4 ${size.length + 8} ${size.width + 8}`);
    const choose = (id) => { active = id; picking = null; refresh(); };
    map.replaceChildren(
      ...marks.lines.map((l) => svg('polyline', { points: l.map((p) => p.join(',')).join(' '), fill: 'none', stroke: 'rgba(255,255,255,.55)', 'stroke-width': 0.4 })),
      ...marks.points.map((p) => svg('g', {},
        svg('circle', { cx: p.x, cy: p.y, r: p.id === active ? 2.1 : 1.4, class: 'spot' + (p.id === active ? ' on' : points().has(p.id) ? ' set' : '') }),
        svg('circle', { cx: p.x, cy: p.y, r: 2.7, class: 'hit', 'data-id': p.id, tabindex: 0, role: 'button', 'aria-label': p.name, 'aria-pressed': p.id === active,
          onclick: () => choose(p.id), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(p.id); map.querySelector(`[data-id=${p.id}]`).focus(); } } },
        svg('title', {}, p.name)))));
  }
  const removeButton = el('button', { type: 'button', class: 'slim', onclick: () => { points().delete(active); refresh(); check(); } }, 'Remove this point');
  function refresh() {
    drawMap(); draw(); describe();
    removeButton.disabled = !points().has(active);
    const done = [...views].filter(([, p]) => p.size);
    chips.replaceChildren(...done.map(([t, p]) => el('button', { type: 'button', class: 'slim', 'aria-pressed': String(t === time), onclick: () => show(t) },
      `${clock(t)} · ${p.size} ${p.size === 1 ? 'point' : 'points'}`)));
  }

  // ---------- the rest of the form ----------
  const kits = {
    kit_ours: el('input', { type: 'color', value: old.kit_ours || '#ffffff', 'aria-label': `${match.ours} shirt colour` }),
    kit_theirs: el('input', { type: 'color', value: old.kit_theirs || '#d02020', 'aria-label': `${match.theirs} shirt colour` }),
  };
  let coloursSet = Boolean(old.kit_ours);
  const kitRow = (key, team) => el('div', { class: 'row' }, kits[key], el('span', {}, team),
    el('button', { type: 'button', class: 'slim', onclick: () => { picking = key; coloursSet = true; describe(); canvas.scrollIntoView({ block: 'center' }); } }, 'Pick from picture'));
  for (const k of Object.values(kits)) k.addEventListener('input', () => { coloursSet = true; });
  const direction = el('select', {}, el('option', { value: '' }, 'Choose…'), el('option', { value: '1' }, 'Left to right'), el('option', { value: '-1' }, 'Right to left'));
  if (old.direction) direction.value = String(old.direction);
  const timeField = (value, hint) => el('input', { inputmode: 'text', placeholder: hint, value: value === null || value === undefined ? '' : clock(value) });
  const times = { start: timeField(old.start, '0:00'), half_end: timeField(old.half_end, 'none'), second_half: timeField(old.second_half, 'none'), end: timeField(old.end, clock(match.seconds)) };
  const model = el('select', {}, el('option', { value: 'fast' }, 'Standard'), el('option', { value: 'accurate' }, 'Finer, about twice as slow'));
  model.value = old.model || 'fast';
  const dims = { length: el('input', { type: 'number', min: 60, max: 120, step: 'any', value: String(size.length) }), width: el('input', { type: 'number', min: 42, max: 90, step: 'any', value: String(size.width) }) };
  for (const [k, input] of Object.entries(dims)) {
    input.addEventListener('change', async () => {
      if (!input.checkValidity() || !input.value) { input.reportValidity(); return; }
      size[k] = Number(input.value);
      marks = await loadMarks();
      refresh(); check();
    });
  }
  const go = el('button', { type: 'submit', class: 'main' }, 'Start analysis');
  const formError = el('p', { class: 'error', role: 'alert' });

  const form = el('form', {
    novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      formError.textContent = '';
      const calibrations = [...views].filter(([, p]) => p.size >= 4).map(([t, p]) => ({ t, points: list(p) }));
      if (!calibrations.length) { formError.textContent = 'Mark at least 4 pitch points on the picture first.'; return; }
      if (error.textContent) { formError.textContent = 'Correct the pitch points first.'; return; }
      if (!coloursSet) { formError.textContent = 'Pick the shirt colour of both teams.'; return; }
      if (!direction.value) { formError.textContent = `Choose which way ${match.ours} attacks at the start.`; direction.focus(); return; }
      const t = Object.fromEntries(Object.entries(times).map(([k, f]) => [k, seconds(f.value)]));
      if (Object.values(t).some(Number.isNaN)) { formError.textContent = 'Write times like 45:30.'; return; }
      // The clock shows whole seconds, so the shown end may round below the real one.
      go.disabled = true;
      try {
        onStart(await api(`matches/${match.id}/setup`, { method: 'PUT', json: {
          ...size, calibrations, kit_ours: kits.kit_ours.value, kit_theirs: kits.kit_theirs.value, direction: Number(direction.value), model: model.value, ...t } }));
      } catch (err) { formError.textContent = err.message; go.disabled = false; }
    },
  },
  el('section', { class: 'panel stack' }, el('h2', {}, '2. Shirt colours'), kitRow('kit_ours', match.ours), kitRow('kit_theirs', match.theirs),
    el('p', { class: 'small muted' }, 'Picking from the picture works best, because the camera changes colours.')),
  el('section', { class: 'panel stack', style: 'margin-top:18px' }, el('h2', {}, '3. Match details'),
    el('label', {}, `${match.ours} attacks at the start`, direction),
    el('div', { class: 'fields', style: 'grid-template-columns:1fr 1fr' },
      el('label', {}, 'Kick-off at', times.start), el('label', {}, 'First half ends', times.half_end),
      el('label', {}, 'Second half starts', times.second_half), el('label', {}, 'Match ends', times.end)),
    el('p', { class: 'small muted' }, 'Times in the video, like 45:30. Leave half-time empty if the video shows one half or a clip.'),
    el('details', {}, el('summary', {}, 'Pitch size and detail'),
      el('div', { class: 'fields', style: 'grid-template-columns:1fr 1fr;margin-top:12px' }, el('label', {}, 'Length (m)', dims.length), el('label', {}, 'Width (m)', dims.width)),
      el('label', { style: 'margin-top:14px' }, 'Detection', model)),
    formError, go));

  const step = (d) => el('button', { type: 'button', class: 'slim', onclick: () => show(Math.min(Math.max(0, Math.round((time + d) * 10) / 10), Number(slider.max))) }, `${d > 0 ? '+' : '−'}${Math.abs(d)} s`);
  slider.addEventListener('input', () => { at.textContent = clock(slider.value); });
  slider.addEventListener('change', () => show(Number(slider.value)));

  const view = el('div', { class: 'setup' },
    el('section', { class: 'panel stack' },
      el('h2', {}, '1. Mark the pitch'),
      el('p', { class: 'small muted' }, 'Find a wide view with clear lines. Choose a point on the small pitch, then click the same spot in the picture. Four points are enough; six or more, spread out, are better.'),
      el('div', { class: 'shot' }, canvas), status, error,
      el('div', { class: 'row' }, step(-10), step(-1), step(1), step(10), at), slider,
      el('div', { class: 'two', style: 'grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))' }, map,
        el('div', { class: 'stack' }, removeButton,
          el('p', { class: 'small muted' }, 'The far touchline is the one furthest from the camera. If the camera turns a lot, mark a second moment showing the other side.'), chips))),
    form);
  show(Math.round(time * 10) / 10 === time ? time : (time = Math.round(time * 10) / 10));
  return view;
}
