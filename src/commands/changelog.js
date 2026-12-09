// Post server updates from Discord — they show up on the website instantly.

const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const store = require('../store');
const { baseEmbed, okEmbed, errEmbed, isAdmin, channelId } = require('../lib');

module.exports = [
  {
    data: new SlashCommandBuilder()
      .setName('changelog')
      .setDescription('Server updates shown on the TSRP website')
      .addSubcommand((s) => s.setName('post').setDescription('Publish an update to the website')
        .addStringOption((o) => o.setName('title').setDescription('Update title').setRequired(true))
        .addStringOption((o) => o.setName('body').setDescription('What changed — use \\n for new lines').setRequired(true))
        .addStringOption((o) => o.setName('tag').setDescription('Label')
          .addChoices(
            { name: 'Update', value: 'Update' },
            { name: 'Event', value: 'Event' },
            { name: 'Rules', value: 'Rules' },
            { name: 'Staff', value: 'Staff' },
            { name: 'Fix', value: 'Fix' },
          )))
      .addSubcommand((s) => s.setName('list').setDescription('List recent updates'))
      .addSubcommand((s) => s.setName('delete').setDescription('Delete an update')
        .addStringOption((o) => o.setName('id').setDescription('Update ID from /changelog list').setRequired(true))),

    async execute(interaction) {
      const db = store.db;
      const sub = interaction.options.getSubcommand();

      if (sub === 'list') {
        if (!db.changelog.length) return interaction.reply({ embeds: [baseEmbed({ title: '📰 Updates', description: 'No updates posted yet.' })] });
        return interaction.reply({
          embeds: [baseEmbed({
            title: '📰 Recent Updates',
            description: db.changelog.slice(0, 15).map((c) => `**${c.title}** \`${c.id}\`\n> ${c.tag} • <t:${Math.floor(c.at / 1000)}:R> • ${c.by}`).join('\n\n').slice(0, 4000),
          })],
        });
      }

      if (!isAdmin(interaction.member)) return interaction.reply({ embeds: [errEmbed('Admin+ only.')], flags: MessageFlags.Ephemeral });

      if (sub === 'delete') {
        const id = interaction.options.getString('id');
        const before = db.changelog.length;
        db.changelog = db.changelog.filter((c) => c.id !== id);
        store.save();
        return interaction.reply({ embeds: [before === db.changelog.length ? errEmbed(`No update with ID \`${id}\`.`) : okEmbed('Update deleted — the site will drop it on next refresh.')] });
      }

      const entry = {
        id: Date.now().toString(36),
        title: interaction.options.getString('title'),
        body: interaction.options.getString('body').replace(/\\n/g, '\n'),
        tag: interaction.options.getString('tag') || 'Update',
        by: interaction.member.displayName,
        at: Date.now(),
      };
      db.changelog.unshift(entry);
      db.changelog = db.changelog.slice(0, 100);
      store.save();

      const embed = baseEmbed({ title: `📰 ${entry.title}`, description: `${entry.body}\n\n*${entry.tag} • posted by ${entry.by}*` });
      const chId = channelId('changelogChannel');
      if (chId && chId !== interaction.channel.id) {
        const ch = await interaction.client.channels.fetch(chId).catch(() => null);
        if (ch?.isTextBased()) await ch.send({ embeds: [embed] });
      }
      return interaction.reply({ embeds: [embed, okEmbed('Published — it is live on the website now.')] });
    },
  },
];
