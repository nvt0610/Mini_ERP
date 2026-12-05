# syntax=docker/dockerfile:1
# Backend Mini ERP — build nhiều tầng: image chạy chỉ có dist + dependencies production.

FROM node:22-slim AS build
WORKDIR /app
# Prisma engine cần OpenSSL
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
# App + seed (seed biên dịch sẵn để chạy bằng node trong container, không cần ts-node)
RUN npm run build && npm run build:seed && npm prune --omit=dev

FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/dist-seed ./dist-seed
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/prisma.config.ts ./
COPY --chown=node:node package.json ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Áp migration còn thiếu rồi chạy app (migrate deploy không xoá dữ liệu).
# `exec` để node thay sh làm PID 1 → nhận SIGTERM khi docker stop và tắt êm (đóng BullMQ, Prisma).
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/main.js"]
