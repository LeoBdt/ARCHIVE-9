# syntax=docker/dockerfile:1

# A version of the game to try at /jeu-essai: the server of game.Dockerfile, with its page inside.
FROM node:26-alpine AS build
RUN npm install -g pnpm@12.21.0
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter @archive-9/game...
# What the banner says after « Essai »
ARG TRIAL_VERSION=local
RUN TRIAL_VERSION="$TRIAL_VERSION" pnpm --filter @archive-9/game build:trial

FROM node:26-alpine AS deps
RUN npm install -g pnpm@12.21.0
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --prod
COPY . .
RUN pnpm install --offline --prod --frozen-lockfile --filter @archive-9/game...
# The page is built above: its sources, sounds included, would only double the image
RUN rm -rf apps/game/src/client

FROM node:26-alpine
ARG GIT_SHA=dev
ENV NODE_ENV=production GAME_TRIAL=1 GIT_SHA=$GIT_SHA
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=deps --chown=node:node /app/packages ./packages
COPY --from=deps --chown=node:node /app/apps/game ./apps/game
COPY --from=build --chown=node:node /app/apps/game/dist/trial ./apps/game/dist/trial
USER node
WORKDIR /app/apps/game
EXPOSE 8091
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=2s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8091/health || exit 1
CMD ["node", "--max-old-space-size=96", "src/main.ts"]
