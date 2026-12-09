// Shared front-end helpers for the TSRP site.
const CFG = window.TSRP_CONFIG || {};
const API = (CFG.API || '').replace(/\/$/, '');

async function api(path, options = {}) {
  const res = await fetch(`${API}/api${path}`, options);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return res.json();
}

function ago(ms) {
  const s = Math.floor((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderNav(active) {
  const name = CFG.SERVER_NAME || 'Texas State Roleplay';
  document.querySelectorAll('[data-server-name]').forEach((el) => { el.textContent = name; });
  document.querySelectorAll('.nav-links a').forEach((a) => {
    if (a.dataset.page === active) a.classList.add('active');
  });
  document.querySelectorAll('[data-invite]').forEach((a) => { a.href = CFG.DISCORD_INVITE || '#'; });
}

function renderUpdates(target, updates, limit) {
  const box = document.querySelector(target);
  if (!box) return;
  const list = limit ? updates.slice(0, limit) : updates;
  if (!list.length) {
    box.innerHTML = '<p class="muted">No updates yet.</p>';
    return;
  }
  box.innerHTML = list.map((u) => `
    <article class="update">
      <h3>${esc(u.title)}</h3>
      <div><span class="tag">${esc(u.tag)}</span><span class="stamp">${ago(u.at)} · ${esc(u.by)}</span></div>
      <p>${esc(u.body)}</p>
    </article>`).join('');
}

async function loadStatus() {
  const pill = document.querySelector('#status-pill');
  const state = document.querySelector('#status-state');
  try {
    const s = await api('/status');
    const live = s.online && s.players > 0;
    if (state) state.textContent = s.online ? (s.session ? 'Session Live' : 'Online') : 'Offline';
    if (pill) pill.classList.toggle('online', Boolean(s.online));
    const set = (id, v, green) => {
      const el = document.querySelector(id);
      if (!el) return;
      el.textContent = v;
      el.classList.toggle('live', Boolean(green));
    };
    set('#stat-players', `${s.players}/${s.maxPlayers || 0}`, live);
    set('#stat-queue', s.queue ?? 0);
    set('#stat-staff', s.staffOnDuty ?? 0, (s.staffOnDuty ?? 0) > 0);
    const key = document.querySelector('#join-key');
    if (key && s.joinKey) key.textContent = s.joinKey;
  } catch (err) {
    if (state) state.textContent = 'Unavailable';
    console.warn('status failed:', err.message);
  }
}
