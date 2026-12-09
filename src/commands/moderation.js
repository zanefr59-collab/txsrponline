// Discord moderation: warn, warnings, kick, ban, unban, timeout, untimeout,
// purge, slowmode, lock, unlock, nickname, massrole.

const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require('discord.js');
const config = require('../config');
const store = require('../store');
const {
  baseEmbed, okEmbed, errEmbed, isMod, isAdmin, isManagement, logTo, parseDuration,
} = require('../lib');

const modLog = (interaction, title, fields) => {
  const embed = baseEmbed({ title, color: config.brand.danger, description: fields.join('\n') });
  logTo(interaction.client, 'modLogChannel', embed);
  return embed;
};

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('warn')
      .setDescription('Warn a member (logged, DM sent)')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true)),
    async execute(interaction) {
      if (!isMod(interaction.member)) return interaction.reply({ embeds: [errEmbed('Moderator+ only.')], flags: MessageFlags.Ephemeral });
      const user = interaction.options.getUser('user');
      const reason = interaction.options.getString('reason');
      const db = store.db;
      const id = store.nextCase();
      db.warnings[user.id] = db.warnings[user.id] || [];
      db.warnings[user.id].push({ id, reason, by: interaction.user.id, at: Date.now() });
      store.save();

      const embed = modLog(interaction, '⚠️ Member Warned', [
        `**Member:** ${user} (\`${user.id}\`)`,
        `**Case #:** ${id}`,
        `**Reason:** ${reason}`,
        `**Total warnings:** ${db.warnings[user.id].length}`,
        `**Moderator:** ${interaction.user}`,
      ]);
      await user.send({ embeds: [baseEmbed({ title: `⚠️ Warning in ${config.brand.name}`, color: config.brand.warn, description: `**Reason:** ${reason}\n**Case #:** ${id}` })] }).catch(() => null);
      return interaction.reply({ embeds: [embed] });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('warnings')
      .setDescription('View or clear a member\'s warnings')
      .addSubcommand((s) => s.setName('view').setDescription('View warnings')
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true)))
      .addSubcommand((s) => s.setName('remove').setDescription('Remove one warning by case number')
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addIntegerOption((o) => o.setName('case').setDescription('Case number').setRequired(true)))
      .addSubcommand((s) => s.setName('clear').setDescription('Clear all warnings')
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))),
    async execute(interaction) {
      if (!isMod(interaction.member)) return interaction.reply({ embeds: [errEmbed('Moderator+ only.')], flags: MessageFlags.Ephemeral });
      const db = store.db;
      const user = interaction.options.getUser('user');
      const sub = interaction.options.getSubcommand();
      const list = db.warnings[user.id] || [];

      if (sub === 'view') {
        if (!list.length) return interaction.reply({ embeds: [baseEmbed({ title: '📋 Warnings', description: `${user} has no warnings.` })] });
        return interaction.reply({
          embeds: [baseEmbed({
            title: `📋 Warnings — ${user.tag} (${list.length})`,
            description: list.map((w) => `**#${w.id}** <t:${Math.floor(w.at / 1000)}:d>\n> ${w.reason}\n> by <@${w.by}>`).join('\n\n').slice(0, 4000),
          })],
        });
      }
      if (sub === 'remove') {
        const no = interaction.options.getInteger('case');
        const i = list.findIndex((w) => w.id === no);
        if (i === -1) return interaction.reply({ embeds: [errEmbed(`No warning #${no} for ${user}.`)], flags: MessageFlags.Ephemeral });
        list.splice(i, 1);
        store.save();
        return interaction.reply({ embeds: [okEmbed(`Removed warning #${no}.`)] });
      }
      delete db.warnings[user.id];
      store.save();
      return interaction.reply({ embeds: [okEmbed(`Cleared all warnings for ${user}.`)] });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('kick')
      .setDescription('Kick a member')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true)),
    async execute(interaction) {
      if (!isMod(interaction.member)) return interaction.reply({ embeds: [errEmbed('Moderator+ only.')], flags: MessageFlags.Ephemeral });
      const user = interaction.options.getUser('user');
      const reason = interaction.options.getString('reason');
      const member = await interaction.guild.members.fetch(user.id).catch(() => null);
      if (!member) return interaction.reply({ embeds: [errEmbed('That user is not in the server.')], flags: MessageFlags.Ephemeral });
      if (!member.kickable) return interaction.reply({ embeds: [errEmbed('I cannot kick that member — check my role position.')], flags: MessageFlags.Ephemeral });
      await user.send({ embeds: [errEmbed(`You were kicked from ${config.brand.name}.\n**Reason:** ${reason}`, 'Kicked')] }).catch(() => null);
      await member.kick(`${reason} — by ${interaction.user.tag}`);
      return interaction.reply({
        embeds: [modLog(interaction, '👟 Member Kicked', [
          `**Member:** ${user.tag} (\`${user.id}\`)`,
          `**Reason:** ${reason}`,
          `**Moderator:** ${interaction.user}`,
        ])],
      });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('ban')
      .setDescription('Ban a member')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true))
      .addIntegerOption((o) => o.setName('delete_days').setDescription('Delete their messages from the last N days (0-7)').setMinValue(0).setMaxValue(7)),
    async execute(interaction) {
      if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });
      const user = interaction.options.getUser('user');
      const reason = interaction.options.getString('reason');
      const days = interaction.options.getInteger('delete_days') ?? 0;
      await user.send({ embeds: [errEmbed(`You were banned from ${config.brand.name}.\n**Reason:** ${reason}`, 'Banned')] }).catch(() => null);
      try {
        await interaction.guild.bans.create(user.id, { reason: `${reason} — by ${interaction.user.tag}`, deleteMessageSeconds: days * 86400 });
      } catch (err) {
        return interaction.reply({ embeds: [errEmbed(`Ban failed: ${err.message}`)], flags: MessageFlags.Ephemeral });
      }
      return interaction.reply({
        embeds: [modLog(interaction, '🔨 Member Banned', [
          `**Member:** ${user.tag} (\`${user.id}\`)`,
          `**Reason:** ${reason}`,
          `**Messages deleted:** ${days} day(s)`,
          `**Moderator:** ${interaction.user}`,
        ])],
      });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('unban')
      .setDescription('Unban a user by ID')
      .addStringOption((o) => o.setName('user_id').setDescription('User ID').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason')),
    async execute(interaction) {
      if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });
      const id = interaction.options.getString('user_id');
      try {
        await interaction.guild.bans.remove(id, interaction.options.getString('reason') || `Unbanned by ${interaction.user.tag}`);
      } catch (err) {
        return interaction.reply({ embeds: [errEmbed(`Unban failed: ${err.message}`)], flags: MessageFlags.Ephemeral });
      }
      return interaction.reply({
        embeds: [modLog(interaction, '♻️ Member Unbanned', [`**User ID:** \`${id}\``, `**Moderator:** ${interaction.user}`])],
      });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('timeout')
      .setDescription('Time a member out (mute)')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .addStringOption((o) => o.setName('duration').setDescription('e.g. 10m, 2h, 1d (max 28d)').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true)),
    async execute(interaction) {
      if (!isMod(interaction.member)) return interaction.reply({ embeds: [errEmbed('Moderator+ only.')], flags: MessageFlags.Ephemeral });
      const ms = parseDuration(interaction.options.getString('duration'));
      if (!ms || ms > 28 * 864e5) return interaction.reply({ embeds: [errEmbed('Bad duration. Use `10m`, `2h`, `1d` — max 28 days.')], flags: MessageFlags.Ephemeral });
      const user = interaction.options.getUser('user');
      const member = await interaction.guild.members.fetch(user.id).catch(() => null);
      if (!member) return interaction.reply({ embeds: [errEmbed('Member not found.')], flags: MessageFlags.Ephemeral });
      const reason = interaction.options.getString('reason');
      try {
        await member.timeout(ms, `${reason} — by ${interaction.user.tag}`);
      } catch (err) {
        return interaction.reply({ embeds: [errEmbed(`Timeout failed: ${err.message}`)], flags: MessageFlags.Ephemeral });
      }
      return interaction.reply({
        embeds: [modLog(interaction, '🔇 Member Timed Out', [
          `**Member:** ${user} (\`${user.id}\`)`,
          `**Expires:** <t:${Math.floor((Date.now() + ms) / 1000)}:R>`,
          `**Reason:** ${reason}`,
          `**Moderator:** ${interaction.user}`,
        ])],
      });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('untimeout')
      .setDescription('Remove a member\'s timeout')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true)),
    async execute(interaction) {
      if (!isMod(interaction.member)) return interaction.reply({ embeds: [errEmbed('Moderator+ only.')], flags: MessageFlags.Ephemeral });
      const member = await interaction.guild.members.fetch(interaction.options.getUser('user').id).catch(() => null);
      if (!member) return interaction.reply({ embeds: [errEmbed('Member not found.')], flags: MessageFlags.Ephemeral });
      await member.timeout(null).catch(() => null);
      return interaction.reply({ embeds: [okEmbed(`Timeout removed from ${member}.`)] });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('purge')
      .setDescription('Bulk delete recent messages in this channel')
      .addIntegerOption((o) => o.setName('amount').setDescription('1-100').setRequired(true).setMinValue(1).setMaxValue(100))
      .addUserOption((o) => o.setName('user').setDescription('Only delete this user\'s messages')),
    async execute(interaction) {
      if (!isMod(interaction.member)) return interaction.reply({ embeds: [errEmbed('Moderator+ only.')], flags: MessageFlags.Ephemeral });
      const amount = interaction.options.getInteger('amount');
      const user = interaction.options.getUser('user');
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      let msgs = await interaction.channel.messages.fetch({ limit: 100 });
      if (user) msgs = msgs.filter((m) => m.author.id === user.id);
      const toDelete = [...msgs.values()].slice(0, amount);
      const deleted = await interaction.channel.bulkDelete(toDelete, true).catch(() => null);
      modLog(interaction, '🧹 Messages Purged', [
        `**Channel:** ${interaction.channel}`,
        `**Deleted:** ${deleted?.size ?? 0}`,
        user ? `**Filtered to:** ${user}` : null,
        `**Moderator:** ${interaction.user}`,
      ].filter(Boolean));
      return interaction.editReply({ embeds: [okEmbed(`Deleted ${deleted?.size ?? 0} message(s). Messages older than 14 days cannot be bulk deleted.`)] });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('slowmode')
      .setDescription('Set slowmode in this channel')
      .addIntegerOption((o) => o.setName('seconds').setDescription('0 to turn off (max 21600)').setRequired(true).setMinValue(0).setMaxValue(21600)),
    async execute(interaction) {
      if (!isMod(interaction.member)) return interaction.reply({ embeds: [errEmbed('Moderator+ only.')], flags: MessageFlags.Ephemeral });
      const s = interaction.options.getInteger('seconds');
      await interaction.channel.setRateLimitPerUser(s).catch(() => null);
      return interaction.reply({ embeds: [okEmbed(s ? `Slowmode set to **${s}s**.` : 'Slowmode turned off.')] });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('lock')
      .setDescription('Lock this channel (deny @everyone send messages)')
      .addStringOption((o) => o.setName('reason').setDescription('Reason')),
    async execute(interaction) {
      if (!isMod(interaction.member)) return interaction.reply({ embeds: [errEmbed('Moderator+ only.')], flags: MessageFlags.Ephemeral });
      await interaction.channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: false }).catch(() => null);
      return interaction.reply({ embeds: [baseEmbed({ title: '🔒 Channel Locked', color: config.brand.danger, description: interaction.options.getString('reason') || 'This channel has been locked by staff.' })] });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('unlock')
      .setDescription('Unlock this channel'),
    async execute(interaction) {
      if (!isMod(interaction.member)) return interaction.reply({ embeds: [errEmbed('Moderator+ only.')], flags: MessageFlags.Ephemeral });
      await interaction.channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: null }).catch(() => null);
      return interaction.reply({ embeds: [okEmbed('Channel unlocked.', '🔓 Channel Unlocked')] });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('nickname')
      .setDescription('Change a member\'s nickname (e.g. to their callsign)')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .addStringOption((o) => o.setName('nickname').setDescription('New nickname (leave empty to reset)')),
    async execute(interaction) {
      if (!isMod(interaction.member)) return interaction.reply({ embeds: [errEmbed('Moderator+ only.')], flags: MessageFlags.Ephemeral });
      const member = await interaction.guild.members.fetch(interaction.options.getUser('user').id).catch(() => null);
      if (!member) return interaction.reply({ embeds: [errEmbed('Member not found.')], flags: MessageFlags.Ephemeral });
      const nick = interaction.options.getString('nickname');
      try {
        await member.setNickname(nick || null, `by ${interaction.user.tag}`);
      } catch (err) {
        return interaction.reply({ embeds: [errEmbed(`Could not change nickname: ${err.message}`)], flags: MessageFlags.Ephemeral });
      }
      return interaction.reply({ embeds: [okEmbed(nick ? `Nickname set to **${nick}**.` : 'Nickname reset.')] });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('massrole')
      .setDescription('Add or remove a role from everyone who has another role')
      .addStringOption((o) => o.setName('action').setDescription('add or remove').setRequired(true)
        .addChoices({ name: 'add', value: 'add' }, { name: 'remove', value: 'remove' }))
      .addRoleOption((o) => o.setName('role').setDescription('Role to add/remove').setRequired(true))
      .addRoleOption((o) => o.setName('target').setDescription('Only members with this role (default: everyone)')),
    async execute(interaction) {
      if (!isManagement(interaction.member)) return interaction.reply({ embeds: [errEmbed('Management only — this touches a lot of members.')], flags: MessageFlags.Ephemeral });
      if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return interaction.reply({ embeds: [errEmbed('I need the **Manage Roles** permission.')], flags: MessageFlags.Ephemeral });
      }
      const action = interaction.options.getString('action');
      const role = interaction.options.getRole('role');
      const target = interaction.options.getRole('target');
      await interaction.deferReply();
      const members = await interaction.guild.members.fetch();
      const list = members.filter((m) => !m.user.bot && (!target || m.roles.cache.has(target.id)));
      let done = 0;
      for (const m of list.values()) {
        try {
          if (action === 'add' && !m.roles.cache.has(role.id)) { await m.roles.add(role); done += 1; }
          if (action === 'remove' && m.roles.cache.has(role.id)) { await m.roles.remove(role); done += 1; }
        } catch { /* skip */ }
      }
      return interaction.editReply({ embeds: [okEmbed(`${action === 'add' ? 'Added' : 'Removed'} ${role} for **${done}** member(s).`)] });
    },
  },
];
