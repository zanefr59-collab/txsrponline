// Ticket system: /ticketpanel posts a dropdown; buttons claim/close with
// an HTML-ish transcript posted to the transcript channel.

const {
  SlashCommandBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder,
  ButtonStyle, ChannelType, PermissionFlagsBits, MessageFlags, AttachmentBuilder,
} = require('discord.js');
const config = require('../config');
const store = require('../store');
const { baseEmbed, okEmbed, errEmbed, isStaff, channelId, roleId } = require('../lib');

const TYPES = {
  support: { label: 'General Support', emoji: '🎫', description: 'Questions about the server or Discord' },
  report: { label: 'Player Report', emoji: '🚨', description: 'Report rule-breaking in-game (bring evidence)' },
  staff: { label: 'Staff Report', emoji: '🛡️', description: 'Report a staff member — goes to high ranks' },
  appeal: { label: 'Punishment Appeal', emoji: '📄', description: 'Appeal a ban, kick or warning' },
  application: { label: 'Staff / Dept Application', emoji: '📝', description: 'Apply for staff or a department' },
};

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('ticketpanel')
      .setDescription('Post the TSRP ticket panel')
      .addChannelOption((o) => o.setName('channel').setDescription('Where to post it (default: the support channel)')),
    async execute(interaction) {
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });
      const target = interaction.options.getChannel('channel')
        || interaction.guild.channels.cache.get(channelId('ticketPanelChannel'))
        || interaction.channel;
      await target.send(ticketPanelPayload());
      return interaction.reply({ embeds: [okEmbed(`Ticket panel posted in ${target}.`)], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('ticket')
      .setDescription('Ticket tools (use inside a ticket channel)')
      .addSubcommand((s) => s.setName('add').setDescription('Add a user to this ticket')
        .addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)))
      .addSubcommand((s) => s.setName('remove').setDescription('Remove a user from this ticket')
        .addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)))
      .addSubcommand((s) => s.setName('rename').setDescription('Rename this ticket')
        .addStringOption((o) => o.setName('name').setDescription('New name').setRequired(true)))
      .addSubcommand((s) => s.setName('close').setDescription('Close this ticket')),
    async execute(interaction) {
      const t = store.db.tickets[interaction.channel.id];
      if (!t) return interaction.reply({ embeds: [errEmbed('This is not a ticket channel.')], flags: MessageFlags.Ephemeral });
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });
      const sub = interaction.options.getSubcommand();

      if (sub === 'add' || sub === 'remove') {
        const user = interaction.options.getUser('user');
        await interaction.channel.permissionOverwrites.edit(user.id, sub === 'add'
          ? { ViewChannel: true, SendMessages: true, AttachFiles: true }
          : { ViewChannel: false });
        return interaction.reply({ embeds: [okEmbed(`${sub === 'add' ? 'Added' : 'Removed'} ${user}.`)] });
      }
      if (sub === 'rename') {
        await interaction.channel.setName(interaction.options.getString('name').slice(0, 90));
        return interaction.reply({ embeds: [okEmbed('Ticket renamed.')] });
      }
      return closeTicket(interaction);
    },
  },
];

/** The ticket panel message — used by /ticketpanel and by /setup. */
function ticketPanelPayload() {
  const embed = baseEmbed({
    title: `🎫 ${config.brand.name} — Support`,
    description: [
      'Pick a category below to open a private ticket with the staff team.',
      '',
      Object.values(TYPES).map((t) => `${t.emoji} **${t.label}** — ${t.description}`).join('\n'),
      '',
      '> Abusing the ticket system (trolling, spam tickets) will get you blacklisted from support.',
    ].join('\n'),
  });
  if (config.brand.banner) embed.setImage(config.brand.banner);
  const menu = new StringSelectMenuBuilder()
    .setCustomId('ticket:open')
    .setPlaceholder('Select a ticket category…')
    .addOptions(Object.entries(TYPES).map(([value, t]) => ({
      label: t.label, value, description: t.description.slice(0, 95), emoji: t.emoji,
    })));
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] };
}
module.exports.ticketPanelPayload = ticketPanelPayload;

// --------------------------------------------------------------------- helpers

async function openTicket(interaction, type) {
  const meta = TYPES[type] || TYPES.support;
  const number = store.nextTicket();
  const guild = interaction.guild;

  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory] },
    { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory] },
  ];
  const supportRole = roleId('ticketSupportRole') || roleId('staffRole');
  if (supportRole) {
    overwrites.push({ id: supportRole, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] });
  }

  let channel;
  try {
    channel = await guild.channels.create({
      name: `${type}-${String(number).padStart(4, '0')}`,
      type: ChannelType.GuildText,
      parent: channelId('ticketCategory') || undefined,
      topic: `${meta.label} • opened by ${interaction.user.tag} (${interaction.user.id})`,
      permissionOverwrites: overwrites,
    });
  } catch (err) {
    return interaction.reply({ embeds: [errEmbed(`Could not create the ticket: ${err.message}`)], flags: MessageFlags.Ephemeral });
  }

  store.db.tickets[channel.id] = { userId: interaction.user.id, type, claimedBy: null, number };
  store.save();

  const embed = baseEmbed({
    title: `${meta.emoji} ${meta.label} — Ticket #${number}`,
    description: [
      `Hey ${interaction.user}, thanks for opening a ticket with **${config.brand.short}**.`,
      '',
      '**Please include:**',
      '• What happened and when (in-game time / session)',
      '• Usernames involved',
      '• Evidence — video or screenshots',
      '',
      'A staff member will claim this shortly.',
    ].join('\n'),
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket:claim').setLabel('Claim').setStyle(ButtonStyle.Primary).setEmoji('🙋'),
    new ButtonBuilder().setCustomId('ticket:close').setLabel('Close').setStyle(ButtonStyle.Danger).setEmoji('🔒'),
  );

  await channel.send({ content: `${interaction.user}${supportRole ? ` <@&${supportRole}>` : ''}`, embeds: [embed], components: [row] });
  return interaction.reply({ embeds: [okEmbed(`Ticket opened: ${channel}`)], flags: MessageFlags.Ephemeral });
}

