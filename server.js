// Ahar Monitor - website monitor + Telegram bot + email OTP login
const express = require('express'), nodemailer = require('nodemailer'), TelegramBot = require('node-telegram-bot-api');
const { emailHtml } = require('./email');
const crypto = require('crypto'), fs = require('fs'), tls = require('tls'), net = require('net'), dns = require('dns').promises, path = require('path');
const { GMAIL_USER, GMAIL_APP_PASSWORD, TELEGRAM_BOT_TOKEN, SESSION_SECRET = 'change-me-please', FROM_EMAIL = 'noreply@aharai.qzz.io', PORT = 3000, PUBLIC_URL = '' } = process.env;

// ---------- storage (JSON file) ----------
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'data.json');
let db = { monitors: [], otps: {}, links: {}, linkCodes: {}, incidents: [], hooks: {}, users: {} };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) }; } catch {}
let t; const save = () => { clearTimeout(t); t = setTimeout(() => fs.writeFile(DB_FILE, JSON.stringify(db), () => {}), 500); };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

// ---------- email ----------
// Email via Gmail SMTP. Tries port 587 (STARTTLS) first, then 465 (SSL).
const mk = port => nodemailer.createTransport({ host: 'smtp.gmail.com', port, secure: port === 465, requireTLS: port === 587, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000, auth: { user: GMAIL_USER, pass: String(GMAIL_APP_PASSWORD || '').replace(/\s+/g, '') } });
const smtps = GMAIL_USER && GMAIL_APP_PASSWORD ? [mk(587), mk(465)] : [];
async function sendMail(to, subject, html) {
  if (!smtps.length) throw new Error('Email is not configured (set GMAIL_USER and GMAIL_APP_PASSWORD)');
  const text = html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&middot;/g, '·').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const msg = { from: `"Ahar Monitor" <${FROM_EMAIL}>`, replyTo: FROM_EMAIL, to, subject, html, text };
  let err;
  for (const t of smtps) { try { return await t.sendMail(msg); } catch (e) { err = e; if (e.code === 'EAUTH') break; } }
  console.error('Email send failed:', err.code, err.message);
  throw new Error(['ECONNREFUSED', 'ETIMEDOUT', 'ECONNECTION', 'ESOCKET'].includes(err.code) ? 'Cannot reach Gmail from this server (the host may block SMTP ports)' : err.code === 'EAUTH' ? 'Gmail rejected the login. Check GMAIL_USER and the app password' : 'Email failed: ' + err.message);
}

// ---------- sessions ----------
const sign = v => crypto.createHmac('sha256', SESSION_SECRET).update(v).digest('hex');
const makeSession = email => { const p = Buffer.from(email + '|' + (Date.now() + 30 * 864e5)).toString('base64url'); return p + '.' + sign(p); };
function readSession(req) {
  const m = /(?:^|; )sid=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return null;
  const [p, s] = m[1].split('.'); if (!p || s !== sign(p)) return null;
  const [email, exp] = Buffer.from(p, 'base64url').toString().split('|');
  return Date.now() < +exp ? email : null;
}

