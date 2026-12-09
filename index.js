// ---------------------------------------------------------------------------
// TSRP - Texas State Roleplay | ERLC Discord bot
// Entry point: loads commands, registers them, handles interactions and keeps
// a tiny HTTP server alive so Render's Web Service health check passes.
// ---------------------------------------------------------------------------

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const express = require('express');
const {
  Client, GatewayIntentBits, Partials, Collection, Events, ActivityType, MessageFlags, REST, Routes,
} = require('discord.js');

const config = require('./src/config');
const store = require('./src/store');
const { errEmbed } = require('./src/lib');

if (!process.env.DISCORD_TOKEN) {
  console.error('FATAL: DISCORD_TOKEN is not set. Add it in Render → Environment.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.Reaction],
});

// ----------------------------------------------------------- command loading
client.commands = new Collection();
const handlers = { buttons: [], selects: [], modals: [] };

const cmdDir = path.join(__dirname, 'src', 'commands');
for (const file of fs.readdirSync(cmdDir).filter((f) => f.endsWith('.js'))) {
  const mod = require(path.join(cmdDir, file));
  const list = Array.isArray(mod) ? mod : [mod];
  for (const cmd of list) {
    if (cmd?.data?.name) client.commands.set(cmd.data.name, cmd);
  }
  if (typeof mod.handleButton === 'function') handlers.buttons.push(mod.handleButton);
  if (typeof mod.handleSelect === 'function') handlers.selects.push(mod.handleSelect);
  if (typeof mod.handleModal === 'function') handlers.modals.push(mod.handleModal);
}
console.log(`[bot] loaded ${client.commands.size} commands`);

// --------------------------------------------------------- command registering
async function registerCommands() {
  const body = [...client.commands.values()].map((c) => c.data.toJSON());
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  try {
    if (config.ids.guild) {
      await rest.put(Routes.applicationGuildCommands(client.user.id, config.ids.guild), { body });
      console.log(`[bot] registered ${body.length} guild commands (instant) for ${config.ids.guild}`);
    } else {
      await rest.put(Routes.applicationCommands(client.user.id), { body });
      console.log(`[bot] registered ${body.length} global commands (may take up to 1 hour to appear)`);
    }
  } catch (err) {
    console.error('[bot] command registration failed:', err.message);
  }
}

// ------------------------------------------------------------------- events
client.once(Events.ClientReady, async () => {
  console.log(`[bot] logged in as ${client.user.tag}`);
  await require('./src/persist').restore(client);
  await registerCommands();

  const setStatus = () => {
    const s = store.db.session;
    client.user.setPresence({
      activities: [{
        name: s.active ? `a live TSRP session 🚨` : `${config.brand.short} • /help`,
        type: ActivityType.Watching,
      }],
      status: 'online',
    });
  };
  setStatus();
  setInterval(setStatus, 60_000);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      const cmd = client.commands.get(interaction.commandName);
      if (!cmd) return;
      await cmd.execute(interaction);
      return;
    }
    if (interaction.isButton()) {
      for (const h of handlers.buttons) {
        if (await h(interaction)) return;
      }
      return;
    }
    if (interaction.isStringSelectMenu()) {
      for (const h of handlers.selects) {
        if (await h(interaction)) return;
      }
      return;
    }
    if (interaction.isModalSubmit()) {
      for (const h of handlers.modals) {
        if (await h(interaction)) return;
      }
    }
  } catch (err) {
    console.error('[interaction]', err);
    const payload = { embeds: [errEmbed(`Something broke: \`${err.message}\``)], flags: MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => null);
    else await interaction.reply(payload).catch(() => null);
  }
});

client.on(Events.Error, (e) => console.error('[client error]', e));
process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));

// ------------------------------------------------- keepalive web server (Render)
const app = express();
app.use('/api', require('./src/api')(client));
app.get('/', (_req, res) => {
  res.json({
    bot: config.brand.name,
    status: client.isReady() ? 'online' : 'starting',
    user: client.user?.tag || null,
    commands: client.commands.size,
    session: store.db.session.active,
    uptimeSeconds: Math.floor((client.uptime || 0) / 1000),
  });
});
app.get('/health', (_req, res) => res.status(client.isReady() ? 200 : 503).send(client.isReady() ? 'ok' : 'starting'));

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`[web] keepalive listening on :${port}`));

client.login(process.env.DISCORD_TOKEN);
