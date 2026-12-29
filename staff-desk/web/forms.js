// The three forms: employee, document, reminder. The assistant opens the same forms with its suggestions filled in.
import { api, busy, dialog, el, shrink, toast } from './lib.js';

const FILES = 'application/pdf,image/jpeg,image/png,image/webp';
export const state = { about: null, me: null };
export const aiOn = () => state.about.ai && state.me.ai;

export function field(label, input, { hint, wide } = {}) {
  return el('label', { class: wide ? 'wide' : null }, label, hint && el('span', { class: 'muted' }, ` ${hint}`), input);
}

export const options = (map, empty) => [empty !== undefined && el('option', { value: '' }, empty), ...Object.entries(map).map(([k, v]) => el('option', { value: k }, v))];

function put(form, values) {
  for (const [k, v] of Object.entries(values)) if (form.elements[k] && v) form.elements[k].value = v;
}

const values = (form) => Object.fromEntries([...new FormData(form)].filter(([, v]) => typeof v === 'string'));

function showChecks(box, checks, done) {
  box.hidden = false;
  box.replaceChildren(checks.length ? 'Check these before you save:' : done, checks.length ? el('ul', {}, checks.map((c) => el('li', {}, c))) : '');
}

function buttons(save, close) {
  return el('div', { class: 'row wide' }, save, el('button', { type: 'button', onclick: close }, 'Cancel'));
}

// ---------- employee ----------

export function employeeForm({ employee, draft, done }) {
  dialog(employee ? 'Edit employee' : 'New employee', (close) => {
    const error = el('p', { class: 'error wide', role: 'alert' });
    const save = el('button', { class: 'main', type: 'submit' }, employee ? 'Save changes' : 'Add employee');
    const form = el('form', { class: 'fields', onsubmit: (ev) => {
      ev.preventDefault();
      busy(save, 'Saving…', error, async () => {
        const saved = await api(employee ? `staff/${employee.id}` : 'staff', { method: employee ? 'PUT' : 'POST', json: values(form) });
        close();
        toast(employee ? 'Changes saved' : `${saved.name} added`);
        done(saved);
      });
    } },
      field('Full name', el('input', { name: 'name', required: true, maxlength: '120', autocomplete: 'off' }), { wide: true }),
      field('Job title', el('input', { name: 'job', maxlength: '120' })),
      field('Department', el('input', { name: 'department', maxlength: '120' })),
      field('Email', el('input', { name: 'email', type: 'email', maxlength: '200', autocomplete: 'off' }), { hint: 'for reminders' }),
      field('Phone', el('input', { name: 'phone', type: 'tel', maxlength: '120', autocomplete: 'off' }), { hint: 'with country code' }),
      field('Contract', el('select', { name: 'contract' }, options(state.about.contracts, 'Not recorded'))),
      field('Started', el('input', { name: 'started', type: 'date' })),
      field('Date of birth', el('input', { name: 'born', type: 'date' })),
      field('Status', el('select', { name: 'status' }, options({ active: 'Works here', left: 'No longer works here' }))),
      field('Address', el('textarea', { name: 'address', rows: '2', maxlength: '2000' }), { wide: true }),
      field('Emergency contact', el('textarea', { name: 'emergency', rows: '2', maxlength: '2000' }), { wide: true }),
      field('Notes', el('textarea', { name: 'notes', rows: '2', maxlength: '2000' }), { wide: true }),
      error, buttons(save, close));
    put(form, employee || draft || {});
    return el('div', { class: 'stack' }, !employee && !draft && aiOn() && prepare(form), form);
  });
}

