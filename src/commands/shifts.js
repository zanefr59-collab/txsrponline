// Staff shift tracking: /shift start|end|active|time|leaderboard|clear

const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const config = require('../config');
const store = require('../store');
const { baseEmbed, okEmbed, errEmbed, isStaff, isAdmin, logTo, dur } = require('../lib');

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('shift')
      .setDescription('Staff shift system')
      .addSubcommand((s) => s.setName('start').setDescription('Clock in to a staff shift'))
      .addSubcommand((s) => s.setName('end').setDescription('Clock out of your staff shift'))
      .addSubcommand((s) => s.setName('active').setDescription('List everyone currently on shift'))
      .addSubcommand((s) => s.setName('time').setDescription('Check logged shift time')
        .addUserOption((o) => o.setName('user').setDescription('Whose time to check')))
      .addSubcommand((s) => s.setName('leaderboard').setDescription('Top staff by logged shift time'))
      .addSubcommand((s) => s.setName('clear').setDescription('Admin: wipe a user\'s shift time')
        .addUserOption((o) => o.setName('user').setDescription('User to reset').setRequired(true))),

    async execute(interaction) {
      const db = store.db;
      const sub = interaction.options.getSubcommand();

      if (sub !== 'active' && sub !== 'leaderboard' && !isStaff(interaction.member)) {
        return interaction.reply({ embeds: [errEmbed('The shift system is for staff only.')], flags: MessageFlags.Ephemeral });
      }

      if (sub === 'start') {
        if (db.shifts[interaction.user.id]) {
          return interaction.reply({ embeds: [errEmbed('You are already on shift. Use `/shift end` first.')], flags: MessageFlags.Ephemeral });
        }
        db.shifts[interaction.user.id] = { start: Date.now() };
        store.save();
        const embed = okEmbed(`${interaction.user} clocked **in** <t:${Math.floor(Date.now() / 1000)}:T>.`, '🟢 Shift Started');
        logTo(interaction.client, 'shiftLogChannel', embed);
        return interaction.reply({ embeds: [embed] });
      }

      if (sub === 'end') {
        const s = db.shifts[interaction.user.id];
        if (!s) return interaction.reply({ embeds: [errEmbed('You are not on shift.')], flags: MessageFlags.Ephemeral });
        const length = Date.now() - s.start;
        delete db.shifts[interaction.user.id];
        db.shiftTotals[interaction.user.id] = (db.shiftTotals[interaction.user.id] || 0) + length;
        store.save();
        const embed = baseEmbed({
          title: '🔴 Shift Ended',
          color: config.brand.danger,
          description: [
            `${interaction.user} clocked **out**.`,
            `**This shift:** ${dur(length)}`,
            `**Total logged:** ${dur(db.shiftTotals[interaction.user.id])}`,
          ].join('\n'),
        });
        logTo(interaction.client, 'shiftLogChannel', embed);
        return interaction.reply({ embeds: [embed] });
      }

      if (sub === 'active') {
        const entries = Object.entries(db.shifts);
        if (!entries.length) return interaction.reply({ embeds: [baseEmbed({ title: '👮 On Shift', description: 'No staff are on shift right now.' })] });
        const list = entries
          .sort((a, b) => a[1].start - b[1].start)
          .map(([id, s], i) => `**${i + 1}.** <@${id}> — on for ${dur(Date.now() - s.start)}`)
          .join('\n');
        return interaction.reply({ embeds: [baseEmbed({ title: `👮 On Shift (${entries.length})`, description: list })] });
      }

      if (sub === 'time') {
        const user = interaction.options.getUser('user') || interaction.user;
        const total = db.shiftTotals[user.id] || 0;
        const live = db.shifts[user.id] ? Date.now() - db.shifts[user.id].start : 0;
        return interaction.reply({
          embeds: [baseEmbed({
            title: '⏱️ Shift Time',
            description: [
              `**Staff member:** ${user}`,
              `**Total logged:** ${dur(total)}`,
              live ? `**Currently on shift:** ${dur(live)}` : '**Currently on shift:** no',
            ].join('\n'),
          })],
        });
      }

      if (sub === 'leaderboard') {
        const rows = Object.entries(db.shiftTotals).sort((a, b) => b[1] - a[1]).slice(0, 15);
        if (!rows.length) return interaction.reply({ embeds: [baseEmbed({ title: '🏆 Shift Leaderboard', description: 'No shift time logged yet.' })] });
        const medals = ['🥇', '🥈', '🥉'];
        return interaction.reply({
          embeds: [baseEmbed({
            title: '🏆 Shift Leaderboard',
            description: rows.map(([id, ms], i) => `${medals[i] || `**${i + 1}.**`} <@${id}> — ${dur(ms)}`).join('\n'),
          })],
        });
      }

      if (sub === 'clear') {
        if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin only.')], flags: MessageFlags.Ephemeral });
        const user = interaction.options.getUser('user');
        delete db.shiftTotals[user.id];
        delete db.shifts[user.id];
        store.save();
        return interaction.reply({ embeds: [okEmbed(`Cleared all shift time for ${user}.`)] });
      }
      return undefined;
    },
  },
];
