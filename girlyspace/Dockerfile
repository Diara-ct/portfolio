# Image de production GirlySpace (serveur web + API). Les données (base SQLite, photos envoyées) vont dans /data ;
# sur l'hébergement gratuit, elles sont sauvegardées en continu dans Supabase (voir server/cloud.js).

# Étape 1 : installation des dépendances (better-sqlite3 peut devoir être compilé)
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Étape 2 : image finale, sans les outils de compilation
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=3000 TRUST_PROXY=1
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY server ./server
COPY public ./public
COPY content ./content
RUN rm -rf content/private && mkdir -p /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/start.js"]
