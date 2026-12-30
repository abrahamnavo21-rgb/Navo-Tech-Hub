// One car: its details, photos, checks and result.
import { api, ApiError, busy, confirmBox, count, dialog, el, money, shrink, toast, whole } from './lib.js';
import { currencies, defaults, remember } from './region.js';
import { aiOn, alertLine, button, carName, field, options, state } from './state.js';

const STEPS = [['photos', 'Photos'], ['checks', 'Checks'], ['result', 'Result']];
let car, step, body, head, timer;

export function leaveCar() { clearTimeout(timer); timer = null; car = null; }

const url = (rest = '') => `cars/${car.id}${rest}`;
const slotName = (key) => state.about.photos.find((p) => p.key === key).name;

export async function carPage(id, wanted) {
  const got = await api(`cars/${id}`);
  car = got;
  step = STEPS.some(([k]) => k === wanted) ? wanted : 'photos';
  head = el('div');
  body = el('div');
  paintHead();
  paintBody();
  watch();
  return [head, body];
}

// Every change on the server answers with the whole car.
function update(next, whole = true) {
  if (!car || next.id !== car.id) return;       // the person has moved on to another page
  car = next;
  paintHead();
  if (whole) paintBody();
}

async function send(path, method, json, whole) {
  const next = await api(url(path), { method, json });
  update(next, whole);
}

// For buttons that have no place of their own for an error.
const act = (path, method, json) => async (ev) => {
  const b = ev.currentTarget;
  b.disabled = true;
  try { await send(path, method, json); } catch (e) { toast(e instanceof ApiError ? e.message : 'Something went wrong. Reload the page.'); b.disabled = false; }
};

function watch() {
  clearTimeout(timer);
  if (!car?.running) return;
  const id = car.id;
  timer = setTimeout(async () => {
    try {
      const next = await api(`cars/${id}`);
      if (car?.id !== id) return;
      if (!next.running) { update(next); toast(next.error ? 'The inspection stopped' : 'The inspection is ready'); return; }
    } catch { /* no connection for a moment: try again */ }
    if (car?.id === id) watch();
  }, 3000);
}

function paintHead() {
  const r = car.result, d = car.details;
  head.replaceChildren(
    el('div', { class: 'row between head' },
      el('div', {}, el('h1', {}, carName(d)), el('div', { class: 'small muted' }, [d.purpose === 'buy' ? 'Buying' : 'Selling', d.mileage !== null && `${d.mileage.toLocaleString('en')} ${d.unit}`, d.price !== null && money(d.price, d.currency)].filter(Boolean).join(' · '))),
      el('div', { class: 'row' }, button('Edit details', edit), el('a', { class: 'button slim', href: `/api/${url('/report.pdf')}`, download: true }, 'PDF report'))),
    car.sample ? el('p', { class: 'note' }, 'This is an invented car with drawn pictures, to show how an inspection looks.') : '',
    el('section', { class: `panel verdict ${r.kind}`, 'aria-label': 'Verdict' },
      el('div', {}, el('h2', {}, r.title), el('p', {}, r.text)),
      el('div', { class: 'score' }, el('b', {}, r.score ?? '–'), el('span', { class: 'small muted' }, r.score === null ? ' score when all is checked' : ' out of 100'))),
    el('nav', { class: 'steps', 'aria-label': 'Inspection steps' }, STEPS.map(([k, name]) => {
      const left = r.todo.some((t) => t.step === k);
      return el('a', { href: `#/car/${car.id}/${k}`, 'aria-current': k === step ? 'step' : null }, name, k !== 'result' && el('span', { class: 'small ' + (left ? 'muted' : 'good') }, left ? ' to do' : ' done'));
    })));
}

function paintBody() { body.replaceChildren(...[{ photos, checks, result }[step]()].flat().filter(Boolean)); }

// ---------- details ----------

