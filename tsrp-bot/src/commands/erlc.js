// ERLC (Emergency Response: Liberty County) live server info via the official
// PRC API. Needs ERLC_API_KEY (a private-server key from the ERLC settings).

const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const config = require('../config');
const { baseEmbed, errEmbed, isStaff, erlc } = require('../lib');

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('erlc')
      .setDescription('Live ERLC server information')
      .addSubcommand((s) => s.setName('server').setDescription('Server name, players, join key, queue'))
      .addSubcommand((s) => s.setName('players').setDescription('Who is in the server right now'))
      .addSubcommand((s) => s.setName('staff').setDescription('Staff / moderators currently in game'))
      .addSubcommand((s) => s.setName('queue').setDescription('How many players are queued'))
      .addSubcommand((s) => s.setName('vehicles').setDescription('Spawned vehicles in the server'))
      .addSubcommand((s) => s.setName('logs').setDescription('Recent kill / command logs (staff only)')),

    async execute(interaction) {
      const sub = interaction.options.getSubcommand();
      await interaction.deferReply();

      if (sub === 'server') {
        const { ok, data, error } = await erlc('/server');
        if (!ok) return interaction.editReply({ embeds: [errEmbed(error)] });
        return interaction.editReply({
          embeds: [baseEmbed({
            title: `🚔 ${data.Name || config.brand.name}`,
            description: [
              `**Players:** ${data.CurrentPlayers}/${data.MaxPlayers}`,
              `**Join key:** \`${data.JoinKey || '—'}\``,
              `**Owner:** \`${data.OwnerId || '—'}\``,
              `**Team balance:** ${data.TeamBalance ? 'on' : 'off'}`,
              data.AccVerifiedReq ? `**Account requirement:** ${data.AccVerifiedReq}` : null,
            ].filter(Boolean).join('\n'),
          })],
        });
      }

      if (sub === 'players' || sub === 'staff') {
        const { ok, data, error } = await erlc('/server/players');
        if (!ok) return interaction.editReply({ embeds: [errEmbed(error)] });
        let list = data || [];
        if (sub === 'staff') list = list.filter((p) => p.Permission && p.Permission !== 'Normal');
        if (!list.length) {
          return interaction.editReply({ embeds: [baseEmbed({ title: sub === 'staff' ? '🛡️ In-Game Staff' : '👥 Players Online', description: sub === 'staff' ? 'No staff in game right now.' : 'The server is empty.' })] });
        }
        const grouped = list.reduce((acc, p) => {
          const team = p.Team || 'Unknown';
          acc[team] = acc[team] || [];
          acc[team].push(`${(p.Player || '').split(':')[0]}${p.Callsign ? ` (${p.Callsign})` : ''}`);
          return acc;
        }, {});
        const embed = baseEmbed({
          title: sub === 'staff' ? `🛡️ In-Game Staff (${list.length})` : `👥 Players Online (${list.length})`,
        });
        for (const [team, names] of Object.entries(grouped).slice(0, 10)) {
          embed.addFields({ name: `${team} — ${names.length}`, value: names.join(', ').slice(0, 1000) });
        }
        return interaction.editReply({ embeds: [embed] });
      }

      if (sub === 'queue') {
        const { ok, data, error } = await erlc('/server/queue');
        if (!ok) return interaction.editReply({ embeds: [errEmbed(error)] });
        return interaction.editReply({ embeds: [baseEmbed({ title: '⏳ Server Queue', description: `**${(data || []).length}** player(s) waiting to join.` })] });
      }

      if (sub === 'vehicles') {
        const { ok, data, error } = await erlc('/server/vehicles');
        if (!ok) return interaction.editReply({ embeds: [errEmbed(error)] });
        const list = data || [];
        if (!list.length) return interaction.editReply({ embeds: [baseEmbed({ title: '🚗 Spawned Vehicles', description: 'No vehicles spawned.' })] });
        return interaction.editReply({
          embeds: [baseEmbed({
            title: `🚗 Spawned Vehicles (${list.length})`,
            description: list.slice(0, 40).map((v) => `• **${v.Name}** — ${(v.Owner || '').split(':')[0]}${v.Texture ? ` • ${v.Texture}` : ''}`).join('\n').slice(0, 4000),
          })],
        });
      }

      if (sub === 'logs') {
        if (!isStaff(interaction.member)) return interaction.editReply({ embeds: [errEmbed('Staff only.')] });
        const kills = await erlc('/server/killlogs');
        const cmds = await erlc('/server/commandlogs');
        const embed = baseEmbed({ title: '📜 Recent ERLC Logs' });
        if (kills.ok) {
          const k = (kills.data || []).slice(-10).reverse()
            .map((x) => `• ${(x.Killer || '').split(':')[0]} → ${(x.Killed || '').split(':')[0]} <t:${x.Timestamp}:R>`);
          embed.addFields({ name: 'Kill logs', value: k.join('\n').slice(0, 1000) || 'none' });
        }
        if (cmds.ok) {
          const c = (cmds.data || []).slice(-10).reverse()
            .map((x) => `• ${(x.Player || '').split(':')[0]}: \`${x.Command}\` <t:${x.Timestamp}:R>`);
          embed.addFields({ name: 'Command logs', value: c.join('\n').slice(0, 1000) || 'none' });
        }
        if (!kills.ok && !cmds.ok) return interaction.editReply({ embeds: [errEmbed(kills.error || cmds.error)] });
        return interaction.editReply({ embeds: [embed] });
      }
      return undefined;
    },
  },
];
