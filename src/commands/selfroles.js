// Self-assignable role panels.
// /rolepanel create -> /rolepanel add (repeat) -> /rolepanel post
// Panels are stored by id so they keep working after a restart.

const {
  SlashCommandBuilder, ActionRowBuilder, StringSelectMenuBuilder, MessageFlags,
} = require('discord.js');
const config = require('../config');
const store = require('../store');
const { baseEmbed, okEmbed, errEmbed, isAdmin } = require('../lib');

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('rolepanel')
      .setDescription('Build a panel members use to give themselves roles')
      .addSubcommand((s) => s.setName('create').setDescription('Start a new panel')
        .addStringOption((o) => o.setName('title').setDescription('Panel title').setRequired(true))
        .addStringOption((o) => o.setName('description').setDescription('Text above the dropdown').setRequired(true))
        .addStringOption((o) => o.setName('mode').setDescription('How many roles a member can pick')
          .addChoices(
            { name: 'Multiple — toggle any number', value: 'multi' },
            { name: 'Single — picking one removes the others', value: 'single' },
          )))
      .addSubcommand((s) => s.setName('add').setDescription('Add a role option to a panel')
        .addIntegerOption((o) => o.setName('panel').setDescription('Panel ID').setRequired(true))
        .addRoleOption((o) => o.setName('role').setDescription('Role to hand out').setRequired(true))
        .addStringOption((o) => o.setName('label').setDescription('Label shown (default: role name)'))
        .addStringOption((o) => o.setName('description').setDescription('Small text under the label'))
        .addStringOption((o) => o.setName('emoji').setDescription('Emoji, e.g. 🚨')))
      .addSubcommand((s) => s.setName('remove').setDescription('Remove a role option from a panel')
        .addIntegerOption((o) => o.setName('panel').setDescription('Panel ID').setRequired(true))
        .addRoleOption((o) => o.setName('role').setDescription('Role to remove').setRequired(true)))
      .addSubcommand((s) => s.setName('post').setDescription('Post the panel')
        .addIntegerOption((o) => o.setName('panel').setDescription('Panel ID').setRequired(true))
        .addChannelOption((o) => o.setName('channel').setDescription('Where (default: here)')))
      .addSubcommand((s) => s.setName('list').setDescription('List your saved panels'))
      .addSubcommand((s) => s.setName('delete').setDescription('Delete a panel')
        .addIntegerOption((o) => o.setName('panel').setDescription('Panel ID').setRequired(true))),

    async execute(interaction) {
      if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });
      const db = store.db;
      const sub = interaction.options.getSubcommand();

      if (sub === 'create') {
        const id = store.nextPanel();
        db.panels[id] = {
          title: interaction.options.getString('title'),
          description: interaction.options.getString('description').replace(/\\n/g, '\n'),
          mode: interaction.options.getString('mode') || 'multi',
          options: [],
        };
        store.save();
        return interaction.reply({
          embeds: [okEmbed([
            `Panel **#${id}** created.`,
            '',
            `Now add roles: \`/rolepanel add panel:${id} role:@Session Ping emoji:🚨\``,
            `Then post it: \`/rolepanel post panel:${id}\``,
          ].join('\n'))],
          flags: MessageFlags.Ephemeral,
        });
      }

      if (sub === 'list') {
        const rows = Object.entries(db.panels);
        if (!rows.length) return interaction.reply({ embeds: [baseEmbed({ title: '🎛️ Role Panels', description: 'No panels yet. Start one with `/rolepanel create`.' })], flags: MessageFlags.Ephemeral });
        return interaction.reply({
          embeds: [baseEmbed({
            title: `🎛️ Role Panels (${rows.length})`,
            description: rows.map(([id, p]) => `**#${id}** — ${p.title} • ${p.options.length} role(s) • ${p.mode}`).join('\n'),
          })],
          flags: MessageFlags.Ephemeral,
        });
      }

      const id = interaction.options.getInteger('panel');
      const panel = db.panels[id];
      if (!panel) return interaction.reply({ embeds: [errEmbed(`No panel #${id}. Use \`/rolepanel list\`.`)], flags: MessageFlags.Ephemeral });

      if (sub === 'add') {
        const role = interaction.options.getRole('role');
        if (panel.options.length >= 25) return interaction.reply({ embeds: [errEmbed('A panel can hold 25 roles at most.')], flags: MessageFlags.Ephemeral });
        if (panel.options.some((o) => o.roleId === role.id)) return interaction.reply({ embeds: [errEmbed(`${role} is already on panel #${id}.`)], flags: MessageFlags.Ephemeral });
        if (role.managed || role.id === interaction.guild.roles.everyone.id) return interaction.reply({ embeds: [errEmbed('That role cannot be self-assigned.')], flags: MessageFlags.Ephemeral });
        const me = interaction.guild.members.me;
        if (role.position >= me.roles.highest.position) {
          return interaction.reply({ embeds: [errEmbed(`${role} sits above my own role, so I cannot give it out. Drag my role higher in Server Settings → Roles.`)], flags: MessageFlags.Ephemeral });
        }
        panel.options.push({
          roleId: role.id,
          label: (interaction.options.getString('label') || role.name).slice(0, 90),
          description: (interaction.options.getString('description') || '').slice(0, 95),
          emoji: interaction.options.getString('emoji') || null,
        });
        store.save();
        return interaction.reply({ embeds: [okEmbed(`Added ${role} to panel #${id} (${panel.options.length} role(s)). Post it with \`/rolepanel post panel:${id}\`.`)], flags: MessageFlags.Ephemeral });
      }

      if (sub === 'remove') {
        const role = interaction.options.getRole('role');
        const before = panel.options.length;
        panel.options = panel.options.filter((o) => o.roleId !== role.id);
        store.save();
        return interaction.reply({ embeds: [okEmbed(before === panel.options.length ? `${role} was not on that panel.` : `Removed ${role} from panel #${id}.`)], flags: MessageFlags.Ephemeral });
      }

      if (sub === 'delete') {
        delete db.panels[id];
        store.save();
        return interaction.reply({ embeds: [okEmbed(`Panel #${id} deleted. Messages already posted will stop working.`)], flags: MessageFlags.Ephemeral });
      }

      // post
      if (!panel.options.length) return interaction.reply({ embeds: [errEmbed('Add at least one role first with `/rolepanel add`.')], flags: MessageFlags.Ephemeral });

      const embed = baseEmbed({
        title: panel.title,
        description: [
          panel.description,
          '',
          panel.options.map((o) => `${o.emoji ? `${o.emoji} ` : ''}<@&${o.roleId}>${o.description ? ` — ${o.description}` : ''}`).join('\n'),
          '',
          panel.mode === 'single'
            ? '> Pick one. Choosing another swaps it.'
            : '> Pick as many as you want. Selecting a role you already have removes it.',
        ].join('\n'),
      });

      const menu = new StringSelectMenuBuilder()
        .setCustomId(`selfrole:${id}`)
        .setPlaceholder('Select your roles…')
        .setMinValues(0)
        .setMaxValues(panel.mode === 'single' ? 1 : panel.options.length)
        .addOptions(panel.options.map((o) => ({
          label: o.label,
          value: o.roleId,
          description: o.description || undefined,
          emoji: o.emoji || undefined,
        })));

      const ch = interaction.options.getChannel('channel') || interaction.channel;
      await ch.send({ embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] });
      return interaction.reply({ embeds: [okEmbed(`Panel #${id} posted in ${ch}.`)], flags: MessageFlags.Ephemeral });
    },
  },
];

