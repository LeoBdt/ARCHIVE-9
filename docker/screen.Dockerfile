# syntax=docker/dockerfile:1

FROM node:26-alpine AS build
RUN npm install -g pnpm@12.21.0
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter @archive-9/screen...
RUN pnpm --filter @archive-9/screen build

FROM node:26-alpine AS deps
RUN npm install -g pnpm@12.21.0
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --prod
COPY . .
RUN pnpm install --offline --prod --frozen-lockfile --filter @archive-9/screen...

FROM node:26-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
# Every workspace package, so a new one is never left out of the image
COPY --from=deps --chown=node:node /app/packages ./packages
COPY --from=deps --chown=node:node /app/apps/screen ./apps/screen
COPY --from=build --chown=node:node /app/apps/screen/dist ./apps/screen/dist
USER node
WORKDIR /app/apps/screen
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8090/health || exit 1
CMD ["node", "--max-old-space-size=96", "src/server/main.ts"]
