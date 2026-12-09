/* TSRP staff dashboard logic. Talks to the bot API on Render. */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

let TOKEN = sessionStorage.getItem('tsrp_token') || '';
let KEY = sessionStorage.getItem('tsrp_key') || '';
let ME = null;
let PLAYERS = [];

// ---------------------------------------------------------------- helpers
function headers(extra = {}) {
  return TOKEN ? { ...extra, Authorization: `Bearer ${TOKEN}` } : { ...extra, 'x-api-key': KEY };
}
const get = (path) => api(path, { headers: headers() });
const send = (path, method, body) => api(path, {
  method,
  headers: headers(body ? { 'Content-Type': 'application/json' } : {}),
  body: body ? JSON.stringify(body) : undefined,
});

function rows(target, items, render, empty) {
  const box = $(target);
  if (!box) return;
  box.innerHTML = items.length ? items.map(render).join('') : `<p class="muted">${empty}</p>`;
}

function openModal(title, html) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = html;
  $('#modal').hidden = false;
}
$('#modal-close').onclick = () => { $('#modal').hidden = true; };
$('#modal').onclick = (e) => { if (e.target.id === 'modal') $('#modal').hidden = true; };

// ---------------------------------------------------------------- sign in
(function readHash() {
  if (!location.hash) return;
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.get('token')) { TOKEN = p.get('token'); sessionStorage.setItem('tsrp_token', TOKEN); }
  if (p.get('error')) $('#gate-msg').textContent = p.get('error');
  history.replaceState(null, '', location.pathname);
})();

$('#login').onclick = () => {
  const back = location.origin + location.pathname;
  location.href = `${window.TSRP_CONFIG.API.replace(/\/$/, '')}/api/auth/login?return=${encodeURIComponent(back)}`;
};

$('#unlock').onclick = async () => {
  const key = $('#key').value.trim();
  if (!key) return;
  try {
    await api('/verify', { method: 'POST', headers: { 'x-api-key': key, 'Content-Type': 'application/json' }, body: '{}' });
    KEY = key; TOKEN = '';
    sessionStorage.setItem('tsrp_key', key);
    sessionStorage.removeItem('tsrp_token');
    start({ name: 'Staff key', tier: 'management' });
  } catch {
    $('#gate-msg').textContent = 'That key was rejected.';
  }
};

$('#logout').onclick = () => {
  sessionStorage.removeItem('tsrp_token');
  sessionStorage.removeItem('tsrp_key');
  location.reload();
};

