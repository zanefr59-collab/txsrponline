// ---------------------------------------------------------------------------
// Tiny JSON store. No database needed.
// On Render's free tier the disk is wiped on redeploy/restart, so attach a
// Render Disk mounted at /data and set DATA_DIR=/data if you want shifts,
// strikes and the roster to survive restarts.
// ---------------------------------------------------------------------------

const fs = require('fs');
const path = require('path');
const config = require('./config');

const DIR = config.dataDir;
const FILE = path.join(DIR, 'tsrp.json');

const DEFAULTS = {
  shifts: {},        // userId -> { start: ms }
  shiftTotals: {},   // userId -> ms
  strikes: {},       // userId -> [{ id, reason, by, at }]
  warnings: {},      // userId -> [{ id, reason, by, at }]
  roster: {},        // userId -> { callsign, rank, department }
  loa: {},           // userId -> { reason, until, at }
  session: { active: false, startedBy: null, startedAt: null },
  counters: { case: 0, ticket: 0, app: 0, panel: 0 },
  tickets: {},       // channelId -> { userId, type, claimedBy, number }
  applications: {},  // appId -> { userId, position, answers, status, reviewedBy }
  appsOpen: {},      // position -> true/false (closed positions reject new apps)
  panels: {},        // panelId -> { title, description, mode, options: [...] }
  changelog: [],     // [{ id, title, body, tag, by, at }] -> shown on the website
  punishments: [],   // [{ id, user, type, reason, by, at }] -> staff dashboard
  ticketLog: [],     // [{ number, type, userId, closedBy, at }] -> dashboard
  quotaExempt: {},   // userId -> { reason, by, at }
  settings: {        // set by /setup and /setchannel — these win over env vars
    channels: {},    // e.g. sessionChannel -> "123..."
    roles: {},       // staffRole, modRole, adminRole, managementRole, ...
  },
};

let cache = null;

function load() {
  if (cache) return cache;
  try {
    fs.mkdirSync(DIR, { recursive: true });
    if (fs.existsSync(FILE)) {
      cache = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
    } else {
      cache = structuredClone(DEFAULTS);
    }
  } catch (err) {
    console.error('[store] load failed, using memory only:', err.message);
    cache = structuredClone(DEFAULTS);
  }
  return cache;
}

let saveTimer = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DIR, { recursive: true });
      fs.writeFileSync(FILE, JSON.stringify(cache, null, 2));
    } catch (err) {
      console.error('[store] save failed:', err.message);
    }
  }, 300);
}

module.exports = {
  get db() { return load(); },
  save,
  nextCase() {
    const db = load();
    db.counters.case += 1;
    save();
    return db.counters.case;
  },
  nextTicket() {
    const db = load();
    db.counters.ticket += 1;
    save();
    return db.counters.ticket;
  },
  nextApp() {
    const db = load();
    db.counters.app = (db.counters.app || 0) + 1;
    save();
    return db.counters.app;
  },
  nextPanel() {
    const db = load();
    db.counters.panel = (db.counters.panel || 0) + 1;
    save();
    return db.counters.panel;
  },
};
