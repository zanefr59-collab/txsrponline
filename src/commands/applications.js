// Staff / department applications.
// /applicationpanel posts a dropdown -> member picks a position -> modal form
// -> answers go to the review channel with Accept / Deny buttons -> applicant
// is DM'd the outcome and (on accept) given the position's role.

const {
  SlashCommandBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder,
  ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags,
} = require('discord.js');
const config = require('../config');
const store = require('../store');
const { baseEmbed, okEmbed, errEmbed, isStaff, isAdmin, channelId, roleId } = require('../lib');

// Positions. Each has up to 5 questions (Discord's modal limit) and an
// optional role granted on acceptance via env var.
const POSITIONS = {
  staff: {
    label: 'Staff Team (Moderator)',
    emoji: '🛡️',
    description: 'Moderate the Discord and in-game sessions',
    roleEnv: 'APP_ROLE_STAFF',
    questions: [
      { id: 'age', label: 'How old are you?', style: 'short', max: 20 },
      { id: 'timezone', label: 'Timezone + hours you can be active weekly', style: 'short', max: 100 },
      { id: 'experience', label: 'Past staff experience (servers, ranks, how long)', style: 'long', max: 900 },
      { id: 'scenario', label: 'A player is RDMing in session. What do you do?', style: 'long', max: 900 },
      { id: 'why', label: 'Why should TSRP pick you?', style: 'long', max: 900 },
    ],
  },
  thp: {
    label: 'Texas Highway Patrol',
    emoji: '🚔',
    description: 'State troopers — traffic enforcement and pursuits',
    roleEnv: 'APP_ROLE_THP',
    questions: [
      { id: 'username', label: 'Your Roblox username', style: 'short', max: 50 },
      { id: 'experience', label: 'LEO roleplay experience', style: 'long', max: 900 },
      { id: 'pursuit', label: 'Explain a 10-80 pursuit and when you terminate it', style: 'long', max: 900 },
      { id: 'tencodes', label: 'What do 10-50, 10-13 and Signal 100 mean?', style: 'long', max: 600 },
      { id: 'activity', label: 'How active can you be weekly?', style: 'short', max: 100 },
    ],
  },
  sheriff: {
    label: "Sheriff's Office",
    emoji: '⭐',
    description: 'County patrol, jail and civil process',
    roleEnv: 'APP_ROLE_SHERIFF',
    questions: [
      { id: 'username', label: 'Your Roblox username', style: 'short', max: 50 },
      { id: 'experience', label: 'LEO roleplay experience', style: 'long', max: 900 },
      { id: 'scenario', label: 'How do you handle a domestic disturbance call?', style: 'long', max: 900 },
      { id: 'why', label: 'Why the Sheriff\'s Office over another department?', style: 'long', max: 600 },
      { id: 'activity', label: 'How active can you be weekly?', style: 'short', max: 100 },
    ],
  },
  pd: {
    label: 'Police Department',
    emoji: '👮',
    description: 'City patrol and response',
    roleEnv: 'APP_ROLE_PD',
    questions: [
      { id: 'username', label: 'Your Roblox username', style: 'short', max: 50 },
      { id: 'experience', label: 'LEO roleplay experience', style: 'long', max: 900 },
      { id: 'scenario', label: 'Walk through a felony traffic stop', style: 'long', max: 900 },
      { id: 'why', label: 'Why do you want to join TSRP PD?', style: 'long', max: 600 },
      { id: 'activity', label: 'How active can you be weekly?', style: 'short', max: 100 },
    ],
  },
  fire: {
    label: 'Fire / EMS',
    emoji: '🚑',
    description: 'Fire suppression and medical response',
    roleEnv: 'APP_ROLE_FIRE',
    questions: [
      { id: 'username', label: 'Your Roblox username', style: 'short', max: 50 },
      { id: 'experience', label: 'Fire or EMS roleplay experience', style: 'long', max: 900 },
      { id: 'scenario', label: 'How do you work a multi-car MVA with entrapment?', style: 'long', max: 900 },
      { id: 'why', label: 'Why Fire / EMS?', style: 'long', max: 600 },
      { id: 'activity', label: 'How active can you be weekly?', style: 'short', max: 100 },
    ],
  },
  dot: {
    label: 'Department of Transportation',
    emoji: '🚧',
    description: 'Road closures, tows and scene safety',
    roleEnv: 'APP_ROLE_DOT',
    questions: [
      { id: 'username', label: 'Your Roblox username', style: 'short', max: 50 },
      { id: 'experience', label: 'DOT or tow roleplay experience', style: 'long', max: 900 },
      { id: 'scenario', label: 'How do you set up a lane closure safely?', style: 'long', max: 900 },
      { id: 'activity', label: 'How active can you be weekly?', style: 'short', max: 100 },
    ],
  },
};

