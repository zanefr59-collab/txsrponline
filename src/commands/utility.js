// Utility + info: ping, help, embed, say, announce, rules, userinfo,
// serverinfo, avatar, poll, suggest, invite, uptime.

const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
} = require('discord.js');
const config = require('../config');
const { baseEmbed, okEmbed, errEmbed, isStaff, isAdmin, dur } = require('../lib');

module.exports = [
  {
    data: new SlashCommandBuilder().setName('ping').setDescription('Check if the bot is alive and its latency'),
    async execute(interaction) {
      return interaction.reply({
        embeds: [baseEmbed({
          title: '🏓 Pong',
          description: `**WebSocket:** ${interaction.client.ws.ping}ms\n**Uptime:** ${dur(interaction.client.uptime)}`,
        })],
      });
    },
  },

  {
    data: new SlashCommandBuilder().setName('help').setDescription('List every command this bot has'),
    async execute(interaction) {
      const embed = baseEmbed({
        title: `📘 ${config.brand.short} Bot Commands`,
        description: `Everything the **${config.brand.name}** bot can do. Staff-only commands are marked.`,
      }).addFields(
        {
          name: '🚨 Sessions',
          value: '`/ssu` *staff* • `/ssd` *staff* • `/sse` *staff* • `/ssuvote` *staff* • `/reinvite` *staff* • `/session`',
        },
        {
          name: '🚔 ERLC Live Info',
          value: '`/erlc server` • `/erlc players` • `/erlc staff` • `/erlc queue` • `/erlc vehicles` • `/erlc logs` *staff*',
        },
        {
          name: '⏱️ Shifts',
          value: '`/shift start` • `/shift end` • `/shift active` • `/shift time` • `/shift leaderboard` • `/shift clear` *admin*',
        },
        {
          name: '🗂️ Staff Management',
          value: '`/promote` *admin* • `/demote` *admin* • `/strike` *admin* • `/strikes view|remove|clear` *admin* • `/activitycheck` *admin* • `/staffinfo` *staff*',
        },
        {
          name: '📒 Roster & LOA',
          value: '`/roster set` *staff* • `/roster remove` *staff* • `/roster view` • `/roster lookup` • `/loa request` • `/loa end` • `/loa list`',
        },
        {
          name: '🛡️ Moderation',
          value: '`/warn` • `/warnings view|remove|clear` • `/kick` • `/ban` *admin* • `/unban` *admin* • `/timeout` • `/untimeout` • `/purge` • `/slowmode` • `/lock` • `/unlock` • `/nickname` • `/massrole` *management*',
        },
        {
          name: '🎫 Tickets',
          value: '`/ticketpanel` *staff* • `/ticket add|remove|rename|close` *staff*',
        },
        {
          name: '📝 Applications',
          value: '`/applicationpanel` *staff* • `/applications pending|view|open|close` *staff* • `/applications status`',
        },
        {
          name: '🎮 In-Game Bridge',
          value: '`/ingame pm|hint|message|kick|jail|load|respawn|weather|time|priority|peacetime` *mod* • `/ingame ban|unban|mod|unmod|raw` *admin*',
        },
        {
          name: '🎛️ Self Roles & Website',
          value: '`/rolepanel create|add|remove|post|list|delete` *admin* • `/changelog post|list|delete` *admin*',
        },
        {
          name: '🧰 Utility',
          value: '`/ping` • `/help` • `/embed` *staff* • `/say` *staff* • `/announce` *staff* • `/poll` *staff* • `/suggest` • `/userinfo` • `/serverinfo` • `/avatar` • `/invite`',
        },
      );
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('Join TSRP').setStyle(ButtonStyle.Link).setURL(config.brand.invite),
      );
      return interaction.reply({ embeds: [embed], components: [row], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('embed')
      .setDescription('Build a custom embed')
      .addStringOption((o) => o.setName('title').setDescription('Embed title').setRequired(true))
      .addStringOption((o) => o.setName('description').setDescription('Body text — use \\n for new lines').setRequired(true))
      .addChannelOption((o) => o.setName('channel').setDescription('Where to send it (default: here)'))
      .addStringOption((o) => o.setName('color').setDescription('Hex colour, e.g. BF0A30'))
      .addStringOption((o) => o.setName('image').setDescription('Big image / banner URL'))
      .addStringOption((o) => o.setName('thumbnail').setDescription('Small thumbnail URL'))
      .addStringOption((o) => o.setName('button_label').setDescription('Optional link button label'))
      .addStringOption((o) => o.setName('button_url').setDescription('Optional link button URL'))
      .addRoleOption((o) => o.setName('ping').setDescription('Role to ping with the message')),
    async execute(interaction) {
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });
      const color = interaction.options.getString('color');
      const embed = baseEmbed({
        title: interaction.options.getString('title'),
        description: interaction.options.getString('description').replace(/\\n/g, '\n'),
        color: color ? parseInt(color.replace('#', ''), 16) : undefined,
      });
      const img = interaction.options.getString('image');
      const thumb = interaction.options.getString('thumbnail');
      if (img) embed.setImage(img);
      if (thumb) embed.setThumbnail(thumb);

      const label = interaction.options.getString('button_label');
      const url = interaction.options.getString('button_url');
      const components = [];
      if (label && url) {
        components.push(new ActionRowBuilder().addComponents(
          new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url),
        ));
      }

      const ch = interaction.options.getChannel('channel') || interaction.channel;
      const ping = interaction.options.getRole('ping');
      await ch.send({ content: ping ? `${ping}` : undefined, embeds: [embed], components });
      return interaction.reply({ embeds: [okEmbed(`Embed sent in ${ch}.`)], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('say')
      .setDescription('Make the bot send a plain message')
      .addStringOption((o) => o.setName('message').setDescription('What to say').setRequired(true))
      .addChannelOption((o) => o.setName('channel').setDescription('Where (default: here)')),
    async execute(interaction) {
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });
      const ch = interaction.options.getChannel('channel') || interaction.channel;
      await ch.send({ content: interaction.options.getString('message').replace(/\\n/g, '\n'), allowedMentions: { parse: [] } });
      return interaction.reply({ embeds: [okEmbed(`Sent in ${ch}.`)], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('announce')
      .setDescription('Post a formatted announcement')
      .addStringOption((o) => o.setName('message').setDescription('Announcement body').setRequired(true))
      .addChannelOption((o) => o.setName('channel').setDescription('Where (default: here)'))
      .addRoleOption((o) => o.setName('ping').setDescription('Role to ping')),
    async execute(interaction) {
      if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });
      const embed = baseEmbed({
        title: `📣 ${config.brand.short} Announcement`,
        description: interaction.options.getString('message').replace(/\\n/g, '\n'),
      });
      if (config.brand.banner) embed.setImage(config.brand.banner);
      embed.addFields({ name: 'Posted by', value: `${interaction.user}` });
      const ch = interaction.options.getChannel('channel') || interaction.channel;
      const ping = interaction.options.getRole('ping');
      await ch.send({ content: ping ? `${ping}` : undefined, embeds: [embed] });
      return interaction.reply({ embeds: [okEmbed(`Announcement sent in ${ch}.`)], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('poll')
      .setDescription('Create a yes/no or multi-option poll')
      .addStringOption((o) => o.setName('question').setDescription('Poll question').setRequired(true))
      .addStringOption((o) => o.setName('options').setDescription('Comma-separated options (leave empty for 👍/👎)')),
    async execute(interaction) {
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });
      const raw = interaction.options.getString('options');
      const emojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
      const opts = raw ? raw.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10) : null;
      const embed = baseEmbed({
        title: '📊 ' + interaction.options.getString('question'),
        description: opts ? opts.map((o, i) => `${emojis[i]} ${o}`).join('\n') : 'React 👍 or 👎 below.',
      }).addFields({ name: 'Started by', value: `${interaction.user}` });
      await interaction.reply({ embeds: [embed], fetchReply: true });
      const msg = await interaction.fetchReply();
      if (opts) {
        for (let i = 0; i < opts.length; i += 1) await msg.react(emojis[i]).catch(() => null);
      } else {
        await msg.react('👍').catch(() => null);
        await msg.react('👎').catch(() => null);
      }
      return undefined;
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('suggest')
      .setDescription('Send a suggestion to the staff team')
      .addStringOption((o) => o.setName('suggestion').setDescription('Your idea').setRequired(true)),
    async execute(interaction) {
      const embed = baseEmbed({
        title: '💡 New Suggestion',
        description: interaction.options.getString('suggestion'),
      }).addFields({ name: 'From', value: `${interaction.user}` });
      const msg = await interaction.channel.send({ embeds: [embed] });
      await msg.react('👍').catch(() => null);
      await msg.react('👎').catch(() => null);
      return interaction.reply({ embeds: [okEmbed('Suggestion posted — thanks!')], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('userinfo')
      .setDescription('Info about a member')
      .addUserOption((o) => o.setName('user').setDescription('Member')),
    async execute(interaction) {
      const user = interaction.options.getUser('user') || interaction.user;
      const member = await interaction.guild.members.fetch(user.id).catch(() => null);
      const embed = baseEmbed({ title: `👤 ${user.tag}` })
        .setThumbnail(user.displayAvatarURL({ size: 256 }))
        .addFields(
          { name: 'User ID', value: `\`${user.id}\``, inline: true },
          { name: 'Account created', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true },
          { name: 'Joined server', value: member ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : '—', inline: true },
          { name: 'Nickname', value: member?.nickname || '—', inline: true },
          { name: 'Top role', value: member ? `${member.roles.highest}` : '—', inline: true },
          { name: `Roles (${member ? member.roles.cache.size - 1 : 0})`, value: member ? ([...member.roles.cache.values()].filter((r) => r.name !== '@everyone').map((r) => `${r}`).join(' ') || '—').slice(0, 1000) : '—' },
        );
      return interaction.reply({ embeds: [embed] });
    },
  },

  {
    data: new SlashCommandBuilder().setName('serverinfo').setDescription('Info about this Discord server'),
    async execute(interaction) {
      const g = interaction.guild;
      await g.members.fetch().catch(() => null);
      const embed = baseEmbed({ title: `🏙️ ${g.name}` })
        .setThumbnail(g.iconURL({ size: 256 }) || null)
        .addFields(
          { name: 'Members', value: `${g.memberCount}`, inline: true },
          { name: 'Humans', value: `${g.members.cache.filter((m) => !m.user.bot).size}`, inline: true },
          { name: 'Bots', value: `${g.members.cache.filter((m) => m.user.bot).size}`, inline: true },
          { name: 'Channels', value: `${g.channels.cache.size}`, inline: true },
          { name: 'Roles', value: `${g.roles.cache.size}`, inline: true },
          { name: 'Boosts', value: `${g.premiumSubscriptionCount || 0} (tier ${g.premiumTier})`, inline: true },
          { name: 'Created', value: `<t:${Math.floor(g.createdTimestamp / 1000)}:D>`, inline: true },
          { name: 'Owner', value: `<@${g.ownerId}>`, inline: true },
        );
      return interaction.reply({ embeds: [embed] });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('avatar')
      .setDescription('Show a member\'s avatar')
      .addUserOption((o) => o.setName('user').setDescription('Member')),
    async execute(interaction) {
      const user = interaction.options.getUser('user') || interaction.user;
      return interaction.reply({
        embeds: [baseEmbed({ title: `🖼️ ${user.tag}` }).setImage(user.displayAvatarURL({ size: 1024 }))],
      });
    },
  },

  {
    data: new SlashCommandBuilder().setName('invite').setDescription('Get the TSRP Discord invite'),
    async execute(interaction) {
      return interaction.reply({
        embeds: [baseEmbed({ title: `🔗 ${config.brand.name}`, description: `Invite your friends: ${config.brand.invite}` })],
        components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder().setLabel('Join TSRP').setStyle(ButtonStyle.Link).setURL(config.brand.invite),
        )],
      });
    },
  },
];
