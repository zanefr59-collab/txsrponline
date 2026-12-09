# TSRP — Texas State Roleplay | ERLC Discord Bot

A full ERLC roleplay bot: sessions (SSU/SSD/votes), staff shifts, strikes, promotions,
callsign roster, LOA, moderation, a ticket system with transcripts, and live ERLC
server info from the official PRC API. Built on discord.js v14, deploys to Render.

Discord: https://discord.gg/CubyYXFKQ

---

## Command list

### 🚨 Sessions
| Command | Who | What it does |
|---|---|---|
| `/ssu [code] [note]` | Staff | Posts the Server Start Up announcement with the join code and pings the session role |
| `/ssd [reason]` | Staff | Posts the Server Shut Down announcement and shows how long the session ran |
| `/sse <reason>` | Staff | "Session ending" / early-end notice |
| `/ssuvote [votes] [note]` | Staff | Starts an SSU vote with a live-counting Vote button; pings staff when it hits the target |
| `/reinvite [code]` | Staff | Re-invite message for people who left mid-session |
| `/session` | Everyone | Shows whether a session is currently marked active |

### 🚔 ERLC live info (needs `ERLC_API_KEY`)
| Command | Who | What it does |
|---|---|---|
| `/erlc server` | Everyone | Server name, player count, join key, team balance |
| `/erlc players` | Everyone | Everyone in game, grouped by team, with callsigns |
| `/erlc staff` | Everyone | Which staff/mods are in game right now |
| `/erlc queue` | Everyone | How many players are queued |
| `/erlc vehicles` | Everyone | Spawned vehicles and their owners |
| `/erlc logs` | Staff | Recent kill logs and command logs |

### ⏱️ Staff shifts
| Command | Who | What it does |
|---|---|---|
| `/shift start` | Staff | Clock in |
| `/shift end` | Staff | Clock out, shows this shift + total logged |
| `/shift active` | Everyone | Who is on shift and for how long |
| `/shift time [user]` | Staff | Total logged time for you or someone else |
| `/shift leaderboard` | Everyone | Top 15 staff by logged time |
| `/shift clear <user>` | Admin | Wipe someone's shift time |

### 🗂️ Staff management
| Command | Who | What it does |
|---|---|---|
| `/promote <user> <new_rank> [old_rank] [reason] [give_role] [remove_role]` | Admin | Announces a promotion and swaps roles |
| `/demote <user> <new_rank> <reason> [remove_role] [give_role]` | Admin | Logs a demotion, DMs the member |
| `/strike <user> <reason> [severity]` | Admin | Issues a staff strike (case number, DM, log) |
| `/strikes view <user>` | Admin | Full strike history |
| `/strikes remove <user> <case>` | Admin | Remove one strike |
| `/strikes clear <user>` | Admin | Wipe someone's strikes |
| `/activitycheck <deadline> [note]` | Admin | Posts an activity check with a Sign button and live signer list |
| `/staffinfo <user>` | Staff | One card: callsign, rank, shift time, strikes, warnings, LOA |

### 📒 Roster & LOA
| Command | Who | What it does |
|---|---|---|
| `/roster set <user> <callsign> [rank] [department]` | Staff | Add/update a roster entry (THP, SO, PD, Fire/EMS, DOT, Staff) |
| `/roster remove <user>` | Staff | Remove from roster |
| `/roster view [department]` | Everyone | Full roster, optionally filtered |
| `/roster lookup <user>` | Everyone | One member's callsign |
| `/loa request <duration> <reason>` | Everyone | Logs an LOA and gives the LOA role |
| `/loa end` | Everyone | End your LOA early |
| `/loa list` | Everyone | Who's on LOA |

### 🛡️ Moderation
| Command | Who | What it does |
|---|---|---|
| `/warn <user> <reason>` | Mod | Warns, DMs, logs with a case number |
| `/warnings view\|remove\|clear <user>` | Mod | Manage warning history |
| `/kick <user> <reason>` | Mod | Kick + DM + log |
| `/ban <user> <reason> [delete_days]` | Admin | Ban + DM + log |
| `/unban <user_id> [reason]` | Admin | Unban by ID |
| `/timeout <user> <duration> <reason>` | Mod | Mute up to 28 days (`10m`, `2h`, `1d`) |
| `/untimeout <user>` | Mod | Remove a timeout |
| `/purge <amount> [user]` | Mod | Bulk delete up to 100 messages |
| `/slowmode <seconds>` | Mod | Set/clear slowmode |
| `/lock` · `/unlock` | Mod | Lock or unlock the current channel |
| `/nickname <user> [nickname]` | Mod | Set a nickname (e.g. to a callsign) |
| `/massrole <add\|remove> <role> [target]` | Management | Bulk add/remove a role |

