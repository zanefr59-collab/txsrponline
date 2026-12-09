// Keeps the bot's settings alive across restarts.
//
// Render's free tier gives the service a fresh disk on every deploy, so the
// channel IDs from /setup and the role tiers from /setrole would be lost each
// time. Two safety nets:
//   1. backup()  — mirrors settings into a pinned message in the staff log
//                  channel, which Discord stores for us, free and forever.
//   2. restore() — on startup, reads that pin back, and failing that, finds the
//                  channels again by name so /setup never makes duplicates.

const store = require('./store');
const config = require('./config');

const MARKER = 'TSRP-CONFIG';

// Channel key -> the name /setup gives it.
const CHANNEL_NAMES = {
  sessionChannel: 'sessions',
  changelogChannel: 'server-updates',
  ticketPanelChannel: 'support',
  applicationPanelChannel: 'applications',
  rolePanelChannel: 'get-roles',
  staffLogChannel: 'staff-logs',
  modLogChannel: 'mod-logs',
  shiftLogChannel: 'shift-logs',
  transcriptChannel: 'ticket-transcripts',
  applicationChannel: 'application-review',
  promotionChannel: 'promotions',
  activityChannel: 'activity-checks',
  loaChannel: 'leave-of-absence',
};

async function guildOf(client) {
  if (config.ids.guild) return client.guilds.fetch(config.ids.guild).catch(() => null);
  return client.guilds.cache.first() || null;
}

/** Find the pinned config message the bot wrote, if any. */
async function findPin(client) {
  const chId = store.db.settings?.channels?.staffLogChannel || config.ids.staffLogChannel;
  if (!chId) return null;
  const ch = await client.channels.fetch(chId).catch(() => null);
  if (!ch?.isTextBased()) return null;
  const pins = await ch.messages.fetchPinned().catch(() => null);
  if (!pins) return null;
  return pins.find((m) => m.author.id === client.user.id && m.content.includes(MARKER)) || null;
}

/** Mirror the current settings into Discord. Safe to call often. */
async function backup(client) {
  try {
    const settings = store.db.settings;
    if (!settings) return;
    const body = `${MARKER}\n\`\`\`json\n${JSON.stringify(settings)}\n\`\`\`\n*Automatic backup of the bot's channel and role setup — do not delete or unpin.*`;
    if (body.length > 1900) return; // too big to mirror; the disk copy still works

    const existing = await findPin(client);
    if (existing) {
      await existing.edit(body).catch(() => null);
      return;
    }
    const chId = settings.channels?.staffLogChannel || config.ids.staffLogChannel;
    if (!chId) return;
    const ch = await client.channels.fetch(chId).catch(() => null);
    if (!ch?.isTextBased()) return;
    const msg = await ch.send(body).catch(() => null);
    if (msg) await msg.pin().catch(() => null);
  } catch (err) {
    console.error('[persist] backup failed:', err.message);
  }
}

/** Put settings back after a restart. Called once the bot is ready. */
async function restore(client) {
  const db = store.db;
  db.settings = db.settings || { channels: {}, roles: {} };
  db.settings.channels = db.settings.channels || {};
  db.settings.roles = db.settings.roles || {};

  const guild = await guildOf(client);
  if (!guild) return;

  // 1. Re-find channels by name, so nothing gets duplicated by a later /setup.
  try {
    const channels = await guild.channels.fetch();
    for (const [key, name] of Object.entries(CHANNEL_NAMES)) {
      if (db.settings.channels[key]) continue;
      const found = channels.find((c) => c && c.name === name && c.isTextBased?.());
      if (found) db.settings.channels[key] = found.id;
    }
    if (!db.settings.channels.ticketCategory) {
      const cat = channels.find((c) => c && c.type === 4 && c.name.toUpperCase() === 'TICKETS');
      if (cat) db.settings.channels.ticketCategory = cat.id;
    }
  } catch (err) {
    console.error('[persist] channel scan failed:', err.message);
  }

  // 2. Pull roles (and anything else) back from the pinned backup.
  try {
    const pin = await findPin(client);
    if (pin) {
      const json = pin.content.match(/```json\n([\s\S]*?)\n```/);
      if (json) {
        const saved = JSON.parse(json[1]);
        db.settings.roles = { ...(saved.roles || {}), ...db.settings.roles };
        db.settings.channels = { ...(saved.channels || {}), ...db.settings.channels };
      }
    }
  } catch (err) {
    console.error('[persist] restore failed:', err.message);
  }

  store.save();
  const chCount = Object.keys(db.settings.channels).length;
  const roleCount = Object.keys(db.settings.roles).length;
  console.log(`[persist] settings ready: ${chCount} channel(s), ${roleCount} role tier(s)`);
}

module.exports = { backup, restore, CHANNEL_NAMES };
