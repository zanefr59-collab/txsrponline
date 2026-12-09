// Discord OAuth2 sign-in for the website's Staff Panel.
//
//   GET /api/auth/login?return=<site url>   -> sends the browser to Discord
//   GET /api/auth/callback?code=...         -> verifies staff, issues a token
//   GET /api/auth/me                        -> who the token belongs to
//
// A token is just `payload.signature`, signed with AUTH_SECRET (falls back to
// SITE_API_KEY). Nothing is stored server-side, and it expires on its own.

const crypto = require('crypto');
const config = require('./config');
const { roleId } = require('./lib');

const TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

const secret = () => process.env.AUTH_SECRET || process.env.SITE_API_KEY || '';

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verify(token) {
  if (!token || !secret()) return null;
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Is this Discord user a staff member in the TSRP guild? */
async function checkStaff(client, userId) {
  const guildId = config.ids.guild;
  if (!guildId) return { ok: false, error: 'GUILD_ID is not set on the bot.' };
  try {
    const guild = await client.guilds.fetch(guildId);
    const member = await guild.members.fetch(userId);

    const tiers = [
      ['management', roleId('managementRole')],
      ['admin', roleId('adminRole')],
      ['moderator', roleId('modRole')],
      ['staff', roleId('staffRole')],
    ];
    const configured = tiers.filter(([, id]) => id);
    const matched = configured.find(([, id]) => member.roles.cache.has(id));

    if (matched) return { ok: true, member, tier: matched[0] };

    // Fall back to server permissions when no roles have been set with /setrole.
    if (member.permissions.has('ManageGuild') || member.permissions.has('Administrator')) {
      return { ok: true, member, tier: 'admin' };
    }
    return { ok: false, error: 'You are not on the TSRP staff team.' };
  } catch (err) {
    return { ok: false, error: `Could not check your roles: ${err.message}` };
  }
}

module.exports = function auth(router, client) {
  const clientId = process.env.CLIENT_ID;
  const clientSecret = process.env.CLIENT_SECRET;

  const redirectUri = () => `${(process.env.PUBLIC_URL || '').replace(/\/$/, '')}/api/auth/callback`;

  router.get('/auth/config', (_req, res) => {
    res.json({
      enabled: Boolean(clientId && clientSecret && process.env.PUBLIC_URL && secret()),
      missing: [
        clientId ? null : 'CLIENT_ID',
        clientSecret ? null : 'CLIENT_SECRET',
        process.env.PUBLIC_URL ? null : 'PUBLIC_URL',
        secret() ? null : 'SITE_API_KEY or AUTH_SECRET',
      ].filter(Boolean),
    });
  });

  router.get('/auth/login', (req, res) => {
    if (!clientId || !clientSecret || !process.env.PUBLIC_URL) {
      return res.status(503).send('Discord sign-in is not configured on the bot yet (needs CLIENT_ID, CLIENT_SECRET and PUBLIC_URL).');
    }
    const state = sign({ r: req.query.return || '', exp: Date.now() + 10 * 60 * 1000, k: 'state' });
    const url = new URL('https://discord.com/api/oauth2/authorize');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri());
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'identify');
    url.searchParams.set('state', state);
    return res.redirect(url.toString());
  });

  router.get('/auth/callback', async (req, res) => {
    const { code, state } = req.query;
    const parsed = verify(state);
    if (!code || !parsed || parsed.k !== 'state') return res.status(400).send('Sign-in link expired. Start again from the Staff Panel.');

    try {
      const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: 'authorization_code',
          code: String(code),
          redirect_uri: redirectUri(),
        }),
      });
      if (!tokenRes.ok) return res.status(401).send('Discord rejected the sign-in. Check CLIENT_SECRET and the redirect URL.');
      const tokens = await tokenRes.json();

      const userRes = await fetch('https://discord.com/api/users/@me', {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      if (!userRes.ok) return res.status(401).send('Could not read your Discord profile.');
      const user = await userRes.json();

      const staff = await checkStaff(client, user.id);
      const back = parsed.r && /^https?:\/\//.test(parsed.r) ? parsed.r : '/';

      if (!staff.ok) {
        return res.redirect(`${back}#error=${encodeURIComponent(staff.error)}`);
      }

      const token = sign({
        id: user.id,
        name: staff.member.displayName || user.global_name || user.username,
        tier: staff.tier,
        exp: Date.now() + TTL_MS,
        k: 'session',
      });
      return res.redirect(`${back}#token=${encodeURIComponent(token)}`);
    } catch (err) {
      return res.status(500).send(`Sign-in failed: ${err.message}`);
    }
  });

  router.get('/auth/me', (req, res) => {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const payload = verify(token);
    if (!payload || payload.k !== 'session') return res.status(401).json({ error: 'Not signed in.' });
    return res.json({ id: payload.id, name: payload.name, tier: payload.tier, expires: payload.exp });
  });
};

module.exports.verify = verify;
