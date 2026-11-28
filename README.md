# 🛰 Ahar Monitor

**Website, SSL, DNS and port monitoring with a full Telegram bot, email + password + OTP login, webhook alerts and a public status page.**

Ahar Monitor is a small, self-hosted Node.js application. You add websites or servers, it checks them on a schedule, and it tells you the moment something goes down or recovers, by email, Telegram and webhook. The same network tools (HTTP, SSL, DNS, port and more) are available both in the web dashboard and inside your Telegram bot.

---

## Table of contents

1. [Features](#1-features)
2. [Project structure](#2-project-structure)
3. [Requirements](#3-requirements)
4. [Quick start](#4-quick-start)
5. [Configuration (environment variables)](#5-configuration-environment-variables)
6. [Setting up email (Gmail SMTP and the noreply sender)](#6-setting-up-email-gmail-smtp-and-the-noreply-sender)
7. [Setting up the Telegram bot](#7-setting-up-the-telegram-bot)
8. [Deploying to runsite.app (or any Node host)](#8-deploying-to-runsiteapp-or-any-node-host)
9. [How authentication works](#9-how-authentication-works)
10. [How monitoring works](#10-how-monitoring-works)
11. [The tools](#11-the-tools)
12. [Telegram command reference](#12-telegram-command-reference)
13. [Webhooks](#13-webhooks)
14. [Public status page](#14-public-status-page)
15. [HTTP API reference](#15-http-api-reference)
16. [Data storage](#16-data-storage)
17. [Security notes](#17-security-notes)
18. [Known limitations](#18-known-limitations)
19. [Troubleshooting](#19-troubleshooting)
20. [Customizing](#20-customizing)
21. [Roadmap ideas](#21-roadmap-ideas)

---

## 1. Features

**Monitoring**
- Website (HTTP/HTTPS) monitors with status code, response time and rolling uptime percentage.
- TCP port monitors for anything that is not a website (SSH, databases, mail, game servers).
- Optional **keyword check**: a page that returns 200 but is missing your expected text is marked down.
- Check intervals of 1, 5, 15 or 60 minutes. Pause, resume, check now or delete any monitor.
- History bar chart of the most recent checks for every monitor.
- Incident log: every outage and recovery is recorded with a timestamp.

**Alerts**
- Email, Telegram and webhook (Slack/Discord compatible), sent when a monitor changes state.

**Tools** (web dashboard and Telegram)
- HTTP check, response headers, redirect chain, SSL certificate, DNS records, IP lookup, port check, security headers grade and speed check.

**Accounts and security**
- Sign up with email and password, then confirm with a one-time code emailed to you.
- Sign in with email and password, then confirm with a fresh code every time.
- Forgot-password flow using an emailed code.
- Passwords hashed with scrypt, codes hashed with SHA-256, signed HttpOnly session cookies.
- SSRF protection that blocks private and internal addresses in all tools.

**Website**
- Landing page, features page, documentation page, login page, dashboard and public status page.
- SVG logo and favicon, responsive layout, automatic light and dark mode.

---

## 2. Project structure

```
ahar-monitor/
├── server.js          Backend: API, auth, scheduler, tools, email, Telegram bot
├── package.json       Dependencies and start script
├── .env.example       Template of environment variables (not loaded automatically)
├── .gitignore         Keeps secrets and data.json out of git
├── README.md          This file
└── public/            Static website served by Express
    ├── index.html     Landing page
    ├── features.html  Detailed features page
    ├── docs.html      Short user documentation
    ├── login.html     Sign in / Create account / Forgot password / OTP screens
    ├── app.html       The dashboard (requires login)
    ├── status.html    Public status page (reads ?k=YOUR_KEY)
    ├── style.css      Shared styles for the marketing, docs and status pages
    ├── logo.svg       Full logo
    └── favicon.svg    Browser tab icon
```

Created at runtime: `data.json` (the database, see [Data storage](#16-data-storage)).

The whole backend is one file on purpose, so it is easy to read and change.

---

## 3. Requirements

- **Node.js 18 or newer** (the app uses the built-in `fetch`, `AbortSignal.timeout` and `crypto.randomInt`).
- A **Gmail account with 2-Step Verification** and an **app password** (for sending emails).
- A **Telegram bot token** from @BotFather (optional, but needed for the bot and Telegram alerts).
- Outbound internet access from wherever you host it (SMTP to Gmail, HTTPS to Telegram, and the sites you monitor).

---

## 4. Quick start

### Run locally

```bash
unzip ahar-monitor.zip
cd ahar-monitor
npm install

# Set the variables for this terminal session (Linux/macOS)
export GMAIL_USER="you@gmail.com"
export GMAIL_APP_PASSWORD="your app password"
export FROM_EMAIL="noreply@aharai.qzz.io"
export TELEGRAM_BOT_TOKEN="123456:ABC..."
export SESSION_SECRET="$(openssl rand -hex 32)"

npm start
```

Open http://localhost:3000.

> **The app does not read `.env` files by itself.** `.env.example` is just a template. If you prefer a file, on Node 20.6 or newer you can run `node --env-file=.env server.js`. On a host like runsite.app, set the variables in the host's dashboard instead of shipping a file.

### First run checklist

1. Go to `/login.html` and choose **Create account**.
2. Enter your email and a password (8 characters or more). A 6-digit code arrives by email.
3. Enter the code. You land in the dashboard.
4. Add your first monitor.
5. Click **Get link code** in the Telegram section, then send `/link CODE` to your bot.

---

## 5. Configuration (environment variables)

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `GMAIL_USER` | Yes | none | The Gmail address used to log in to SMTP. |
| `GMAIL_APP_PASSWORD` | Yes | none | A Google app password (16 characters), not your normal password. |
| `FROM_EMAIL` | No | `noreply@aharai.qzz.io` | The sender address shown to recipients. See [section 6](#6-setting-up-email-gmail-smtp-and-the-noreply-sender). |
| `TELEGRAM_BOT_TOKEN` | For Telegram | none | Token from @BotFather. Without it the web app works but the bot is disabled. |
| `SESSION_SECRET` | **Yes, set it** | `change-me-please` | Secret used to sign session cookies and derive status page keys. |
| `PORT` | No | `3000` | Port the web server listens on. Many hosts set this for you. |
| `DB_FILE` | No | `./data.json` | Path of the JSON database file. Point it at a persistent disk. |

**About `SESSION_SECRET`:** if you leave the default, anyone who reads this README could forge a session cookie. Always set a long random value. Changing it later logs everyone out and changes every public status page link.

**Never commit real credentials.** If a credential has ever been pasted into a chat, a ticket or a repository, treat it as exposed and rotate it.

---

## 6. Setting up email (Gmail SMTP and the noreply sender)

The app sends login codes and down/up alerts through Gmail SMTP using Nodemailer.

### Step 1: create a Gmail app password

1. Turn on 2-Step Verification for the Gmail account.
2. Open https://myaccount.google.com/apppasswords
3. Create an app password and copy the 16 characters.
4. Put it in `GMAIL_APP_PASSWORD`. Spaces do not matter.

### Step 2: make the sender show as noreply@aharai.qzz.io

The app asks Gmail to send "from" `Ahar Monitor <noreply@aharai.qzz.io>`. **Gmail only honors a custom From address if it is a verified alias on the account.** Otherwise Gmail silently replaces it with your Gmail address.

1. In Gmail go to **Settings → See all settings → Accounts and Import → Send mail as → Add another email address**.
2. Enter `noreply@aharai.qzz.io`.
3. Gmail sends a confirmation email to that address, so you must be able to **receive mail at it**. Set up forwarding or an inbox for `aharai.qzz.io` first (for example with your DNS or mail provider's email forwarding).
4. Click the confirmation link or enter the code.

### Step 3: improve deliverability (recommended)

Add these DNS records for `aharai.qzz.io`:

- **SPF** (TXT on the domain): `v=spf1 include:_spf.google.com ~all`
- **DMARC** (TXT on `_dmarc`): `v=DMARC1; p=none; rua=mailto:you@example.com` (start relaxed)

An honest caveat: with a normal (free) Gmail account, outgoing mail is signed with Google's own DKIM key, not one for your domain. Receivers may show "via gmail.com", and a strict DMARC policy on your domain could send codes to spam. Google Workspace or a transactional email service (Brevo, Resend, Mailgun, Amazon SES) lets you sign with your own domain. Switching only requires changing the `nodemailer.createTransport(...)` block near the top of `server.js`.

### Limits

Consumer Gmail allows roughly 500 messages a day. Each login code and each alert is one message.

---

## 7. Setting up the Telegram bot

1. Open Telegram and talk to **@BotFather**.
2. Send `/newbot`, choose a name and a username ending in `bot`.
3. Copy the token it gives you into `TELEGRAM_BOT_TOKEN`.
4. Start the app. It connects using **long polling**, so no public webhook URL or HTTPS setup is needed for the bot.
5. In the dashboard click **Get link code** (valid 10 minutes). Send `/link CODE` to your bot.
6. The bot replies that it is linked. You now receive alerts there and can use every command.

Notes:
- Only **one running instance** can poll a bot at a time. If you run it locally and on a server with the same token, Telegram will report a conflict. Stop one of them.
- Any commands except `/start`, `/help` and `/link` require a linked account.
- One Telegram chat links to one account. `/unlink` removes the link.
- Optional: in @BotFather use `/setcommands` and paste the list from [section 12](#12-telegram-command-reference) to get the command menu in Telegram.

---

## 8. Deploying to runsite.app (or any Node host)

The exact upload method depends on the host, but the app only needs the standard Node workflow:

1. Upload the project (the zip contents, without `node_modules`).
2. Install command: `npm install`
3. Start command: `npm start`
4. Set the environment variables from [section 5](#5-configuration-environment-variables) in the host's settings.
5. Make sure the host exposes the port it passes in `PORT`.
6. Use **HTTPS**. The app sets the `Secure` cookie flag automatically when it sees HTTPS (including via `x-forwarded-proto`).

**Persistence matters.** The database is a single JSON file. If your host wipes the filesystem on every deploy or restart, accounts and monitors are lost. Use a persistent volume and set `DB_FILE` to a path on it, for example `/data/ahar.json`. If the host offers no persistent disk, consider changing the storage layer to an external database (see [Roadmap ideas](#21-roadmap-ideas)).

**Run a single instance.** The scheduler, the Telegram poller and the file database all assume one process. Do not scale horizontally without redesigning storage.

---

## 9. How authentication works

All three flows end with a signed session cookie that lasts 30 days.

### Create account
1. `POST /api/signup` with email and password. The password is hashed with scrypt and stored **inside the pending code record**, not in the user table yet.
2. A 6-digit code is emailed.
3. `POST /api/verify` with `purpose: "signup"`. If the code is right, the account is created and you are signed in.

An account is therefore only created after the email address is proven.

### Sign in
1. `POST /api/login` with email and password. If correct, a code is emailed. If wrong, the reply is a generic "Invalid email or password".
2. `POST /api/verify` with `purpose: "login"` and the code. A session cookie is issued.

Five wrong passwords lock that account for 5 minutes.

### Forgot password
1. `POST /api/forgot` with an email. A code is emailed.
2. `POST /api/verify` with `purpose: "reset"`, the code and a **new password**. The password is replaced and you are signed in.

Because the code proves ownership of the mailbox, "forgot password" also works for an email that has monitors but no password yet (for example, someone who used an earlier code-only version).

### One-time code rules
- 6 digits, valid for 10 minutes.
- Maximum 5 attempts per code.
- A new code can be requested once every 60 seconds per email and purpose.
- Stored only as a SHA-256 hash.

### Sessions
The cookie holds `email|expiry` signed with HMAC-SHA256 using `SESSION_SECRET`. It is `HttpOnly` and `SameSite=Lax`. Sessions are stateless, which means **Log out clears the cookie in that browser but cannot revoke a cookie stolen earlier**. Changing `SESSION_SECRET` invalidates all sessions at once.

---

## 10. How monitoring works

- A scheduler wakes every **15 seconds** and runs any monitor whose interval has elapsed.
- **Website monitors** request the URL (redirects followed, 15 second timeout, user agent `AharMonitor/1.0`). A status below 400 counts as **up**. Anything else, a timeout or a network error counts as **down**.
- **Keyword monitors** additionally download the page body and require the keyword to appear (case sensitive). Otherwise the monitor is **down** with the reason "Keyword missing".
- **Port monitors** open a TCP connection with a 6 second timeout. Open means up.
- Each monitor keeps its **last 60 results** (time, up or down, milliseconds) for the history bars.
- **Uptime %** is successful checks divided by total checks since the monitor was created.
- A new monitor is checked immediately. The first result never triggers an alert, only **changes** afterwards do.
- On a change from up to down or down to up the app:
  1. records an incident (the last 300 are kept),
  2. emails the account owner,
  3. messages every Telegram chat linked to that account,
  4. posts to the account's webhook if one is set.
- Monitors set to **Private** are hidden from the public status page. All monitors are Public by default.

---

## 11. The tools

Available in the dashboard (Tools card) and as Telegram commands. Inputs can be a domain or a full URL (`https://` is assumed when missing).

| Tool | Telegram | What it returns |
|---|---|---|
| HTTP check | `/http` | Final URL, status code, success flag, response time, server and content type. |
| Headers | `/headers` | All response headers. |
| Redirects | `/redirects` | Up to 8 hops of the redirect chain with status codes. |
| SSL | `/ssl` | Issuer, subject, valid from and to, days left and TLS protocol (port 443). |
| DNS | `/dns` | A, AAAA, MX, NS, TXT and CNAME records that exist. |
| IP lookup | `/ip` | Resolved IP addresses. |
| Port check | `/port host [port]` | OPEN, CLOSED or TIMEOUT with timing. Default port 443. |
| Security headers | `/security` | Presence of HSTS, CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy and Permissions-Policy, with a score out of 6. |
| Speed | `/speed` | Time to headers, page size, compression and cache header. |

**SSRF protection:** before any request the hostname is resolved and the tool refuses if any address is in a private or internal range (10.x, 127.x, 192.168.x, 172.16-31.x, 169.254.x, 0.x and the IPv6 equivalents). See [Known limitations](#18-known-limitations) for the edge cases.

---

## 12. Telegram command reference

| Command | Description |
|---|---|
| `/start`, `/help` | Show the help message. |
| `/link CODE` | Link this chat to your account using the code from the dashboard. |
| `/unlink` | Remove the link from this chat. |
| `/list` | List your monitors with status, id and latency. |
| `/status` | One-line summary: total, up and down. |
| `/add name url [minutes]` | Add a website monitor. The name cannot contain spaces. |
| `/addport name host port` | Add a TCP port monitor. |
| `/remove id` | Delete a monitor by its id (shown in `/list`). |
| `/pause id` | Pause or resume a monitor. |
| `/incidents` | Your 10 most recent incidents. |
| `/webhook url` | Save a Slack/Discord-compatible https webhook. |
| `/http url` | HTTP check. |
| `/headers url` | Response headers. |
| `/redirects url` | Redirect chain. |
| `/ssl domain` | SSL certificate info. |
| `/dns domain` | DNS records. |
| `/ip domain` | IP lookup. |
| `/port host [port]` | Port check. |
| `/security url` | Security headers grade. |
| `/speed url` | Speed check. |

Example session:

```
/add shop shop.example.com 1
➕ Added shop (id a1b2c3), every 1 min
/ssl shop.example.com
days left: 62
🔴 shop is DOWN (shop.example.com) — HTTP 503
✅ shop is UP (shop.example.com) — HTTP 200
```

To enable the command menu in Telegram, send `/setcommands` to @BotFather and paste:

```
help - Show help
link - Link your account
list - List monitors
status - Quick summary
add - Add website monitor
addport - Add port monitor
remove - Delete a monitor
pause - Pause or resume
incidents - Recent outages
webhook - Set alert webhook
http - HTTP check
headers - Response headers
redirects - Redirect chain
ssl - SSL certificate
dns - DNS records
ip - IP lookup
port - Port check
security - Security headers
speed - Speed check
unlink - Unlink this chat
```

---

## 13. Webhooks

Set an **https** URL in the dashboard (Alerts and status page card) or with `/webhook url`. On every state change the server sends a `POST` with `Content-Type: application/json`:

```json
{
  "text": "🔴 shop is DOWN (shop.example.com) — HTTP 503",
  "content": "🔴 shop is DOWN (shop.example.com) — HTTP 503",
  "monitor": "shop",
  "status": "down"
}
```

- `text` makes it work with **Slack incoming webhooks**.
- `content` makes it work with **Discord webhooks**.
- `monitor` and `status` (`up` or `down`) are for your own automation (Zapier, n8n, scripts).

Only https URLs pointing to public addresses are accepted. Delivery is fire-and-forget with no retries. To remove the webhook, save an empty value in the dashboard.

---

## 14. Public status page

Every account has a public page at:

```
https://YOUR-SITE/status.html?k=YOUR_KEY
```

Your exact link is shown in the dashboard under **Alerts and status page**.

- Shows an overall banner (all operational or some down), each public monitor with a history bar and uptime %, and the last 15 incidents.
- Monitor **URLs and hosts are never exposed**, only names, status, latency and uptime.
- The page refreshes itself every 30 seconds.
- The key is the first 12 characters of `SHA-256(email + SESSION_SECRET)`. It is hard to guess but it is a link, not a login: anyone who has it can view the page. Use **Private** on a monitor to remove it from the page. Changing `SESSION_SECRET` changes the key.

---

## 15. HTTP API reference

Endpoints marked 🔒 need the session cookie. Request and response bodies are JSON. Errors return a non-2xx status and `{ "error": "message" }`.

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/signup` | | `{email, password}` Start sign-up, emails a code. |
| POST | `/api/login` | | `{email, password}` Check password, emails a code. |
| POST | `/api/forgot` | | `{email}` Emails a reset code. |
| POST | `/api/verify` | | `{email, code, purpose, password?}` Finish signup, login or reset (`password` only for `reset`). Sets the cookie. |
| POST | `/api/logout` | | Clears the cookie. |
| GET | `/api/me` | 🔒 | Email, Telegram link state, bot username, status page key and webhook. |
| GET | `/api/monitors` | 🔒 | Your monitors with history and uptime. |
| POST | `/api/monitors` | 🔒 | `{name, url, type, port?, interval, keyword?}` Create a monitor (`type` is `http` or `port`). |
| DELETE | `/api/monitors/:id` | 🔒 | Delete a monitor. |
| POST | `/api/monitors/:id/pause` | 🔒 | Toggle pause. |
| POST | `/api/monitors/:id/check` | 🔒 | Run a check now. |
| POST | `/api/monitors/:id/public` | 🔒 | Toggle public/private on the status page. |
| GET | `/api/incidents` | 🔒 | Your last 30 incidents. |
| POST | `/api/webhook` | 🔒 | `{url}` Save (or clear with an empty string) your webhook. |
| POST | `/api/tool/:name` | 🔒 | `{target, port?}` Run a tool: `http`, `headers`, `redirects`, `ssl`, `dns`, `ip`, `port`, `security`, `speed`. |
| POST | `/api/link-code` | 🔒 | Generate a Telegram link code. |
| GET | `/api/public/:key` | | Public status data for a status page key. |

---

## 16. Data storage

Everything is stored in one JSON file (`data.json` by default, or `DB_FILE`). Writes are debounced by 500 ms and happen asynchronously.

```jsonc
{
  "users":     { "a@b.com": { "salt": "...", "hash": "...", "fails": 0, "lock": 0 } },
  "monitors":  [ { "id": "a1b2c3", "owner": "a@b.com", "name": "shop", "url": "shop.example.com",
                   "type": "http", "interval": 5, "keyword": "Add to cart", "public": true,
                   "status": "up", "ms": 182, "info": "HTTP 200", "checks": 120, "ups": 119,
                   "history": [ { "t": 1700000000000, "up": true, "ms": 182 } ] } ],
  "incidents": [ { "owner": "a@b.com", "name": "shop", "up": false, "info": "HTTP 503", "t": 1700000000000 } ],
  "hooks":     { "a@b.com": "https://hooks.slack.com/..." },
  "links":     { "123456789": "a@b.com" },      // Telegram chat id -> account
  "linkCodes": { "AB12CD": { "email": "a@b.com", "exp": 1700000000000 } },
  "otps":      { "login:a@b.com": { "h": "sha256...", "exp": 0, "tries": 0, "sent": 0 } }
}
```

**Backups:** copy the file while the app is running or stop it first. To migrate, move the file and point `DB_FILE` at it. To reset everything, delete it.

---

## 17. Security notes

What is in place:
- scrypt password hashing with a per-user random salt and constant-time comparison.
- One-time codes: hashed, expiring, attempt-limited and rate-limited.
- Generic login error to avoid revealing which emails exist.
- Account lockout after 5 wrong passwords.
- HttpOnly, SameSite=Lax, Secure-when-HTTPS cookies signed with HMAC.
- SSRF guard on tools, monitors and webhooks.
- Public pages never reveal monitored hosts.
- All user-supplied text is escaped before it is placed into the dashboard and status page HTML.

What you should do:
- Set a strong `SESSION_SECRET`.
- Serve over HTTPS only.
- Keep credentials in the host's environment settings, not in files or chats.
- Rotate the Gmail app password if it was ever shared.

---

## 18. Known limitations

Being upfront about what this version does not do:

- **Single process, JSON file storage.** Fine for personal and small team use, not for thousands of monitors or multiple servers.
- **Monitoring runs from one location.** A route problem between your host and the target can look like downtime. There are no multi-region checks.
- **SSRF guard is best-effort.** It checks the DNS result before connecting, but a hostile DNS server could change its answer between the check and the request (DNS rebinding). Do not run this on a network where internal services must stay private from untrusted users without adding a network-level egress filter.
- **No per-IP rate limiting.** Codes are limited per email and logins are locked per account, but a flood of requests from one IP is not throttled. Put it behind a proxy or WAF if exposed to hostile traffic.
- **Sessions cannot be revoked individually** (see section 9).
- **No CSRF tokens.** Protection relies on `SameSite=Lax` cookies and JSON-only endpoints.
- **Alerts are fire-and-forget.** A failed email, Telegram message or webhook is not retried.
- **No flapping protection.** One failed check marks a monitor down. A flaky site can generate many alerts.
- **Uptime is lifetime-based**, not per day or per 30 days, and only the last 60 checks are kept in history.
- **SSL tool checks port 443 only**, and SSL expiry is not yet a scheduled alert.
- **Email depends on Gmail limits** and the sender alias setup in section 6.

---

## 19. Troubleshooting

**The OTP email never arrives**
- Check spam. Confirm `GMAIL_USER` and `GMAIL_APP_PASSWORD` (the app must have 2-Step Verification, and the password must be an *app* password).
- Look at the server logs for an SMTP authentication error.
- If it arrives from your Gmail address rather than noreply@aharai.qzz.io, the alias is not verified (section 6).
- You can request a new code only once per 60 seconds.

**"Invalid email or password" but I am sure it is right**
- You may have signed up with an earlier code-only version. Use **Forgot password** once to set a password.
- After 5 failures the account is locked for 5 minutes.

**"Code expired. Request a new one."**
- Codes last 10 minutes and allow 5 tries. Go back and resend.

**The Telegram bot does not answer**
- Check `TELEGRAM_BOT_TOKEN` and that the app started without errors.
- Make sure only one instance is running (a second poller causes a 409 conflict).
- Commands other than `/help` and `/link` need `/link CODE` first.

**`/link` says invalid or expired**
- Codes last 10 minutes. Generate a fresh one in the dashboard.

**Monitors or accounts disappear after a redeploy**
- The host wiped the filesystem. Use a persistent volume and set `DB_FILE`.

**A monitor says "Private/internal addresses are blocked"**
- The hostname resolves to a private IP. Monitoring internal services needs the app to be deployed inside that network and the guard function (`safe` / `priv` in `server.js`) adjusted deliberately.

**The site is up but marked down**
- Check the keyword (it is case sensitive), whether the site blocks the `AharMonitor/1.0` user agent, and whether it responds within 15 seconds.

**Login redirects back to the login page in a loop**
- Cookies are blocked or the app is behind a proxy that does not pass `x-forwarded-proto`. Make sure the site is served over HTTPS consistently.

---

## 20. Customizing

- **Name and branding:** search for "Ahar Monitor" in the HTML files and `server.js` (email subject and body).
- **Colors:** edit the CSS variables at the top of `public/style.css` (`--ac` is the accent). `app.html` and `login.html` carry their own copies of the variables.
- **Logo:** replace `public/logo.svg` and `public/favicon.svg`.
- **Sender address:** change `FROM_EMAIL`.
- **Intervals:** edit the `<select id="i">` options in `app.html`. The server enforces a minimum of 1 minute.
- **Check timeouts:** HTTP timeout is in the `hit()` function (15000 ms), port timeout is in `tools.port` (6000 ms).
- **Email provider:** replace the `nodemailer.createTransport` call.
- **Add a tool:** add a function to the `tools` object in `server.js`. It is automatically exposed at `/api/tool/<name>`. Add its name to the tool list in `app.html` and to the Telegram loop to expose it in the bot.

---

## 21. Roadmap ideas

Not built yet, listed so nobody assumes they exist:

- Multi-region checks and flapping protection (alert after N consecutive failures)
- SSL and domain expiry alerts, scheduled
- SMS, push and Microsoft Teams alerts
- Custom domains for status pages and per-page branding
- Teams, roles and shared monitors
- Maintenance windows
- Response-time charts and daily or monthly uptime reports
- Heartbeat (cron job) monitors
- Real database (SQLite or Postgres) instead of a JSON file
- Session revocation and per-IP rate limiting
- Two-factor authentication beyond email codes

---

Made for people who want to know their site is down before their users do. 🛰

---

## Appendix: running with Docker

The project ships with a `Dockerfile`, `.dockerignore` and `docker-compose.yml`.

**Plain Docker**

```bash
docker build -t ahar-monitor .
docker run -d --name ahar-monitor --restart unless-stopped \
  -p 3000:3000 \
  -v ahar-data:/data \
  -e GMAIL_USER="you@gmail.com" \
  -e GMAIL_APP_PASSWORD="your app password" \
  -e FROM_EMAIL="noreply@aharai.qzz.io" \
  -e TELEGRAM_BOT_TOKEN="123456:ABC..." \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  ahar-monitor
```

**Docker Compose**

Create a `.env` file next to `docker-compose.yml` (Compose reads it automatically for variable substitution; it is excluded from the image by `.dockerignore`):

```
GMAIL_USER=you@gmail.com
GMAIL_APP_PASSWORD=your app password
FROM_EMAIL=noreply@aharai.qzz.io
TELEGRAM_BOT_TOKEN=123456:ABC...
SESSION_SECRET=a-long-random-string
```

Then run `docker compose up -d --build`. Use `docker compose logs -f` to watch the logs.

Notes:
- Data is stored at `/data/data.json` inside the container, on the `ahar-data` volume, so it survives restarts and rebuilds. Back it up with `docker run --rm -v ahar-data:/data -v "$PWD":/backup alpine cp /data/data.json /backup/`.
- Keep `SESSION_SECRET` the same between runs, otherwise everyone is logged out and status page links change.
- The container runs as the unprivileged `node` user and includes a health check on port 3000.
- Run only one container per Telegram bot token.

---

## Appendix: Gmail sending and the `ECONNREFUSED` error

Ahar Monitor sends every email (login codes and alerts) through **Gmail SMTP** using your `GMAIL_USER` and `GMAIL_APP_PASSWORD`. It tries port **587** (STARTTLS) first and then port **465** (SSL). On startup the server log shows either `Gmail SMTP ready (port 587)` or a warning.

If you see `connect ECONNREFUSED ...:465` or "Cannot reach Gmail from this server", your **host blocks outgoing SMTP ports**. This is a hosting restriction, not a problem with your password. Options, all keeping Gmail:

1. Check whether the host has a setting to allow outbound SMTP, or ask its support.
2. Run the Docker image on a server that allows SMTP (most small VPS providers do, though some block port 25 only).
3. Use the Gmail API (HTTPS, port 443) instead of SMTP. This needs a Google Cloud OAuth client and a refresh token and is not included in this version.

If you see "Gmail rejected the login", check that 2-Step Verification is on, the app password is correct and `GMAIL_USER` is the same account that created it.

**Email design:** emails are generated by `email.js` (table layout, inline CSS, no external images). Set `PUBLIC_URL` (for example `https://aharmonitor.runsite.app`) to get an "Open dashboard" button in alert emails.
