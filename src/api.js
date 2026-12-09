// Public JSON API the TSRP website reads.
// Mounted by index.js on the same Render web service the bot runs in.
//
//   GET  /api/status     live ERLC status + session + staff on duty
//   GET  /api/staff      who is on shift right now
//   GET  /api/roster     callsign roster
//   GET  /api/changelog  server updates
//   POST /api/changelog  add an update  (header: x-api-key: SITE_API_KEY)
//   DELETE /api/changelog/:id           (header: x-api-key: SITE_API_KEY)

const express = require('express');
const config = require('./config');
const store = require('./store');
const { erlc } = require('./lib');

module.exports = function api(client) {
  const router = express.Router();

  // --- CORS: GitHub Pages lives on another origin, so the browser needs this.
  const allowed = (process.env.SITE_ORIGIN || '*').split(',').map((s) => s.trim());
  router.use((req, res, next) => {
    const origin = req.headers.origin;
    if (allowed.includes('*')) res.set('Access-Control-Allow-Origin', '*');
    else if (origin && allowed.includes(origin)) res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Headers', 'Content-Type, x-api-key, Authorization');
    res.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    return next();
  });
  router.use(express.json({ limit: '64kb' }));

  // Discord sign-in routes live in auth.js
  require('./auth')(router, client);
  const { verify } = require('./auth');

  /** Accept either a signed-in staff session (Bearer) or the raw staff key. */
  const requireKey = (req, res, next) => {
    const bearer = (req.headers.authorization || '').replace(/^Bearer /, '');
    const session = verify(bearer);
    if (session && session.k === 'session') {
      req.staff = session;
      return next();
    }
    const key = process.env.SITE_API_KEY;
    if (!key) return res.status(503).json({ error: 'SITE_API_KEY is not set on the bot.' });
    if (req.headers['x-api-key'] !== key) return res.status(401).json({ error: 'Sign in with Discord first.' });
    return next();
  };

  // --- cache ERLC calls so the site cannot rate-limit the PRC API
  let cache = { at: 0, data: null };
  async function liveStatus() {
    if (Date.now() - cache.at < 20_000 && cache.data) return cache.data;
    const [server, players, queue] = await Promise.all([
      erlc('/server'), erlc('/server/players'), erlc('/server/queue'),
    ]);
    const list = players.ok ? (players.data || []) : [];
    cache = {
      at: Date.now(),
      data: {
        online: server.ok,
        name: server.ok ? server.data.Name : null,
        players: server.ok ? server.data.CurrentPlayers : 0,
        maxPlayers: server.ok ? server.data.MaxPlayers : 0,
        joinKey: server.ok ? server.data.JoinKey : null,
        queue: queue.ok ? (queue.data || []).length : 0,
        inGameStaff: list.filter((p) => p.Permission && p.Permission !== 'Normal').length,
        teams: list.reduce((acc, p) => {
          const t = p.Team || 'Unknown';
          acc[t] = (acc[t] || 0) + 1;
          return acc;
        }, {}),
        error: server.ok ? null : server.error,
      },
    };
    return cache.data;
  }

  const displayName = async (id) => {
    try {
      const guild = config.ids.guild ? await client.guilds.fetch(config.ids.guild) : client.guilds.cache.first();
      const m = await guild.members.fetch(id);
      return { name: m.displayName, avatar: m.user.displayAvatarURL({ size: 64, extension: 'png' }) };
    } catch {
      return { name: 'Unknown member', avatar: null };
    }
  };

  require('./dashboard-api')(router, client, requireKey);

  router.get('/status', async (_req, res) => {
    const db = store.db;
    const live = await liveStatus();
    res.json({
      server: config.brand.name,
      invite: config.brand.invite,
      session: db.session.active,
      sessionStartedAt: db.session.startedAt,
      staffOnDuty: Object.keys(db.shifts).length,
      ...live,
      updatedAt: Date.now(),
    });
  });

  router.get('/staff', async (_req, res) => {
    const db = store.db;
    const out = [];
    for (const [id, s] of Object.entries(db.shifts)) {
      const info = await displayName(id);
      out.push({
        id, ...info, since: s.start, minutes: Math.floor((Date.now() - s.start) / 60000),
        callsign: db.roster[id]?.callsign || null,
        rank: db.roster[id]?.rank || null,
      });
    }
    out.sort((a, b) => a.since - b.since);
    res.json({ count: out.length, staff: out });
  });

  router.get('/roster', async (_req, res) => {
    const db = store.db;
    const out = [];
    for (const [id, r] of Object.entries(db.roster)) {
      const info = await displayName(id);
      out.push({ id, ...info, ...r, onDuty: Boolean(db.shifts[id]) });
    }
    out.sort((a, b) => (a.callsign || '').localeCompare(b.callsign || ''));
    res.json({ count: out.length, roster: out });
  });

  router.get('/changelog', (_req, res) => {
    res.json({ updates: [...store.db.changelog].sort((a, b) => b.at - a.at).slice(0, 50) });
  });

  router.post('/changelog', requireKey, async (req, res) => {
    const { title, body, tag, author } = req.body || {};
    if (!title || !body) return res.status(400).json({ error: 'title and body are required.' });
    const entry = {
      id: Date.now().toString(36),
      title: String(title).slice(0, 120),
      body: String(body).slice(0, 4000),
      tag: (tag || 'Update').slice(0, 24),
      by: (req.staff?.name || author || 'TSRP Staff').slice(0, 60),
      at: Date.now(),
    };
    store.db.changelog.unshift(entry);
    store.db.changelog = store.db.changelog.slice(0, 100);
    store.save();

    // Mirror it into Discord if an announcements channel is configured.
    const chId = require('./lib').channelId('changelogChannel');
    if (chId) {
      const ch = await client.channels.fetch(chId).catch(() => null);
      if (ch?.isTextBased()) {
        const { baseEmbed } = require('./lib');
        await ch.send({
          embeds: [baseEmbed({ title: `📰 ${entry.title}`, description: `${entry.body}\n\n*${entry.tag} • posted by ${entry.by}*` })],
        }).catch(() => null);
      }
    }
    return res.status(201).json(entry);
  });

  router.delete('/changelog/:id', requireKey, (req, res) => {
    const before = store.db.changelog.length;
    store.db.changelog = store.db.changelog.filter((c) => c.id !== req.params.id);
    store.save();
    res.json({ deleted: before !== store.db.changelog.length });
  });

  // Lets the staff panel check a key before showing the form.
  router.post('/verify', requireKey, (_req, res) => res.json({ ok: true }));

  return router;
};