export function detailsForm(d, done, cancel) {
  const old = d ?? { purpose: 'buy', fuel: 'petrol', gearbox: 'manual', ...defaults() };
  const error = alertLine();
  const go = el('button', { class: 'main', type: 'submit' }, d ? 'Save' : 'Continue to photos');
  const text = (name, more = {}) => el('input', { name, value: old[name] ?? '', maxlength: '120', ...more });
  const number = (name) => el('input', { name, value: old[name] ?? '', inputmode: 'numeric', pattern: '[0-9 .,]*', title: 'Whole numbers only', maxlength: '16' });
  const form = el('form', { class: d ? 'stack' : 'panel stack', onsubmit: (ev) => {
    ev.preventDefault();
    busy(go, null, error, async () => {
      const json = Object.fromEntries(new FormData(form));
      for (const k of ['year', 'mileage', 'price']) json[k] = whole(json[k]);
      const saved = await api(d ? url() : 'cars', { method: d ? 'PUT' : 'POST', json });
      if (!d) remember(json);
      done(saved);
    });
  } },
    el('div', { class: 'fields' },
      field('I want to', el('select', { name: 'purpose' }, options({ buy: 'Buy this car', sell: 'Sell this car' }, old.purpose))),
      field('Make', text('make', { required: true, placeholder: 'Toyota' })), field('Model', text('model', { required: true, placeholder: 'Corolla' })),
      field('Year', number('year')),
      field('Fuel', el('select', { name: 'fuel' }, options(state.about.fuels, old.fuel))), field('Gearbox', el('select', { name: 'gearbox' }, options(state.about.gearboxes, old.gearbox))),
      field('Mileage', number('mileage'), 'as the seller states it'), field('Unit', el('select', { name: 'unit' }, options({ km: 'km', miles: 'miles' }, old.unit))),
      field('VIN or chassis number', text('vin', { maxlength: '40', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false' }), 'from the papers'),
      field('Number plate', text('plate', { autocomplete: 'off' })), field('Colour', text('colour')),
      field('Asking price', number('price')), field('Currency', text('currency', { maxlength: '8', list: 'currencies', autocapitalize: 'characters', autocomplete: 'off' })), el('datalist', { id: 'currencies' }, currencies.map((c) => el('option', { value: c })))),
    field('What the seller says', el('textarea', { name: 'notes', rows: '3', maxlength: '3000', value: old.notes ?? '' }), 'optional'),
    error, el('div', { class: 'row' }, go, cancel && button('Cancel', cancel, '')));
  return form;
}

function edit() {
  dialog('Car details', (close) => el('div', { class: 'stack' }, detailsForm(car.details, (next) => { close(); update(next); }, close),
    button('Delete this car…', () => confirmBox('Delete this car?', 'Its photos, checks and findings are deleted. This cannot be undone.', 'Delete', async () => { await api(url(), { method: 'DELETE' }); location.hash = '#/'; }), 'danger slim')));
}

// ---------- photos ----------

function framed(p) {
  const marks = car.findings.filter((f) => f.photo === p.id && f.box && f.status === 'open');
  const pc = (v, of) => `${(v / of) * 100}%`;
  return el('span', { class: 'frame', style: `aspect-ratio: ${p.width} / ${p.height}` },
    el('img', { src: `/api/${url(`/photos/${p.id}`)}`, alt: slotName(p.slot), loading: 'lazy' }),
    marks.map((f) => el('i', { class: f.sure ? null : 'unsure', title: `${f.part}: ${f.issue}`,
      style: `left:${pc(f.box[0], p.width)};top:${pc(f.box[1], p.height)};width:${pc(f.box[2] - f.box[0], p.width)};height:${pc(f.box[3] - f.box[1], p.height)}` })));
}

function enlarge(p) {
  dialog(slotName(p.slot), (close) => {
    const found = car.findings.filter((f) => f.photo === p.id && f.status === 'open');
    const frame = framed(p);
    frame.style.width = `min(100%, calc(70vh * ${p.width / p.height}))`;
    return el('div', { class: 'stack' }, frame, found.length > 0 && el('ul', { class: 'plain' }, found.map((f) => el('li', {}, el('b', {}, f.part), `: ${f.issue}`, !f.sure && ' (not sure)'))), button('Close', close, ''));
  });
  document.querySelector('dialog:last-of-type').classList.add('big');
}

function picker(text, slot, error, many) {
  const input = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: many });
  const words = el('span', {}, text);
  const label = el('label', { class: 'button slim' }, words, input);
  input.addEventListener('change', async () => {
    const files = [...input.files], mine = car;
    if (!files.length) return;
    input.disabled = true;
    error.textContent = '';
    let next = null;
    try {
      for (const [i, file] of files.entries()) {
        words.textContent = files.length > 1 ? `Sending ${i + 1} of ${files.length}…` : 'Sending…';
        next = await api(`cars/${mine.id}/photos/${slot}`, { method: 'POST', body: await shrink(file) });
      }
      update(next);
    } catch (e) {
      if (next) update(next);
      error.textContent = e instanceof ApiError ? e.message : 'The photo could not be sent.';
      if (next) toast(error.textContent);
      words.textContent = text;
      input.disabled = false;
      input.value = '';
    }
  });
  return label;
}

function photoCard(slot, p) {
  const error = alertLine();
  const many = slot.key === 'extra';
  const found = p ? car.findings.filter((f) => f.photo === p.id && f.status === 'open').length : 0;
  const status = !p ? null : !p.looked ? ['muted', 'Not inspected yet'] : !p.usable ? ['moderate', `Take it again. ${p.problem}`]
    : found ? ['moderate', count(found, 'finding')] : car.findings.some((f) => f.photo === p.id) ? ['good', 'No open faults'] : ['good', p.looked === 'ai' ? 'AI found nothing' : 'You found nothing'];
  return el('article', { class: 'photo' },
    p ? el('button', { type: 'button', class: 'view', 'aria-label': `Enlarge: ${slot.name}`, onclick: () => enlarge(p) }, framed(p)) : el('div', { class: 'empty' }, slot.required ? 'Needed' : 'Optional'),
    el('div', { class: 'body' }, el('h3', {}, slot.name), status ? el('p', { class: `small ${status[0]}` }, status[1]) : el('p', { class: 'small muted' }, slot.hint), error,
      el('div', { class: 'row' },
        (!p || !many) && picker(p ? 'Replace' : many ? 'Add photos' : 'Add photo', slot.key, error, many),
        p && button('Add fault', () => faultForm(p)),
        p && (!p.looked || !p.usable) && button('I looked: fine', act(`/photos/${p.id}/looked`, 'PUT', { looked: true })),
        p && button('Delete', () => confirmBox('Delete this photo?', 'What the AI found in it is deleted too.', 'Delete', () => send(`/photos/${p.id}`, 'DELETE'))))));
}

function inspectPanel() {
  if (car.sample) return null;
  if (!aiOn()) return el('p', { class: 'note' }, 'AI inspection is off. Look at each photo yourself: press “Add fault” for what you see, and “I looked: fine” when a photo shows nothing wrong.');
  const error = alertLine();
  const waiting = car.photos.filter((p) => !p.looked).length;
  const run = () => busy(go, 'Starting…', error, async () => { await send('/inspect', 'POST'); watch(); });
  const go = button(car.inspected ? 'Inspect again' : 'Inspect with AI', () => {
    if (!car.findings.some((f) => f.source === 'ai')) { run(); return; }
    confirmBox('Inspect all photos again?', 'The AI findings are replaced, with what you changed in them and their repair costs. Faults that you added yourself stay.', 'Inspect again', async () => { await send('/inspect', 'POST'); watch(); });
  }, 'main');
  go.disabled = car.running || !car.photos.length;
  if (car.running) go.textContent = 'Inspecting…';
  return el('section', { class: 'panel row between' },
    el('div', { class: 'what' }, el('b', {}, car.running ? 'The AI is looking at your photos' : 'AI inspection'),
      el('div', { class: 'small muted', role: 'status' }, car.running ? 'This takes a few minutes. You can go on with the checks.' : !car.photos.length ? 'Add your photos first.' : waiting ? `${count(waiting, 'photo')} not inspected yet. It works best when all photos are in.` : 'All photos are inspected.'),
      car.error && !car.running && el('p', { class: 'error', role: 'alert' }, car.error), error), go);
}

function photos() {
  const cards = state.about.photos.flatMap((slot) => {
    const mine = car.photos.filter((p) => p.slot === slot.key);
    return slot.key === 'extra' ? [...mine.map((p) => photoCard(slot, p)), photoCard(slot, null)] : [photoCard(slot, mine[0])];
  });
  return [inspectPanel(), el('div', { class: 'photos' }, cards)];
}

function faultForm(p) {
  dialog('Add a fault', (close) => {
    const error = alertLine();
    const go = el('button', { class: 'main', type: 'submit' }, 'Add fault');
    const form = el('form', { class: 'stack', onsubmit: (ev) => {
      ev.preventDefault();
      busy(go, null, error, async () => { await send('/findings', 'POST', { ...Object.fromEntries(new FormData(form)), photo: p?.id ?? null }); close(); });
    } },
      field('Part', el('input', { name: 'part', required: true, maxlength: '120', value: p && p.slot !== 'extra' ? slotName(p.slot) : '' })),
      field('What is wrong', el('input', { name: 'issue', required: true, maxlength: '500' })),
      field('How bad is it', el('select', { name: 'level' }, options({ minor: 'Minor: looks only', moderate: 'Moderate: needs repair, can be driven', serious: 'Serious: expensive, or it can break down', danger: 'Dangerous: not safe to drive' }, 'moderate'))),
      error, el('div', { class: 'row' }, go, button('Cancel', close, '')));
    return form;
  });
}

// ---------- checks ----------

function checks() {
  const all = state.about.checks.filter((c) => !c.fuels || c.fuels.includes(car.details.fuel));
  const groups = [...new Set(all.map((c) => c.group))];
  return [...groups.map((g) => el('section', { class: 'panel' }, el('h2', {}, g), el('ul', { class: 'list' }, all.filter((c) => c.group === g).map(checkRow)))), codes()];
}

function checkRow(c) {
  let { state: answer = null, note: words = '' } = car.checks[c.key] ?? {};
  const error = alertLine();
  const save = async () => {
    error.textContent = '';
    try { await send(`/checks/${c.key}`, 'PUT', { state: answer, note: words }, false); } catch (e) { error.textContent = `Not saved. ${e.message}`; }
  };
  const note = el('input', { value: words, maxlength: '500', onchange: () => { words = note.value; save(); } });
  const more = el('div', { class: 'check-note', hidden: answer !== 'no' && !words }, field('What did you notice?', note, 'optional'));
  const choice = (value, text) => el('label', {}, el('input', { type: 'radio', name: `check-${c.key}`, checked: answer === value,
    // Pressing the chosen answer again takes it back.
    onclick: (ev) => { answer = answer === value ? null : value; ev.target.checked = answer === value; more.hidden = answer !== 'no' && !words; save(); } }), text);
  return el('li', {}, el('div', { class: 'what', id: `q-${c.key}` }, c.question, !c.required && el('span', { class: 'muted small' }, ' (optional)')),
    el('div', { class: 'answer', role: 'radiogroup', 'aria-labelledby': `q-${c.key}` }, choice('yes', 'Yes'), choice('no', 'No')), more, error);
}

function codes() {
  const error = alertLine();
  const input = el('input', { value: car.codes, maxlength: '500', placeholder: 'P0301, P0420', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false' });
  const go = el('button', { type: 'submit' }, 'Save');
  return el('form', { class: 'panel stack', onsubmit: (ev) => { ev.preventDefault(); busy(go, null, error, async () => { await send('/codes', 'PUT', { codes: input.value }, false); toast('Saved'); }); } },
    el('h2', {}, 'Fault codes'), field('Codes from an OBD reader', input, 'optional'),
    el('p', { class: 'small muted' }, 'A small OBD plug and a phone app read the car’s own fault memory. Be careful when the app says that the codes were cleared a short while ago.'), error, el('div', {}, go));
}

// ---------- result ----------

function costBox(i) {
  const input = el('input', { value: i.cost ?? '', inputmode: 'numeric', maxlength: '14', 'aria-label': `Repair cost: ${i.title}`, placeholder: 'Cost' });
  input.addEventListener('change', async () => {
    const amount = whole(input.value);
    if (Number.isNaN(amount)) { toast('Use whole numbers for the cost.'); input.value = i.cost ?? ''; return; }
    try { await send('/cost', 'PUT', { key: i.key, amount }); } catch (e) { toast(e.message); }
  });
  return el('div', { class: 'cost' }, input);
}

const LEVEL = () => state.about.levels;
const seePhoto = (id) => { const p = car.photos.find((x) => x.id === id); return p && button('See photo', () => enlarge(p)); };

function manage(i) {
  const f = car.findings.find((x) => `finding:${x.id}` === i.key);
  if (!f) return null;
  const path = `/findings/${f.id}`;
  return button('Change', () => dialog(i.title, (close) => {
    const error = alertLine();
    const level = el('select', {}, options(LEVEL(), f.level));
    const make = (text, json, method = 'PUT') => { const b = button(text, () => busy(b, null, error, async () => { await send(path, method, json); close(); }), ''); return b; };
    const go = el('button', { type: 'button', class: 'main', onclick: () => busy(go, null, error, async () => { await send(path, 'PUT', { level: level.value }); close(); }) }, 'Save level');
    return el('div', { class: 'stack' }, field('Level', level), error, el('div', { class: 'row' }, go, make('It was repaired', { status: 'fixed' }),
      f.source === 'ai' ? make('This is wrong', { status: 'wrong' }) : make('Delete', undefined, 'DELETE'), button('Cancel', close, '')));
  }));
}

function result() {
  const r = car.result, d = car.details, read = car.reading, buying = d.purpose === 'buy';
  const unsure = car.findings.filter((f) => f.status === 'open' && !f.sure);
  const closed = car.findings.filter((f) => f.status !== 'open');
  const section = (title, ...inner) => el('section', { class: 'panel' }, el('h2', {}, title), inner);
  const plain = (all) => el('ul', { class: 'plain' }, all.map((t) => el('li', {}, t)));
  return [
    car.running && el('p', { class: 'note', role: 'status' }, 'The AI is still looking at your photos. The result will change.'),
    r.todo.length > 0 && section('Still to do', el('ul', { class: 'plain' }, r.todo.map((t) => el('li', {}, t.text, ' ',
      t.step === 'details' ? button('Fill in', edit) : t.step !== 'result' && el('a', { href: `#/car/${car.id}/${t.step}` }, `Go to ${t.step}`))))),
    r.flags.length > 0 && section('Does not add up', el('ul', { class: 'list' }, r.flags.map((f) => el('li', {},
      el('div', { class: 'what' }, el('b', { class: f.cleared ? 'muted' : f.level === 'stop' ? 'stop' : 'check-flag' }, f.title), el('div', { class: 'small muted' }, f.text)),
      f.key.startsWith('check:') ? el('a', { href: `#/car/${car.id}/checks` }, 'Go to checks')
        : button(f.cleared ? 'Open again' : 'I checked, it is fine', act('/flag', 'PUT', { key: f.key, cleared: !f.cleared })))))),
    unsure.length > 0 && section('Look at this yourself', el('p', { class: 'small muted' }, 'The AI was not sure. These do not count until you confirm them.'), el('ul', { class: 'list' }, unsure.map((f) => el('li', {},
      el('div', { class: 'what' }, el('b', {}, f.part), el('div', { class: 'small muted' }, f.issue)),
      el('div', { class: 'row' }, seePhoto(f.photo), button('It is a fault', act(`/findings/${f.id}`, 'PUT', { sure: true })), button('No fault', act(`/findings/${f.id}`, 'PUT', { status: 'wrong' }))))))),
    section('Faults', r.items.length ? el('ul', { class: 'list' }, r.items.map((i) => el('li', {},
      el('div', { class: 'what' }, el('b', {}, i.title), i.text && el('div', { class: 'small muted' }, i.text)),
      el('span', { class: `status ${i.level}` }, LEVEL()[i.level]), el('div', { class: 'row' }, seePhoto(i.photo), manage(i), costBox(i)))))
      : el('p', { class: 'muted' }, r.todo.length ? 'None found so far.' : 'None found.'),
      r.items.length > 0 && r.repairs === 0 && el('p', { class: 'small muted', style: 'margin-top:14px' }, 'Ask a garage what each repair costs and enter it here.'),
      r.repairs > 0 && el('p', { style: 'margin-top:14px' }, el('b', {}, `Repairs: ${money(r.repairs, d.currency)}. `), r.after_repairs !== null && el('b', {}, `${buying ? 'Asking price' : 'Your price'} less repairs: ${money(r.after_repairs, d.currency)}. `),
        r.unpriced > 0 && el('span', { class: 'muted' }, `${count(r.unpriced, 'fault')} without a price.`)),
      el('div', { style: 'margin-top:14px' }, button('Add a fault', () => faultForm(null)))),
    read && section('What the AI saw', el('p', {}, read.summary),
      read.questions.length > 0 && [el('h3', {}, buying ? 'Ask the seller' : 'Buyers will ask'), plain(read.questions)],
      read.watch.length > 0 && [el('h3', {}, 'Known weak points of this model'), el('p', { class: 'small muted' }, 'General knowledge, not seen on this car, and it can be wrong. Ask a mechanic.'), plain(read.watch)]),
    closed.length > 0 && el('details', { class: 'panel' }, el('summary', {}, `Repaired or not a fault (${closed.length})`), el('ul', { class: 'list' }, closed.map((f) => el('li', {},
      el('div', { class: 'what' }, `${f.part}: ${f.issue}`, el('div', { class: 'small muted' }, f.status === 'fixed' ? 'Repaired' : 'Not a fault')), button('Put back', act(`/findings/${f.id}`, 'PUT', { status: 'open' })))))),
    el('p', { class: 'small muted' }, 'Photos cannot show the inside of the engine, hidden crash repairs, or whether a car is stolen or has a loan on it. Have a mechanic look at the car before you pay.'),
  ];
}
