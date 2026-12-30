// The pages: sign in, my cars, one car, settings.
import { api, ApiError, busy, confirmBox, el, money, toast } from './lib.js';
import { carPage, detailsForm, leaveCar } from './car.js';
import { aiOn, alertLine, button, carName, field, state } from './state.js';

const main = document.getElementById('main');
const menu = document.getElementById('menu');
const PAGES = [['', 'My cars'], ['new', 'New inspection'], ['settings', 'Settings']];
let round = 0;

export async function show() {
  const mine = ++round;
  const [page = '', id, step] = location.hash.replace(/^#\/?/, '').split('/');
  document.querySelectorAll('dialog').forEach((d) => d.close());
  leaveCar();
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
  try {
    const content = await (page === 'car' && id ? carPage(id, step) : { new: newCar, settings }[page]?.() ?? cars());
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
  document.title = h ? `${h.textContent} | Navo Car Check` : 'Navo Car Check';
}

function problem(e) {
  if (!(e instanceof ApiError)) console.error(e);
  return el('div', { class: 'panel narrow' }, el('h1', {}, 'This page could not be shown'), el('p', {}, e instanceof ApiError ? e.message : 'Something went wrong.'), button('Try again', show, 'main'));
}

function signIn(create = state.about.signup) {
  const error = alertLine();
  const go = el('button', { class: 'main', type: 'submit' }, create ? 'Create account' : 'Sign in');
  const form = el('form', { class: 'panel narrow stack', onsubmit: (ev) => {
    ev.preventDefault();
    busy(go, null, error, async () => {
      state.me = await api(create ? 'signup' : 'login', { method: 'POST', json: Object.fromEntries(new FormData(form)) });
      state.about = await api('about');
      show();
    });
  } },
    el('h1', {}, create ? 'Create your account' : 'Sign in'),
    el('p', { class: 'muted' }, 'Inspect a car step by step before you buy or sell it.'),
    create && field('Your name or business', el('input', { name: 'name', required: true, maxlength: '120', autocomplete: 'organization' }), 'shown on your reports'),
    field('Email', el('input', { name: 'email', type: 'email', required: true, autocomplete: 'username' })),
    field('Password', el('input', { name: 'password', type: 'password', required: true, minlength: create ? '10' : null, autocomplete: create ? 'new-password' : 'current-password' }), create ? 'at least 10 characters' : null),
    error, go,
    state.about.signup && el('p', { class: 'small' }, create ? 'Already have an account? ' : 'New here? ',
      el('a', { href: '#/', onclick: (ev) => { ev.preventDefault(); paint(signIn(!create)); } }, create ? 'Sign in' : 'Create an account')));
  return form;
}

async function cars() {
  const all = await api('cars');
  const error = alertLine();
  const sample = !all.some((c) => c.sample) && button('See a sample car', () => busy(sample, 'Preparing…', error, async () => {
    const c = await api('sample', { method: 'POST' });
    location.hash = `#/car/${c.id}/result`;
  }), '');
  const start = el('a', { class: 'button', href: '#/new' }, 'New inspection');
  if (!all.length) {
    return [el('h1', { class: 'head' }, 'My cars'), el('div', { class: 'panel stack' }, el('h2', {}, 'Inspect your first car'),
      el('ol', { class: 'plain' }, el('li', {}, 'Take the photos you are asked for.'), el('li', {}, `${aiOn() ? 'The AI marks damage on them. You check what it found.' : 'Look at each photo and note what is wrong.'}`),
        el('li', {}, 'Answer simple questions about the papers, the engine and the test drive.'), el('li', {}, 'Get a verdict, a score and a PDF report.')),
      el('div', { class: 'row' }, start, sample), error)];
  }
  return [el('div', { class: 'row between head' }, el('h1', {}, 'My cars'), el('div', { class: 'row' }, sample, start)), error,
    el('section', { class: 'panel' }, el('ul', { class: 'list' }, all.map((c) => el('li', {},
      c.cover ? el('img', { class: 'cover', src: `/api/cars/${c.id}/photos/${c.cover}`, alt: '', loading: 'lazy' }) : el('span', { class: 'cover' }),
      el('div', { class: 'what' }, el('a', { href: `#/car/${c.id}/${c.cover ? 'result' : 'photos'}` }, carName(c.details)),
        el('div', { class: 'small muted' }, [c.sample ? 'Sample' : c.details.purpose === 'buy' ? 'Buying' : 'Selling', c.details.plate !== 'SAMPLE' && c.details.plate, c.details.price !== null && money(c.details.price, c.details.currency)].filter(Boolean).join(' · '))),
      el('span', { class: `status ${c.result.kind}` }, c.running ? 'Inspecting…' : c.result.title),
      el('b', {}, c.result.score ?? '–', el('span', { class: 'muted small' }, ' / 100'))))))];
}

function newCar() {
  return [el('h1', { class: 'head' }, 'New inspection'), detailsForm(null, (c) => { location.hash = `#/car/${c.id}/photos`; })];
}

function settings() {
  const error = alertLine();
  const save = el('button', { class: 'main', type: 'submit' }, 'Save');
  const name = el('input', { required: true, maxlength: '120', value: state.me.name });
  const ai = el('input', { type: 'checkbox', checked: state.me.ai });
  const language = el('select', {}, state.about.languages.map((l) => el('option', { selected: l === state.me.language }, l)));
  const password = el('input', { type: 'password', required: true, autocomplete: 'current-password' });
  return [
    el('div', { class: 'row between head' }, el('h1', {}, 'Settings'), button('Sign out', async () => { await api('logout', { method: 'POST' }); state.me = null; location.hash = '#/'; show(); })),
    el('form', { class: 'panel stack', onsubmit: (ev) => { ev.preventDefault(); busy(save, null, error, async () => { state.me = await api('me', { method: 'PUT', json: { name: name.value, ai: ai.checked, language: language.value } }); toast('Saved'); }); } },
      field('Your name or business', name, 'shown on your reports'),
      state.about.ai ? el('label', { class: 'check' }, ai, 'Let AI inspect my photos') : el('p', { class: 'muted' }, 'AI is not set up on this server. You can inspect the photos yourself.'),
      state.about.ai && el('p', { class: 'small muted' }, 'When you start an AI inspection, the photos and the car details are sent to Claude, made by Anthropic. The VIN and number plate you type are left out, but they can be visible in photos.'),
      state.about.ai && field('The AI writes in', language, 'the rest of the app is in English'),
      error, el('div', {}, save)),
    el('form', { class: 'panel stack', onsubmit: (ev) => {
      ev.preventDefault();
      confirmBox('Delete your account?', 'All your cars, photos and reports are deleted. This cannot be undone.', 'Delete everything', async () => {
        await api('me/delete', { method: 'POST', json: { password: password.value } });
        state.me = null; state.about = null; location.hash = '#/'; show();
      });
    } }, el('h2', {}, 'Delete account'), field('Password', password), el('div', {}, el('button', { class: 'danger', type: 'submit' }, 'Delete account…'))),
  ];
}

window.addEventListener('hashchange', () => { show(); main.focus({ preventScroll: true }); window.scrollTo(0, 0); });
show();