// ---------- network tools ----------
const priv = ip => /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|::1|fc|fd|fe80)/i.test(ip);
async function safe(host) { for (const a of await dns.lookup(host, { all: true })) if (priv(a.address)) throw new Error('Private/internal addresses are blocked'); }
const toUrl = s => new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
async function hit(url, manual) {
  const u = toUrl(url); await safe(u.hostname); const t0 = Date.now();
  const r = await fetch(u, { redirect: manual ? 'manual' : 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'AharMonitor/1.0' } });
  return { r, ms: Date.now() - t0 };
}
const tools = {
  async http(x) { const { r, ms } = await hit(x); return { url: r.url, status: r.status, ok: r.status < 400, 'response ms': ms, server: r.headers.get('server') || '-', type: r.headers.get('content-type') || '-' }; },
  async headers(x) { const { r } = await hit(x); return Object.fromEntries(r.headers); },
  async redirects(x) {
    let url = toUrl(x).href; const out = {};
    for (let i = 1; i <= 8; i++) {
      const { r } = await hit(url, true); out['hop ' + i] = `${r.status} ${url}`;
      const loc = r.headers.get('location'); if (r.status < 300 || r.status > 399 || !loc) break; url = new URL(loc, url).href;
    } return out;
  },
  async ssl(x) {
    const host = toUrl(x).hostname; await safe(host);
    return new Promise((res, rej) => {
      const s = tls.connect({ host, port: 443, servername: host, timeout: 10000 }, () => {
        const c = s.getPeerCertificate(); s.end();
        res({ host, issuer: c.issuer?.O || c.issuer?.CN, subject: c.subject?.CN, 'valid from': c.valid_from, 'valid to': c.valid_to, 'days left': Math.floor((new Date(c.valid_to) - Date.now()) / 864e5), protocol: s.getProtocol() });
      });
      s.on('error', rej); s.on('timeout', () => { s.destroy(); rej(new Error('TLS timeout')); });
    });
  },
  async dns(x) {
    const h = toUrl(x).hostname, o = {};
    for (const t of ['A', 'AAAA', 'MX', 'NS', 'TXT', 'CNAME']) { try { const v = await dns.resolve(h, t); o[t] = v.map(e => typeof e === 'object' ? (e.exchange ? `${e.priority} ${e.exchange}` : JSON.stringify(e)) : Array.isArray(e) ? e.join('') : e).join(', '); } catch {} }
    return Object.keys(o).length ? o : { result: 'No records found' };
  },
  async port(x, port) {
    const host = x.replace(/^https?:\/\//, '').split(/[/:]/)[0]; port = +port || 443; await safe(host); const t0 = Date.now();
    return new Promise(res => { const s = net.connect({ host, port, timeout: 6000 });
      s.on('connect', () => { s.destroy(); res({ host, port, state: 'OPEN', ms: Date.now() - t0 }); });
      s.on('timeout', () => { s.destroy(); res({ host, port, state: 'TIMEOUT' }); });
      s.on('error', () => res({ host, port, state: 'CLOSED' })); });
  },
  async security(x) { const { r } = await hit(x); const o = {}; let s = 0; const w = ['strict-transport-security', 'content-security-policy', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'permissions-policy'];
    for (const h of w) { const v = r.headers.get(h); o[h] = v ? '✅ present' : '❌ missing'; if (v) s++; } o.score = `${s}/${w.length}`; return o; },
  async speed(x) { const { r, ms } = await hit(x); const b = await r.arrayBuffer(); return { status: r.status, 'time to headers ms': ms, 'size KB': (b.byteLength / 1024).toFixed(1), compression: r.headers.get('content-encoding') || 'none', cache: r.headers.get('cache-control') || '-' }; },
  async ip(x) { const h = toUrl(x).hostname; const a = await dns.lookup(h, { all: true }); return Object.fromEntries(a.map((e, i) => ['ip ' + (i + 1), e.address])); },
};
const fmt = o => Object.entries(o).map(([k, v]) => `${k}: ${v}`).join('\n');

// ---------- monitoring ----------
const uid = () => crypto.randomBytes(3).toString('hex');
async function runCheck(m) {
  const t0 = Date.now(); let up = false, info = '';
  try {
    if (m.type === 'port') { const r = await tools.port(m.url, m.port); up = r.state === 'OPEN'; info = r.state; }
    else { const r = await tools.http(m.url); up = r.ok; info = 'HTTP ' + r.status;
      if (up && m.keyword) { const b = await (await hit(m.url)).r.text(); if (!b.includes(m.keyword)) { up = false; info = 'Keyword missing'; } } }
  } catch (e) { info = e.message.slice(0, 80); }
  const ms = Date.now() - t0, was = m.status;
  m.status = up ? 'up' : 'down'; m.ms = ms; m.info = info; m.last = Date.now(); m.checks = (m.checks || 0) + 1; m.ups = (m.ups || 0) + (up ? 1 : 0);
  m.history = [...(m.history || []).slice(-59), { t: m.last, up, ms }];
  if (was && was !== m.status) { db.incidents = [...db.incidents, { owner: m.owner, name: m.name, up, info, t: Date.now() }].slice(-300); alertOwner(m, up); }
  save();
}
function alertOwner(m, up) {
  const msg = `${up ? '✅' : '🔴'} ${m.name} is ${up ? 'UP' : 'DOWN'} (${m.url}) — ${m.info}`;
  sendMail(m.owner, `${up ? '✅' : '🔴'} ${m.name} is ${up ? 'back up' : 'DOWN'}`, emailHtml({ pre: msg, accent: up ? '#2ecc8f' : '#ff5c7a', badge: up ? '✅' : '🔴', title: up ? `${m.name} is back online` : `${m.name} is down`,
    intro: up ? 'Good news, your monitor has recovered and is responding normally again.' : 'Your monitor failed its latest check. We will keep checking and let you know when it recovers.',
    rows: [['Monitor', m.name], ['Target', m.url + (m.port ? ':' + m.port : '')], ['Status', up ? 'UP' : 'DOWN'], ['Details', m.info], ['Response time', m.ms + ' ms'], ['Checked', new Date(m.last).toUTCString()]],
    cta: PUBLIC_URL ? { label: 'Open dashboard', url: PUBLIC_URL.replace(/\/$/, '') + '/app.html' } : null })).catch(() => {});
  if (db.hooks[m.owner]) fetch(db.hooks[m.owner], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: msg, content: msg, monitor: m.name, status: up ? 'up' : 'down' }) }).catch(() => {});
  for (const [chat, email] of Object.entries(db.links)) if (email === m.owner && bot) bot.sendMessage(chat, msg).catch(() => {});
}
setInterval(() => db.monitors.forEach(m => { if (!m.paused && Date.now() - (m.last || 0) >= m.interval * 60000 - 1000 && !m.busy) { m.busy = 1; runCheck(m).finally(() => delete m.busy); } }), 15000);
const pub = m => { const { busy, ...r } = m; return { ...r, uptime: m.checks ? +(100 * m.ups / m.checks).toFixed(2) : null }; };
const addMonitor = (owner, name, url, type = 'http', port, interval = 5, keyword) => {
  const m = { id: uid(), owner, keyword: keyword || undefined, public: true, name: name || url, url, type, port: +port || undefined, interval: Math.max(1, +interval || 5) };
  if (type === 'http') toUrl(url); db.monitors.push(m); save(); runCheck(m); return m;
};

