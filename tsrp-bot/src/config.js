// ---------------------------------------------------------------------------
// TSRP - Texas State Roleplay | Bot configuration
// Everything here can be overridden with environment variables on Render.
// ---------------------------------------------------------------------------

module.exports = {
  // Branding
  brand: {
    name: 'Texas State Roleplay',
    short: 'TSRP',
    invite: process.env.SERVER_INVITE || 'https://discord.gg/CubyYXFKQ',
    // Texas flag red/blue - used as embed sidebar accents
    color: parseInt((process.env.EMBED_COLOR || 'BF0A30').replace('#', ''), 16),
    colorAlt: parseInt((process.env.EMBED_COLOR_ALT || '002868').replace('#', ''), 16),
    success: 0x2ecc71,
    danger: 0xe74c3c,
    warn: 0xf1c40f,
    footer: process.env.EMBED_FOOTER || 'Texas State Roleplay • TSRP',
    logo: process.env.LOGO_URL || '',
    banner: process.env.BANNER_URL || '',
  },

  // Discord IDs (set these in Render -> Environment)
  ids: {
    guild: process.env.GUILD_ID || '',
    // Channels
    sessionChannel: process.env.SESSION_CHANNEL_ID || '',
    sessionPingRole: process.env.SESSION_PING_ROLE_ID || '',
    staffLogChannel: process.env.STAFF_LOG_CHANNEL_ID || '',
    modLogChannel: process.env.MOD_LOG_CHANNEL_ID || '',
    shiftLogChannel: process.env.SHIFT_LOG_CHANNEL_ID || '',
    ticketCategory: process.env.TICKET_CATEGORY_ID || '',
    transcriptChannel: process.env.TRANSCRIPT_CHANNEL_ID || '',
    promotionChannel: process.env.PROMOTION_CHANNEL_ID || '',
    activityChannel: process.env.ACTIVITY_CHANNEL_ID || '',
    loaChannel: process.env.LOA_CHANNEL_ID || '',
    // Roles
    staffRole: process.env.STAFF_ROLE_ID || '',
    modRole: process.env.MOD_ROLE_ID || '',
    adminRole: process.env.ADMIN_ROLE_ID || '',
    managementRole: process.env.MANAGEMENT_ROLE_ID || '',
    loaRole: process.env.LOA_ROLE_ID || '',
    ticketSupportRole: process.env.TICKET_SUPPORT_ROLE_ID || '',
  },

  // ERLC (Police Roleplay Community) API - optional
  erlc: {
    key: process.env.ERLC_API_KEY || '',
    base: 'https://api.policeroleplay.community/v1',
  },

  // Behaviour
  session: {
    defaultVotes: parseInt(process.env.SSU_VOTES_NEEDED || '10', 10),
    voteMinutes: parseInt(process.env.SSU_VOTE_MINUTES || '60', 10),
  },

  dataDir: process.env.DATA_DIR || './data',
};