const reviewChannelId = () => channelId('applicationChannel') || channelId('staffLogChannel');

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('applicationpanel')
      .setDescription('Post the TSRP application panel')
      .addChannelOption((o) => o.setName('channel').setDescription('Where to post it (default: the applications channel)')),
    async execute(interaction) {
      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });
      if (!reviewChannelId()) {
        return interaction.reply({ embeds: [errEmbed('No application review channel yet — run `/setup` first, or `/setchannel feature:Application review`.')], flags: MessageFlags.Ephemeral });
      }
      const target = interaction.options.getChannel('channel')
        || interaction.guild.channels.cache.get(channelId('applicationPanelChannel'))
        || interaction.channel;
      await target.send(applicationPanelPayload());
      return interaction.reply({ embeds: [okEmbed(`Application panel posted in ${target}.`)], flags: MessageFlags.Ephemeral });
    },
  },

  {
    data: new SlashCommandBuilder()
      .setName('applications')
      .setDescription('Manage applications')
      .addSubcommand((s) => s.setName('open').setDescription('Open applications for a position')
        .addStringOption((o) => o.setName('position').setDescription('Position').setRequired(true)
          .addChoices(...Object.entries(POSITIONS).map(([v, p]) => ({ name: p.label, value: v })))))
      .addSubcommand((s) => s.setName('close').setDescription('Close applications for a position')
        .addStringOption((o) => o.setName('position').setDescription('Position').setRequired(true)
          .addChoices(...Object.entries(POSITIONS).map(([v, p]) => ({ name: p.label, value: v })))))
      .addSubcommand((s) => s.setName('pending').setDescription('List applications still waiting on review'))
      .addSubcommand((s) => s.setName('view').setDescription('View one application by ID')
        .addIntegerOption((o) => o.setName('id').setDescription('Application ID').setRequired(true)))
      .addSubcommand((s) => s.setName('status').setDescription('Check your own applications')),

    async execute(interaction) {
      const db = store.db;
      const sub = interaction.options.getSubcommand();

      if (sub === 'status') {
        const mine = Object.entries(db.applications).filter(([, a]) => a.userId === interaction.user.id);
        if (!mine.length) return interaction.reply({ embeds: [baseEmbed({ title: '📝 Your Applications', description: 'You have not applied for anything yet.' })], flags: MessageFlags.Ephemeral });
        return interaction.reply({
          embeds: [baseEmbed({
            title: '📝 Your Applications',
            description: mine.map(([id, a]) => `**#${id}** ${POSITIONS[a.position]?.label || a.position} — **${a.status}** <t:${Math.floor(a.at / 1000)}:R>`).join('\n'),
          })],
          flags: MessageFlags.Ephemeral,
        });
      }

      if (!isStaff(interaction.member)) return interaction.reply({ embeds: [errEmbed('Staff only.')], flags: MessageFlags.Ephemeral });

      if (sub === 'pending') {
        const pending = Object.entries(db.applications).filter(([, a]) => a.status === 'pending');
        if (!pending.length) return interaction.reply({ embeds: [okEmbed('No applications waiting. Inbox zero.')] });
        return interaction.reply({
          embeds: [baseEmbed({
            title: `📥 Pending Applications (${pending.length})`,
            description: pending.map(([id, a]) => `**#${id}** <@${a.userId}> — ${POSITIONS[a.position]?.label || a.position} • <t:${Math.floor(a.at / 1000)}:R>`).join('\n').slice(0, 4000),
          })],
        });
      }

      if (sub === 'view') {
        const id = interaction.options.getInteger('id');
        const a = db.applications[id];
        if (!a) return interaction.reply({ embeds: [errEmbed(`No application #${id}.`)], flags: MessageFlags.Ephemeral });
        return interaction.reply({ embeds: [applicationEmbed(id, a)] });
      }

      // open / close
      if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });
      const pos = interaction.options.getString('position');
      db.appsOpen[pos] = sub === 'open';
      store.save();
      return interaction.reply({ embeds: [okEmbed(`Applications for **${POSITIONS[pos].label}** are now **${sub === 'open' ? 'OPEN' : 'CLOSED'}**.`)] });
    },
  },
];

