/* Marking the pitch and the teams on a still from the video. */
const ROLES = [['own', 'Our players'], ['opp', 'Opponents'], ['own_gk', 'Our goalkeeper'], ['opp_gk', 'Their goalkeeper'], ['ref', 'Referee']];

async function setupScreen(m) {
  await loadPitch();
  const old = m.setup, long = m.info.duration;
  const S = {
    views: old ? structuredClone(old.views) : [{ t: 0, points: [], players: [] }],
    n: 0, step: 'pitch', key: null, role: 'own', check: null, busy: false,
    dir: old ? old.attack_right_first : true, half: old?.second_half ?? '', start: old?.start ?? 0, end: old?.end ?? '',
  };
  const view = () => S.views[S.n];
  const label = k => PITCH.points.find(p => p.key === k).label;
  const W = m.info.width, H = m.info.height;

  show(app, html`
    <h1>${m.team} v ${m.opponent}</h1>
    <p class="muted">Show us where the pitch is and which players are yours. This takes about two minutes and decides how accurate the results are.</p>
    ${m.error ? html`<div class="note bad" role="alert">${m.error}</div>` : ''}
    <div class="steps" role="group" aria-label="Steps">
      <button data-step="pitch">1. Mark the pitch</button><button data-step="teams">2. Click the players</button><button data-step="times">3. Direction and times</button>
    </div>
    <div class="marking">
      <div>
        <div class="still" id="still"><img id="img" alt="Still from the video" draggable="false"><svg id="over" viewBox="0 0 ${W} ${H}"></svg><div class="loupe" id="loupe" hidden></div></div>
        <label style="margin-top:14px">Moment in the video: <span id="at"></span>
          <input type="range" id="time" min="0" max="${Math.floor(long - 0.5)}" step="0.5"></label>
        <div class="row" id="frames"></div>
      </div>
      <div id="side"></div>
    </div>`);

  const img = $('#img'), over = $('#over'), loupe = $('#loupe'), still = $('#still');
  const src = () => `/api/matches/${m.id}/frame?t=${view().t}`;

  function loadStill() {
    img.src = src(); loupe.style.backgroundImage = `url("${src()}")`;
    $('#time').value = view().t; $('#at').textContent = clock(view().t);
  }
  img.onerror = () => toast('That moment could not be shown. Move the slider a little.');

  function draw() {
    const k = W / 960;
    let s = '';
    if (S.check) s += S.check.lines.map(l => `<polyline points="${l.map(p => p.join()).join(' ')}" fill="none" stroke="#22d3ee" stroke-width="${3 * k}"/>`).join('');
    for (const p of view().points) s += `<g stroke="${p.key === S.key ? '#ffc857' : '#22d3ee'}" stroke-width="${2.5 * k}" fill="none"><circle cx="${p.x}" cy="${p.y}" r="${9 * k}"/><path d="M${p.x - 14 * k} ${p.y}h${28 * k}M${p.x} ${p.y - 14 * k}v${28 * k}"/></g>`;
    for (const p of view().players) s += `<circle cx="${p.x}" cy="${p.y}" r="${15 * k}" fill="${COLOURS[p.role]}55" stroke="${COLOURS[p.role]}" stroke-width="${3 * k}"/>`;
    over.innerHTML = s;
  }

  function side() {
    document.querySelectorAll('[data-step]').forEach(b => b.dataset.step === S.step ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
    const el = $('#side'), v = view();
    if (S.step === 'pitch') {
      const dots = PITCH.points.map(p => {
        const c = p.key === S.key ? 'sel' : v.points.some(q => q.key === p.key) ? 'done' : '';
        return `<circle class="lm ${c}" cx="${p.x}" cy="${p.y}" r="1.7"/><circle class="hit" data-key="${p.key}" cx="${p.x}" cy="${p.y}" r="3"><title>${esc(p.label)}</title></circle>`;
      }).join('');
      show(el, html`
        <h3>Match points on the pitch</h3>
        <p class="small">Tap a dot on this pitch, then tap the same place on the picture. Mark at least 4, spread out, not all on one line. Six or more is better.</p>
        ${pitchSvg(dots, 'Pitch with points to choose')}
        <p class="small muted" style="margin-top:6px">Left and right are as you see them in the video. The top of this drawing is the far side.</p>
        <label>Point to place<select id="pick"><option value="">Choose a point</option>${PITCH.points.map(p => html`<option value="${p.key}" ${raw(p.key === S.key ? 'selected' : '')}>${p.label}${v.points.some(q => q.key === p.key) ? ' (placed)' : ''}</option>`)}</select></label>
        <div class="row">
          <button id="check" class="main" ${raw(v.points.length < 4 || S.busy ? 'disabled' : '')}>${S.busy ? 'Checking' : 'Check the fit'}</button>
          ${S.key && v.points.some(p => p.key === S.key) ? html`<button id="unplace">Remove this point</button>` : ''}
          <span class="small muted">${v.points.length} placed</span>
        </div>
        <div aria-live="polite">${S.check ? S.check.good
          ? html`<div class="note ok">Good fit. The blue lines should sit on the painted lines. If they do, go to step 2.</div>`
          : html`<div class="note warn">The fit looks weak. If the blue lines miss the painted ones, a point is probably in the wrong place or has the wrong label. Drag it, or add more points.</div>` : ''}</div>`);
      el.querySelectorAll('.hit').forEach(h => h.onclick = () => choose(h.dataset.key));
      $('#pick').onchange = e => choose(e.target.value);
      $('#check').onclick = check;
      const un = $('#unplace'); if (un) un.onclick = () => { v.points = v.points.filter(p => p.key !== S.key); S.check = null; refresh(); };
    } else if (S.step === 'teams') {
      const count = r => S.views.reduce((n, w) => n + w.players.filter(p => p.role === r).length, 0);
      show(el, html`
        <h3>Who is who</h3>
        <p class="small">Choose a group, then tap players on the picture, in the middle of the shirt. We learn the shirt colours from these. Three per team is ideal; include one in the shade if part of the pitch is dark.</p>
        <div class="roles">${ROLES.map(([r, t]) => html`<button data-role="${r}" aria-pressed="${S.role === r}"><span class="swatch" style="background:${COLOURS[r]}"></span>${t}<span style="margin-left:auto">${count(r)}</span></button>`)}</div>
        <p class="small muted">Tap a marked player again to remove the mark.</p>
        <button class="main" id="next">Next: direction and times</button>`);
      el.querySelectorAll('[data-role]').forEach(b => b.onclick = () => { S.role = b.dataset.role; refresh(); });
      $('#next').onclick = () => go('times');
    } else {
      show(el, html`
        <h3>Direction and times</h3>
        <label>At the start, ${m.team} attack<select id="dir"><option value="1" ${raw(S.dir ? 'selected' : '')}>to the right of the picture</option><option value="0" ${raw(S.dir ? '' : 'selected')}>to the left of the picture</option></select></label>
        <label>Teams change ends at (minutes:seconds)<input id="half" placeholder="Leave empty if they do not" value="${S.half === '' || S.half === null ? '' : clock(S.half)}"></label>
        <div class="two"><label>Analyse from<input id="start" value="${clock(S.start || 0)}"></label><label>to<input id="end" placeholder="${clock(long)}" value="${S.end ? clock(S.end) : ''}"></label></div>
        <p class="small muted">Leave out the warm-up and half-time to save time. On a server without a graphics card, each minute of video takes about 5 minutes to analyse.</p>
        <div id="problem" role="alert"></div>
        <button class="main" id="start-btn">Start the analysis</button>`);
      $('#dir').onchange = e => { S.dir = e.target.value === '1'; };
      for (const f of ['half', 'start', 'end']) $('#' + f).onchange = e => { S[f] = seconds(e.target.value); };
      $('#start-btn').onclick = start;
    }
    show($('#frames'), html`
      ${S.views.length > 1 ? S.views.map((w, i) => html`<button data-view="${i}" class="time" aria-pressed="${i === S.n}">${clock(w.t)}</button>`) : ''}
      <button id="more" class="quiet">Add another frame</button>
      ${S.views.length > 1 ? html`<button id="less" class="quiet danger">Remove this frame</button>` : ''}
      <span class="small muted">Add one if the camera moves to a new place, or to show more players.</span>`);
    document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { S.n = +b.dataset.view; S.check = null; loadStill(); refresh(); });
    $('#more').onclick = () => { S.views.push({ t: Math.min(long - 1, Math.floor(view().t + long / 3)), points: [], players: [] }); S.n = S.views.length - 1; S.check = null; loadStill(); refresh(); };
    if ($('#less')) $('#less').onclick = () => { S.views.splice(S.n, 1); S.n = 0; S.check = null; loadStill(); refresh(); };
  }
  const refresh = () => { side(); draw(); };
  const go = s => { S.step = s; S.key = null; refresh(); };
  const choose = k => { S.key = k || null; refresh(); if (k) toast(`Now tap on the picture: ${label(k)}`); };
  document.querySelectorAll('[data-step]').forEach(b => b.onclick = () => go(b.dataset.step));

  function seconds(txt) {
    const p = txt.trim().split(':').map(Number);
    if (!txt.trim()) return '';
    return p.some(isNaN) ? NaN : p.reduce((a, b) => a * 60 + b, 0);
  }

  $('#time').oninput = e => { $('#at').textContent = clock(+e.target.value); };
  $('#time').onchange = e => {
    const v = view();
    if ((v.points.length || v.players.length) && !confirm('Marks on this picture belong to that moment. Clear them and move?')) { e.target.value = v.t; $('#at').textContent = clock(v.t); return; }
    Object.assign(v, { t: +e.target.value, points: [], players: [] }); S.check = null; loadStill(); refresh();
  };

  /* pointer: press and drag to fine-tune with the magnifier, release to place */
  let drag = null;
  const spot = e => { const r = still.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * W, y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * H, r }; };
  const near = (list, p, d) => list.filter(q => Math.hypot(q.x - p.x, q.y - p.y) < d * W / 960).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
  function magnify(p) {
    const zoom = 3, w = p.r.width * zoom, h = p.r.height * zoom, x = p.x / W * p.r.width, y = p.y / H * p.r.height;
    loupe.hidden = false; loupe.style.backgroundSize = `${w}px ${h}px`;
    loupe.style.backgroundPosition = `${72 - x * zoom}px ${72 - y * zoom}px`;
    loupe.style.left = `${x > p.r.width / 2 ? 10 : p.r.width - 160}px`; loupe.style.top = '10px';
  }
  still.onpointerdown = e => {
    if (S.step === 'times') return;
    const p = spot(e);
    if (S.step === 'pitch') {
      const hit = near(view().points, p, 14);
      if (hit && !(S.key && S.key !== hit.key && !view().points.some(q => q.key === S.key))) S.key = hit.key;
      if (!S.key) return toast('First choose a point on the pitch drawing.');
    }
    drag = p; still.setPointerCapture(e.pointerId); magnify(p);
  };
  still.onpointermove = e => { if (drag) { drag = spot(e); magnify(drag); } };
  still.onpointercancel = () => { drag = null; loupe.hidden = true; };
  still.onpointerup = () => {
    if (!drag) return;
    const p = { x: Math.round(drag.x), y: Math.round(drag.y) }, v = view();
    drag = null; loupe.hidden = true; $('#toast').classList.remove('on');
    if (S.step === 'pitch') {
      v.points = v.points.filter(q => q.key !== S.key).concat({ key: S.key, ...p });
      S.key = null; S.check = null;
    } else {
      const hit = near(v.players, p, 18);
      v.players = hit ? v.players.filter(q => q !== hit) : v.players.concat({ role: S.role, ...p });
    }
    refresh();
  };

  async function check() {
    S.busy = true; side();
    try { S.check = await api(`/matches/${m.id}/check`, 'POST', { t: view().t, points: view().points }); }
    catch (e) { S.check = null; toast(e.message); }
    S.busy = false; refresh();
  }
  async function start() {
    const bad = msg => show($('#problem'), html`<div class="note bad">${msg}</div>`);
    if ([S.half, S.start, S.end].some(v => Number.isNaN(v))) return bad('Write times as minutes:seconds, for example 47:30.');
    $('#start-btn').disabled = true;
    try {
      await api(`/matches/${m.id}/start`, 'POST', {
        views: S.views.filter(v => v.points.length || v.players.length), attack_right_first: S.dir,
        second_half: S.half === '' ? null : S.half, start: S.start || 0, end: S.end || null,
      });
      route();
    } catch (e) { bad(e.message); $('#start-btn').disabled = false; }
  }
  loadStill(); refresh();
}
