FROM node:20-alpine

ENV NODE_ENV=production \
    PORT=3000 \
    DB_FILE=/data/data.json

WORKDIR /app

# Install dependencies first (better layer caching)
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force

# App code
COPY server.js email.js ./
COPY public ./public

# Persistent data directory, owned by the unprivileged "node" user
RUN mkdir -p /data && chown -R node:node /data /app
VOLUME /data

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:${PORT}/ >/dev/null || exit 1

CMD ["node", "server.js"]