/** The application panel message — used by /applicationpanel and by /setup. */
function applicationPanelPayload() {
  const db = store.db;
  const embed = baseEmbed({
    title: `📝 ${config.brand.name} — Applications`,
    description: [
      'Pick a position below to open the application form. Answer honestly — one-word answers get denied.',
      '',
      Object.entries(POSITIONS).map(([k, p]) => `${p.emoji} **${p.label}**${db.appsOpen[k] === false ? ' — *closed*' : ''}\n> ${p.description}`).join('\n'),
      '',
      '> You can only have one pending application per position. Staff review these as fast as they can.',
    ].join('\n'),
  });
  if (config.brand.banner) embed.setImage(config.brand.banner);
  const menu = new StringSelectMenuBuilder()
    .setCustomId('app:pick')
    .setPlaceholder('Select a position to apply for…')
    .addOptions(Object.entries(POSITIONS).map(([value, p]) => ({
      label: p.label, value, description: p.description.slice(0, 95), emoji: p.emoji,
    })));
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] };
}
module.exports.applicationPanelPayload = applicationPanelPayload;

// -------------------------------------------------------------------- helpers

function applicationEmbed(id, a) {
  const p = POSITIONS[a.position];
  const embed = baseEmbed({
    title: `${p?.emoji || '📝'} Application #${id} — ${p?.label || a.position}`,
    color: a.status === 'accepted' ? config.brand.success : a.status === 'denied' ? config.brand.danger : config.brand.color,
    description: [
      `**Applicant:** <@${a.userId}>`,
      `**Status:** ${a.status}${a.reviewedBy ? ` by <@${a.reviewedBy}>` : ''}`,
      `**Submitted:** <t:${Math.floor(a.at / 1000)}:F>`,
      a.note ? `**Review note:** ${a.note}` : null,
    ].filter(Boolean).join('\n'),
  });
  for (const q of (p?.questions || [])) {
    const value = a.answers[q.id];
    if (value) embed.addFields({ name: q.label.slice(0, 250), value: String(value).slice(0, 1020) });
  }
  return embed;
}

// ---------------------------------------------------------- select -> modal
module.exports.handleSelect = async (interaction) => {
  if (interaction.customId !== 'app:pick') return false;
  const key = interaction.values[0];
  const p = POSITIONS[key];
  const db = store.db;

  if (db.appsOpen[key] === false) {
    await interaction.reply({ embeds: [errEmbed(`Applications for **${p.label}** are currently closed. Watch the announcements for when they reopen.`)], flags: MessageFlags.Ephemeral });
    return true;
  }
  const dupe = Object.values(db.applications).find((a) => a.userId === interaction.user.id && a.position === key && a.status === 'pending');
  if (dupe) {
    await interaction.reply({ embeds: [errEmbed(`You already have a **pending** application for ${p.label}. Wait for staff to review it.`)], flags: MessageFlags.Ephemeral });
    return true;
  }

  const modal = new ModalBuilder().setCustomId(`app:submit:${key}`).setTitle(`${p.label}`.slice(0, 45));
  for (const q of p.questions.slice(0, 5)) {
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(q.id)
        .setLabel(q.label.slice(0, 45))
        .setStyle(q.style === 'long' ? TextInputStyle.Paragraph : TextInputStyle.Short)
        .setMaxLength(q.max)
        .setRequired(true),
    ));
  }
  await interaction.showModal(modal);
  return true;
};

