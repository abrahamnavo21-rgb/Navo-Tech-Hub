/* Sign in, match list, upload and progress. */
let me = null, poll;
const STATUS = { uploading: 'Waiting for video', uploaded: 'Preparing video', preparing: 'Preparing video', setup: 'Ready for you to mark the pitch', queued: 'Waiting to start', processing: 'Analysing', ready: 'Report ready', failed: 'Problem with the video' };

function signIn(mode = 'login') {
  const up = mode === 'signup';
  $('#top').hidden = true;
  show(app, html`<div class="narrow"><h1>${up ? 'Create your coach account' : 'Navo Match Analysis'}</h1>
    <p class="muted">${up ? 'Your videos and reports are visible only to you.' : 'Upload a match video. Get player tracking, passes, weaknesses, training exercises and a PDF report.'}</p>
    <form id="f">${up ? html`<label>Your name<input name="name" required maxlength="80" autocomplete="name"></label>` : ''}
      <label>Email<input name="email" type="email" required autocomplete="email"></label>
      <label>Password<input name="password" type="password" required ${raw(up ? 'minlength="10" autocomplete="new-password"' : 'autocomplete="current-password"')}>${up ? html`<span class="small muted">At least 10 characters.</span>` : ''}</label>
      <div id="err" role="alert"></div>
      <div class="row"><button class="main">${up ? 'Create account' : 'Sign in'}</button><button type="button" class="quiet" id="swap">${up ? 'I have an account' : 'Create an account'}</button></div></form></div>`);
  $('#swap').onclick = () => signIn(up ? 'login' : 'signup');
  $('#f').onsubmit = async e => {
    e.preventDefault();
    try { await api('/' + mode, 'POST', Object.fromEntries(new FormData(e.target))); await begin(); }
    catch (x) { show($('#err'), html`<div class="note bad">${x.message}</div>`); }
  };
}

async function listScreen() {
  const list = await api('/matches');
  show(app, html`<div class="row" style="justify-content:space-between"><h1>Your matches</h1><a class="btn main" href="#/new">Upload a match</a></div>
    ${list.length ? html`<ul class="matches">${list.map(m => html`<li><div class="grow"><a href="#/match/${m.id}">${m.team} v ${m.opponent}</a>
      <div class="small muted">${[m.title, m.match_date].filter(Boolean).join(' · ')}</div></div>
      <span class="small">${STATUS[m.status]}${m.status === 'processing' ? ` ${Math.round(m.progress * 100)}%` : ''}</span>
      <button class="quiet danger" data-del="${m.id}" aria-label="Delete ${m.team} v ${m.opponent}">Delete</button></li>`)}</ul>`
      : html`<p style="margin-top:18px">No matches yet. For the best results, film from the halfway line, high up, from one spot, with as much of the pitch in view as you can.</p>`}`);
  app.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this match, its video and its report? This cannot be undone.')) return;
    await api('/matches/' + b.dataset.del, 'DELETE'); route();
  });
}

