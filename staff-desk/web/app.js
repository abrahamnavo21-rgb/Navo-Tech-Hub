// The pages: overview, staff, one employee, reminders, assistant, settings.
import { api, ApiError, busy, confirmBox, count, day, dueText, el, toast, when } from './lib.js';
import { aiOn, documentForm, employeeForm, field, links, options, reminderForm, state } from './forms.js';

const main = document.getElementById('main');
const menu = document.getElementById('menu');
const PAGES = [['', 'Overview'], ['staff', 'Staff'], ['reminders', 'Reminders'], ['assistant', 'Assistant'], ['settings', 'Settings']];
const kind = (k) => state.about.kinds[k];
const link = (e) => el('a', { href: `#/staff/${e.id}` }, e.name);
const heading = (title, ...actions) => el('div', { class: 'row between head' }, el('h1', {}, title), el('div', { class: 'row' }, actions));
const statusOf = (cls, text) => el('span', { class: `status ${cls}` }, text);
const button = (text, onclick, cls = 'slim') => el('button', { type: 'button', class: cls, onclick }, text);
const alertLine = () => el('p', { class: 'error', role: 'alert' });

let talk = [];          // the conversation, until the page is closed
let round = 0;

async function show() {
  const mine = ++round;
  const [page = '', id] = location.hash.replace(/^#\/?/, '').split('/');
  document.querySelectorAll('dialog').forEach((d) => d.close());
  try {
    state.about ??= await api('about');
    state.me ??= await api('me');
  } catch (e) {
    if (mine !== round) return;
    if (e.status === 401) { menu.replaceChildren(); paint(signIn()); return; }
    paint(problem(e));
    return;
  }
  menu.replaceChildren(...PAGES.map(([p, name]) => el('a', { href: `#/${p}`, 'aria-current': p === page ? 'page' : null }, name)));
  const make = { '': overview, staff: id ? () => person(id) : staff, reminders, assistant, settings }[page] || overview;
  try {
    const content = await make();
    if (mine === round) paint(content);
  } catch (e) {
    if (mine !== round) return;
    if (e.status === 401) { state.me = null; show(); return; }
    paint(problem(e));
  }
}

function paint(content) {
  main.replaceChildren(...[content].flat());
  const h = main.querySelector('h1');
  document.title = h ? `${h.textContent} | Navo Staff Desk` : 'Navo Staff Desk';
}

function problem(e) {
  if (!(e instanceof ApiError)) console.error(e);
  return el('div', { class: 'panel narrow' }, el('h1', {}, 'This page could not be shown'), el('p', {}, e instanceof ApiError ? e.message : 'Something went wrong.'), button('Try again', show, 'main'));
}

// ---------- sign in ----------

function signIn(create = false) {
  create = create && state.about.signup;
  const error = alertLine();
  const go = el('button', { class: 'main', type: 'submit' }, create ? 'Create account' : 'Sign in');
  const form = el('form', { class: 'panel narrow stack', onsubmit: (ev) => {
    ev.preventDefault();
    busy(go, null, error, async () => {
      const json = Object.fromEntries(new FormData(form));
      if (create) json.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      state.me = await api(create ? 'signup' : 'login', { method: 'POST', json });
      state.about = await api('about');
      talk = [];
      show();
    });
  } },
    el('h1', {}, create ? 'Create your account' : 'Sign in'),
    el('p', { class: 'muted' }, 'Keep staff records in one place and renew every document on time.'),
    create && field('Business name', el('input', { name: 'name', required: true, maxlength: '120', autocomplete: 'organization' })),
    field('Email', el('input', { name: 'email', type: 'email', required: true, autocomplete: 'username' })),
    field('Password', el('input', { name: 'password', type: 'password', required: true, minlength: create ? '10' : null, autocomplete: create ? 'new-password' : 'current-password' }), { hint: create ? 'at least 10 characters' : null }),
    error, go,
    state.about.signup && el('p', { class: 'small' }, create ? 'Already have an account? ' : 'New here? ',
      el('a', { href: '#/', onclick: (ev) => { ev.preventDefault(); paint(signIn(!create)); } }, create ? 'Sign in' : 'Create an account')));
  return form;
}

// ---------- overview ----------

async function overview() {
  const all = await api('staff');
  const active = all.filter((e) => e.status === 'active');
  if (!all.length) {
    const error = alertLine();
    const sample = el('button', { type: 'button', onclick: () => busy(sample, 'Adding…', error, async () => { await api('sample', { method: 'POST' }); show(); }) }, 'Try with sample staff');
    return [heading(state.me.name), el('div', { class: 'panel' }, el('h2', {}, 'Add your first employee'),
      el('p', {}, 'Then add their documents with expiry dates. Reminders start on their own.'),
      el('div', { class: 'row' }, button('Add employee', () => employeeForm({ done: open }), 'main'), sample), error)];
  }
  const due = active.flatMap((e) => e.documents.filter((d) => d.status === 'expired' || d.status === 'soon').map((d) => ({ e, d })))
    .sort((a, b) => a.d.days_left - b.d.days_left);
  const missing = active.filter((e) => e.missing.length);
  const total = (n, text, cls) => el('div', { class: 'total' }, el('b', { class: n ? cls : null }, n), el('span', { class: 'muted small' }, text));
  return [
    heading(state.me.name, button('Add employee', () => employeeForm({ done: open }), 'main')),
    all.some((e) => e.sample) && el('p', { class: 'note' }, 'You are looking at invented sample staff. Nothing is sent to them. ',
      button('Remove sample staff', () => confirmBox('Remove sample staff?', 'The five invented employees and their documents are deleted. Your own staff stay.', 'Remove', async () => { await api('sample', { method: 'DELETE' }); show(); }))),
    el('div', { class: 'totals' },
      total(due.filter((x) => x.d.status === 'expired').length, 'documents expired', 'expired'),
      total(due.filter((x) => x.d.status === 'soon').length, `expire within ${count(Math.max(...state.me.remind_days), 'day')}`, 'soon'),
      total(missing.length, 'staff with missing documents', 'missing'),
      total(active.length, 'active staff')),
    el('section', { class: 'panel' }, el('h2', {}, 'To renew'),
      due.length ? el('ul', { class: 'list' }, due.map(({ e, d }) => el('li', {},
        el('div', { class: 'what' }, link(e), ` ${d.title}`, el('div', { class: 'small muted' }, day(d.expires))),
        statusOf(d.status, dueText(d)),
        el('div', { class: 'row' }, button('Remind', () => reminderForm({ employee: e, document: d, done: show })), button('Renew', () => documentForm({ employee: e, replaces: d, done: show }))))))
        : el('p', { class: 'muted' }, 'Nothing needs renewing now.')),
    missing.length > 0 && el('section', { class: 'panel' }, el('h2', {}, 'Missing documents'),
      el('ul', { class: 'list' }, missing.map((e) => el('li', {}, el('div', { class: 'what' }, link(e), el('div', { class: 'small muted' }, e.missing.map(kind).join(', '))),
        button('Add document', () => documentForm({ employee: e, draft: { kind: e.missing[0] }, done: show })))))),
  ].filter(Boolean);
}

const open = (e) => { location.hash = `#/staff/${e.id}`; };

// ---------- staff ----------

async function staff() {
  const all = await api('staff');
  const list = el('ul', { class: 'list' });
  const search = el('input', { type: 'search', oninput: draw });
  const filter = el('select', { onchange: draw }, options({ active: 'Works here', left: 'No longer works here', all: 'Everyone' }));
  function draw() {
    const q = search.value.trim().toLowerCase();
    const found = all.filter((e) => (filter.value === 'all' || e.status === filter.value) && `${e.name} ${e.job} ${e.department}`.toLowerCase().includes(q));
    list.replaceChildren(...found.map((e) => {
      const worst = e.documents.find((d) => d.status === 'expired') || e.documents.find((d) => d.status === 'soon');
      const [cls, text] = e.status === 'left' ? ['none', 'Left'] : worst ? [worst.status, `${worst.title}: ${dueText(worst).toLowerCase()}`]
        : e.missing.length ? ['missing', `${count(e.missing.length, 'document')} missing`] : ['valid', 'Up to date'];
      return el('li', {}, el('div', { class: 'what' }, link(e), el('div', { class: 'small muted' }, [e.job, e.department, e.sample && 'Sample'].filter(Boolean).join(', '))), statusOf(cls, text));
    }));
    if (!found.length) list.append(el('li', { class: 'muted' }, all.length ? 'Nobody matches this search.' : 'No staff yet.'));
  }
  draw();
  return [heading('Staff', all.length > 0 && el('a', { class: 'button', href: '/api/staff.csv', download: '' }, 'Export to spreadsheet'), button('Add employee', () => employeeForm({ done: open }), 'main')),
    el('div', { class: 'panel stack' }, el('div', { class: 'fields' }, field('Search', search), field('Show', filter)), list)];
}

async function person(id) {
  const e = await api(`staff/${encodeURIComponent(id)}`);
  const due = e.documents.some((d) => d.status === 'expired' || d.status === 'soon');
  const fact = (name, value) => el('div', {}, el('dt', {}, name), el('dd', { class: value ? null : 'muted' }, value || 'Not recorded'));
  const docLine = (d, old) => el('li', {},
    el('div', { class: 'what' }, el('b', {}, d.title), el('div', { class: 'small muted' },
      [d.number && `No. ${d.number}`, d.issued && `issued ${day(d.issued)}`, d.expires && `expires ${day(d.expires)}`].filter(Boolean).join(', ') || 'No details'),
      d.notes && el('div', { class: 'small muted message' }, d.notes)),
    !old && statusOf(d.status, dueText(d)),
    el('div', { class: 'row' },
      d.has_file && el('a', { class: 'button slim', href: `/api/documents/${d.id}/file`, target: '_blank', rel: 'noopener' }, 'View scan'),
      !old && button('Renew', () => documentForm({ employee: e, replaces: d, done: show })),
      !old && button('Edit', () => documentForm({ employee: e, document: d, done: show })),
      button('Delete', () => confirmBox(`Delete this ${d.title.toLowerCase()}?`, 'Its details and scan are erased. This cannot be undone.', 'Delete document',
        async () => { await api(`documents/${d.id}`, { method: 'DELETE' }); toast('Document deleted'); show(); }), 'slim danger')));
  return [
    el('p', { class: 'small' }, el('a', { href: '#/staff' }, 'All staff')),
    heading(e.name, due && e.status === 'active' && button('Send reminder', () => reminderForm({ employee: e, done: show }), 'main'),
      el('a', { class: 'button', href: `/api/staff/${e.id}/record.pdf` }, 'Download record (PDF)'), button('Edit', () => employeeForm({ employee: e, done: show }), '')),
    (e.sample || e.status === 'left') && el('p', { class: 'note' }, e.sample ? 'Sample employee. This person is invented.' : 'No longer works here. No reminders are sent.'),
    el('section', { class: 'panel' }, el('div', { class: 'row between' }, el('h2', {}, 'Documents'), button('Add document', () => documentForm({ employee: e, done: show }))),
      el('ul', { class: 'list' }, e.documents.map((d) => docLine(d)),
        e.missing.map((k) => el('li', {}, el('div', { class: 'what' }, el('b', {}, kind(k))), statusOf('missing', 'Missing'), button('Add', () => documentForm({ employee: e, draft: { kind: k }, done: show })))),
        !e.documents.length && !e.missing.length && el('li', { class: 'muted' }, 'No documents yet.')),
      e.history.length > 0 && el('details', {}, el('summary', {}, `Earlier versions (${e.history.length})`), el('ul', { class: 'list' }, e.history.map((d) => docLine(d, true))))),
    el('section', { class: 'panel' }, el('h2', {}, 'Details'), el('dl', { class: 'facts' },
      fact('Job title', e.job), fact('Department', e.department), fact('Contract', state.about.contracts[e.contract]), fact('Started', day(e.started)),
      fact('Email', e.email), fact('Phone', e.phone), fact('Date of birth', day(e.born)), fact('Address', e.address), fact('Emergency contact', e.emergency), fact('Notes', e.notes))),
    button('Delete employee', () => confirmBox(`Delete ${e.name}?`, 'The record, all documents, scans and reminders are erased. This cannot be undone. If they only stopped working here, choose Edit and change the status instead.', 'Delete employee',
      async () => { await api(`staff/${e.id}`, { method: 'DELETE' }); toast(`${e.name} deleted`); location.hash = '#/staff'; }), 'danger'),
  ].filter(Boolean);
}

// ---------- reminders ----------

async function reminders() {
  const all = await api('reminders');
  const error = alertLine();
  const run = el('button', { type: 'button', onclick: () => busy(run, 'Checking…', error, async () => {
    const r = await api('reminders/run', { method: 'POST' });
    toast(!r.created ? 'No new reminders are due' : [r.sent && `${r.sent} sent`, r.waiting && `${r.waiting} waiting here`, r.failed && `${r.failed} not sent`].filter(Boolean).join(', '));
    show();
  }) }, 'Check now');
  const waiting = all.filter((r) => r.status === 'waiting' || r.status === 'failed');
  const rest = all.filter((r) => !waiting.includes(r));
  const line = (r) => {
    const act = async (action, button) => busy(button, null, error, async () => {
      const x = await api(`reminders/${r.id}/${action}`, { method: 'POST' });
      if (action === 'send') toast(x.status === 'sent' ? 'Sent' : `Not sent: ${x.error}`);
      show();
    });
    const on = (text, action) => el('button', { type: 'button', class: 'slim', onclick: (ev) => act(action, ev.currentTarget) }, text);
    const open = waiting.includes(r);
    const sample = open && r.error?.startsWith('Sample');
    return el('li', {},
      el('div', { class: 'what' }, r.employee ? el('a', { href: `#/staff/${r.employee}` }, r.employee_name) : el('b', {}, 'Daily summary to you'),
        el('div', { class: 'small muted' }, `${when(r.tried || r.created)}${r.status === 'sent' ? `, ${r.recipient === 'by hand' ? 'sent by hand' : `to ${r.recipient}`}` : ''}`),
        open && r.error && el('div', { class: 'small' }, r.error),
        el('details', { class: 'small' }, el('summary', {}, r.subject), el('p', { class: 'message' }, r.body))),
      sample ? statusOf('none', 'Sample') : statusOf(r.status, { waiting: 'To send by hand', failed: 'Not sent', sent: 'Sent', sending: 'Sending' }[r.status]),
      open && el('div', { class: 'row' }, r.employee && !sample && links(r, r),
        state.about.email && (!r.employee || r.email) && !sample && on('Send email', 'send'), !sample && on('Mark as sent', 'done'), on('Dismiss', 'cancel')));
  };
  const me = state.me;
  return [heading('Reminders', run), error,
    el('p', { class: 'muted' }, `Every day after ${String(me.send_hour).padStart(2, '0')}:00, for documents with ${[...me.remind_days].join(', ')} days left, on the last day, and weekly for four weeks after. `, el('a', { href: '#/settings' }, 'Change')),
    !state.about.email && el('p', { class: 'note' }, 'Email is not set up on this server, so reminders wait here. Open each one in WhatsApp or your own email app, then mark it as sent.'),
    waiting.length > 0 && el('section', { class: 'panel' }, el('h2', {}, 'Needs you'), el('ul', { class: 'list' }, waiting.map(line))),
    el('section', { class: 'panel' }, el('h2', {}, 'Sent'), rest.length ? el('ul', { class: 'list' }, rest.map(line)) : el('p', { class: 'muted' }, 'Nothing sent yet.')),
  ].filter(Boolean);
}

// ---------- assistant ----------

function assistant() {
  const box = el('div', { class: 'talk', role: 'log', 'aria-live': 'polite' });
  const input = el('textarea', { rows: '1', maxlength: '4000', required: true, onkeydown: (ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); form.requestSubmit(); } } });
  const send = el('button', { class: 'main', type: 'submit' }, 'Ask');
  const ideas = ['What expires in the next 30 days?', 'Which documents are missing?', ...(aiOn() ? ['Write a reminder in French to whoever is most overdue'] : ['Which documents have expired?'])];

  async function openForm(p) {
    if (p.type === 'employee') { employeeForm({ draft: p.form, done: open }); return; }
    try {
      const employee = await api(`staff/${p.employee}`);
      const done = () => {};
      if (p.type === 'reminder') { reminderForm({ employee, draft: p.form, done }); return; }
      const old = p.replaces && employee.documents.find((d) => d.id === p.replaces);
      if (p.replaces && !old) { toast('This document was already renewed or deleted.'); return; }
      documentForm({ employee, replaces: old, draft: p.form, done });
    } catch (e) { toast(e.message); }
  }
  const bubble = (m) => el('div', { class: m.role === 'user' ? 'say me' : 'say' }, el('p', {}, m.content),
    m.proposals?.length > 0 && el('div', { class: 'row' }, m.proposals.map((p) => button(`Check: ${p.title}`, () => openForm(p)))),
    m.note && el('p', { class: 'small muted' }, `${m.note} This is a ready-made answer.`));
  const draw = (extra) => {
    box.replaceChildren(...talk.map(bubble), ...(extra ? [extra] : []));
    if (!talk.length) box.append(el('div', { class: 'row' }, ideas.map((q) => button(q, () => { input.value = q; form.requestSubmit(); }))));
    else box.lastElementChild.scrollIntoView({ block: 'nearest' });
  };
  const form = el('form', { class: 'ask', onsubmit: async (ev) => {
    ev.preventDefault();
    const question = input.value.trim();
    if (!question || send.disabled) return;
    input.value = '';
    talk.push({ role: 'user', content: question });
    draw(el('div', { class: 'say muted' }, 'Looking…'));
    send.disabled = true;
    // The last 20 messages are enough, and must start with a question.
    const recent = talk.slice(-19);
    try {
      const r = await api('chat', { method: 'POST', json: { messages: recent.slice(recent.findIndex((m) => m.role === 'user')).map((m) => ({ role: m.role, content: m.content.slice(0, 8000) })) } });
      talk.push({ role: 'assistant', content: r.reply, proposals: r.proposals, note: r.note });
      draw();
    } catch (e) {
      talk.pop();
      input.value = question;
      draw(el('p', { class: 'error', role: 'alert' }, e.message));
    } finally { send.disabled = false; }
  } }, field('Your question', input), send);
  queueMicrotask(() => draw());
  return [heading('Assistant'),
    el('p', { class: 'muted' }, aiOn() ? 'Ask about your staff and their documents, or ask it to prepare a record, a renewal or a message. You check everything before it is saved or sent. Names, jobs, contact details and expiry dates are shared with Claude, an AI service by Anthropic. Document numbers, birth dates and addresses are not, unless you type them.'
      : `${state.about.ai ? 'AI is turned off in Settings' : 'AI is not set up on this server'}, so this gives ready-made answers about expiry dates and missing documents.`),
    box, form];
}