// ---------- web ----------
const app = express(); app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
const auth = (req, res, next) => { const e = readSession(req); if (!e) return res.status(401).json({ error: 'Not logged in' }); req.user = e; next(); };
const wrap = f => (req, res) => Promise.resolve(f(req, res)).catch(e => res.status(400).json({ error: e.message }));

const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') });
const okPw = (u, pw) => crypto.timingSafeEqual(Buffer.from(u.hash, 'hex'), crypto.scryptSync(String(pw), u.salt, 64));
const normEmail = e => { e = String(e || '').trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('Enter a valid email'); return e; };
const chkPw = p => { if (String(p || '').length < 8) throw new Error('Password must be at least 8 characters'); };
async function sendOtp(email, purpose, extra = {}) {
  const k = purpose + ':' + email, o = db.otps[k];
  if (o && Date.now() - o.sent < 60000) throw new Error('Wait a minute before requesting another code');
  const code = String(crypto.randomInt(100000, 999999)), title = { signup: 'Confirm your new account', login: 'Your sign-in code', reset: 'Reset your password' }[purpose];
  db.otps[k] = { h: sha(code + email), exp: Date.now() + 600000, tries: 0, sent: Date.now(), ...extra };
  const intro = { signup: 'Welcome aboard! Enter this code to confirm your email and finish creating your account.', login: 'Use this code to finish signing in to your dashboard.', reset: 'Use this code to choose a new password for your account.' }[purpose];
  await sendMail(email, `${code} is your Ahar Monitor code`, emailHtml({ pre: `Your code is ${code}`, badge: { signup: '🎉', login: '🔐', reset: '🔑' }[purpose], title, intro, code, note: "Never share this code with anyone. Ahar Monitor will never ask for it by phone or chat. If you didn't request it, you can safely ignore this email." }));
  save();
}
app.post('/api/signup', wrap(async (req, res) => { const email = normEmail(req.body.email); chkPw(req.body.password);
  if (db.users[email]) throw new Error('An account with this email already exists. Sign in instead.');
  await sendOtp(email, 'signup', { pw: hashPw(String(req.body.password)) }); res.json({ ok: true }); }));
app.post('/api/login', wrap(async (req, res) => { const email = normEmail(req.body.email), u = db.users[email];
  if (u && u.lock > Date.now()) throw new Error('Too many attempts. Try again in a few minutes.');
  if (!u || !okPw(u, req.body.password)) { if (u && (u.fails = (u.fails || 0) + 1) >= 5) { u.lock = Date.now() + 300000; u.fails = 0; } save(); throw new Error('Invalid email or password'); }
  u.fails = 0; await sendOtp(email, 'login'); res.json({ ok: true }); }));