function newScreen(m) {
  show(app, html`<div class="form"><h1>${m ? 'Choose the video again' : 'Upload a match'}</h1>
    ${m && m.error ? html`<div class="note bad" role="alert">${m.error}</div>` : ''}
    <form id="f">${m ? '' : html`<div class="two"><label>Your team<input name="team" required maxlength="60"></label><label>Opponent<input name="opponent" required maxlength="60"></label>
      <label>Competition (optional)<input name="title" maxlength="100"></label><label>Match date (optional)<input name="match_date" type="date"></label></div>`}
      <label>Video file<input type="file" name="video" accept="video/*,.mkv,.ts,.mts,.m2ts" required></label>
      <p class="small muted">MP4, MOV, MKV, WEBM, AVI or TS. Film in landscape from one spot, ideally high on the halfway line. Make sure you have permission to film the players, especially anyone under 18.</p>
      <div id="err" role="alert"></div><div id="up" hidden><p id="uptext" aria-live="polite"></p><progress id="bar" max="1" value="0"></progress></div>
      <button class="main" id="send">Upload</button></form></div>`);
  $('#f').onsubmit = async e => {
    e.preventDefault();
    const d = new FormData(e.target), file = d.get('video'); d.delete('video');
    $('#send').disabled = true; show($('#err'), html``);
    try {
      const id = m ? m.id : (await api('/matches', 'POST', Object.fromEntries(d))).id;
      m = m || { id };
      $('#up').hidden = false;
      await new Promise((ok, no) => {
        const x = new XMLHttpRequest();
        x.open('PUT', `/api/matches/${id}/video?name=${encodeURIComponent(file.name)}`);
        x.upload.onprogress = p => { $('#bar').value = p.loaded / p.total; $('#uptext').textContent = `Uploading ${Math.round(p.loaded / p.total * 100)}%. Keep this page open.`; };
        x.onload = () => { let r = {}; try { r = JSON.parse(x.responseText); } catch { /* not JSON */ } x.status < 300 ? ok() : no(new Error(r.detail || 'The upload failed. Please try again.')); };
        x.onerror = () => no(new Error('The connection dropped. Please try again.'));
        x.send(file);
      });
      if (location.hash === '#/match/' + id) route(); else location.hash = '#/match/' + id;   // a new hash routes by itself
    } catch (x) { $('#send').disabled = false; $('#up').hidden = true; show($('#err'), html`<div class="note bad">${x.message}</div>`); }
  };
}

function waitScreen(m) {
  const busy = m.status === 'processing', began = Date.now(), p0 = m.progress;
  show(app, html`<div class="form"><h1>${m.team} v ${m.opponent}</h1><p id="msg" aria-live="polite"></p><progress id="bar" max="1"></progress>
    <p class="small muted" style="margin-top:14px">You can close this page. The work continues on the server and the match will be in your list.</p></div>`);
  const paint = s => {
    let left = '';
    const gain = s.progress - p0, mins = (Date.now() - began) / 60000;
    if (busy && gain > .02) { const n = Math.ceil(mins * (1 - s.progress) / gain); left = ` About ${n} minute${n === 1 ? '' : 's'} left.`; }
    $('#msg').textContent = `${s.message || STATUS[s.status]}${s.progress ? `, ${Math.round(s.progress * 100)}%` : ''}.${left}`;
    if (s.progress) $('#bar').value = s.progress; else $('#bar').removeAttribute('value');
  };
  paint(m);
  const mine = turn;
  poll = setInterval(async () => {
    const s = await api('/matches/' + m.id).catch(() => null);
    if (!s || mine !== turn) return;             // the coach has moved to another screen
    if (s.status !== m.status) return route();
    paint(s);
  }, 2500);
}

let turn = 0;
async function route() {
  const mine = ++turn;
  clearInterval(poll); stopWatching();
  const [, page, id] = location.hash.split('/');
  try {
    if (page === 'new') newScreen();
    else if (page === 'match') {
      const m = await api('/matches/' + encodeURIComponent(id));
      if (mine !== turn) return;
      if (m.status === 'ready') await resultScreen(m);
      else if (m.status === 'setup') await setupScreen(m);
      else if (m.status === 'uploading' || m.status === 'failed') newScreen(m);
      else waitScreen(m);
    } else await listScreen();
  } catch (e) { show(app, html`<div class="note bad" role="alert">${e.message}</div><a class="btn" href="#/">Back to your matches</a>`); }
  window.scrollTo(0, 0);
}
async function begin() {
  try { me = await api('/me'); } catch (e) { if (e.status === 401) return signIn(); return show(app, html`<div class="note bad">${e.message}</div>`); }
  $('#top').hidden = false; $('#who').textContent = me.name;
  route();
}
$('#logout').onclick = async () => { await api('/logout', 'POST'); location.hash = '#/'; signIn(); };
window.onhashchange = () => { if (me) route(); };
begin();