### 🎫 Tickets
| Command | Who | What it does |
|---|---|---|
| `/ticketpanel` | Staff | Posts the dropdown panel: General Support, Player Report, Staff Report, Punishment Appeal, Application |
| `/ticket add\|remove <user>` | Staff | Add/remove someone from a ticket |
| `/ticket rename <name>` | Staff | Rename a ticket |
| `/ticket close` | Staff | Close with transcript (also the **Close** button) |

Tickets also have **Claim** and **Close** buttons. Closing saves a `.txt` transcript
to the transcript channel and DMs a copy to the person who opened it.


### 📝 Applications
| Command | Who | What it does |
|---|---|---|
| `/applicationpanel` | Staff | Posts the application dropdown (Staff, THP, Sheriff, PD, Fire/EMS, DOT) — each opens a 5-question form |
| `/applications pending` | Staff | Everything waiting on review |
| `/applications view <id>` | Staff | Read one application |
| `/applications open\|close <position>` | Admin | Open or close a position |
| `/applications status` | Everyone | Check your own applications |

Submitted forms land in `APPLICATION_CHANNEL_ID` with **Accept** / **Deny** buttons. Accepting
DMs the applicant and grants the position's role (`APP_ROLE_THP` etc.).

### 🎮 In-game bridge (`/ingame`)
Run ERLC commands from Discord — every one is logged to the mod log with who sent it.

| Command | Who |
|---|---|
| `/ingame pm <player> <message>` · `hint` · `message` | Mod |
| `/ingame kick` · `jail` · `load` · `respawn` | Mod |
| `/ingame weather` · `time` · `priority` · `peacetime` | Mod |
| `/ingame ban` · `unban` · `mod` · `unmod` | Admin |
| `/ingame raw <command>` | Admin |

`:shutdown`, `:startup` and `:unlock` are blocked from the bridge on purpose.

### 🎛️ Self-roles
| Command | Who | What it does |
|---|---|---|
| `/rolepanel create <title> <description> [mode]` | Admin | Start a panel — multi (toggle any) or single (swap) |
| `/rolepanel add <panel> <role> [label] [emoji] [description]` | Admin | Add a role option (up to 25) |
| `/rolepanel remove` · `list` · `delete` | Admin | Manage panels |
| `/rolepanel post <panel> [channel]` | Admin | Post the dropdown members use |

Panels survive restarts, and the bot refuses roles it sits below instead of silently failing.

### 📰 Website updates
| Command | Who | What it does |
|---|---|---|
| `/changelog post <title> <body> [tag]` | Admin | Publishes to the website instantly (and the changelog channel) |
| `/changelog list` · `/changelog delete <id>` | Admin | Manage published updates |

---

## The website

`site/` is a static site styled to match TSRP, reading live data from the bot:

- **index.html** — server online/offline pill, players, queue, staff on duty, latest 3 updates
- **roster.html** — who's clocked in right now + the full callsign roster
- **changelog.html** — every published update
- **panel.html** — staff panel: unlock with the staff key, publish or delete updates

It talks to these endpoints on your Render service:

| Endpoint | Auth | Returns |
|---|---|---|
| `GET /api/status` | none | online state, players, queue, staff on duty, join key |
| `GET /api/staff` | none | staff currently on shift |
| `GET /api/roster` | none | full roster with on/off duty |
| `GET /api/changelog` | none | published updates |
| `POST /api/changelog` | `x-api-key` | publish an update |
| `DELETE /api/changelog/:id` | `x-api-key` | remove one |

**Hooking it up:** after Render gives you a URL, put it in `site/assets/config.js`
(`API: 'https://your-app.onrender.com'`), then publish `site/` with GitHub Pages
(Settings → Pages → Deploy from branch → `/site`). Set `SITE_API_KEY` on the bot to a long
random string — that's the key staff type into the Staff Panel. Set `SITE_ORIGIN` to your
Pages URL once you know it, to lock the API to your own site.

