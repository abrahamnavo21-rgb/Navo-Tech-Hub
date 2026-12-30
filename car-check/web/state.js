// What every page needs: who is signed in, and a few small building blocks.
import { el } from './lib.js';

export const state = { about: null, me: null };
export const aiOn = () => state.about.ai && state.me.ai;
export const carName = (d) => [d.year, d.make, d.model].filter(Boolean).join(' ');
export const button = (text, onclick, cls = 'slim') => el('button', { type: 'button', class: cls, onclick }, text);
export const alertLine = () => el('p', { class: 'error', role: 'alert' });
export const field = (label, input, hint) => el('label', {}, label, hint && el('span', { class: 'muted' }, ` (${hint})`), input);
export const options = (all, chosen) => Object.entries(all).map(([k, v]) => el('option', { value: k, selected: k === chosen }, v));