async function transcript(channel) {
  const all = [];
  let before;
  for (let i = 0; i < 10; i += 1) {
    const batch = await channel.messages.fetch({ limit: 100, before }).catch(() => null);
    if (!batch || !batch.size) break;
    all.push(...batch.values());
    before = batch.last().id;
    if (batch.size < 100) break;
  }
  const lines = all.reverse().map((m) => {
    const time = new Date(m.createdTimestamp).toISOString().replace('T', ' ').slice(0, 19);
    const attach = m.attachments.size ? ` [attachments: ${[...m.attachments.values()].map((a) => a.url).join(' ')}]` : '';
    const embeds = m.embeds.length ? ` [embed: ${m.embeds[0].title || ''}]` : '';
    return `[${time}] ${m.author.tag}: ${m.content || ''}${embeds}${attach}`;
  });
  return `Transcript of #${channel.name}\nGenerated ${new Date().toISOString()}\n${'='.repeat(60)}\n${lines.join('\n')}\n`;
}

async function closeTicket(interaction) {
  const t = store.db.tickets[interaction.channel.id];
  if (!t) return interaction.reply({ embeds: [errEmbed('This is not a ticket channel.')], flags: MessageFlags.Ephemeral });

  await interaction.reply({ embeds: [baseEmbed({ title: '🔒 Closing ticket', description: 'Saving the transcript — this channel will be deleted in 5 seconds.' })] });

  const text = await transcript(interaction.channel);
  const file = new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: `ticket-${t.number}-${interaction.channel.name}.txt` });

  const logId = channelId('transcriptChannel') || channelId('staffLogChannel');
  if (logId) {
    const ch = await interaction.client.channels.fetch(logId).catch(() => null);
    if (ch?.isTextBased()) {
      await ch.send({
        embeds: [baseEmbed({
          title: `🎫 Ticket #${t.number} Closed`,
          description: [
            `**Type:** ${TYPES[t.type]?.label || t.type}`,
            `**Opened by:** <@${t.userId}>`,
            `**Claimed by:** ${t.claimedBy ? `<@${t.claimedBy}>` : 'nobody'}`,
            `**Closed by:** ${interaction.user}`,
          ].join('\n'),
        })],
        files: [file],
      });
    }
  }

  const opener = await interaction.client.users.fetch(t.userId).catch(() => null);
  if (opener) {
    await opener.send({
      embeds: [baseEmbed({ title: `🎫 Your ${config.brand.short} ticket was closed`, description: `Ticket #${t.number} has been closed by staff. Your transcript is attached.` })],
      files: [new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: `ticket-${t.number}.txt` })],
    }).catch(() => null);
  }

  store.db.ticketLog.unshift({
    number: t.number,
    type: t.type,
    userId: t.userId,
    claimedBy: t.claimedBy,
    closedBy: interaction.user.id,
    closedByName: interaction.member?.displayName || interaction.user.username,
    at: Date.now(),
  });
  store.db.ticketLog = store.db.ticketLog.slice(0, 300);
  delete store.db.tickets[interaction.channel.id];
  store.save();
  setTimeout(() => interaction.channel.delete().catch(() => null), 5000);
  return undefined;
}

// --------------------------------------------------------- component handlers
module.exports.handleSelect = async (interaction) => {
  if (interaction.customId !== 'ticket:open') return false;
  await openTicket(interaction, interaction.values[0]);
  return true;
};

module.exports.handleButton = async (interaction) => {
  if (!interaction.customId.startsWith('ticket:')) return false;
  const action = interaction.customId.split(':')[1];
  const t = store.db.tickets[interaction.channel.id];
  if (!t) {
    await interaction.reply({ embeds: [errEmbed('This ticket is no longer tracked (the bot may have restarted). Delete the channel manually.')], flags: MessageFlags.Ephemeral });
    return true;
  }
  if (!isStaff(interaction.member) && action === 'claim') {
    await interaction.reply({ embeds: [errEmbed('Only staff can claim tickets.')], flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === 'claim') {
    if (t.claimedBy) {
      await interaction.reply({ embeds: [errEmbed(`Already claimed by <@${t.claimedBy}>.`)], flags: MessageFlags.Ephemeral });
      return true;
    }
    t.claimedBy = interaction.user.id;
    store.save();
    await interaction.reply({ embeds: [okEmbed(`${interaction.user} has claimed this ticket and will help you.`, '🙋 Ticket Claimed')] });
    return true;
  }

  if (action === 'close') {
    if (!isStaff(interaction.member) && interaction.user.id !== t.userId) {
      await interaction.reply({ embeds: [errEmbed('Only staff or the ticket author can close this.')], flags: MessageFlags.Ephemeral });
      return true;
    }
    await closeTicket(interaction);
    return true;
  }
  return false;
};
