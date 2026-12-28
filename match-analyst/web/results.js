// The results of one match: replay, movement, passes, defence, mistakes, training, names.
import { api, clock, el, pct, svg, toast } from './lib.js';

const OURS = 'var(--ours)', THEIRS = 'var(--theirs)';
const HEAT = ['#1c2647', '#1f4a86', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7', '#cce3fd'];
let tip;

function hover(node, text) {
  const show = (e) => {
    tip = tip || document.body.appendChild(el('div', { class: 'tip' }));
    tip.textContent = text; tip.hidden = false;
    const r = node.getBoundingClientRect();
    const x = e.clientX ?? r.left + r.width / 2, y = e.clientY ?? r.top;
    tip.style.left = Math.min(x + 14, innerWidth - tip.offsetWidth - 8) + 'px';
    tip.style.top = Math.min(y + 14, innerHeight - tip.offsetHeight - 8) + 'px';
  };
  const hide = () => { if (tip) tip.hidden = true; };
  node.addEventListener('pointermove', show); node.addEventListener('pointerleave', hide);
  node.addEventListener('focus', show); node.addEventListener('blur', hide);
  return node;
}

export async function resultsView(match, editSetup) {
  const base = `matches/${match.id}/`;
  let data = await api(base + 'result');
  const pitch = await api(`landmarks?length=${data.length}&width=${data.width}`);
  const L = data.length, W = data.width;

  function board(label, ...inside) {
    return svg('svg', { class: 'pitch', viewBox: `-3 -3 ${L + 6} ${W + 6}`, role: 'img', 'aria-label': label },
      ...pitch.lines.map((l) => svg('polyline', { points: l.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' '), fill: 'none', stroke: '#55639a', 'stroke-width': 0.35 })),
      ...inside);
  }
  const key = (...items) => el('div', { class: 'key' }, items.map(([c, t]) => el('span', { style: `--c:${c}` }, t)));
  const player = (n) => data.players.find((p) => p.index === n);
  const attack = () => el('p', { class: 'small muted' }, `${match.ours} attacks to the right.`);

  function sortable(columns, rows, first = 0) {
    let by = first, down = true;
    const body = el('tbody');
    const heads = columns.map((c, i) => el('th', { class: c.n ? 'n' : '', scope: 'col' }, el('button', { type: 'button', onclick: () => { down = by === i ? !down : Boolean(c.n); by = i; fill(); } }, c.name)));
    function fill() {
      const v = (r) => columns[by].get(r);
      const sorted = [...rows].sort((a, b) => { const x = v(a) ?? -1, y = v(b) ?? -1; return (typeof x === 'string' ? x.localeCompare(y, undefined, { numeric: true }) : x - y) * (down ? -1 : 1); });
      heads.forEach((h, i) => { if (i === by) h.setAttribute('aria-sort', down ? 'descending' : 'ascending'); else h.removeAttribute('aria-sort'); });
      body.replaceChildren(...sorted.map((r) => el('tr', {}, columns.map((c) => el('td', { class: c.n ? 'n' : '' }, String((c.show || c.get)(r) ?? '–'))))));
    }
    fill();
    return el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, heads)), body));
  }

  // ---------- replay ----------
  const replay = makeReplay();
  function makeReplay() {
    const canvas = el('canvas', { width: 1110, height: Math.round((1110 * (W + 6)) / (L + 6)), class: 'pitch', role: 'img', 'aria-label': 'Moving map of all players and the ball' });
    const c = canvas.getContext('2d');
    const hasVideo = !match.sample;
    const video = hasVideo ? el('video', { src: `/api/${base}video`, controls: true, preload: 'metadata', playsinline: true }) : null;
    const last = match.sample ? data.duration : match.seconds;
    let now = 0, playing = false, stamp = 0, chunk = null, wanted = null, shown = false;
    const slider = el('input', { type: 'range', min: '0', max: String(last), step: '0.2', value: '0', 'aria-label': 'Time' });
    const label = el('span', { class: 'small muted' });
    const play = el('button', { type: 'button', class: 'slim', onclick: () => { playing = !playing; play.textContent = playing ? 'Pause' : 'Play'; } }, 'Play');
    slider.addEventListener('input', () => { now = Number(slider.value); });
    async function load(t) {
      const from = Math.max(0, Math.floor(t / 30) * 30);
      if (wanted === from) return;
      wanted = from;
      try { const got = await api(`${base}positions?start=${from}&seconds=32`); if (wanted === from) chunk = { from, ...got }; } catch { setTimeout(() => { if (wanted === from) wanted = null; }, 3000); }
    }
    function draw() {
      const s = canvas.width / (L + 6), X = (x) => (x + 3) * s, Y = (y) => (y + 3) * s;
      c.fillStyle = '#12351f'; c.fillRect(0, 0, canvas.width, canvas.height);
      c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 2;
      for (const l of pitch.lines) { c.beginPath(); l.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)))); c.stroke(); }
      if (!chunk || !chunk.t.length) return;
      let i = chunk.t.findIndex((t) => t > now); if (i < 0) i = chunk.t.length;
      const a = Math.max(0, i - 1), b = Math.min(chunk.t.length - 1, i);
      if (Math.abs(chunk.t[a] - now) > 1.5) return;
      const f = b > a ? Math.min(1, Math.max(0, (now - chunk.t[a]) / (chunk.t[b] - chunk.t[a]))) : 0;
      const mix = (p) => { const u = p[a], v = p[b]; if (!u) return null; if (!v) return [u[0] / 10, u[1] / 10]; return [(u[0] + (v[0] - u[0]) * f) / 10, (u[1] + (v[1] - u[1]) * f) / 10]; };
      c.textAlign = 'center'; c.textBaseline = 'middle'; const big = Math.min(2, Math.max(1, 640 / (canvas.clientWidth || 640)));    // readable on a phone
      c.font = `bold ${15 * big}px system-ui, sans-serif`;
      for (const [n, path] of Object.entries(chunk.players)) {
        const at = mix(path), p = player(Number(n));
        if (!at || !p) continue;
        c.beginPath(); c.arc(X(at[0]), Y(at[1]), 13 * big, 0, 7);
        c.fillStyle = p.team === 0 ? '#257de0' : '#c9500f'; c.fill();
        c.strokeStyle = p.keeper ? '#fff' : '#12351f'; c.lineWidth = 2.5; c.stroke();
        c.fillStyle = '#fff'; if (p.number) c.fillText(p.number, X(at[0]), Y(at[1]) + 1);
      }
      const ball = mix(chunk.ball);
      if (ball) { c.beginPath(); c.arc(X(ball[0]), Y(ball[1]), 6.5 * big, 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 2; c.stroke(); }
    }
    function loop(ts) {
      if (canvas.isConnected) {
        shown = true;
        if (video) now = video.currentTime;
        else if (playing) { now += Math.min(0.25, (ts - stamp) / 1000); if (now >= last) { now = 0; } slider.value = now; }
        label.textContent = clock(now);
        load(now); draw();
      } else if (shown) return;       // the coach went to another page
      stamp = ts;
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
    const root = el('section', { class: 'panel' }, el('h2', {}, 'Match replay'),
      el('div', { class: 'replay' + (hasVideo ? ' has-video' : '') }, video,
        el('div', {}, canvas, key(['#257de0', match.ours], ['#c9500f', match.theirs], ['#fff', 'Ball']))),
      hasVideo ? null : el('div', { class: 'row', style: 'flex-wrap:nowrap' }, play, slider, label));
    return {
      root,
      seek(t) {
        t = Math.max(0, t - 4);
        if (video) { video.currentTime = t; video.play().catch(() => {}); } else { now = t; slider.value = t; playing = true; play.textContent = 'Pause'; }
        root.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      },
    };
  }

  // ---------- tabs ----------
  const tabs = {
    Overview() {
      const s = data.pass_summary.ours, q = data.quality;
      const fig = (n, v, d) => el('div', {}, el('span', { class: 'small muted' }, n), el('b', {}, v), el('span', { class: 'small muted' }, d));
      const main = [1, 0].flatMap((t) => data.players.filter((p) => p.team === t).sort((a, b) => b.minutes - a.minutes).slice(0, 11));
      return [
        el('section', { class: 'panel figures' },
          fig('Possession', data.possession === null ? '–' : data.possession + '%', 'of time with a clear owner'),
          fig('Passes completed', s.rate === null ? '–' : s.rate + '%', `${s.ok} good, ${s.failed} failed`),
          fig('Distance, whole team', (data.players.filter((p) => p.team === 0).reduce((a, p) => a + p.distance, 0) / 1000).toFixed(1) + ' km', 'while on camera'),
          fig('Footage', { good: 'Good', limited: 'Limited', poor: 'Poor' }[q.level], `ball visible ${q.ball}% of the time`)),
        q.notes.length ? el('section', { class: 'panel' }, el('h2', {}, 'Before you read the numbers'), el('ul', {}, q.notes.map((n) => el('li', {}, n)))) : null,
        el('div', { class: 'two' },
          el('section', { class: 'panel' }, el('h2', {}, 'What to work on first'), weakList(data.weaknesses.slice(0, 4))),
          el('section', { class: 'panel' }, el('h2', {}, 'Average positions'),
            board('Average positions of both teams', main.map((p) => {
              const g = hover(svg('g', { tabindex: 0 },
                svg('circle', { cx: p.x, cy: p.y, r: p.team ? 1.7 : 2.4, fill: p.team ? THEIRS : OURS, stroke: '#151d38', 'stroke-width': 0.5 }),
                p.number && !p.team ? svg('text', { x: p.x, y: p.y + 0.85, 'text-anchor': 'middle', 'font-size': 2.4, 'font-weight': 700, fill: '#fff' }, p.number) : null), `${p.label} · ${p.team ? match.theirs : match.ours}`);
              return g;
            })), key([OURS, match.ours], [THEIRS, match.theirs]), attack()))];
    },
    Movement() {
      const pick = teamPicker(render);
      const out = el('div');
      function render(team) {
        const list = data.players.filter((p) => p.team === team);
        const main = [...list].sort((a, b) => b.minutes - a.minutes).slice(0, 16).sort((a, b) => b.keeper - a.keeper || a.x - b.x);
        out.replaceChildren(
          el('p', { class: 'small muted' }, 'Totals cover only the time each player was on camera, so compare metres per minute. Speeds from video are estimates.'),
          sortable([{ name: 'Player', get: (p) => p.label }, { name: 'Minutes seen', n: 1, get: (p) => p.minutes, show: (p) => p.minutes.toFixed(1) }, { name: 'Distance (m)', n: 1, get: (p) => p.distance, show: (p) => p.distance.toLocaleString() },
            { name: 'Metres / min', n: 1, get: (p) => p.per_min }, { name: 'Fast running (m)', n: 1, get: (p) => p.fast_distance }, { name: 'Sprints', n: 1, get: (p) => p.sprints }, { name: 'Top speed (km/h)', n: 1, get: (p) => p.top_speed }], list, 1),
          el('h2', { style: 'margin-top:26px' }, 'Where each player spent their time'),
          el('div', { class: 'heats' }, main.map((p) => el('div', {}, el('h3', { class: 'small' }, p.label), heat(p)))),
          el('p', { class: 'small muted' }, `Brighter means more time there. ${match.ours} attacks to the right.`));
      }
      render(0);
      return [el('section', { class: 'panel' }, pick, out)];
    },
    Passes() {
      const pick = teamPicker(render), out = el('div');
      let who = 'all', what = 'all';
      function render(team) {
        const s = data.pass_summary[team ? 'theirs' : 'ours'];
        const passers = data.players.filter((p) => p.team === team && p.passes);
        const map = el('div'), count = el('p', { class: 'small', role: 'status' });
        const byPlayer = el('select', { onchange: () => { who = byPlayer.value; draw(); } }, el('option', { value: 'all' }, 'All players'), [...passers].sort((a, b) => b.passes - a.passes).map((p) => el('option', { value: String(p.index) }, p.label)));
        const byResult = el('select', { onchange: () => { what = byResult.value; draw(); } }, el('option', { value: 'all' }, 'All passes'), el('option', { value: 'ok' }, 'Successful'), el('option', { value: 'bad' }, 'Unsuccessful'));
        who = 'all'; byResult.value = what;
        function draw() {
          const list = data.passes.filter((p) => p.team === team && (who === 'all' || p.from === Number(who)) && (what === 'all' || p.ok === (what === 'ok')));
          const good = list.filter((p) => p.ok).length;
          count.textContent = `${good} successful, ${list.length - good} unsuccessful`;
          map.replaceChildren(board('Map of passes', list.map((p) => {
            const color = p.ok ? '#338ced' : '#eb6263';
            const g = svg('g', { tabindex: 0, role: 'button', style: 'cursor:pointer', onclick: () => replay.seek(p.t), onkeydown: (e) => { if (e.key === 'Enter') replay.seek(p.t); } },
              svg('line', { x1: p.ax0, y1: p.ay0, x2: p.ax1, y2: p.ay1, stroke: 'transparent', 'stroke-width': 2.4 }),
              svg('line', { x1: p.ax0, y1: p.ay0, x2: p.ax1, y2: p.ay1, stroke: color, 'stroke-width': 0.4, 'stroke-dasharray': p.ok ? null : '1.4 .8' }),
              svg('circle', { cx: p.ax1, cy: p.ay1, r: 0.75, fill: color }));
            const from = player(p.from), to = player(p.to);
            return hover(g, `${clock(p.t)} · ${from ? from.label : '?'} → ${p.out ? 'out of play' : to ? to.label : '?'} · ${Math.round(p.length)} m · ${p.ok ? 'successful' : 'unsuccessful'}`);
          })));
        }
        draw();
        const part = (n, k) => el('tr', {}, el('td', {}, n), el('td', { class: 'n' }, String(s[k].total)), el('td', { class: 'n' }, String(s[k].ok)), el('td', { class: 'n' }, String(s[k].total - s[k].ok)), el('td', { class: 'n' }, pct(s[k].ok, s[k].total)));
        out.replaceChildren(
          el('div', { class: 'two' },
            el('div', {}, el('div', { class: 'fields' }, el('label', {}, 'Player', byPlayer), el('label', {}, 'Result', byResult)), count, map,
              key(['#338ced', 'Successful'], ['#eb6263', 'Unsuccessful (dashed)']),
              el('p', { class: 'small muted' }, `The dot is where the pass ended. ${team ? match.theirs + ' attacks to the left' : match.ours + ' attacks to the right'}. Select a pass to watch it.`)),
            el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['Passes', 'Played', 'Good', 'Failed', 'Rate'].map((h, i) => el('th', { class: i ? 'n' : '', scope: 'col' }, h)))),
              el('tbody', {}, part('Forward', 'forward'), part('Sideways', 'sideways'), part('Backward', 'back'), part('Long (25 m or more)', 'long'), part('Short', 'short'), part('From own third', 'own_third'), part('From middle third', 'middle'), part('From final third', 'final_third'))))),
          el('h2', { style: 'margin-top:26px' }, 'By player'),
          sortable([{ name: 'Player', get: (p) => p.label }, { name: 'Played', n: 1, get: (p) => p.passes }, { name: 'Successful', n: 1, get: (p) => p.passes_ok }, { name: 'Unsuccessful', n: 1, get: (p) => p.passes - p.passes_ok },
            { name: 'Success rate', n: 1, get: (p) => p.passes_ok / p.passes, show: (p) => pct(p.passes_ok, p.passes) }, { name: 'Good forward passes', n: 1, get: (p) => p.forward }, { name: 'Received', n: 1, get: (p) => p.received }], passers, 1));
      }
      render(0);
      return [el('section', { class: 'panel' }, pick, out)];
    },
    Defence() {
      const word = { good: 'Good', watch: 'Watch', weak: 'Weakness', unknown: 'Not enough footage' };
      const n = Object.values(data.entries).reduce((a, b) => a + b, 0);
      return [
        el('div', { class: 'two' },
          el('section', { class: 'panel' }, el('h2', {}, 'Defensive weaknesses'), weakList(data.weaknesses.filter((w) => w.area === 'defence'))),
          el('section', { class: 'panel' }, el('h2', {}, 'Where opponents entered our third'),
            n ? board('Entries into our third by lane', ['left', 'centre', 'right'].map((k, i) => {
              const v = data.entries[k];
              return [svg('rect', { x: 0.3, y: (i * W) / 3 + 0.3, width: L / 3, height: W / 3 - 0.6, fill: HEAT[v ? 1 + Math.round((v / n) * 3) : 0], opacity: 0.85 }),
                svg('text', { x: L / 3 + 3, y: ((i + 0.5) * W) / 3 + 1.4, 'font-size': 4, 'font-weight': 600, fill: '#e8ecf8' }, `${{ left: 'Our left', centre: 'Centre', right: 'Our right' }[k]}: ${v} of ${n}`)];
            })) : el('p', {}, 'No entries were seen in this footage.'), attack())),
        el('section', { class: 'panel', style: 'margin-top:18px' }, el('h2', {}, 'Checks without the ball'),
          el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Check'), el('th', { class: 'n', scope: 'col' }, 'Measured'), el('th', { class: 'n', scope: 'col' }, 'Aim for under'), el('th', { scope: 'col' }, 'Result'))),
            el('tbody', {}, data.checks.map((c) => el('tr', {}, el('td', {}, c.title), el('td', { class: 'n' }, c.value === null ? '–' : `${c.value} ${c.unit}`), el('td', { class: 'n' }, `${c.limit} ${c.unit}`), el('td', {}, el('span', { class: 'state ' + c.state }, word[c.state]))))))),
          el('p', { class: 'small muted', style: 'margin-top:12px' }, 'Limits sit just beyond what professional teams showed. Youth and amateur teams will often be over them.'))];
    },
    Mistakes() {
      const more = Object.values(data.mistake_counts).reduce((a, b) => a + b, 0) - data.mistakes.length;
      return [el('section', { class: 'panel' }, el('h2', {}, 'Tactical mistakes'),
        data.mistakes.length ? el('p', { class: 'small muted' }, 'The clearest examples of each kind, in match order. The software sees positions, not intentions, so watch each one before you decide.') : el('p', {}, 'No clear tactical mistakes were found in this footage.'),
        data.mistakes.map((m) => {
          const p = m.player === null ? null : player(m.player);
          return el('div', { class: 'item' }, el('div', { class: 'row between' }, el('h3', {}, `${clock(m.t0)} · ${m.title}${p ? ` (${p.label})` : ''}`),
            el('button', { type: 'button', class: 'slim', 'aria-label': `Watch ${m.title} at ${clock(m.t0)}`, onclick: () => replay.seek(m.t0) }, 'Watch')),
          el('p', {}, m.detail), el('p', { class: 'muted' }, 'Better: ' + m.better));
        }), more > 0 ? el('p', { class: 'small muted' }, `${more} similar ${more === 1 ? 'moment is' : 'moments are'} not listed.`) : null)];
    },
    Training() {
      if (!data.training.length) return [el('section', { class: 'panel' }, el('h2', {}, 'Training plan'), el('p', {}, 'No exercises are suggested, because no weakness was clear enough to train for from this footage.'))];
      return data.training.map((s) => el('section', { class: 'panel' }, el('h2', {}, `${s.title} · ${s.minutes} minutes plus warm-up`),
        s.drills.map((d) => el('div', { class: 'item' }, el('h3', {}, d.name), el('p', { class: 'small muted' }, `${d.focus} · ${d.minutes} min · ${d.players} players · ${d.area}`),
          d.because.length ? el('p', { class: 'small' }, 'Answers: ' + d.because.join(', ').toLowerCase()) : null,
          el('p', {}, d.setup), el('ol', {}, d.steps.map((x) => el('li', {}, x))), el('p', { class: 'muted' }, 'Coach: ' + d.points.join('; ') + '.')))));
    },
    async Players() {
      const tracks = await api(base + 'tracks');
      const names = structuredClone(match.names);
      const error = el('p', { class: 'error', role: 'alert' });
      const save = el('button', { type: 'button', class: 'main', onclick: async () => {
        save.disabled = true; error.textContent = '';
        try {
          Object.assign(match, await api(base + 'names', { method: 'PUT', json: { names } }));
          data = await api(base + 'result');
          toast('Saved. All results use the new names.');
        } catch (e) { error.textContent = e.message; }
        save.disabled = false;
      } }, 'Save names');
      const set = (k, f, v) => { names[k] = { number: '', name: '', ignore: false, ...names[k], [f]: v }; };
      const card = (t) => {
        const n = names[t.key] || {};
        return el('div', { class: 'person' },
          t.face ? el('img', { src: `/api/${base}faces/${t.key}`, alt: `Picture of track ${t.key}`, loading: 'lazy' }) : el('div', { class: 'blank' }),
          el('div', {}, el('div', { class: 'small muted' }, `Track ${t.key}${t.keeper ? ' · goalkeeper' : ''} · seen ${clock(t.seconds)}, `, match.sample ? `from ${clock(t.first)}` : el('button', { type: 'button', class: 'link small', onclick: () => replay.seek(t.first + 4) }, `from ${clock(t.first)}`)),
            el('div', { class: 'pair' }, el('input', { inputmode: 'numeric', maxlength: '3', placeholder: 'No.', 'aria-label': `Shirt number, track ${t.key}`, value: n.number || '', oninput: (e) => set(t.key, 'number', e.target.value.trim()) }),
              el('input', { maxlength: '40', placeholder: 'Name', 'aria-label': `Name, track ${t.key}`, value: n.name || '', oninput: (e) => set(t.key, 'name', e.target.value) })),
            el('label', { class: 'check small' }, el('input', { type: 'checkbox', checked: Boolean(n.ignore), onchange: (e) => set(t.key, 'ignore', e.target.checked) }), 'Not a player')));
      };
      const group = (team, title) => {
        const all = tracks.filter((t) => t.team === team), box = el('div', { class: 'squad' }, all.slice(0, 24).map(card));
        const more = all.length > 24 ? el('button', { type: 'button', class: 'slim', style: 'margin-top:12px', onclick: () => { box.append(...all.slice(24).map(card)); more.remove(); } }, `Show ${all.length - 24} shorter tracks`) : null;
        return [el('h2', { style: 'margin-top:20px' }, title), box, more];
      };
      return [el('section', { class: 'panel' }, el('h2', {}, 'Name the players'),
        el('p', { class: 'muted' }, 'When a player leaves the picture and comes back, they may get a new track. Give both tracks the same shirt number and they are counted as one player.'),
        group(0, match.ours), group(1, match.theirs), el('div', { class: 'sticky' }, error, save))];
    },
  };

  function weakList(list) {
    if (!list.length) return el('p', {}, data.checks.every((c) => c.state === 'unknown') ? 'There is not enough footage of your team defending to judge this. Longer or wider video is needed.' : 'No clear weakness stood out in this footage.');
    return list.map((w) => el('div', { class: 'item' }, el('div', { class: 'row between' }, el('h3', {}, w.title), el('span', { class: 'state small ' + w.severity }, w.severity === 'high' ? 'High priority' : 'Medium priority')),
      el('p', {}, w.why), el('p', { class: 'small muted' }, w.evidence)));
  }
  function heat(p) {
    const w = L / p.heat.length, h = W / p.heat[0].length, top = Math.max(...p.heat.flat()) || 1;
    return board(`Where ${p.label} spent time`, p.heat.flatMap((col, i) => col.map((v, j) => {
      const k = Math.round((v / top) ** 0.6 * (HEAT.length - 1));
      return k ? hover(svg('rect', { x: i * w, y: j * h, width: w + 0.05, height: h + 0.05, fill: HEAT[k] }), `${(v * 100).toFixed(1)}% of the time`) : null;
    })));
  }
  function teamPicker(render) {
    const s = el('select', { 'aria-label': 'Team', style: 'width:auto;margin:0 0 14px', onchange: () => render(Number(s.value)) }, el('option', { value: '0' }, match.ours), el('option', { value: '1' }, match.theirs));
    return s;
  }

  const panel = el('div', { role: 'tabpanel', id: 'panel' });
  const buttons = Object.keys(tabs).map((name) => el('button', { type: 'button', role: 'tab', 'aria-controls': 'panel', onclick: () => open(name) }, name));
  let turn = 0;
  async function open(name) {
    const mine = ++turn;
    buttons.forEach((b) => { const on = b.textContent === name; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    try {
      const content = await tabs[name]();
      if (mine === turn) panel.replaceChildren(...content.filter(Boolean));
    } catch (e) { if (mine === turn) panel.replaceChildren(el('p', { class: 'error' }, e.message)); }
  }
  const bar = el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Results', onkeydown: (e) => {
    const i = buttons.indexOf(document.activeElement), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d && i >= 0) { const b = buttons[(i + d + buttons.length) % buttons.length]; b.focus(); b.click(); }
  } }, buttons);
  open('Overview');

  return el('div', {},
    el('div', { class: 'row between' }, el('div', {}, el('h1', {}, `${match.ours} v ${match.theirs}`), el('p', { class: 'muted' }, match.played)),
      el('div', { class: 'row' }, match.sample ? null : el('button', { type: 'button', onclick: editSetup }, 'Change setup'),
        el('a', { class: 'button main', href: `/api/${base}report.pdf`, download: true }, 'Download PDF report'))),
    match.sample ? el('p', { class: 'panel' }, 'This is a sample. The match, the players and every number are invented.') : null,
    replay.root, bar, panel);
}