// Fills in the new employee form from a CV, an application form or typed notes.
function prepare(form) {
  const error = el('p', { class: 'error', role: 'alert' });
  const notes = el('textarea', { rows: '3', maxlength: '30000' });
  const file = el('input', { type: 'file', accept: FILES });
  const result = el('div', { class: 'note', role: 'status', hidden: true });
  const go = el('button', { type: 'button', onclick: () => busy(go, 'Reading…', error, async () => {
    const picked = file.files[0];
    if (!picked && !notes.value.trim()) { error.textContent = 'Paste some text or choose a file first.'; return; }
    const { checks, ...found } = picked ? await api('ai/employee', { method: 'POST', body: await shrink(picked) })
      : await api('ai/employee-notes', { method: 'POST', json: { text: notes.value } });
    put(form, found);
    showChecks(result, checks, 'The form below is filled in. Check it before you save.');
  }) }, 'Fill in the form');
  return el('details', {}, el('summary', {}, 'Prepare from a CV, form or notes with AI'),
    el('div', { class: 'stack' },
      el('p', { class: 'small muted' }, 'What you give here is sent to Claude, an AI service by Anthropic. The file is not kept on this server.'),
      field('Paste text', notes), field('Or choose a file', file, { hint: 'PDF or photo' }), error, go, result));
}

// ---------- document ----------

export function documentForm({ employee, document: doc, replaces, draft, done }) {
  const start = doc || draft || (replaces ? { kind: replaces.kind, label: replaces.label } : {});
  const title = doc ? 'Edit document' : replaces ? `Renew: ${replaces.title}` : 'Add document';
  dialog(title, (close) => {
    const error = el('p', { class: 'error wide', role: 'alert' });
    const readError = el('p', { class: 'error', role: 'alert' });
    const result = el('div', { class: 'note wide', role: 'status', hidden: true });
    const file = el('input', { type: 'file', accept: FILES, onchange: () => { read.disabled = !file.files[0]; } });
    const read = el('button', { type: 'button', disabled: true, onclick: async () => {
      await busy(read, 'Reading…', readError, async () => {
        const { checks, holder, ...found } = await api('ai/document', { method: 'POST', body: await shrink(file.files[0]) });
        for (const k of ['issued', 'expires', 'number']) form.elements[k].value = '';      // never mix old details with new ones
        put(form, found);
        name();
        if (holder && !sameName(holder, employee.name)) checks.unshift(`The document shows the name “${holder}”, not ${employee.name}.`);
        if (!found.expires) checks.push('No expiry date was found. If the document has one, enter it.');
        showChecks(result, checks, 'The details are filled in. Compare them with the document before you save.');
      });
    } }, 'Fill in from this file with AI');
    const save = el('button', { class: 'main', type: 'submit' }, doc ? 'Save changes' : replaces ? 'Save renewal' : 'Add document');
    const other = field('Name of the document', el('input', { name: 'label', maxlength: '120' }), { hint: 'needed for “Other”' });
    const name = () => { other.hidden = form.elements.kind.value !== 'other' && !form.elements.label.value; };
    let savedId = doc && doc.id;        // so that a failed upload can be tried again without adding the document twice
    const form = el('form', { class: 'fields', onsubmit: (ev) => {
      ev.preventDefault();
      busy(save, 'Saving…', error, async () => {
        const json = values(form);
        const saved = savedId ? await api(`documents/${savedId}`, { method: 'PUT', json })
          : await api(`staff/${employee.id}/documents`, { method: 'POST', json: { ...json, replaces: replaces ? replaces.id : null } });
        savedId = saved.id;
        if (file.files[0]) await api(`documents/${savedId}/file`, { method: 'PUT', body: await shrink(file.files[0]) });
        close();
        toast(replaces ? 'Renewal saved' : 'Document saved');
        done();
      });
    } },
      field(doc && doc.has_file ? 'Replace the scan' : 'Scan or photo', file, { hint: 'PDF, JPG, PNG or WebP, up to 10 MB', wide: true }),
      aiOn() && el('div', { class: 'wide stack' }, read, readError,
        el('p', { class: 'small muted' }, 'This sends the file to Claude, an AI service by Anthropic. You can also type the details yourself.')),
      result,
      field('Kind', el('select', { name: 'kind', onchange: () => name() }, options(state.about.kinds))),
      other,
      field('Number', el('input', { name: 'number', maxlength: '120', autocomplete: 'off' })),
      field('Issued', el('input', { name: 'issued', type: 'date' })),
      field('Expires', el('input', { name: 'expires', type: 'date' }), { hint: 'empty if never' }),
      field('Notes', el('textarea', { name: 'notes', rows: '2', maxlength: '2000' }), { wide: true }),
      error, buttons(save, close));
    put(form, start);
    name();
    return el('div', { class: 'stack' }, el('p', { class: 'muted' }, `For ${employee.name}.`, replaces && ' The old document moves to the history.'), form);
  });
}

