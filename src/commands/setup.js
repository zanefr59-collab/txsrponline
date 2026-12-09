// One-command server setup.
// /setup builds the TSRP category + channels and remembers their IDs, so every
// other command (sessions, logs, tickets, applications, changelog) posts to the
// right place with no env vars to fill in.

const {
  SlashCommandBuilder, ChannelType, PermissionFlagsBits, MessageFlags,
} = require('discord.js');
const config = require('../config');
const store = require('../store');
const { baseEmbed, okEmbed, errEmbed, channelId, roleId, roleConfig } = require('../lib');
const persist = require('../persist');

// key -> { name, topic, staffOnly }
const CHANNELS = {
  sessionChannel: { name: 'sessions', topic: 'SSU / SSD announcements and session votes', staffOnly: false },
  changelogChannel: { name: 'server-updates', topic: 'Updates published to the TSRP website', staffOnly: false },
  ticketPanelChannel: { name: 'support', topic: 'Open a ticket with the staff team', staffOnly: false },
  applicationPanelChannel: { name: 'applications', topic: 'Apply for staff or a department', staffOnly: false },
  rolePanelChannel: { name: 'get-roles', topic: 'Pick your own roles', staffOnly: false },
  staffLogChannel: { name: 'staff-logs', topic: 'Promotions, demotions, strikes, LOA', staffOnly: true },
  modLogChannel: { name: 'mod-logs', topic: 'Warns, kicks, bans, timeouts, in-game commands', staffOnly: true },
  shiftLogChannel: { name: 'shift-logs', topic: 'Staff clocking in and out', staffOnly: true },
  transcriptChannel: { name: 'ticket-transcripts', topic: 'Closed ticket transcripts', staffOnly: true },
  applicationChannel: { name: 'application-review', topic: 'Submitted applications awaiting review', staffOnly: true },
  promotionChannel: { name: 'promotions', topic: 'Staff promotion announcements', staffOnly: false },
  activityChannel: { name: 'activity-checks', topic: 'Staff activity checks', staffOnly: true },
  loaChannel: { name: 'leave-of-absence', topic: 'LOA requests', staffOnly: true },
};

