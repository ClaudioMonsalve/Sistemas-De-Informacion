# ==================== STAGE 1: BUILD ====================
FROM node:22-alpine AS builder
WORKDIR /app/backend

RUN apk add --no-cache openssl

COPY backend/package.json backend/package-lock.json* ./
RUN npm ci || npm install

COPY backend/prisma ./prisma
COPY backend/prisma.config.ts ./
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npx prisma generate

COPY backend/tsconfig*.json backend/nest-cli.json ./
COPY backend/src ./src
RUN npm run build

# ==================== STAGE 2: PRODUCTION ====================
FROM node:22-alpine AS runner
WORKDIR /app/backend

RUN apk add --no-cache openssl

ENV NODE_ENV=production
ENV PORT=3000

COPY --from=builder /app/backend/package.json ./package.json
COPY --from=builder /app/backend/node_modules ./node_modules
COPY --from=builder /app/backend/dist ./dist
COPY --from=builder /app/backend/prisma ./prisma

# Frontend estático servido de forma segura por AppController
COPY index.html /app/index.html
COPY app.js /app/app.js

RUN mkdir -p /app/backend/uploads

EXPOSE 3000

CMD ["node", "dist/main.js"]