### 🧰 Utility
| Command | Who | What it does |
|---|---|---|
| `/ping` | Everyone | Latency + uptime |
| `/help` | Everyone | This command list, in Discord |
| `/embed <title> <description> [channel] [color] [image] [thumbnail] [button_label] [button_url] [ping]` | Staff | Custom embed builder with an optional link button |
| `/say <message> [channel]` | Staff | Plain message as the bot |
| `/announce <message> [channel] [ping]` | Admin | Formatted announcement with banner |
| `/poll <question> [options]` | Staff | 👍/👎 or up to 10 numbered options |
| `/suggest <suggestion>` | Everyone | Posts a suggestion with vote reactions |
| `/userinfo [user]` · `/serverinfo` · `/avatar [user]` · `/invite` | Everyone | Info commands |

---

## Setup

### 1. Create the bot
1. https://discord.com/developers/applications → **New Application** → name it `TSRP`.
2. **Bot** tab → **Reset Token** → copy the token (this is `DISCORD_TOKEN`).
3. Still on the Bot tab, turn ON: **Server Members Intent** and **Message Content Intent**.
4. **OAuth2 → URL Generator** → scopes `bot` + `applications.commands`, permissions:
   Manage Roles, Manage Channels, Kick Members, Ban Members, Moderate Members,
   Manage Messages, Manage Nicknames, Read Messages, Send Messages, Embed Links,
   Attach Files, Read Message History, Add Reactions. Open the URL and invite it to TSRP.
5. In TSRP server settings, drag the bot's role **above** the roles it has to manage.

### 2. Get your IDs
Discord → Settings → Advanced → turn on **Developer Mode**, then right-click any
server/channel/role → **Copy ID**. Fill them into the env vars (see `.env.example`).
Every ID is optional — leave one blank and the bot posts in the current channel instead.

### 3. Deploy on Render
1. Push this folder to a **GitHub repo** (don't commit `.env`).
2. https://dashboard.render.com → **New +** → **Web Service** → connect the repo.
   - Runtime: **Node**
   - Build command: `npm install`
   - Start command: `npm start`
   - Health check path: `/health`
3. **Environment** tab → add `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID`, and any
   channel/role IDs and `ERLC_API_KEY` you want.
4. Deploy. The logs should show `logged in as TSRP#0000` and
   `registered N guild commands (instant)`.

**Keeping it online:** Render's free web services sleep after ~15 minutes with no
traffic, which drops the bot offline. Two options:
- Upgrade to the **Starter** plan ($7/mo) — stays up 24/7. Best option.
- Or stay free and ping `https://your-app.onrender.com/health` every 10 minutes with
  a free uptime monitor (UptimeRobot, cron-job.org). Works, but Render free instances
  still get restarted, and free plans have monthly hour limits.

**Saving data across restarts:** shifts, strikes, warnings, roster and LOA live in a
JSON file. Add a Render **Disk** mounted at `/data` and set `DATA_DIR=/data`, or just
deploy with the included `render.yaml` blueprint, which sets both up for you.

### 4. ERLC API key (for `/erlc ...`)
In ERLC, open your private server settings → generate a **server API key** and set it
as `ERLC_API_KEY`. The key only works while your private server exists; without it the
`/erlc` commands reply with a clear "no API key set" message and everything else keeps working.

---

## Permission tiers
Role gates come from env vars, so you set them once and every command respects them:

- `STAFF_ROLE_ID` — sessions, shifts, roster, tickets, `/embed`, `/say`, `/poll`
- `MOD_ROLE_ID` — warn, kick, timeout, purge, slowmode, lock, nickname
- `ADMIN_ROLE_ID` — ban/unban, promote, demote, strikes, activity checks, announce
- `MANAGEMENT_ROLE_ID` — `/massrole`

Server administrators always pass every check. If you leave a role ID blank, that tier
falls back to needing the **Manage Server** permission.

## Local testing
```bash
cp .env.example .env     # fill in DISCORD_TOKEN, CLIENT_ID, GUILD_ID
npm install
npm start
```
