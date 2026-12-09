// Endpoints behind the staff dashboard. Mounted by api.js under /api.
// Every route here needs a signed-in staff session (or the staff key).

const config = require('./config');
const store = require('./store');
const { baseEmbed, erlc, erlcCommand, channelId, dur } = require('./lib');

const TIER_RANK = { staff: 1, moderator: 2, admin: 3, management: 4 };

module.exports = function dashboard(router, client, requireKey) {
  /** Require a minimum tier. A raw staff key counts as management. */
  const atLeast = (tier) => (req, res, next) => {
    const have = req.staff ? (TIER_RANK[req.staff.tier] || 1) : TIER_RANK.management;
    if (have < TIER_RANK[tier]) return res.status(403).json({ error: `This needs ${tier} rank or above.` });
    return next();
  };

  const post = async (key, embed) => {
    const id = channelId(key);
    if (!id) return;
    const ch = await client.channels.fetch(id).catch(() => null);
    if (ch?.isTextBased()) await ch.send({ embeds: [embed] }).catch(() => null);
  };

  // ------------------------------------------------------------- punishments
  router.get('/logs', requireKey, (req, res) => {
    const limit = Math.min(parseInt(req.query.limit, 10) || 40, 200);
    const q = (req.query.q || '').toLowerCase();
    let list = [...store.db.punishments].sort((a, b) => b.at - a.at);
    if (q) list = list.filter((p) => p.user.toLowerCase().includes(q));
    res.json({ count: list.length, logs: list.slice(0, limit) });
  });

  router.post('/logs', requireKey, async (req, res) => {
    const { user, type, reason } = req.body || {};
    if (!user || !reason) return res.status(400).json({ error: 'Roblox username and reason are both required.' });
    const allowed = ['Note', 'Warning', 'Kick', 'Ban', 'Server Ban', 'Blacklist'];
    const kind = allowed.includes(type) ? type : 'Note';

    const entry = {
      id: Date.now().toString(36),
      user: String(user).slice(0, 40),
      type: kind,
      reason: String(reason).slice(0, 500),
      by: req.staff?.name || 'Staff key',
      byId: req.staff?.id || null,
      at: Date.now(),
    };
    const previous = store.db.punishments.filter((p) => p.user.toLowerCase() === entry.user.toLowerCase()).length;
    store.db.punishments.unshift(entry);
    store.db.punishments = store.db.punishments.slice(0, 1000);
    store.save();

    await post('modLogChannel', baseEmbed({
      title: `📋 ${kind} — ${entry.user}`,
      color: config.brand.danger,
      description: [
        `**User:** ${entry.user}`,
        `**Reason:** ${entry.reason}`,
        `**Previous punishments:** ${previous}`,
        `**Logged by:** ${entry.by}`,
        '',
        '*Created from the staff dashboard.*',
      ].join('\n'),
    }));

    res.status(201).json({ ...entry, previous });
  });

  router.delete('/logs/:id', requireKey, atLeast('admin'), (req, res) => {
    const before = store.db.punishments.length;
    store.db.punishments = store.db.punishments.filter((p) => p.id !== req.params.id);
    store.save();
    res.json({ deleted: before !== store.db.punishments.length });
  });

  // -------------------------------------------------------------- player info
  router.get('/players', requireKey, async (_req, res) => {
    const { ok, data, error } = await erlc('/server/players');
    if (!ok) return res.json({ available: false, error, players: [], teams: {} });
    const players = (data || []).map((p) => ({
      name: (p.Player || '').split(':')[0],
      id: (p.Player || '').split(':')[1] || null,
      team: p.Team || 'Unknown',
      callsign: p.Callsign || null,
      permission: p.Permission || 'Normal',
    }));
    const teams = players.reduce((acc, p) => { acc[p.team] = (acc[p.team] || 0) + 1; return acc; }, {});
    return res.json({ available: true, players, teams });
  });

  router.get('/lookup/:name', requireKey, async (req, res) => {
    const name = req.params.name.toLowerCase();
    const logs = store.db.punishments.filter((p) => p.user.toLowerCase() === name);
    const { ok, data } = await erlc('/server/players');
    const inGame = ok ? (data || []).find((p) => (p.Player || '').split(':')[0].toLowerCase() === name) : null;
    res.json({
      user: req.params.name,
      inGame: inGame ? { team: inGame.Team, callsign: inGame.Callsign, permission: inGame.Permission } : null,
      punishments: logs.sort((a, b) => b.at - a.at),
      total: logs.length,
    });
  });

  router.get('/activity', requireKey, async (_req, res) => {
    const [kills, cmds] = await Promise.all([erlc('/server/killlogs'), erlc('/server/commandlogs')]);
    if (!kills.ok && !cmds.ok) return res.json({ available: false, error: kills.error || cmds.error, events: [] });
    const events = [
      ...(kills.ok ? (kills.data || []).map((k) => ({
        kind: 'kill',
        text: `${(k.Killer || '').split(':')[0]} killed ${(k.Killed || '').split(':')[0]}`,
        at: (k.Timestamp || 0) * 1000,
      })) : []),
      ...(cmds.ok ? (cmds.data || []).map((c) => ({
        kind: 'command',
        text: `${(c.Player || '').split(':')[0]} ran ${c.Command}`,
        at: (c.Timestamp || 0) * 1000,
      })) : []),
    ].sort((a, b) => b.at - a.at).slice(0, 40);
    res.json({ available: true, events });
  });

  // --------------------------------------------------------------- in-game cmd
  router.post('/command', requireKey, atLeast('moderator'), async (req, res) => {
    const command = String((req.body || {}).command || '').trim();
    if (!command.startsWith(':')) return res.status(400).json({ error: 'ERLC commands start with ":" — e.g. :h hello' });
    if ([':shutdown', ':startup', ':unlock'].some((b) => command.toLowerCase().startsWith(b))) {
      return res.status(403).json({ error: 'That command is blocked from the dashboard — run it in game.' });
    }
    const { ok, error } = await erlcCommand(command);
    if (!ok) return res.status(502).json({ error });

    await post('modLogChannel', baseEmbed({
      title: '🎮 In-Game Command (dashboard)',
      color: config.brand.success,
      description: `**Command:** \`${command}\`\n**By:** ${req.staff?.name || 'Staff key'}`,
    }));
    return res.json({ ok: true });
  });

  // ------------------------------------------------------------- shifts / LOA
  router.get('/shifts', requireKey, async (_req, res) => {
    const db = store.db;
    const names = async (id) => {
      try {
        const guild = await client.guilds.fetch(config.ids.guild);
        const m = await guild.members.fetch(id);
        return m.displayName;
      } catch { return 'Unknown'; }
    };
    const active = [];
    for (const [id, s] of Object.entries(db.shifts)) {
      active.push({ id, name: await names(id), minutes: Math.floor((Date.now() - s.start) / 60000), since: s.start });
    }
    const leaderboard = [];
    for (const [id, ms] of Object.entries(db.shiftTotals).sort((a, b) => b[1] - a[1]).slice(0, 20)) {
      leaderboard.push({ id, name: await names(id), total: ms, pretty: dur(ms), exempt: Boolean(db.quotaExempt[id]) });
    }
    res.json({ active, leaderboard });
  });

  router.get('/loa', requireKey, async (_req, res) => {
    const out = [];
    for (const [id, l] of Object.entries(store.db.loa)) {
      let name = 'Unknown';
      try {
        const guild = await client.guilds.fetch(config.ids.guild);
        name = (await guild.members.fetch(id)).displayName;
      } catch { /* left the server */ }
      out.push({ id, name, ...l });
    }
    res.json({ loa: out.sort((a, b) => a.until - b.until) });
  });

  router.delete('/loa/:id', requireKey, atLeast('admin'), async (req, res) => {
    if (!store.db.loa[req.params.id]) return res.status(404).json({ error: 'Not on LOA.' });
    delete store.db.loa[req.params.id];
    store.save();
    res.json({ ok: true });
  });

  router.post('/quota-exempt/:id', requireKey, atLeast('admin'), (req, res) => {
    const { reason } = req.body || {};
    if (store.db.quotaExempt[req.params.id]) {
      delete store.db.quotaExempt[req.params.id];
      store.save();
      return res.json({ exempt: false });
    }
    store.db.quotaExempt[req.params.id] = { reason: String(reason || 'No reason given').slice(0, 200), by: req.staff?.name || 'Staff key', at: Date.now() };
    store.save();
    return res.json({ exempt: true });
  });

  // ---------------------------------------------------------------- tickets
  router.get('/tickets', requireKey, (_req, res) => {
    res.json({ tickets: [...store.db.ticketLog].sort((a, b) => b.at - a.at).slice(0, 60) });
  });

  // ------------------------------------------------------------ staff actions
  router.post('/request-staff', requireKey, async (req, res) => {
    const note = String((req.body || {}).note || '').slice(0, 300);
    await post('staffLogChannel', baseEmbed({
      title: '📣 Staff Requested',
      color: config.brand.warn,
      description: `**Requested by:** ${req.staff?.name || 'Staff key'}\n${note ? `**Details:** ${note}` : 'No extra details given.'}`,
    }));
    res.json({ ok: true });
  });

  router.post('/resign', requireKey, async (req, res) => {
    const reason = String((req.body || {}).reason || '').slice(0, 500);
    await post('staffLogChannel', baseEmbed({
      title: '🚪 Staff Resignation',
      color: config.brand.danger,
      description: [
        `**Member:** ${req.staff?.name || 'Staff key'}${req.staff?.id ? ` (<@${req.staff.id}>)` : ''}`,
        `**Reason:** ${reason || 'None given.'}`,
        '',
        '*Submitted from the staff dashboard. High command should action the roles.*',
      ].join('\n'),
    }));
    res.json({ ok: true });
  });

  // -------------------------------------------------------------- management
  router.get('/management', requireKey, atLeast('admin'), (_req, res) => {
    const db = store.db;
    res.json({
      applications: Object.entries(db.applications).map(([id, a]) => ({ id, ...a })).sort((a, b) => b.at - a.at).slice(0, 40),
      strikes: Object.entries(db.strikes).map(([id, list]) => ({ id, count: list.length })),
      roster: Object.entries(db.roster).map(([id, r]) => ({ id, ...r })),
      settings: db.settings,
    });
  });
};