// Every part of the shorter name appears in the longer one, ignoring accents and order.
export function sameName(a, b) {
  const parts = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 1);
  const [short, long] = [parts(a), parts(b)].sort((x, y) => x.length - y.length);
  return short.length > 0 && short.every((w) => long.includes(w));
}

// ---------- reminder ----------

export function links(person, message) {
  const phone = (person.phone || '').trim();
  const digits = phone.replace(/\D/g, '');
  const text = encodeURIComponent(message.body);
  return [
    phone.startsWith('+') && digits.length > 7 && el('a', { class: 'button slim', target: '_blank', rel: 'noopener', href: `https://wa.me/${digits}?text=${text}` }, 'Open in WhatsApp'),
    person.email && el('a', { class: 'button slim', href: `mailto:${encodeURIComponent(person.email)}?subject=${encodeURIComponent(message.subject)}&body=${text}` }, 'Open in my email app'),
  ];
}

export async function reminderForm({ employee, document: doc, draft, done }) {
  let message;
  try {
    message = draft || await api(`staff/${employee.id}/reminder${doc ? `?document=${doc.id}` : ''}`);
  } catch (e) {
    toast(e.message);
    return;
  }
  dialog(`Reminder to ${employee.name}`, (close) => {
    const error = el('p', { class: 'error wide', role: 'alert' });
    const subject = el('input', { name: 'subject', required: true, maxlength: '200', value: message.subject });
    const body = el('textarea', { name: 'body', required: true, rows: '11', maxlength: '5000', value: message.body });
    const wish = el('input', { maxlength: '500', placeholder: 'in French, shorter, more friendly…' });
    const rewrite = el('button', { type: 'button', onclick: () => busy(rewrite, 'Writing…', error, async () => {
      if (!wish.value.trim()) { error.textContent = 'Say how the message should change.'; return; }
      const r = await api(`staff/${employee.id}/reminder/rewrite`, { method: 'POST', json: { message: { subject: subject.value, body: body.value }, wish: wish.value } });
      subject.value = r.subject;
      body.value = r.body;
    }) }, 'Rewrite with AI');
    const canEmail = state.about.email && employee.email && !employee.sample;
    const save = el('button', { class: 'main', type: 'submit' }, canEmail ? 'Send email' : 'Save to send by hand');
    const why = employee.sample ? 'This is a sample employee, so nothing is sent.'
      : !employee.email ? 'This employee has no email address. The message will wait on the Reminders page.'
      : !state.about.email ? 'Email is not set up on this server. The message will wait on the Reminders page, where you can open it in WhatsApp or your own email app.' : null;
    const form = el('form', { class: 'fields', onsubmit: (ev) => {
      ev.preventDefault();
      busy(save, 'Sending…', error, async () => {
        const r = await api(`staff/${employee.id}/reminder`, { method: 'POST', json: { subject: subject.value, body: body.value } });
        close();
        toast(r.status === 'sent' ? `Sent to ${employee.email}` : r.status === 'failed' ? `Not sent: ${r.error}` : 'Saved on the Reminders page');
        done();
      });
    } },
      canEmail ? el('p', { class: 'muted wide' }, `To ${employee.email}`) : el('p', { class: 'note wide' }, why),
      field('Subject', subject, { wide: true }), field('Message', body, { wide: true }),
      aiOn() && el('div', { class: 'wide stack' }, field('Change the message', wish, { hint: '(optional)' }), rewrite),
      error, buttons(save, close));
    return form;
  });
}

