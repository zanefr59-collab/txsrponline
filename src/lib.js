// Shared helpers: embeds, permissions, logging, time formatting, ERLC API.

const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const config = require('./config');
const store = require('./store');

/**
 * Resolve a channel id: whatever /setup saved wins, else the env var.
 * Keys match config.ids (sessionChannel, modLogChannel, ticketCategory, ...).
 */
function channelId(key) {
  return store.db.settings?.channels?.[key] || config.ids[key] || null;
}

/**
 * Roles for a tier. A tier can be stored as:
 *   "123"                      a single role id (legacy / env var)
 *   ["123", "456"]             several roles — any of them counts
 *   { above: "123" }           that role and every role ranked above it
 * Returns { ids: [...], above: id|null }.
 */
function roleConfig(key) {
  const raw = store.db.settings?.roles?.[key] ?? config.ids[key] ?? null;
  if (!raw) return { ids: [], above: null };
  if (typeof raw === 'string') return { ids: [raw], above: null };
  if (Array.isArray(raw)) return { ids: raw, above: null };
  if (raw.above) return { ids: raw.ids || [], above: raw.above };
  return { ids: raw.ids || [], above: null };
}

/** First role id for a tier — used where a single role has to be pinged. */
function roleId(key) {
  const { ids, above } = roleConfig(key);
  return ids[0] || above || null;
}

/** Does this member satisfy the tier (by role list or by rank threshold)? */
function memberInTier(member, key) {
  const { ids, above } = roleConfig(key);
  if (ids.some((id) => member.roles.cache.has(id))) return true;
  if (above) {
    const threshold = member.guild.roles.cache.get(above);
    if (threshold && member.roles.highest.position >= threshold.position) return true;
  }
  return false;
}

/** Is any role configured at all for these tiers? */
function tiersConfigured(keys) {
  return keys.some((k) => {
    const { ids, above } = roleConfig(k);
    return ids.length > 0 || Boolean(above);
  });
}

function baseEmbed(opts = {}) {
  const e = new EmbedBuilder()
    .setColor(opts.color ?? config.brand.color)
    .setFooter({ text: config.brand.footer })
    .setTimestamp();
  if (opts.title) e.setTitle(opts.title);
  if (opts.description) e.setDescription(opts.description);
  if (config.brand.logo) e.setThumbnail(config.brand.logo);
  return e;
}

function okEmbed(description, title = 'Success') {
  return baseEmbed({ title, description, color: config.brand.success });
}

function errEmbed(description, title = 'Error') {
  return baseEmbed({ title, description, color: config.brand.danger });
}

/** True if the member has any of the given config role ids, or ManageGuild. */
function hasRole(member, ...roleKeys) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  if (!tiersConfigured(roleKeys)) return member.permissions.has(PermissionFlagsBits.ManageGuild);
  return roleKeys.some((k) => memberInTier(member, k));
}

const isStaff = (m) => hasRole(m, 'staffRole', 'modRole', 'adminRole', 'managementRole');
const isMod = (m) => hasRole(m, 'modRole', 'adminRole', 'managementRole');
const isAdmin = (m) => hasRole(m, 'adminRole', 'managementRole');
const isManagement = (m) => hasRole(m, 'managementRole');

async function logTo(client, channelKey, embed, extra = {}) {
  const id = channelId(channelKey);
  if (!id) return;
  try {
    const ch = await client.channels.fetch(id);
    if (ch?.isTextBased()) await ch.send({ embeds: [embed], ...extra });
  } catch (err) {
    console.error(`[log] could not post to ${channelKey}:`, err.message);
  }
}

function dur(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${sec}s`;
  return `${sec}s`;
}

/** Parse "1h", "30m", "2d", "90" (minutes) -> ms. Returns null if invalid. */
function parseDuration(input) {
  if (!input) return null;
  const m = String(input).trim().match(/^(\d+)\s*([smhdw]?)$/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  const unit = (m[2] || 'm').toLowerCase();
  const mult = { s: 1e3, m: 6e4, h: 36e5, d: 864e5, w: 6048e5 }[unit];
  return n * mult;
}

/** Call the ERLC (PRC) API. Returns { ok, data, error }. */
async function erlc(endpoint, body = null) {
  if (!config.erlc.key) {
    return { ok: false, error: 'No `ERLC_API_KEY` set on the bot. Add it in Render → Environment.' };
  }
  try {
    const res = await fetch(`${config.erlc.base}${endpoint}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Server-Key': config.erlc.key,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 429) return { ok: false, error: 'ERLC API rate limited — wait a few seconds and try again.' };
    if (res.status === 422) return { ok: false, error: 'ERLC says the server is offline or has no players in it.' };
    if (res.status === 403 || res.status === 401) return { ok: false, error: 'ERLC rejected the API key. Regenerate it in your private server settings and update `ERLC_API_KEY`.' };
    if (!res.ok) return { ok: false, error: `ERLC API returned ${res.status}.` };
    const text = await res.text();
    return { ok: true, data: text ? JSON.parse(text) : null };
  } catch (err) {
    return { ok: false, error: `Could not reach the ERLC API: ${err.message}` };
  }
}

/** Run an in-game ERLC command, e.g. ':pm Bob hello'. */
const erlcCommand = (command) => erlc('/server/command', { command });

module.exports = {
  baseEmbed, okEmbed, errEmbed,
  hasRole, isStaff, isMod, isAdmin, isManagement,
  logTo, dur, parseDuration, erlc, erlcCommand,
  channelId, roleId, roleConfig, memberInTier, tiersConfigured,
};
