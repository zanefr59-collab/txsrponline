// In-game moderation bridge: run ERLC commands from Discord.
// Everything here is logged to the mod log with who ran it.

const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const config = require('../config');
const { baseEmbed, okEmbed, errEmbed, isStaff, isMod, isAdmin, logTo, erlcCommand } = require('../lib');

// Commands we refuse to relay even from an admin — they wipe or hijack the
// whole server and belong in-game with eyes on it.
const BLOCKED = [':shutdown', ':unlock', ':startup'];

async function run(interaction, command, { label, requireAdmin = false } = {}) {
  const member = interaction.member;
  const allowed = requireAdmin ? isAdmin(member) : isMod(member);
  if (!allowed) {
    return interaction.reply({ embeds: [errEmbed(`${requireAdmin ? 'Admin+' : 'Moderator+'} only.`)], flags: MessageFlags.Ephemeral });
  }
  await interaction.deferReply();

  const { ok, error } = await erlcCommand(command);
  if (!ok) return interaction.editReply({ embeds: [errEmbed(error)] });

  const embed = baseEmbed({
    title: `🎮 ${label || 'In-Game Command'}`,
    color: config.brand.success,
    description: [
      `**Command sent:** \`${command}\``,
      `**By:** ${interaction.user}`,
      '',
      '*ERLC accepted the command. If nothing happened in game, the target player may have left.*',
    ].join('\n'),
  });
  logTo(interaction.client, 'modLogChannel', embed);
  return interaction.editReply({ embeds: [embed] });
}

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('ingame')
      .setDescription('Run moderation commands in the ERLC server from Discord')
      .addSubcommand((s) => s.setName('pm').setDescription('Private message a player in game')
        .addStringOption((o) => o.setName('player').setDescription('Roblox username').setRequired(true))
        .addStringOption((o) => o.setName('message').setDescription('What to send').setRequired(true)))
      .addSubcommand((s) => s.setName('hint').setDescription('Send a hint to everyone in game')
        .addStringOption((o) => o.setName('message').setDescription('Hint text').setRequired(true)))
      .addSubcommand((s) => s.setName('message').setDescription('Send a big message to everyone in game')
        .addStringOption((o) => o.setName('message').setDescription('Message text').setRequired(true)))
      .addSubcommand((s) => s.setName('kick').setDescription('Kick a player from the ERLC server')
        .addStringOption((o) => o.setName('player').setDescription('Roblox username').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Reason (logged in Discord)').setRequired(true)))
      .addSubcommand((s) => s.setName('ban').setDescription('Ban a player from the ERLC server')
        .addStringOption((o) => o.setName('player').setDescription('Roblox username').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Reason (logged in Discord)').setRequired(true)))
      .addSubcommand((s) => s.setName('unban').setDescription('Unban a player from the ERLC server')
        .addStringOption((o) => o.setName('player').setDescription('Roblox username').setRequired(true)))
      .addSubcommand((s) => s.setName('jail').setDescription('Jail a player')
        .addStringOption((o) => o.setName('player').setDescription('Roblox username').setRequired(true)))
      .addSubcommand((s) => s.setName('load').setDescription('Load (bring) a player to you')
        .addStringOption((o) => o.setName('player').setDescription('Roblox username').setRequired(true)))
      .addSubcommand((s) => s.setName('respawn').setDescription('Respawn a player')
        .addStringOption((o) => o.setName('player').setDescription('Roblox username').setRequired(true)))
      .addSubcommand((s) => s.setName('mod').setDescription('Give a player in-game mod')
        .addStringOption((o) => o.setName('player').setDescription('Roblox username').setRequired(true)))
      .addSubcommand((s) => s.setName('unmod').setDescription('Remove a player\'s in-game mod')
        .addStringOption((o) => o.setName('player').setDescription('Roblox username').setRequired(true)))
      .addSubcommand((s) => s.setName('weather').setDescription('Change the in-game weather')
        .addStringOption((o) => o.setName('type').setDescription('Weather').setRequired(true)
          .addChoices(
            { name: 'Clear', value: 'clear' },
            { name: 'Rain', value: 'rain' },
            { name: 'Snow', value: 'snow' },
            { name: 'Thunderstorm', value: 'thunderstorm' },
            { name: 'Fog', value: 'fog' },
          )))
      .addSubcommand((s) => s.setName('time').setDescription('Set the in-game time of day')
        .addIntegerOption((o) => o.setName('hour').setDescription('0-23').setRequired(true).setMinValue(0).setMaxValue(23)))
      .addSubcommand((s) => s.setName('priority').setDescription('Start a priority / peacetime style timer')
        .addIntegerOption((o) => o.setName('seconds').setDescription('Length in seconds').setRequired(true).setMinValue(1).setMaxValue(3600)))
      .addSubcommand((s) => s.setName('peacetime').setDescription('Toggle peacetime')
        .addBooleanOption((o) => o.setName('on').setDescription('Turn peacetime on or off').setRequired(true)))
      .addSubcommand((s) => s.setName('raw').setDescription('Admin: send any ERLC command verbatim')
        .addStringOption((o) => o.setName('command').setDescription('e.g. :h welcome to TSRP').setRequired(true))),

    async execute(interaction) {
      const sub = interaction.options.getSubcommand();
      const player = interaction.options.getString('player');
      const msg = interaction.options.getString('message');
      const reason = interaction.options.getString('reason');

      switch (sub) {
        case 'pm':
          return run(interaction, `:pm ${player} ${msg}`, { label: `PM to ${player}` });
        case 'hint':
          return run(interaction, `:h ${msg}`, { label: 'Hint' });
        case 'message':
          return run(interaction, `:m ${msg}`, { label: 'Server Message' });
        case 'kick':
          return run(interaction, `:kick ${player}`, { label: `Kicked ${player} — ${reason}` });
        case 'ban':
          return run(interaction, `:ban ${player}`, { label: `Banned ${player} — ${reason}`, requireAdmin: true });
        case 'unban':
          return run(interaction, `:unban ${player}`, { label: `Unbanned ${player}`, requireAdmin: true });
        case 'jail':
          return run(interaction, `:jail ${player}`, { label: `Jailed ${player}` });
        case 'load':
          return run(interaction, `:load ${player}`, { label: `Loaded ${player}` });
        case 'respawn':
          return run(interaction, `:respawn ${player}`, { label: `Respawned ${player}` });
        case 'mod':
          return run(interaction, `:mod ${player}`, { label: `Modded ${player}`, requireAdmin: true });
        case 'unmod':
          return run(interaction, `:unmod ${player}`, { label: `Unmodded ${player}`, requireAdmin: true });
        case 'weather':
          return run(interaction, `:weather ${interaction.options.getString('type')}`, { label: 'Weather Change' });
        case 'time':
          return run(interaction, `:time ${interaction.options.getInteger('hour')}`, { label: 'Time Change' });
        case 'priority': {
          const secs = interaction.options.getInteger('seconds');
          return run(interaction, `:priority ${secs}`, { label: `Priority (${secs}s)` });
        }
        case 'peacetime':
          return run(interaction, `:pt ${interaction.options.getBoolean('on') ? 'on' : 'off'}`, { label: 'Peacetime' });
        case 'raw': {
          const raw = interaction.options.getString('command').trim();
          if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });
          if (!raw.startsWith(':')) return interaction.reply({ embeds: [errEmbed('ERLC commands start with `:` — e.g. `:h hello`.')], flags: MessageFlags.Ephemeral });
          if (BLOCKED.some((b) => raw.toLowerCase().startsWith(b))) {
            return interaction.reply({ embeds: [errEmbed(`\`${raw.split(' ')[0]}\` is blocked from the Discord bridge — run that one in game.`)], flags: MessageFlags.Ephemeral });
          }
          return run(interaction, raw, { label: 'Raw Command', requireAdmin: true });
        }
        default:
          return interaction.reply({ embeds: [errEmbed('Unknown subcommand.')], flags: MessageFlags.Ephemeral });
      }
    },
  },
];