app.post('/api/forgot', wrap(async (req, res) => { await sendOtp(normEmail(req.body.email), 'reset'); res.json({ ok: true }); }));
app.post('/api/verify', wrap(async (req, res) => {
  const email = normEmail(req.body.email), purpose = ['signup', 'login', 'reset'].includes(req.body.purpose) ? req.body.purpose : 'login', k = purpose + ':' + email, o = db.otps[k];
  if (!o || Date.now() > o.exp || o.tries >= 5) throw new Error('Code expired. Request a new one.');
  if (purpose === 'reset') chkPw(req.body.password);
  o.tries++; if (sha(String(req.body.code).trim() + email) !== o.h) { save(); throw new Error('Wrong code'); }
  if (purpose === 'signup') db.users[email] = o.pw; else if (purpose === 'reset') db.users[email] = hashPw(String(req.body.password)); else if (!db.users[email]) throw new Error('Account not found');
  delete db.otps[k]; save();
  res.setHeader('Set-Cookie', `sid=${makeSession(email)}; HttpOnly; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
  res.json({ ok: true });
}));
app.post('/api/logout', (req, res) => { res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0'); res.json({ ok: true }); });
app.get('/api/me', auth, (req, res) => res.json({ email: req.user, telegram: Object.values(db.links).includes(req.user), bot: !!bot, botName: botName, key: keyOf(req.user), hook: db.hooks[req.user] || '' }));
app.get('/api/monitors', auth, (req, res) => res.json(db.monitors.filter(m => m.owner === req.user).map(pub)));
app.post('/api/monitors', auth, wrap((req, res) => { const b = req.body; res.json(pub(addMonitor(req.user, b.name, b.url, b.type, b.port, b.interval, b.keyword))); }));
app.delete('/api/monitors/:id', auth, (req, res) => { db.monitors = db.monitors.filter(m => !(m.id === req.params.id && m.owner === req.user)); save(); res.json({ ok: true }); });
app.post('/api/monitors/:id/pause', auth, (req, res) => { const m = db.monitors.find(m => m.id === req.params.id && m.owner === req.user); if (m) { m.paused = !m.paused; save(); } res.json({ ok: true }); });
app.post('/api/monitors/:id/check', auth, wrap(async (req, res) => { const m = db.monitors.find(m => m.id === req.params.id && m.owner === req.user); if (m) await runCheck(m); res.json({ ok: true }); }));
app.post('/api/tool/:name', auth, wrap(async (req, res) => { const f = tools[req.params.name]; if (!f) throw new Error('Unknown tool'); res.json(await f(String(req.body.target || ''), req.body.port)); }));
app.post('/api/link-code', auth, (req, res) => { const c = crypto.randomBytes(3).toString('hex').toUpperCase(); db.linkCodes[c] = { email: req.user, exp: Date.now() + 600000 }; save(); res.json({ code: c }); });

const keyOf = e => sha(e + SESSION_SECRET).slice(0, 12);
app.post('/api/monitors/:id/public', auth, (req, res) => { const m = db.monitors.find(m => m.id === req.params.id && m.owner === req.user); if (m) { m.public = m.public === false; save(); } res.json({ ok: true }); });
app.get('/api/incidents', auth, (req, res) => res.json(db.incidents.filter(i => i.owner === req.user).slice(-30).reverse()));
app.post('/api/webhook', auth, wrap(async (req, res) => { const u = String(req.body.url || '').trim(); if (u) { const p = new URL(u); if (p.protocol !== 'https:') throw new Error('Webhook must be https'); await safe(p.hostname); db.hooks[req.user] = u; } else delete db.hooks[req.user]; save(); res.json({ ok: true }); }));
app.get('/api/public/:k', (req, res) => { const k = req.params.k, l = db.monitors.filter(m => m.public !== false && keyOf(m.owner) === k);
  res.json({ monitors: l.map(m => ({ name: m.name, status: m.status, ms: m.ms, uptime: pub(m).uptime, history: (m.history || []).slice(-40) })), incidents: db.incidents.filter(i => keyOf(i.owner) === k).slice(-15).reverse().map(i => ({ name: i.name, up: i.up, t: i.t })) }); });

// ---------- telegram ----------
let bot = null, botName = '';
if (TELEGRAM_BOT_TOKEN) {
  bot = new TelegramBot(TELEGRAM_BOT_TOKEN, { polling: true });
  bot.getMe().then(me => botName = me.username).catch(() => {});
  const help = `🛰 *Ahar Monitor*\n\n/link CODE – connect your account (get code on the website)\n/list – your monitors\n/add name url [minutes] – add website monitor\n/addport name host port – add port monitor\n/remove id – delete monitor\n/pause id – pause/resume\n/status – quick summary\n\n*Tools*\n/http url\n/headers url\n/redirects url\n/ssl domain\n/dns domain\n/ip domain\n/security url\n/speed url\n/incidents – recent outages\n/webhook url – Slack/Discord alerts\n/port host [port]\n/unlink`;
  bot.onText(/^\/(start|help)/, m => bot.sendMessage(m.chat.id, help, { parse_mode: 'Markdown' }));
  bot.onText(/^\/link\s+(\w+)/, (m, a) => {
    const l = db.linkCodes[a[1].toUpperCase()]; if (!l || Date.now() > l.exp) return bot.sendMessage(m.chat.id, '❌ Invalid or expired code.');
    db.links[m.chat.id] = l.email; delete db.linkCodes[a[1].toUpperCase()]; save(); bot.sendMessage(m.chat.id, `✅ Linked to ${l.email}. You'll get alerts here.`);
  });
  bot.onText(/^\/unlink/, m => { delete db.links[m.chat.id]; save(); bot.sendMessage(m.chat.id, 'Unlinked.'); });
  const guard = (re, fn) => bot.onText(re, async (m, a) => {
    const email = db.links[m.chat.id]; if (!email) return bot.sendMessage(m.chat.id, '🔒 Link first: get a code on the website, then /link CODE');
    try { const out = await fn(email, a, m); if (out) bot.sendMessage(m.chat.id, out); } catch (e) { bot.sendMessage(m.chat.id, '⚠️ ' + e.message); }
  });
  const mine = e => db.monitors.filter(m => m.owner === e);
  guard(/^\/list/, e => mine(e).map(m => `${m.status === 'up' ? '🟢' : m.status === 'down' ? '🔴' : '⚪'} ${m.id} ${m.name}${m.paused ? ' ⏸' : ''}\n   ${m.url} · ${m.ms ?? '-'}ms`).join('\n') || 'No monitors. Use /add name url');
  guard(/^\/status/, e => { const l = mine(e); return `📊 ${l.length} monitors · 🟢 ${l.filter(m => m.status === 'up').length} up · 🔴 ${l.filter(m => m.status === 'down').length} down`; });
  guard(/^\/add\s+(\S+)\s+(\S+)(?:\s+(\d+))?/, (e, a) => { const m = addMonitor(e, a[1], a[2], 'http', null, a[3]); return `➕ Added ${m.name} (id ${m.id}), every ${m.interval} min`; });
  guard(/^\/addport\s+(\S+)\s+(\S+)\s+(\d+)/, (e, a) => { const m = addMonitor(e, a[1], a[2], 'port', a[3]); return `➕ Added ${m.name} (id ${m.id})`; });
  guard(/^\/remove\s+(\w+)/, (e, a) => { db.monitors = db.monitors.filter(m => !(m.id === a[1] && m.owner === e)); save(); return '🗑 Removed'; });
  guard(/^\/pause\s+(\w+)/, (e, a) => { const m = mine(e).find(m => m.id === a[1]); if (!m) return 'Not found'; m.paused = !m.paused; save(); return m.paused ? '⏸ Paused' : '▶️ Resumed'; });
  guard(/^\/incidents/, e => db.incidents.filter(i => i.owner === e).slice(-10).reverse().map(i => `${i.up ? '✅' : '🔴'} ${i.name} · ${new Date(i.t).toUTCString()}`).join('\n') || 'No incidents 🎉');
  guard(/^\/webhook\s+(\S+)/, async (e, a) => { const p = new URL(a[1]); if (p.protocol !== 'https:') throw new Error('https only'); await safe(p.hostname); db.hooks[e] = a[1]; save(); return '🔔 Webhook saved'; });
  for (const n of ['http', 'headers', 'redirects', 'ssl', 'dns', 'ip', 'security', 'speed']) guard(new RegExp(`^\\/${n}\\s+(\\S+)`), async (e, a) => fmt(await tools[n](a[1])));
  guard(/^\/port\s+(\S+)(?:\s+(\d+))?/, async (e, a) => fmt(await tools.port(a[1], a[2])));
}

if (smtps.length) smtps[0].verify().then(() => console.log('Gmail SMTP ready (port 587)')).catch(e => console.warn('Gmail SMTP not reachable on 587:', e.code || e.message));
app.listen(PORT, () => console.log('Ahar Monitor on :' + PORT));
