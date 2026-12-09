// Session commands: SSU, SSD, SSE, SSU votes, reinvite, session status.

const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
} = require('discord.js');
const config = require('../config');
const store = require('../store');
const { baseEmbed, okEmbed, errEmbed, isStaff, channelId, roleId } = require('../lib');

function sessionChannel(interaction) {
  const id = channelId('sessionChannel');
  return id ? interaction.guild.channels.cache.get(id) || interaction.channel : interaction.channel;
}

const ping = () => (roleId('sessionPingRole') ? `<@&${roleId('sessionPingRole')}>` : '@here');

const linkRow = () =>
  new ActionRowBuilder().addComponents(
    new ButtonBuilder().setLabel('Join the Discord').setStyle(ButtonStyle.Link).setURL(config.brand.invite),
  );

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('ssu')
      .setDescription('Announce a Server Start Up (session is live)')
      .addStringOption((o) => o.setName('code').setDescription('ERLC private server code').setRequired(false))
      .addStringOption((o) => o.setName('note').setDescription('Extra info (peacetime, event, etc.)').setRequired(false)),
    async execute(interaction) {
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('You need a staff role to start a session.')], flags: MessageFlags.Ephemeral });
      const code = interaction.options.getString('code') || process.env.ERLC_SERVER_CODE || 'TSRP';
      const note = interaction.options.getString('note');

      const db = store.db;
      db.session = { active: true, startedBy: interaction.user.id, startedAt: Date.now() };
      store.save();

      const embed = baseEmbed({
        title: '🚨 Server Start Up — Session Live',
        description: [
          `**${config.brand.name}** is now **ONLINE**. Hop in and roleplay!`,
          '',
          `**Server code:** \`${code}\``,
          `**Started by:** ${interaction.user}`,
          note ? `**Notes:** ${note}` : null,
          '',
          '> Read the rules before joining. Low-quality RP, FRP and VDM will be dealt with.',
        ].filter(Boolean).join('\n'),
      });
      if (config.brand.banner) embed.setImage(config.brand.banner);

      const ch = sessionChannel(interaction);
      await ch.send({ content: ping(), embeds: [embed], components: [linkRow()] });
      return interaction.reply({ embeds: [okEmbed(`SSU posted in ${ch}.`)], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('ssd')
      .setDescription('Announce a Server Shut Down (session over)')
      .addStringOption((o) => o.setName('reason').setDescription('Why the session is ending').setRequired(false)),
    async execute(interaction) {
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('You need a staff role to shut down a session.')], flags: MessageFlags.Ephemeral });
      const reason = interaction.options.getString('reason');

      const db = store.db;
      const started = db.session.startedAt;
      db.session = { active: false, startedBy: null, startedAt: null };
      store.save();

      const embed = baseEmbed({
        title: '🛑 Server Shut Down',
        color: config.brand.danger,
        description: [
          `**${config.brand.name}** has ended this session. Thank you for playing!`,
          '',
          reason ? `**Reason:** ${reason}` : null,
          started ? `**Session length:** <t:${Math.floor(started / 1000)}:R> until now` : null,
          `**Shut down by:** ${interaction.user}`,
          '',
          '> Keep an eye on the session channel for the next SSU.',
        ].filter(Boolean).join('\n'),
      });

      const ch = sessionChannel(interaction);
      await ch.send({ content: ping(), embeds: [embed] });
      return interaction.reply({ embeds: [okEmbed(`SSD posted in ${ch}.`)], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('sse')
      .setDescription('Announce a Session Early End / Session Ending soon')
      .addStringOption((o) => o.setName('reason').setDescription('Reason for ending early').setRequired(true)),
    async execute(interaction) {
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });
      const embed = baseEmbed({
        title: '⚠️ Session Ending',
        color: config.brand.warn,
        description: [
          `The current **${config.brand.short}** session is being ended.`,
          '',
          `**Reason:** ${interaction.options.getString('reason')}`,
          `**Ended by:** ${interaction.user}`,
        ].join('\n'),
      });
      const ch = sessionChannel(interaction);
      await ch.send({ content: ping(), embeds: [embed] });
      return interaction.reply({ embeds: [okEmbed(`Posted in ${ch}.`)], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('ssuvote')
      .setDescription('Start an SSU vote — session starts when enough people react')
      .addIntegerOption((o) => o.setName('votes').setDescription('Votes needed (default from config)').setMinValue(1).setMaxValue(200))
      .addStringOption((o) => o.setName('note').setDescription('Extra info shown on the vote')),
    async execute(interaction) {
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });
      const needed = interaction.options.getInteger('votes') || config.session.defaultVotes;
      const note = interaction.options.getString('note');

      const embed = baseEmbed({
        title: '🗳️ SSU Vote',
        description: [
          `We need **${needed}** votes to start a **${config.brand.short}** session.`,
          '',
          '**Votes:** 0' + `/${needed}`,
          note ? `\n**Notes:** ${note}` : null,
          '\n> Press **Vote** below. Vote only if you will actually join.',
        ].filter(Boolean).join('\n'),
      });

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ssuvote:${needed}`).setLabel(`Vote (0/${needed})`).setStyle(ButtonStyle.Success).setEmoji('✅'),
      );

      const ch = sessionChannel(interaction);
      await ch.send({ content: ping(), embeds: [embed], components: [row] });
      return interaction.reply({ embeds: [okEmbed(`SSU vote started in ${ch} (${needed} votes needed).`)], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('reinvite')
      .setDescription('Post a re-invite / rejoin message for the current session')
      .addStringOption((o) => o.setName('code').setDescription('ERLC private server code')),
    async execute(interaction) {
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });
      const code = interaction.options.getString('code') || process.env.ERLC_SERVER_CODE || 'TSRP';
      const embed = baseEmbed({
        title: '🔁 Re-Invite',
        description: `The session is still running — rejoin now!\n\n**Server code:** \`${code}\``,
      });
      const ch = sessionChannel(interaction);
      await ch.send({ content: ping(), embeds: [embed], components: [linkRow()] });
      return interaction.reply({ embeds: [okEmbed(`Re-invite posted in ${ch}.`)], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('session')
      .setDescription('Show whether a session is currently marked active'),
    async execute(interaction) {
      const s = store.db.session;
      const embed = s.active
        ? baseEmbed({
          title: '🟢 Session Active',
          color: config.brand.success,
          description: `Started by <@${s.startedBy}> <t:${Math.floor(s.startedAt / 1000)}:R>.`,
        })
        : baseEmbed({ title: '🔴 No Active Session', description: 'There is no session running right now.' });
      return interaction.reply({ embeds: [embed] });
    },
  },
];

