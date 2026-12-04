FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json bun.lock* package-lock.json* ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund
COPY . .
RUN npm run build && npm run build:server

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV CAREER_OS_IN_DOCKER=1
COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/server.ts ./
COPY --from=builder /app/src ./src
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/deploy/postgres-schema.sql ./deploy/postgres-schema.sql
COPY --from=builder /app/tsconfig.json ./
COPY --from=builder /app/LICENSE ./
COPY --from=builder /app/DISCLAIMER.md ./
RUN mkdir -p /app/data/uploads/resumes /app/data/generated /app/data/logs && chown -R node:node /app/data
USER node
EXPOSE 3000
CMD ["node", "dist-server/server.mjs"]
