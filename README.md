# Ahar Monitor
1. Upload this folder to runsite.app (Node 18+). Start command: `npm start`.
2. Set env vars (see .env.example): GMAIL_USER, GMAIL_APP_PASSWORD, FROM_EMAIL, TELEGRAM_BOT_TOKEN, SESSION_SECRET.
3. Create a bot with @BotFather for the token. Log in on the site, click "Get link code", send `/link CODE` to the bot.
Note: data.json needs a persistent disk on your host, or monitors reset on redeploy.