// --------------------------------------------------------- modal -> review
module.exports.handleModal = async (interaction) => {
  if (!interaction.customId.startsWith('app:submit:')) return false;
  const key = interaction.customId.split(':')[2];
  const p = POSITIONS[key];
  if (!p) return false;

  const answers = {};
  for (const q of p.questions.slice(0, 5)) {
    answers[q.id] = interaction.fields.getTextInputValue(q.id);
  }

  const id = store.nextApp();
  store.db.applications[id] = {
    userId: interaction.user.id,
    position: key,
    answers,
    status: 'pending',
    reviewedBy: null,
    at: Date.now(),
  };
  store.save();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`app:accept:${id}`).setLabel('Accept').setStyle(ButtonStyle.Success).setEmoji('✅'),
    new ButtonBuilder().setCustomId(`app:deny:${id}`).setLabel('Deny').setStyle(ButtonStyle.Danger).setEmoji('❌'),
  );

  const ch = await interaction.client.channels.fetch(reviewChannelId()).catch(() => null);
  if (ch?.isTextBased()) {
    await ch.send({
      content: roleId('adminRole') ? `<@&${roleId('adminRole')}>` : '',
      embeds: [applicationEmbed(id, store.db.applications[id])],
      components: [row],
    });
  }

  await interaction.reply({
    embeds: [okEmbed(`Your **${p.label}** application (#${id}) has been submitted. You'll get a DM when staff review it — make sure your DMs are open.`, '📝 Application Submitted')],
    flags: MessageFlags.Ephemeral,
  });
  return true;
};

// ------------------------------------------------------- accept / deny buttons
module.exports.handleButton = async (interaction) => {
  if (!interaction.customId.startsWith('app:')) return false;
  const [, action, idRaw] = interaction.customId.split(':');
  if (action !== 'accept' && action !== 'deny') return false;

  if (!isAdmin(interaction.member)) {
    await interaction.reply({ embeds: [errEmbed('Only admins can review applications.')], flags: MessageFlags.Ephemeral });
    return true;
  }

  const id = idRaw;
  const a = store.db.applications[id];
  if (!a) {
    await interaction.reply({ embeds: [errEmbed('That application is no longer stored.')], flags: MessageFlags.Ephemeral });
    return true;
  }
  if (a.status !== 'pending') {
    await interaction.reply({ embeds: [errEmbed(`Application #${id} was already **${a.status}**${a.reviewedBy ? ` by <@${a.reviewedBy}>` : ''}.`)], flags: MessageFlags.Ephemeral });
    return true;
  }

  a.status = action === 'accept' ? 'accepted' : 'denied';
  a.reviewedBy = interaction.user.id;
  store.save();

  const p = POSITIONS[a.position];

  // Give the position role on accept, if one is configured.
  let roleNote = '';
  if (action === 'accept' && p?.roleEnv && process.env[p.roleEnv]) {
    const member = await interaction.guild.members.fetch(a.userId).catch(() => null);
    if (member) {
      const added = await member.roles.add(process.env[p.roleEnv]).then(() => true).catch(() => false);
      roleNote = added ? `\n**Role granted:** <@&${process.env[p.roleEnv]}>` : '\n*(could not add the role — check my role position)*';
    }
  }

  const dm = baseEmbed({
    title: action === 'accept' ? `✅ Accepted — ${p?.label || a.position}` : `❌ Denied — ${p?.label || a.position}`,
    color: action === 'accept' ? config.brand.success : config.brand.danger,
    description: action === 'accept'
      ? `Congratulations! Your **${p?.label}** application at **${config.brand.name}** was accepted.\n\nCheck the server for your new role and training info.`
      : `Your **${p?.label}** application at **${config.brand.name}** was denied this time.\n\nYou're welcome to reapply later — put more detail into your answers and get some more time in sessions first.`,
  });
  const user = await interaction.client.users.fetch(a.userId).catch(() => null);
  if (user) await user.send({ embeds: [dm] }).catch(() => null);

  const updated = applicationEmbed(id, a);
  if (roleNote) updated.setDescription(`${updated.data.description}${roleNote}`);
  await interaction.update({ embeds: [updated], components: [] });
  await interaction.followUp({
    embeds: [okEmbed(`Application #${id} marked **${a.status}**.${user ? '' : ' (Could not DM the applicant.)'}`)],
    flags: MessageFlags.Ephemeral,
  });
  return true;
};
