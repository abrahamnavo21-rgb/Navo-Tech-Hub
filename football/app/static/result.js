/* Results: video with player tracking, findings, passes, players, training. */
let stopWatching = () => {};

async function resultScreen(m) {
  await loadPitch();
  let R = await api(`/matches/${m.id}/result`);
  let tab = 'findings', passTeam = 'own';
  const edits = { names: { ...(m.edits?.names) }, passes: { ...(m.edits?.passes) } };

  show(app, html`
    <div class="row" style="justify-content:space-between">
      <div><h1>${m.team} v ${m.opponent}</h1><p class="muted small">${[m.title, m.match_date, `${R.minutes} minutes analysed`].filter(Boolean).join(' · ')}</p></div>
      <div class="row"><a class="btn main" href="/api/matches/${m.id}/report.pdf" download>Download PDF report</a><button id="redo">Mark again</button></div>
    </div>
    ${m.error ? html`<div class="note bad">${m.error}</div>` : ''}
    <div id="trust"></div>
    <div class="watch">
      <div>
        <div class="film"><video id="video" controls playsinline preload="metadata" src="/api/matches/${m.id}/video"></video><canvas id="boxes"></canvas></div>
        <label class="small" style="margin-top:8px;font-weight:400"><input type="checkbox" id="marks" checked style="width:auto;min-height:0;margin:0 6px 0 0">Mark tracked players on the video</label>
      </div>
      <div><div id="mini"></div><p class="small muted" style="margin-top:8px"><span class="own">●</span> ${m.team} <span class="opp">●</span> ${m.opponent} ○ ball. Seen from the camera side.</p></div>
    </div>
    <div class="tabs" role="tablist">${[['findings', 'Weaknesses and mistakes'], ['passes', 'Passes'], ['players', 'Players'], ['training', 'Training']].map(([k, t]) => html`<button role="tab" data-tab="${k}">${t}</button>`)}</div>
    <section id="panel" role="tabpanel"></section>`);

  $('#redo').onclick = () => { stopWatching(); setupScreen(m); };
  const video = $('#video');
  const seek = t => { video.currentTime = Math.max(0, t - 2); video.play().catch(() => {}); video.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  watchPositions(m, video, () => edits.names);

  function trust() {
    const q = R.quality, notes = [];
    if (q.short) notes.push('This video is under 10 minutes, so findings are early signs, not patterns.');
    if (q.pitch < .8) notes.push(`The pitch could be followed in only ${Math.round(q.pitch * 100)}% of the video. Marking another frame may help.`);
    if (q.ball < .6) notes.push(`The ball was found in ${Math.round(q.ball * 100)}% of the video, so some passes are missing.`);
    if (q.players_seen < 7) notes.push(`Only ${q.players_seen} of your players were in view on average, so team shape could rarely be judged.`);
    show($('#trust'), notes.length ? html`<div class="note warn">${notes.join(' ')}</div>` : html``);
  }

  async function save() {
    try { R = await api(`/matches/${m.id}/edits`, 'PUT', edits); m.edits = structuredClone(edits); trust(); panel(); toast('Saved. The report is updated.'); }
    catch (e) { toast(e.message); }
  }

  const times = list => list.map(q => html`<button class="time" data-seek="${q.t}">${clock(q.t)}</button>`);

  function findings() {
    const block = (group, title, none) => {
      const list = R.findings.filter(f => f.group === group);
      return html`<h2>${title}</h2>${list.length ? list.map(f => {
        const best = f.moments.reduce((a, b) => b.value > a.value ? b : a), s = best.snapshot;
        const mark = s.mark.length > 1 ? `<line x1="${s.mark[0][0]}" y1="${s.mark[0][1]}" x2="${s.mark[1][0]}" y2="${s.mark[1][1]}" stroke="#ffc857" stroke-width=".7" stroke-dasharray="2 1.4"/>`
          : s.mark.length ? `<circle cx="${s.mark[0][0]}" cy="${s.mark[0][1]}" r="4" fill="none" stroke="#ffc857" stroke-width=".7"/>` : '';
        return html`<article class="finding"><div>
          <h3>${f.title}</h3><p class="level ${f.level.split(' ')[0]}">${{ high: 'High priority', medium: 'Medium priority' }[f.level] || 'Early sign'}</p>
          <p>${f.saw} ${f.why}</p><div class="row"><span class="small muted">Watch it:</span>${times(f.moments)}</div></div>
          <div>${pitchSvg(s.opp.map(p => dot(p, 'opp')).join('') + s.own.map(p => dot(p, 'own')).join('') + (s.ball ? `<circle cx="${s.ball[0]}" cy="${s.ball[1]}" r=".9" fill="#fff"/>` : '') + mark, `Player positions at ${clock(best.t)}`)}
          <p class="small muted">${clock(best.t)}. We attack left to right.</p></div></article>`;
      }) : html`<p class="muted">${none}</p>`}`;
    };
    const none = 'Nothing repeated often enough to report.';
    return html`${numbers()}${block('defence', 'Defensive weaknesses', none)}${block('mistake', 'Tactical mistakes', none)}`;
  }

  function numbers() {
    const a = R.passing.own, b = R.passing.opp, pc = v => v === null ? '–' : v + '%';
    const rows = [['Possession', R.possession ? pc(R.possession.own) : '–', R.possession ? pc(R.possession.opp) : '–'], ['Successful passes', a.ok, b.ok], ['Unsuccessful passes', a.failed, b.failed], ['Pass success', pc(a.rate), pc(b.rate)]];
    return html`<table class="nums"><thead><tr><th></th><th class="r">${m.team}</th><th class="r">${m.opponent}</th></tr></thead><tbody>${rows.map(r => html`<tr><td>${r[0]}</td><td class="r">${r[1]}</td><td class="r">${r[2]}</td></tr>`)}</tbody></table>`;
  }

  function passes() {
    const all = R.passes.filter(p => p.team === passTeam), sure = all.filter(p => p.sure);
    const arrows = sure.map(p => `<line x1="${p.start[0]}" y1="${p.start[1]}" x2="${p.end[0]}" y2="${p.end[1]}" stroke="${p.ok ? '#22d3ee' : '#ff7b7b'}" stroke-width=".45" ${p.ok ? '' : 'stroke-dasharray="1.6 1.2"'}/>` + (p.ok ? `<circle cx="${p.end[0]}" cy="${p.end[1]}" r=".9" fill="#22d3ee"/>` : `<path d="M${p.end[0] - 1} ${p.end[1] - 1}l2 2m0-2l-2 2" stroke="#ff7b7b" stroke-width=".6"/>`)).join('');
    const row = p => html`<tr><td><button class="time" data-seek="${p.t}">${clock(p.t)}</button></td><td>${p.from_name}</td><td>${p.to_name || '–'}</td>
      <td>${p.ok ? 'Successful' : `Unsuccessful, ${p.why}`}${p.checked ? ' ✓' : ''}</td>
      <td><select data-pass="${p.key}" aria-label="Correct the pass at ${clock(p.t)}"><option value="">${p.sure ? 'Correct as shown' : 'Not checked'}</option>${[['ok', 'Successful'], ['failed', 'Unsuccessful'], ['remove', 'Not a pass']].map(([v, t]) => html`<option value="${v}" ${raw(edits.passes[p.key] === v ? 'selected' : '')}>${t}</option>`)}</select></td></tr>`;
    const tab_ = (title, note, list) => list.length ? html`<h2>${title} (${list.length})</h2><p class="small muted">${note}</p><div class="scroll"><table style="width:100%"><thead><tr><th>Time</th><th>From</th><th>To</th><th>Result</th><th>Your check</th></tr></thead><tbody>${list.map(row)}</tbody></table></div>` : '';
    const gone = Object.values(edits.passes).filter(v => v === 'remove').length;
    return html`<div class="row" style="margin:14px 0"><button data-team="own" aria-pressed="${passTeam === 'own'}"><span class="swatch" style="background:${COLOURS.own}"></span>${m.team}</button><button data-team="opp" aria-pressed="${passTeam === 'opp'}"><span class="swatch" style="background:${COLOURS.opp}"></span>${m.opponent}</button>${gone ? html`<button class="quiet" id="restore">Bring back ${gone} removed</button>` : ''}</div>
      <div style="max-width:720px">${pitchSvg(arrows, 'Pass map')}<p class="small muted" style="margin-top:6px">Solid with a dot: successful. Dashed with a cross: unsuccessful. ${m.team} attack left to right.</p></div>
      ${all.length ? '' : html`<p>No passes were found for this team.</p>`}
      ${tab_('To check', 'The video was unclear here. These are not counted until you confirm them.', all.filter(p => !p.sure))}
      ${tab_('Counted passes', 'Wrong? Correct it and every number updates.', sure)}`;
  }

  function players() {
    const row = p => html`<tr><td><img class="person" loading="lazy" alt="" src="/api/matches/${m.id}/player/${p.ids[0]}.jpg"></td>
      <td><input data-ids="${p.ids.join()}" maxlength="40" aria-label="Name for ${p.name}" placeholder="${p.name}" value="${p.named ? p.name : ''}"></td>
      <td class="${p.team}">${p.team === 'own' ? m.team : m.opponent}${p.role === 'gk' ? ' (GK)' : ''}</td><td class="r">${clock(p.seconds)}</td><td class="r">${Math.round(p.distance)}</td>
      <td class="r">${Math.round(p.distance / Math.max(p.seconds, 1) * 60)}</td><td class="r">${p.top_kmh}</td><td class="r">${p.passes_ok}/${p.passes}</td></tr>`;
    return html`<p style="margin-top:14px">When a player leaves the picture, tracking starts again under a new number. Give both rows the same name and they become one player.</p>
      <datalist id="names">${[...new Set(Object.values(edits.names))].map(n => html`<option value="${n}">`)}</datalist>
      <div class="scroll"><table style="width:100%"><thead><tr><th></th><th>Name or number</th><th>Team</th><th class="r">Tracked</th><th class="r">Metres</th><th class="r">Metres per min</th><th class="r">Top km/h</th><th class="r">Passes</th></tr></thead><tbody>${R.players.map(row)}</tbody></table></div>
      <p class="small muted" style="margin-top:8px">Metres count only the time a player was in the picture. Speeds are estimates from video.</p>`;
  }

  function training() {
    if (!R.plan.length) return html`<p style="margin-top:14px">Exercises are chosen from the weaknesses we find. None were found in this video.</p>`;
    const name = k => R.findings.find(f => f.key === k).title;
    return html`${R.plan.map(s => html`<h2>${s.title}</h2>${s.items.map(d => html`<div class="drill"><h3>${d.name}</h3>
      <p class="small muted">${d.minutes} minutes · ${d.players} · ${d.area} · For: ${name(d.finding).toLowerCase()}</p>
      <p><strong>Set up.</strong> ${d.setup}</p><p><strong>Run it.</strong> ${d.run}</p><ul>${d.points.map(p => html`<li>${p}</li>`)}</ul><p><strong>Make it harder.</strong> ${d.harder}</p></div>`)}`)}`;
  }

  function panel() {
    document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
    const el = show($('#panel'), { findings, passes, players, training }[tab]());
    el.querySelectorAll('[data-seek]').forEach(b => b.onclick = () => seek(+b.dataset.seek));
    el.querySelectorAll('[data-team]').forEach(b => b.onclick = () => { passTeam = b.dataset.team; panel(); });
    el.querySelectorAll('[data-pass]').forEach(s => s.onchange = () => { if (s.value) edits.passes[s.dataset.pass] = s.value; else delete edits.passes[s.dataset.pass]; save(); });
    el.querySelectorAll('[data-ids]').forEach(i => { i.setAttribute('list', 'names'); i.onchange = () => { for (const id of i.dataset.ids.split(',')) { if (i.value.trim()) edits.names[id] = i.value.trim(); else delete edits.names[id]; } save(); }; });
    el.querySelectorAll('.person').forEach(i => { i.onerror = () => { i.style.visibility = 'hidden'; }; });
    if ($('#restore')) $('#restore').onclick = () => { for (const k in edits.passes) if (edits.passes[k] === 'remove') delete edits.passes[k]; save(); };
  }
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; panel(); });
  trust(); panel();
}

