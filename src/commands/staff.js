// Staff management: promote, demote, strike, strikes, roster, activity check, LOA.

const {
  SlashCommandBuilder, MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');
const config = require('../config');
const store = require('../store');
const {
  baseEmbed, okEmbed, errEmbed, isStaff, isAdmin, isManagement, logTo, parseDuration,
  channelId, roleId,
} = require('../lib');

module.exports = [
  // ----------------------------------------------------------------- promote
  {
    data: new SlashCommandBuilder()
      .setName('promote')
      .setDescription('Promote a staff member and announce it')
      .addUserOption((o) => o.setName('user').setDescription('Who is being promoted').setRequired(true))
      .addStringOption((o) => o.setName('new_rank').setDescription('New rank').setRequired(true))
      .addStringOption((o) => o.setName('old_rank').setDescription('Previous rank'))
      .addStringOption((o) => o.setName('reason').setDescription('Reason / notes'))
      .addRoleOption((o) => o.setName('give_role').setDescription('Role to add'))
      .addRoleOption((o) => o.setName('remove_role').setDescription('Role to remove')),
    async execute(interaction) {
      if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });
      const user = interaction.options.getUser('user');
      const member = await interaction.guild.members.fetch(user.id).catch(() => null);
      const give = interaction.options.getRole('give_role');
      const remove = interaction.options.getRole('remove_role');

      if (member) {
        if (give) await member.roles.add(give).catch(() => null);
        if (remove) await member.roles.remove(remove).catch(() => null);
      }

      const embed = baseEmbed({
        title: '📈 Staff Promotion',
        color: config.brand.success,
        description: [
          `Congratulations ${user}!`,
          '',
          `**Promoted to:** ${interaction.options.getString('new_rank')}`,
          interaction.options.getString('old_rank') ? `**Previous rank:** ${interaction.options.getString('old_rank')}` : null,
          interaction.options.getString('reason') ? `**Reason:** ${interaction.options.getString('reason')}` : null,
          `**Issued by:** ${interaction.user}`,
        ].filter(Boolean).join('\n'),
      });

      const ch = channelId('promotionChannel')
        ? interaction.guild.channels.cache.get(channelId('promotionChannel'))
        : interaction.channel;
      await (ch || interaction.channel).send({ content: `${user}`, embeds: [embed] });
      return interaction.reply({ embeds: [okEmbed('Promotion posted.')], flags: MessageFlags.Ephemeral });
    },
  },

  // ------------------------------------------------------------------ demote
  {
    data: new SlashCommandBuilder()
      .setName('demote')
      .setDescription('Demote a staff member and log it')
      .addUserOption((o) => o.setName('user').setDescription('Who is being demoted').setRequired(true))
      .addStringOption((o) => o.setName('new_rank').setDescription('New rank').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true))
      .addRoleOption((o) => o.setName('remove_role').setDescription('Role to remove'))
      .addRoleOption((o) => o.setName('give_role').setDescription('Role to add')),
    async execute(interaction) {
      if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });
      const user = interaction.options.getUser('user');
      const member = await interaction.guild.members.fetch(user.id).catch(() => null);
      const give = interaction.options.getRole('give_role');
      const remove = interaction.options.getRole('remove_role');
      if (member) {
        if (remove) await member.roles.remove(remove).catch(() => null);
        if (give) await member.roles.add(give).catch(() => null);
      }

      const embed = baseEmbed({
        title: '📉 Staff Demotion',
        color: config.brand.danger,
        description: [
          `**Staff member:** ${user}`,
          `**New rank:** ${interaction.options.getString('new_rank')}`,
          `**Reason:** ${interaction.options.getString('reason')}`,
          `**Issued by:** ${interaction.user}`,
        ].join('\n'),
      });
      logTo(interaction.client, 'staffLogChannel', embed);
      await user.send({ embeds: [embed] }).catch(() => null);
      return interaction.reply({ embeds: [okEmbed(`${user} demoted and logged.`)], flags: MessageFlags.Ephemeral });
    },
  },

  // ------------------------------------------------------------------ strike
  {
    data: new SlashCommandBuilder()
      .setName('strike')
      .setDescription('Issue a staff strike / infraction')
      .addUserOption((o) => o.setName('user').setDescription('Staff member').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason for the strike').setRequired(true))
      .addStringOption((o) => o.setName('severity').setDescription('Severity')
        .addChoices(
          { name: 'Verbal Warning', value: 'Verbal Warning' },
          { name: 'Written Warning', value: 'Written Warning' },
          { name: 'Strike 1', value: 'Strike 1' },
          { name: 'Strike 2', value: 'Strike 2' },
          { name: 'Final Strike', value: 'Final Strike' },
        )),
    async execute(interaction) {
      if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });
      const user = interaction.options.getUser('user');
      const db = store.db;
      const id = store.nextCase();
      db.strikes[user.id] = db.strikes[user.id] || [];
      db.strikes[user.id].push({
        id,
        reason: interaction.options.getString('reason'),
        severity: interaction.options.getString('severity') || 'Strike',
        by: interaction.user.id,
        at: Date.now(),
      });
      store.save();

      const embed = baseEmbed({
        title: '⚠️ Staff Strike Issued',
        color: config.brand.warn,
        description: [
          `**Staff member:** ${user}`,
          `**Case #:** ${id}`,
          `**Severity:** ${interaction.options.getString('severity') || 'Strike'}`,
          `**Reason:** ${interaction.options.getString('reason')}`,
          `**Total strikes:** ${db.strikes[user.id].length}`,
          `**Issued by:** ${interaction.user}`,
        ].join('\n'),
      });
      logTo(interaction.client, 'staffLogChannel', embed);
      await user.send({ embeds: [embed] }).catch(() => null);
      return interaction.reply({ embeds: [okEmbed(`Strike #${id} issued to ${user}.`)], flags: MessageFlags.Ephemeral });
    },
  },

  // ----------------------------------------------------------------- strikes
  {
    data: new SlashCommandBuilder()
      .setName('strikes')
      .setDescription('View or remove staff strikes')
      .addSubcommand((s) => s.setName('view').setDescription('View a staff member\'s strikes')
        .addUserOption((o) => o.setName('user').setDescription('Staff member').setRequired(true)))
      .addSubcommand((s) => s.setName('remove').setDescription('Remove a strike by case number')
        .addUserOption((o) => o.setName('user').setDescription('Staff member').setRequired(true))
        .addIntegerOption((o) => o.setName('case').setDescription('Case number').setRequired(true)))
      .addSubcommand((s) => s.setName('clear').setDescription('Clear all strikes for a staff member')
        .addUserOption((o) => o.setName('user').setDescription('Staff member').setRequired(true))),
    async execute(interaction) {
      if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });
      const db = store.db;
      const user = interaction.options.getUser('user');
      const sub = interaction.options.getSubcommand();
      const list = db.strikes[user.id] || [];

      if (sub === 'view') {
        if (!list.length) return interaction.reply({ embeds: [baseEmbed({ title: '📋 Strikes', description: `${user} has no strikes. Clean record.` })] });
        return interaction.reply({
          embeds: [baseEmbed({
            title: `📋 Strikes — ${user.tag} (${list.length})`,
            description: list.map((s) => `**#${s.id}** • ${s.severity}\n> ${s.reason}\n> by <@${s.by}> • <t:${Math.floor(s.at / 1000)}:d>`).join('\n\n').slice(0, 4000),
          })],
        });
      }

      if (sub === 'remove') {
        const caseNo = interaction.options.getInteger('case');
        const idx = list.findIndex((s) => s.id === caseNo);
        if (idx === -1) return interaction.reply({ embeds: [errEmbed(`No strike #${caseNo} found for ${user}.`)], flags: MessageFlags.Ephemeral });
        list.splice(idx, 1);
        store.save();
        return interaction.reply({ embeds: [okEmbed(`Removed strike #${caseNo} from ${user}.`)] });
      }

      delete db.strikes[user.id];
      store.save();
      return interaction.reply({ embeds: [okEmbed(`Cleared all strikes for ${user}.`)] });
    },
  },

  // ------------------------------------------------------------------ roster
  {
    data: new SlashCommandBuilder()
      .setName('roster')
      .setDescription('Callsign / department roster')
      .addSubcommand((s) => s.setName('set').setDescription('Add or update a roster entry')
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addStringOption((o) => o.setName('callsign').setDescription('e.g. 1A-12').setRequired(true))
        .addStringOption((o) => o.setName('rank').setDescription('Rank'))
        .addStringOption((o) => o.setName('department').setDescription('Department')
          .addChoices(
            { name: 'Texas Highway Patrol', value: 'Texas Highway Patrol' },
            { name: 'Sheriff\'s Office', value: 'Sheriff\'s Office' },
            { name: 'Police Department', value: 'Police Department' },
            { name: 'Fire / EMS', value: 'Fire / EMS' },
            { name: 'DOT', value: 'DOT' },
            { name: 'Staff Team', value: 'Staff Team' },
          )))
      .addSubcommand((s) => s.setName('remove').setDescription('Remove a roster entry')
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true)))
      .addSubcommand((s) => s.setName('view').setDescription('View the full roster')
        .addStringOption((o) => o.setName('department').setDescription('Filter by department')))
      .addSubcommand((s) => s.setName('lookup').setDescription('Look up one member\'s callsign')
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))),
    async execute(interaction) {
      const db = store.db;
      const sub = interaction.options.getSubcommand();

      if (sub === 'view' || sub === 'lookup') {
        if (sub === 'lookup') {
          const user = interaction.options.getUser('user');
          const r = db.roster[user.id];
          if (!r) return interaction.reply({ embeds: [errEmbed(`${user} is not on the roster.`)], flags: MessageFlags.Ephemeral });
          return interaction.reply({
            embeds: [baseEmbed({
              title: '🔎 Roster Lookup',
              description: `**Member:** ${user}\n**Callsign:** \`${r.callsign}\`\n**Rank:** ${r.rank || '—'}\n**Department:** ${r.department || '—'}`,
            })],
          });
        }
        const filter = interaction.options.getString('department');
        let rows = Object.entries(db.roster);
        if (filter) rows = rows.filter(([, r]) => (r.department || '').toLowerCase().includes(filter.toLowerCase()));
        if (!rows.length) return interaction.reply({ embeds: [baseEmbed({ title: '📒 Roster', description: 'No roster entries yet.' })] });
        rows.sort((a, b) => (a[1].callsign || '').localeCompare(b[1].callsign || ''));
        return interaction.reply({
          embeds: [baseEmbed({
            title: `📒 ${config.brand.short} Roster (${rows.length})`,
            description: rows.map(([id, r]) => `\`${r.callsign}\` — <@${id}>${r.rank ? ` • ${r.rank}` : ''}${r.department ? ` • ${r.department}` : ''}`).join('\n').slice(0, 4000),
          })],
        });
      }

      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });
      const user = interaction.options.getUser('user');

      if (sub === 'set') {
        db.roster[user.id] = {
          callsign: interaction.options.getString('callsign'),
          rank: interaction.options.getString('rank') || '',
          department: interaction.options.getString('department') || '',
        };
        store.save();
        return interaction.reply({ embeds: [okEmbed(`Roster updated: ${user} → \`${db.roster[user.id].callsign}\``)] });
      }

      delete db.roster[user.id];
      store.save();
      return interaction.reply({ embeds: [okEmbed(`Removed ${user} from the roster.`)] });
    },
  },

  // ---------------------------------------------------------- activity check
  {
    data: new SlashCommandBuilder()
      .setName('activitycheck')
      .setDescription('Post a staff activity check that members must react to')
      .addStringOption((o) => o.setName('deadline').setDescription('e.g. 24h, 3d').setRequired(true))
      .addStringOption((o) => o.setName('note').setDescription('Extra instructions')),
    async execute(interaction) {
      if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });
      const ms = parseDuration(interaction.options.getString('deadline'));
      if (!ms) return interaction.reply({ embeds: [errEmbed('Bad deadline. Use something like `24h`, `3d` or `90m`.')], flags: MessageFlags.Ephemeral });
      const ends = Math.floor((Date.now() + ms) / 1000);

      const embed = baseEmbed({
        title: '📢 Staff Activity Check',
        description: [
          'All staff must confirm below to stay on the team.',
          '',
          `**Deadline:** <t:${ends}:F> (<t:${ends}:R>)`,
          interaction.options.getString('note') ? `**Notes:** ${interaction.options.getString('note')}` : null,
          `**Issued by:** ${interaction.user}`,
          '',
          '> Not signing is treated as inactivity and may lead to removal.',
        ].filter(Boolean).join('\n'),
      });

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ac:sign').setLabel('Sign (0)').setStyle(ButtonStyle.Success).setEmoji('✅'),
      );

      const ch = channelId('activityChannel')
        ? interaction.guild.channels.cache.get(channelId('activityChannel'))
        : interaction.channel;
      await (ch || interaction.channel).send({
        content: roleId('staffRole') ? `<@&${roleId('staffRole')}>` : '@here',
        embeds: [embed],
        components: [row],
      });
      return interaction.reply({ embeds: [okEmbed('Activity check posted.')], flags: MessageFlags.Ephemeral });
    },
  },

  // --------------------------------------------------------------------- LOA
  {
    data: new SlashCommandBuilder()
      .setName('loa')
      .setDescription('Leave of absence')
      .addSubcommand((s) => s.setName('request').setDescription('Request an LOA')
        .addStringOption((o) => o.setName('duration').setDescription('e.g. 7d').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true)))
      .addSubcommand((s) => s.setName('end').setDescription('End your LOA early'))
      .addSubcommand((s) => s.setName('list').setDescription('List members on LOA')),
    async execute(interaction) {
      const db = store.db;
      const sub = interaction.options.getSubcommand();

      if (sub === 'list') {
        const rows = Object.entries(db.loa);
        if (!rows.length) return interaction.reply({ embeds: [baseEmbed({ title: '🌙 LOA', description: 'Nobody is on LOA.' })] });
        return interaction.reply({
          embeds: [baseEmbed({
            title: `🌙 On LOA (${rows.length})`,
            description: rows.map(([id, l]) => `<@${id}> — until <t:${Math.floor(l.until / 1000)}:d>\n> ${l.reason}`).join('\n'),
          })],
        });
      }

      if (sub === 'end') {
        if (!db.loa[interaction.user.id]) return interaction.reply({ embeds: [errEmbed('You are not on LOA.')], flags: MessageFlags.Ephemeral });
        delete db.loa[interaction.user.id];
        store.save();
        if (roleId('loaRole')) {
          await interaction.member.roles.remove(roleId('loaRole')).catch(() => null);
        }
        return interaction.reply({ embeds: [okEmbed('Welcome back — your LOA has ended.')] });
      }

      const ms = parseDuration(interaction.options.getString('duration'));
      if (!ms) return interaction.reply({ embeds: [errEmbed('Bad duration. Try `7d`, `48h`, `2w`.')], flags: MessageFlags.Ephemeral });
      const until = Date.now() + ms;
      db.loa[interaction.user.id] = { reason: interaction.options.getString('reason'), until, at: Date.now() };
      store.save();
      if (roleId('loaRole')) await interaction.member.roles.add(roleId('loaRole')).catch(() => null);

      const embed = baseEmbed({
        title: '🌙 LOA Request',
        description: [
          `**Member:** ${interaction.user}`,
          `**Until:** <t:${Math.floor(until / 1000)}:F>`,
          `**Reason:** ${interaction.options.getString('reason')}`,
        ].join('\n'),
      });
      const ch = channelId('loaChannel') ? interaction.guild.channels.cache.get(channelId('loaChannel')) : null;
      if (ch) await ch.send({ embeds: [embed] });
      else logTo(interaction.client, 'staffLogChannel', embed);
      return interaction.reply({ embeds: [okEmbed('LOA logged. Enjoy your break.')], flags: MessageFlags.Ephemeral });
    },
  },

  // ------------------------------------------------------------- staff panel
  {
    data: new SlashCommandBuilder()
      .setName('staffinfo')
      .setDescription('Show a staff member\'s record: shift time, strikes, roster, LOA')
      .addUserOption((o) => o.setName('user').setDescription('Staff member').setRequired(true)),
    async execute(interaction) {
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });
      const db = store.db;
      const user = interaction.options.getUser('user');
      const { dur } = require('../lib');
      const r = db.roster[user.id];
      const l = db.loa[user.id];
      return interaction.reply({
        embeds: [baseEmbed({
          title: `🗂️ Staff Record — ${user.tag}`,
          description: [
            `**Callsign:** ${r ? `\`${r.callsign}\`` : '—'}`,
            `**Rank:** ${r?.rank || '—'}`,
            `**Department:** ${r?.department || '—'}`,
            `**Shift time:** ${dur(db.shiftTotals[user.id] || 0)}`,
            `**On shift now:** ${db.shifts[user.id] ? 'yes' : 'no'}`,
            `**Strikes:** ${(db.strikes[user.id] || []).length}`,
            `**Warnings:** ${(db.warnings[user.id] || []).length}`,
            `**LOA:** ${l ? `until <t:${Math.floor(l.until / 1000)}:d>` : 'no'}`,
          ].join('\n'),
        }).setThumbnail(user.displayAvatarURL({ size: 256 }))],
      });
    },
  },
];

// ---- Activity check button --------------------------------------------------
const signed = new Map(); // messageId -> Set<userId>

module.exports.handleButton = async (interaction) => {
  if (interaction.customId !== 'ac:sign') return false;
  const set = signed.get(interaction.message.id) || new Set();
  if (set.has(interaction.user.id)) {
    return interaction.reply({ embeds: [errEmbed('You already signed this activity check.')], flags: MessageFlags.Ephemeral });
  }
  set.add(interaction.user.id);
  signed.set(interaction.message.id, set);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ac:sign').setLabel(`Sign (${set.size})`).setStyle(ButtonStyle.Success).setEmoji('✅'),
  );
  const embed = interaction.message.embeds[0];
  const rebuilt = baseEmbed({ title: embed.title, description: embed.description });
  rebuilt.addFields({ name: `Signed (${set.size})`, value: [...set].map((id) => `<@${id}>`).slice(0, 40).join(', ') || '—' });

  await interaction.update({ embeds: [rebuilt], components: [row] });
  return true;
};