// ------------------------------------------------------------ select handler
module.exports.handleSelect = async (interaction) => {
  if (!interaction.customId.startsWith('selfrole:')) return false;
  const id = interaction.customId.split(':')[1];
  const panel = store.db.panels[id];
  if (!panel) {
    await interaction.reply({ embeds: [errEmbed('This panel no longer exists — ask an admin to repost it.')], flags: MessageFlags.Ephemeral });
    return true;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const member = interaction.member;
  const panelRoleIds = panel.options.map((o) => o.roleId);
  const picked = interaction.values;
  const added = [];
  const removed = [];
  const failed = [];

  if (panel.mode === 'single') {
    for (const rid of panelRoleIds) {
      const want = picked.includes(rid);
      const has = member.roles.cache.has(rid);
      if (want && !has) {
        const ok = await member.roles.add(rid).then(() => true).catch(() => false);
        ok ? added.push(rid) : failed.push(rid);
      } else if (!want && has) {
        const ok = await member.roles.remove(rid).then(() => true).catch(() => false);
        if (ok) removed.push(rid);
      }
    }
  } else {
    for (const rid of picked) {
      if (member.roles.cache.has(rid)) {
        const ok = await member.roles.remove(rid).then(() => true).catch(() => false);
        ok ? removed.push(rid) : failed.push(rid);
      } else {
        const ok = await member.roles.add(rid).then(() => true).catch(() => false);
        ok ? added.push(rid) : failed.push(rid);
      }
    }
  }

  const lines = [
    added.length ? `**Added:** ${added.map((r) => `<@&${r}>`).join(', ')}` : null,
    removed.length ? `**Removed:** ${removed.map((r) => `<@&${r}>`).join(', ')}` : null,
    failed.length ? `**Failed:** ${failed.map((r) => `<@&${r}>`).join(', ')} — my role is probably below those.` : null,
  ].filter(Boolean);

  await interaction.editReply({
    embeds: [lines.length
      ? baseEmbed({ title: '🎛️ Roles Updated', color: config.brand.success, description: lines.join('\n') })
      : baseEmbed({ title: '🎛️ No Changes', description: 'Nothing to change.' })],
  });
  return true;
};