// ---------------------------------------------------------------- nav
$$('.nav-item[data-view]').forEach((b) => {
  b.onclick = () => {
    $$('.nav-item[data-view]').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    const view = b.dataset.view;
    $$('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== view; });
    if (view === 'tickets') loadTickets();
    if (view === 'supervisory') loadSupervisory();
    if (view === 'management') loadManagement();
  };
});

// ---------------------------------------------------------------- loaders
async function loadStatus() {
  try {
    const s = await api('/status');
    const chip = $('#server-chip');
    const live = s.online && s.players > 0;
    chip.textContent = s.online ? (s.session ? `Session Live · ${s.players}/${s.maxPlayers}` : `Online · ${s.players}/${s.maxPlayers}`) : 'Server Offline';
    chip.classList.toggle('online', Boolean(live));
  } catch { /* leave as is */ }
}

async function loadPlayers() {
  try {
    const d = await get('/players');
    PLAYERS = d.players || [];
    $('#players-title').textContent = `${PLAYERS.length} Players In-Game`;
    const teams = Object.entries(d.teams || {});
    $('#team-filter').innerHTML = `<option value="">All Teams (${PLAYERS.length})</option>`
      + teams.map(([t, n]) => `<option value="${esc(t)}">${esc(t)} (${n})</option>`).join('');
    if (!d.available) {
      rows('#players-list', [], null, 'No ERLC API key set on the bot, so live players are unavailable.');
      return;
    }
    renderPlayers();
  } catch (err) {
    rows('#players-list', [], null, esc(err.message));
  }
}

function renderPlayers() {
  const team = $('#team-filter').value;
  const q = $('#player-search').value.toLowerCase();
  const list = PLAYERS.filter((p) => (!team || p.team === team) && (!q || p.name.toLowerCase().includes(q)));
  rows('#players-list', list, (p) => `
    <div class="row">
      <div class="top"><strong>${esc(p.name)}</strong>
        <span class="kind ${p.permission === 'Normal' ? 'soft' : ''}">${esc(p.permission)}</span></div>
      <div class="meta">${esc(p.team)}${p.callsign ? ` · ${esc(p.callsign)}` : ''}</div>
    </div>`, 'No players match.');
}
$('#team-filter').onchange = renderPlayers;
$('#player-search').oninput = renderPlayers;

async function loadLogs() {
  try {
    const q = $('#log-search').value.trim();
    const d = await get(`/logs?limit=60${q ? `&q=${encodeURIComponent(q)}` : ''}`);
    rows('#logs-list', d.logs, (l) => `
      <div class="row">
        <div class="top"><strong>${esc(l.user)}</strong><span class="kind">${esc(l.type)}</span></div>
        <div class="meta">${esc(l.reason)}<br>by ${esc(l.by)} · ${ago(l.at)}</div>
      </div>`, 'No punishment logs yet.');
  } catch (err) {
    rows('#logs-list', [], null, esc(err.message));
  }
}
$('#log-search').oninput = () => { clearTimeout(window.__t); window.__t = setTimeout(loadLogs, 350); };

$('#log-create').onclick = async () => {
  const msg = $('#log-msg');
  msg.className = 'msg';
  const body = { user: $('#log-user').value.trim(), type: $('#log-type').value, reason: $('#log-reason').value.trim() };
  if (!body.user || !body.reason) { msg.className = 'msg err'; msg.textContent = 'Username and reason are required.'; return; }
  try {
    const r = await send('/logs', 'POST', body);
    msg.className = 'msg ok';
    msg.textContent = `Logged. ${r.previous} previous punishment(s) for ${r.user}.`;
    $('#log-user').value = ''; $('#log-reason').value = '';
    loadLogs();
  } catch (err) { msg.className = 'msg err'; msg.textContent = err.message; }
};

async function loadActivity() {
  try {
    const d = await get('/activity');
    if (!d.available) { rows('#activity-list', [], null, 'No ERLC API key set, so in-game activity is unavailable.'); return; }
    rows('#activity-list', d.events, (e) => `
      <div class="row"><div class="meta"><strong>${esc(e.text)}</strong><br>${ago(e.at)}</div></div>`,
    'No recent activity.');
  } catch (err) { rows('#activity-list', [], null, esc(err.message)); }
}
$('#activity-refresh').onclick = loadActivity;

async function loadTickets() {
  try {
    const d = await get('/tickets');
    rows('#tickets-list', d.tickets, (t) => `
      <div class="row">
        <div class="top"><strong>Ticket #${t.number}</strong><span class="kind soft">${esc(t.type)}</span></div>
        <div class="meta">Opened by &lt;@${t.userId}&gt; · closed by ${esc(t.closedByName || 'staff')} · ${ago(t.at)}</div>
      </div>`, 'No tickets have been closed yet.');
  } catch (err) { rows('#tickets-list', [], null, esc(err.message)); }
}

async function loadSupervisory() {
  try {
    const d = await get('/shifts');
    rows('#duty-list', d.active, (s) => `
      <div class="row"><div class="top"><strong>${esc(s.name)}</strong><span class="kind">${s.minutes}m</span></div>
      <div class="meta">Clocked in ${ago(s.since)}</div></div>`, 'Nobody is on shift.');
    rows('#shift-list', d.leaderboard, (s, i) => `
      <div class="row"><div class="top"><strong>${i + 1}. ${esc(s.name)}</strong><span class="kind soft">${esc(s.pretty)}</span></div>
      ${s.exempt ? '<div class="meta">Quota exempt</div>' : ''}</div>`, 'No shift time logged.');
  } catch (err) { rows('#duty-list', [], null, esc(err.message)); }

  try {
    const d = await get('/loa');
    rows('#loa-list', d.loa, (l) => `
      <div class="row"><div class="top"><strong>${esc(l.name)}</strong>
      <button class="mini" onclick="endLoa('${l.id}')">End</button></div>
      <div class="meta">${esc(l.reason)}<br>until ${new Date(l.until).toLocaleDateString()}</div></div>`,
    'Nobody is on LOA.');
  } catch (err) { rows('#loa-list', [], null, esc(err.message)); }
}

window.endLoa = async (id) => {
  if (!confirm('End this LOA?')) return;
  try { await send(`/loa/${id}`, 'DELETE'); loadSupervisory(); } catch (err) { alert(err.message); }
};

async function loadManagement() {
  try {
    const d = await get('/management');
    $('#mgmt-gate').style.display = 'none';
    $('#mgmt').style.display = 'block';
    rows('#apps-list', d.applications, (a) => `
      <div class="row"><div class="top"><strong>#${a.id} · ${esc(a.position)}</strong>
      <span class="kind ${a.status === 'pending' ? '' : 'soft'}">${esc(a.status)}</span></div>
      <div class="meta">&lt;@${a.userId}&gt; · ${ago(a.at)}</div></div>`, 'No applications yet.');
    rows('#roster-list', d.roster, (r) => `
      <div class="row"><div class="top"><strong>${esc(r.callsign || '—')}</strong>
      <span class="kind soft">${esc(r.department || 'Unassigned')}</span></div>
      <div class="meta">${esc(r.rank || '')} · &lt;@${r.id}&gt;</div></div>`, 'Roster is empty.');
  } catch (err) {
    $('#mgmt-gate').style.display = 'block';
    $('#mgmt-gate').innerHTML = `<p class="muted">${esc(err.message)}</p>`;
    $('#mgmt').style.display = 'none';
  }
}

$('#up-post').onclick = async () => {
  const msg = $('#up-msg');
  msg.className = 'msg';
  const body = { title: $('#up-title').value.trim(), body: $('#up-body').value.trim(), tag: $('#up-tag').value };
  if (!body.title || !body.body) { msg.className = 'msg err'; msg.textContent = 'Title and details are required.'; return; }
  try {
    await send('/changelog', 'POST', body);
    msg.className = 'msg ok'; msg.textContent = 'Published to the website.';
    $('#up-title').value = ''; $('#up-body').value = '';
  } catch (err) { msg.className = 'msg err'; msg.textContent = err.message; }
};

// ---------------------------------------------------------------- actions
const ACTIONS = {
  lookup() {
    openModal('Player Lookup', `
      <input id="lk-name" placeholder="Roblox username" />
      <button class="btn btn-primary" id="lk-go">Look up</button>
      <div id="lk-out" class="list"></div>`);
    $('#lk-go').onclick = async () => {
      const name = $('#lk-name').value.trim();
      if (!name) return;
      try {
        const d = await get(`/lookup/${encodeURIComponent(name)}`);
        $('#lk-out').innerHTML = `
          <div class="row"><div class="meta">
            <strong>${esc(d.user)}</strong><br>
            ${d.inGame ? `In game · ${esc(d.inGame.team)}${d.inGame.callsign ? ` · ${esc(d.inGame.callsign)}` : ''}` : 'Not in game right now'}<br>
            Punishments on record: ${d.total}
          </div></div>` + d.punishments.map((p) => `
          <div class="row"><div class="top"><strong>${esc(p.type)}</strong><span class="kind soft">${ago(p.at)}</span></div>
          <div class="meta">${esc(p.reason)} · by ${esc(p.by)}</div></div>`).join('');
      } catch (err) { $('#lk-out').innerHTML = `<p class="msg err">${esc(err.message)}</p>`; }
    };
  },
  command() {
    openModal('Run In-Game Command', `
      <p class="muted">Sent straight to the ERLC server and logged in mod-logs. Start with a colon, e.g. <code>:h Welcome to TSRP</code></p>
      <input id="cmd" placeholder=":pm Username hello" />
      <button class="btn btn-primary" id="cmd-go">Run</button>
      <div class="msg" id="cmd-msg"></div>`);
    $('#cmd-go').onclick = async () => {
      const m = $('#cmd-msg'); m.className = 'msg';
      try {
        await send('/command', 'POST', { command: $('#cmd').value.trim() });
        m.className = 'msg ok'; m.textContent = 'Command sent.';
      } catch (err) { m.className = 'msg err'; m.textContent = err.message; }
    };
  },
  request() {
    openModal('Request Staff', `
      <p class="muted">Pings the staff channel in Discord.</p>
      <input id="rq" placeholder="What do you need help with?" />
      <button class="btn btn-primary" id="rq-go">Send request</button>
      <div class="msg" id="rq-msg"></div>`);
    $('#rq-go').onclick = async () => {
      const m = $('#rq-msg'); m.className = 'msg';
      try { await send('/request-staff', 'POST', { note: $('#rq').value.trim() }); m.className = 'msg ok'; m.textContent = 'Staff have been notified.'; }
      catch (err) { m.className = 'msg err'; m.textContent = err.message; }
    };
  },
  resign() {
    openModal('Resign from Staff', `
      <p class="muted">Posts a resignation notice in the staff log. High command handles the roles.</p>
      <textarea id="rs" placeholder="Reason (optional)"></textarea>
      <button class="btn" id="rs-go">Submit resignation</button>
      <div class="msg" id="rs-msg"></div>`);
    $('#rs-go').onclick = async () => {
      if (!confirm('Submit your resignation to high command?')) return;
      const m = $('#rs-msg'); m.className = 'msg';
      try { await send('/resign', 'POST', { reason: $('#rs').value.trim() }); m.className = 'msg ok'; m.textContent = 'Resignation submitted.'; }
      catch (err) { m.className = 'msg err'; m.textContent = err.message; }
    };
  },
  async loa() {
    openModal('Manage LOA', '<div id="m-loa" class="list"><p class="muted">Loading…</p></div>');
    try {
      const d = await get('/loa');
      rows('#m-loa', d.loa, (l) => `
        <div class="row"><div class="top"><strong>${esc(l.name)}</strong>
        <button class="mini" onclick="endLoa('${l.id}')">End</button></div>
        <div class="meta">${esc(l.reason)} · until ${new Date(l.until).toLocaleDateString()}</div></div>`,
      'Nobody is on LOA.');
    } catch (err) { $('#m-loa').innerHTML = `<p class="msg err">${esc(err.message)}</p>`; }
  },
  async leaderboard() {
    openModal('Shift Leaderboard', '<div id="m-lb" class="list"><p class="muted">Loading…</p></div>');
    const d = await get('/shifts');
    rows('#m-lb', d.leaderboard, (s, i) => `
      <div class="row"><div class="top"><strong>${i + 1}. ${esc(s.name)}</strong>
      <span class="kind soft">${esc(s.pretty)}</span></div></div>`, 'No shift time logged.');
  },
  async shifts() {
    openModal('Shift History', '<div id="m-sh" class="list"><p class="muted">Loading…</p></div>');
    const d = await get('/shifts');
    rows('#m-sh', d.active, (s) => `
      <div class="row"><div class="top"><strong>${esc(s.name)}</strong><span class="kind">${s.minutes}m</span></div>
      <div class="meta">On duty since ${new Date(s.since).toLocaleTimeString()}</div></div>`, 'Nobody is on shift right now.');
  },
  async quota() {
    openModal('Quota Exemption', '<p class="muted">Toggle a staff member\'s exemption from shift quota.</p><div id="m-q" class="list"><p class="muted">Loading…</p></div>');
    const d = await get('/shifts');
    rows('#m-q', d.leaderboard, (s) => `
      <div class="row"><div class="top"><strong>${esc(s.name)}</strong>
      <button class="mini" onclick="toggleQuota('${s.id}')">${s.exempt ? 'Remove exemption' : 'Exempt'}</button></div>
      <div class="meta">${esc(s.pretty)} logged${s.exempt ? ' · currently exempt' : ''}</div></div>`, 'No staff found.');
  },
};

window.toggleQuota = async (id) => {
  try { await send(`/quota-exempt/${id}`, 'POST', { reason: 'Set from dashboard' }); ACTIONS.quota(); }
  catch (err) { alert(err.message); }
};

$$('.action').forEach((b) => { b.onclick = () => ACTIONS[b.dataset.action]?.(); });

// ---------------------------------------------------------------- boot
function start(me) {
  ME = me;
  $('#gate').style.display = 'none';
  $('#app').style.display = 'grid';
  $('#me-name').textContent = me.name;
  $('#me-tier').textContent = me.tier;
  $('#hero-name').textContent = me.name;
  if (me.avatar) {
    $('#me-avatar').innerHTML = `<img src="${me.avatar}" alt="">`;
    $('#hero-avatar').innerHTML = `<img src="${me.avatar}" alt="">`;
  }
  loadStatus(); loadPlayers(); loadLogs(); loadActivity();
  setInterval(loadStatus, 30000);
  setInterval(loadPlayers, 45000);
}

(async function boot() {
  if (TOKEN) {
    try { start(await api('/auth/me', { headers: { Authorization: `Bearer ${TOKEN}` } })); return; }
    catch { sessionStorage.removeItem('tsrp_token'); TOKEN = ''; }
  }
  if (KEY) { start({ name: 'Staff key', tier: 'management' }); return; }

  try {
    const cfg = await api('/auth/config');
    if (!cfg.enabled) {
      $('#login').disabled = true;
      $('#gate-msg').textContent = `Discord sign-in is not configured yet (missing ${cfg.missing.join(', ')}).`;
    }
  } catch { /* ignore */ }
})();