// ---- Button handler for SSU votes (exported for index.js) --------------------
const voteState = new Map(); // messageId -> Set<userId>

module.exports.handleButton = async (interaction) => {
  if (!interaction.customId.startsWith('ssuvote:')) return false;
  const needed = parseInt(interaction.customId.split(':')[1], 10) || config.session.defaultVotes;
  const set = voteState.get(interaction.message.id) || new Set();

  if (set.has(interaction.user.id)) {
    set.delete(interaction.user.id);
  } else {
    set.add(interaction.user.id);
  }
  voteState.set(interaction.message.id, set);

  const count = set.size;
  const reached = count >= needed;

  const embed = baseEmbed({
    title: reached ? '🗳️ SSU Vote — Reached!' : '🗳️ SSU Vote',
    color: reached ? config.brand.success : config.brand.color,
    description: [
      reached
        ? `**${count}/${needed}** votes reached — a session should start soon!`
        : `We need **${needed}** votes to start a **${config.brand.short}** session.`,
      '',
      `**Votes:** ${count}/${needed}`,
      count ? `\n${[...set].map((id) => `<@${id}>`).slice(0, 25).join(', ')}` : null,
    ].filter(Boolean).join('\n'),
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ssuvote:${needed}`)
      .setLabel(reached ? `Reached (${count}/${needed})` : `Vote (${count}/${needed})`)
      .setStyle(reached ? ButtonStyle.Secondary : ButtonStyle.Success)
      .setEmoji('✅'),
  );

  await interaction.update({ embeds: [embed], components: [row] });

  if (reached && !interaction.message.__notified) {
    interaction.message.__notified = true;
    await interaction.channel.send({
      content: roleId('staffRole') ? `<@&${roleId('staffRole')}>` : '',
      embeds: [okEmbed(`SSU vote hit **${count}/${needed}** — staff, please start the session.`, '🗳️ Vote Reached')],
    });
  }
  return true;
};
