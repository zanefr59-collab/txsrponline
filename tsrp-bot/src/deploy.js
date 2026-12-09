// Optional: register slash commands without starting the bot.
//   node src/deploy.js            -> guild commands if GUILD_ID set, else global
//   node src/deploy.js --clear    -> remove all commands

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { REST, Routes } = require('discord.js');
const config = require('./config');

const clear = process.argv.includes('--clear');
const body = [];

if (!clear) {
  const dir = path.join(__dirname, 'commands');
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const mod = require(path.join(dir, file));
    for (const cmd of (Array.isArray(mod) ? mod : [mod])) {
      if (cmd?.data?.name) body.push(cmd.data.toJSON());
    }
  }
}

(async () => {
  const token = process.env.DISCORD_TOKEN;
  const appId = process.env.CLIENT_ID;
  if (!token || !appId) {
    console.error('Set DISCORD_TOKEN and CLIENT_ID (your application ID) first.');
    process.exit(1);
  }
  const rest = new REST({ version: '10' }).setToken(token);
  const route = config.ids.guild
    ? Routes.applicationGuildCommands(appId, config.ids.guild)
    : Routes.applicationCommands(appId);
  await rest.put(route, { body });
  console.log(clear ? 'Cleared all commands.' : `Registered ${body.length} commands.`);
})();
