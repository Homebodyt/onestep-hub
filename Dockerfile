# Stage 1: Build frontend assets (Vite + PWA)
FROM node:22-slim AS builder

WORKDIR /app

COPY package.json .npmrc ./
RUN npm install --legacy-peer-deps --no-audit --no-fund

COPY index.html tsconfig.json vite.config.ts firebase-applet-config.json ./
COPY public ./public
COPY src ./src
COPY server ./server
COPY server.ts ./

RUN npm run build

# Stage 2: Minimal production runtime for Google Cloud Run
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY package.json .npmrc ./
RUN npm install --omit=dev --legacy-peer-deps --no-audit --no-fund

COPY --from=builder /app/dist ./dist
COPY firebase-applet-config.json ./firebase-applet-config.json
COPY server.ts ./server.ts
COPY server ./server
COPY src/db ./src/db
COPY src/lib/firebase-admin.ts ./src/lib/firebase-admin.ts
COPY src/middleware ./src/middleware
COPY src/types/portal.ts ./src/types/portal.ts

RUN chown -R node:node /app

USER node

EXPOSE 8080

CMD ["node", "server.ts"]