/* Draws tracked players over the video and on the small pitch, in time with playback. */
function watchPositions(m, video, names) {
  const canvas = $('#boxes'), ctx = canvas.getContext('2d'), mini = $('#mini'), CH = 20;
  const parts = new Map();
  let alive = true, last = -1;
  canvas.width = m.info.width; canvas.height = m.info.height;
  show(mini, pitchSvg('<g id="live"></g>', 'Live player positions'));
  const live = $('#live');
  const need = n => { if (n >= 0 && !parts.has(n)) { parts.set(n, null); api(`/matches/${m.id}/positions?start=${n * CH}&end=${(n + 1) * CH}`).then(d => { parts.set(n, d); last = -1; }).catch(() => parts.delete(n)); } };
  function tick() {
    if (!alive || !canvas.isConnected) return;
    const t = video.currentTime, n = Math.floor(t / CH);
    need(n); if (t % CH > CH - 6 && t + 6 < m.info.duration) need(n + 1);
    const d = parts.get(n);
    if (d) {
      let i = d.findIndex(f => f.t > t);
      i = i < 0 ? d.length - 1 : i - 1;
      const f = d[i], g = d[i + 1], on = $('#marks').checked;
      if (f && t - f.t < 0.5) paint(f, g, g ? Math.max(0, Math.min(1, (t - f.t) / (g.t - f.t))) : 0, on);
      else { ctx.clearRect(0, 0, canvas.width, canvas.height); live.innerHTML = ''; }
    }
    requestAnimationFrame(tick);
  }
  function paint(f, g, w, on) {
    const key = f.t + w + (on ? 1000000 : 0); if (key === last) return; last = key;
    const to = new Map((g ? g.p : []).map(p => [p[0], p])), who = names(), mix = (a, b) => a + (b - a) * w;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const k = m.info.width / 960; let s = '';
    ctx.lineWidth = 2.5 * k; ctx.font = `600 ${11 * k}px system-ui`; ctx.textAlign = 'center';
    for (const p of f.p) {
      const q = to.get(p[0]) || p, c = COLOURS[p[1]];
      s += dot([mix(p[2], q[2]), mix(p[3], q[3])], p[1], 1.4);
      if (!on) continue;
      const cx = mix(p[4] + p[6] / 2, q[4] + q[6] / 2), foot = mix(p[5] + p[7], q[5] + q[7]);
      ctx.strokeStyle = c; ctx.beginPath(); ctx.ellipse(cx, foot, Math.max(9 * k, p[6] * .6), Math.max(3 * k, p[6] * .2), 0, 0, 7); ctx.stroke();
      const tag = String(who[p[0]] || p[0]);
      ctx.lineWidth = 3 * k; ctx.strokeStyle = '#0b1020'; ctx.strokeText(tag, cx, foot + 16 * k); ctx.fillStyle = '#fff'; ctx.fillText(tag, cx, foot + 16 * k); ctx.lineWidth = 2.5 * k;
    }
    if (f.ball) { const b = g && g.ball ? [mix(f.ball[0], g.ball[0]), mix(f.ball[1], g.ball[1])] : f.ball; s += `<circle cx="${b[0]}" cy="${b[1]}" r="1" fill="none" stroke="#fff" stroke-width=".6"/>`; }
    live.innerHTML = s;
  }
  stopWatching = () => { alive = false; };
  tick();
}