const ROLE_KEYS = {
  staff: 'staffRole',
  moderator: 'modRole',
  admin: 'adminRole',
  management: 'managementRole',
  'session ping': 'sessionPingRole',
  'ticket support': 'ticketSupportRole',
  loa: 'loaRole',
};

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('setup')
      .setDescription('Create the TSRP channels and wire every command to them')
      .addRoleOption((o) => o.setName('staff_role').setDescription('Role that can use staff commands'))
      .addRoleOption((o) => o.setName('admin_role').setDescription('Role that can use admin commands'))
      .addBooleanOption((o) => o.setName('post_panels').setDescription('Also post the ticket, application and role panels (default: true)'))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

    async execute(interaction) {
      if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ embeds: [errEmbed('You need **Manage Server** to run setup.')], flags: MessageFlags.Ephemeral });
      }
      const me = interaction.guild.members.me;
      if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
        return interaction.reply({ embeds: [errEmbed('I need the **Manage Channels** permission to build the channels.')], flags: MessageFlags.Ephemeral });
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const db = store.db;
      db.settings = db.settings || { channels: {}, roles: {} };
      db.settings.channels = db.settings.channels || {};
      db.settings.roles = db.settings.roles || {};

      // Roles first, so the staff-only channels can be locked to them.
      const staffRole = interaction.options.getRole('staff_role');
      const adminRole = interaction.options.getRole('admin_role');
      if (staffRole) db.settings.roles.staffRole = staffRole.id;
      if (adminRole) db.settings.roles.adminRole = adminRole.id;
      const staffId = roleId('staffRole');

      const created = [];
      const reused = [];

      // Category
      let category = null;
      const existingCat = interaction.guild.channels.cache.find(
        (c) => c.type === ChannelType.GuildCategory && c.name.toUpperCase().includes('TSRP'),
      );
      if (existingCat) {
        category = existingCat;
      } else {
        category = await interaction.guild.channels.create({
          name: 'TSRP SYSTEM',
          type: ChannelType.GuildCategory,
        }).catch(() => null);
      }

      // Ticket category (separate, so tickets don't clutter the system category)
      if (!channelId('ticketCategory')) {
        const tc = await interaction.guild.channels.create({
          name: 'TICKETS',
          type: ChannelType.GuildCategory,
          permissionOverwrites: [{ id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] }],
        }).catch(() => null);
        if (tc) {
          db.settings.channels.ticketCategory = tc.id;
          created.push('TICKETS (category)');
        }
      }

      for (const [key, spec] of Object.entries(CHANNELS)) {
        const already = channelId(key);
        if (already && interaction.guild.channels.cache.has(already)) {
          reused.push(`<#${already}>`);
          continue;
        }
        const overwrites = spec.staffOnly
          ? [
            { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            ...(staffId ? [{ id: staffId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }] : []),
            { id: me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
          ]
          : undefined;

        const ch = await interaction.guild.channels.create({
          name: spec.name,
          type: ChannelType.GuildText,
          parent: category?.id,
          topic: spec.topic,
          permissionOverwrites: overwrites,
        }).catch(() => null);

        if (ch) {
          db.settings.channels[key] = ch.id;
          created.push(`<#${ch.id}>`);
        }
      }
      store.save();
      await persist.backup(interaction.client);

      // Post the panels so the server is usable immediately.
      const postPanels = interaction.options.getBoolean('post_panels') ?? true;
      const posted = [];
      if (postPanels) {
        const ticketCh = interaction.guild.channels.cache.get(channelId('ticketPanelChannel'));
        const appCh = interaction.guild.channels.cache.get(channelId('applicationPanelChannel'));
        if (ticketCh) {
          const { ticketPanelPayload } = require('./tickets');
          await ticketCh.send(ticketPanelPayload()).catch(() => null);
          posted.push(`ticket panel → ${ticketCh}`);
        }
        if (appCh) {
          const { applicationPanelPayload } = require('./applications');
          await appCh.send(applicationPanelPayload()).catch(() => null);
          posted.push(`application panel → ${appCh}`);
        }
      }

      const embed = baseEmbed({
        title: '✅ TSRP Setup Complete',
        color: config.brand.success,
        description: [
          created.length ? `**Created:** ${created.join(', ')}` : null,
          reused.length ? `**Already set:** ${reused.join(', ')}` : null,
          posted.length ? `**Posted:** ${posted.join(', ')}` : null,
          '',
          '**Everything now routes automatically:**',
          '• `/ssu` `/ssd` `/ssuvote` → sessions',
          '• warns, kicks, bans, `/ingame` → mod-logs',
          '• `/shift start` `/shift end` → shift-logs',
          '• strikes, promotions, LOA → staff-logs',
          '• closed tickets → ticket-transcripts',
          '• applications → application-review',
          '• `/changelog post` → server-updates **and the website**',
          '',
          staffId ? null : '⚠️ No staff role set. Run `/setrole tier:Staff role:@YourRole` so staff commands are limited to your team — right now anyone with **Manage Server** can use them.',
        ].filter(Boolean).join('\n'),
      });
      return interaction.editReply({ embeds: [embed] });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('setchannel')
      .setDescription('Point one feature at a specific channel')
      .addStringOption((o) => o.setName('feature').setDescription('What to route').setRequired(true)
        .addChoices(
          { name: 'Sessions (SSU/SSD)', value: 'sessionChannel' },
          { name: 'Mod logs', value: 'modLogChannel' },
          { name: 'Staff logs', value: 'staffLogChannel' },
          { name: 'Shift logs', value: 'shiftLogChannel' },
          { name: 'Ticket transcripts', value: 'transcriptChannel' },
          { name: 'Ticket category', value: 'ticketCategory' },
          { name: 'Application review', value: 'applicationChannel' },
          { name: 'Promotions', value: 'promotionChannel' },
          { name: 'Activity checks', value: 'activityChannel' },
          { name: 'LOA', value: 'loaChannel' },
          { name: 'Website updates', value: 'changelogChannel' },
        ))
      .addChannelOption((o) => o.setName('channel').setDescription('Channel to use').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

    async execute(interaction) {
      if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ embeds: [errEmbed('Manage Server permission required.')], flags: MessageFlags.Ephemeral });
      }
      const db = store.db;
      db.settings = db.settings || { channels: {}, roles: {} };
      db.settings.channels = db.settings.channels || {};
      const feature = interaction.options.getString('feature');
      const ch = interaction.options.getChannel('channel');
      db.settings.channels[feature] = ch.id;
      store.save();
      await persist.backup(interaction.client);
      return interaction.reply({ embeds: [okEmbed(`**${feature}** now posts to ${ch}.`)], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('setrole')
      .setDescription('Choose which roles count as staff, mod, admin or management')
      .addSubcommand((s) => s.setName('add').setDescription('Add one role to a tier (repeat for more)')
        .addStringOption((o) => o.setName('tier').setDescription('Permission tier').setRequired(true)
          .addChoices(...Object.keys(ROLE_KEYS).map((k) => ({ name: k, value: k }))))
        .addRoleOption((o) => o.setName('role').setDescription('Role to add').setRequired(true)))
      .addSubcommand((s) => s.setName('above').setDescription('Tier = this role and every role ranked above it')
        .addStringOption((o) => o.setName('tier').setDescription('Permission tier').setRequired(true)
          .addChoices(...Object.keys(ROLE_KEYS).map((k) => ({ name: k, value: k }))))
        .addRoleOption((o) => o.setName('role').setDescription('Lowest role that counts').setRequired(true)))
      .addSubcommand((s) => s.setName('remove').setDescription('Remove one role from a tier')
        .addStringOption((o) => o.setName('tier').setDescription('Permission tier').setRequired(true)
          .addChoices(...Object.keys(ROLE_KEYS).map((k) => ({ name: k, value: k }))))
        .addRoleOption((o) => o.setName('role').setDescription('Role to remove').setRequired(true)))
      .addSubcommand((s) => s.setName('clear').setDescription('Clear every role from a tier')
        .addStringOption((o) => o.setName('tier').setDescription('Permission tier').setRequired(true)
          .addChoices(...Object.keys(ROLE_KEYS).map((k) => ({ name: k, value: k })))))
      .addSubcommand((s) => s.setName('list').setDescription('Show what each tier is set to'))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

    async execute(interaction) {
      if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ embeds: [errEmbed('Manage Server permission required.')], flags: MessageFlags.Ephemeral });
      }
      const db = store.db;
      db.settings = db.settings || { channels: {}, roles: {} };
      db.settings.roles = db.settings.roles || {};
      const sub = interaction.options.getSubcommand();

      const describe = (label, key) => {
        const { ids, above } = roleConfig(key);
        if (above) return `**${label}** → <@&${above}> and every role above it`;
        if (ids.length) return `**${label}** → ${ids.map((id) => `<@&${id}>`).join(', ')}`;
        return `**${label}** → *not set*`;
      };

      if (sub === 'list') {
        return interaction.reply({
          embeds: [baseEmbed({
            title: '🔐 Permission Tiers',
            description: [
              Object.entries(ROLE_KEYS).map(([label, key]) => describe(label, key)).join('\n'),
              '',
              'Add more with `/setrole add`, or cover a whole hierarchy at once with `/setrole above`.',
            ].join('\n'),
          })],
          flags: MessageFlags.Ephemeral,
        });
      }

      const tier = interaction.options.getString('tier');
      const key = ROLE_KEYS[tier];

      if (sub === 'clear') {
        delete db.settings.roles[key];
        store.save();
        await persist.backup(interaction.client);
        return interaction.reply({ embeds: [okEmbed(`Cleared every role from **${tier}**.`)], flags: MessageFlags.Ephemeral });
      }

      const role = interaction.options.getRole('role');

      if (sub === 'above') {
        db.settings.roles[key] = { above: role.id };
        store.save();
        await persist.backup(interaction.client);
        const count = interaction.guild.roles.cache.filter((r) => r.position >= role.position && r.id !== interaction.guild.roles.everyone.id).size;
        return interaction.reply({
          embeds: [okEmbed(`**${tier}** is now ${role} **and every role ranked above it** — ${count} role(s) in total.\n\nMove a role above ${role} in Server Settings and it gets ${tier} access automatically.`)],
          flags: MessageFlags.Ephemeral,
        });
      }

      const current = roleConfig(key);
      let ids = current.above ? [] : [...current.ids];

      if (sub === 'add') {
        if (ids.includes(role.id)) return interaction.reply({ embeds: [errEmbed(`${role} is already in **${tier}**.`)], flags: MessageFlags.Ephemeral });
        ids.push(role.id);
      } else {
        ids = ids.filter((id) => id !== role.id);
      }

      db.settings.roles[key] = ids;
      store.save();
      await persist.backup(interaction.client);
      return interaction.reply({
        embeds: [okEmbed(`${sub === 'add' ? 'Added' : 'Removed'} ${role} ${sub === 'add' ? 'to' : 'from'} **${tier}**.\n\n${describe(tier, key)}`)],
        flags: MessageFlags.Ephemeral,
      });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('settings')
      .setDescription('Show how the bot is currently wired up')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

    async execute(interaction) {
      const chLines = Object.keys(CHANNELS).concat(['ticketCategory']).map((k) => {
        const id = channelId(k);
        return `**${k}** → ${id ? `<#${id}>` : '*not set*'}`;
      });
      const roleLines = Object.entries(ROLE_KEYS).map(([label, key]) => {
        const { ids, above } = roleConfig(key);
        if (above) return `**${label}** → <@&${above}> and above`;
        if (ids.length) return `**${label}** → ${ids.map((id) => `<@&${id}>`).join(', ')}`;
        return `**${label}** → *not set*`;
      });
      return interaction.reply({
        embeds: [baseEmbed({
          title: '⚙️ TSRP Bot Settings',
          description: [
            '**Channels**', chLines.join('\n'),
            '', '**Roles**', roleLines.join('\n'),
            '', `**Website key set:** ${process.env.SITE_API_KEY ? 'yes' : 'no'}`,
            `**ERLC key set:** ${config.erlc.key ? 'yes' : 'no'}`,
          ].join('\n').slice(0, 4000),
        })],
        flags: MessageFlags.Ephemeral,
      });
    },
  },
];