// ---------- settings ----------

function settings() {
  const me = state.me;
  const error = alertLine();
  const save = el('button', { class: 'main', type: 'submit' }, 'Save settings');
  const zones = [...new Set(['UTC', me.timezone, ...(Intl.supportedValuesOf?.('timeZone') || [])])].sort();
  const tick = (name, text, on, value) => el('label', { class: 'check' }, el('input', { type: 'checkbox', name, value: value || 'on', checked: on }), text);
  const form = el('form', { class: 'panel stack', onsubmit: (ev) => {
    ev.preventDefault();
    busy(save, 'Saving…', error, async () => {
      const f = new FormData(form);
      const days = f.get('remind_days').split(/[\s,;]+/).filter(Boolean).map(Number);
      if (!days.length || days.some((n) => !Number.isInteger(n) || n < 1 || n > 365)) { error.textContent = 'Write the reminder days as whole numbers from 1 to 365, such as 60, 30, 7.'; return; }
      state.me = await api('settings', { method: 'PUT', json: { name: f.get('name'), timezone: f.get('timezone'), manager_email: f.get('manager_email'), remind_days: days,
        send_hour: Number(f.get('send_hour')), to_employee: f.has('to_employee'), to_manager: f.has('to_manager'), required: f.getAll('required'), ai: state.about.ai ? f.has('ai') : me.ai } });
      toast('Settings saved');
      show();
    });
  } },
    el('div', { class: 'fields' },
      field('Business name', el('input', { name: 'name', required: true, maxlength: '120', value: me.name })),
      field('Time zone', el('select', { name: 'timezone', value: me.timezone }, zones.map((z) => el('option', { value: z, selected: z === me.timezone }, z.replaceAll('_', ' '))))),
      field('Remind this many days before', el('input', { name: 'remind_days', required: true, value: me.remind_days.join(', ') })),
      field('Send after', el('select', { name: 'send_hour' }, Array.from({ length: 24 }, (_, h) => el('option', { value: String(h), selected: h === me.send_hour }, `${String(h).padStart(2, '0')}:00`)))),
      field('Your email for summaries and replies', el('input', { name: 'manager_email', type: 'email', value: me.manager_email }), { wide: true })),
    el('fieldset', {}, el('legend', {}, 'Who is reminded'), tick('to_employee', 'The employee', me.to_employee), tick('to_manager', 'You, in one daily summary', me.to_manager)),
    el('fieldset', {}, el('legend', {}, 'Documents every employee must have'), el('div', { class: 'fields', style: 'gap:0 16px' }, Object.entries(state.about.kinds).filter(([k]) => k !== 'other').map(([k, v]) => tick('required', v, me.required.includes(k), k)))),
    state.about.ai && el('fieldset', {}, el('legend', {}, 'AI'), tick('ai', 'Use Claude to answer questions, read scans and write messages', me.ai)),
    error, save);

  const mailError = alertLine();
  const test = el('button', { type: 'button', onclick: () => busy(test, 'Sending…', mailError, async () => { toast(`Test sent to ${(await api('settings/test-email', { method: 'POST' })).to}`); }) }, 'Send a test email');
  const outError = alertLine();
  const out = el('button', { type: 'button', onclick: () => busy(out, null, outError, async () => { await api('logout', { method: 'POST' }); state.me = null; talk = []; location.hash = '#/'; show(); }) }, 'Sign out');
  return [heading('Settings'), form,
    el('section', { class: 'panel stack' }, el('h2', {}, 'Email'), state.about.email ? [el('p', {}, 'Email is set up on this server.'), mailError, test]
      : el('p', {}, 'Email is not set up on this server. Reminders wait on the Reminders page for you to send. The person who runs the server can turn email on: see the README.')),
    el('section', { class: 'panel stack' }, el('h2', {}, 'Account'), el('p', { class: 'muted' }, `Signed in as ${me.email}`), outError, el('div', { class: 'row' }, out, button('Delete account', deleteAccount, 'danger')))];
}

function deleteAccount() {
  const password = el('input', { type: 'password', autocomplete: 'current-password' });
  confirmBox('Delete your account?', el('span', {}, 'All employees, documents, scans and reminders are erased. This cannot be undone. Download what you need first.', field('Your password', password)), 'Delete everything', async () => {
    await api('me/delete', { method: 'POST', json: { password: password.value } });
    state.me = null; talk = []; location.hash = '#/'; show();
  });
}

addEventListener('hashchange', () => { show().then(() => main.focus({ preventScroll: true })); scrollTo(0, 0); });
show();
