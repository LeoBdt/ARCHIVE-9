# Development

## Repo layout

```
apps/
  bot/        Discord process, learning jobs, history backfill
  web/        the site: Hono server and React client
  screen/     le direct: Hono server and canvas page
  game/       the game: Node server and its page
packages/
  core/       domain types and rules, no I/O
  ai/         AI providers, tasks and prompts
  db/         Drizzle schema, migrations, database access
  game-protocol/  what the site and the game's server share
  config/     shared tsconfig and ESLint
docker/       Dockerfiles: bot, web, screen, game, and Postgres with pgvector
docs/         this documentation
```

How the pieces fit is in [Architecture](architecture.md).

## Getting started

Requirements: Node 24+, pnpm, Docker.

```sh
pnpm install
docker run -d --name archive9-pg -e POSTGRES_USER=archive9 -e POSTGRES_PASSWORD=change-me \
  -e POSTGRES_DB=archive9 -p 5432:5432 postgres:18-alpine
cp .env.example .env   # set DISCORD_TOKEN, DISCORD_GUILD_ID and the two AI keys
pnpm dev:bot
```

The `dev` scripts read `.env` at the root. `postgres:18-alpine` has no pgvector, so search stays by words; build `docker/postgres.Dockerfile` and run that image instead for search by meaning.

TypeScript runs directly on Node, with no build step. Only the browser clients go through Vite.

## Scripts

| Command | Description |
|---|---|
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript across all packages |
| `pnpm test` | Vitest (database tests need `TEST_DATABASE_URL`) |
| `pnpm test:coverage` | Vitest with coverage |
| `pnpm db:generate --name <name>` | new migration after a schema change |
| `pnpm dev:bot` | the bot, restarted on change |
| `pnpm dev:web` | the site's server (API); `pnpm --filter @archive-9/web dev:client` serves the client with Vite |
| `pnpm dev:screen` | le direct's server; `pnpm --filter @archive-9/screen dev:client` serves its page with Vite |
| `pnpm dev:game` | the game's server, on port 8091 (`GAME_PORT`); `pnpm --filter @archive-9/game dev:client` serves its page with Vite at `/jeu/`, on the site's port: run it instead of the site's. Both servers need the same `GAME_SECRET` |
| `pnpm --filter @archive-9/game crowd 10 40 60` | what 10, 40 then 60 made-up players running at once cost the game's server |
| `pnpm --filter @archive-9/web exec vite --mode mock` | the site's client on made-up data, without a database (open `/mock.html`) |
| `pnpm backfill --days 30 --dry-run` | count and price the history of the listened channels (`--max-cost <usd>` to analyse it) |

## Tests

- Vitest runs the `*.test.ts` files next to the code in `apps/*/src` and `packages/*/src`.
- Database tests only run with `TEST_DATABASE_URL`, e.g. `postgres://postgres:test@localhost:5432/test`, and are skipped without it. Each suite creates a fresh, migrated database next to that one and drops it afterwards, so that user must be allowed to create databases. Search by meaning is only tested when that Postgres has pgvector (CI uses `pgvector/pgvector`).
- The site's login is tested end to end against a fake Discord.
- Coverage threshold: 80% on `packages/core` and `packages/ai`.

## Database migrations

The schema is in [`packages/db/src/schema.ts`](../packages/db/src/schema.ts). After a change, `pnpm db:generate --name <name>` writes a migration in [`packages/db/migrations`](../packages/db/migrations). The bot applies pending migrations at start-up; the site and le direct never migrate.

During an [update](self-hosting.md#updates) the old site keeps running for a few seconds on the migrated database, and pages loaded on it call the new server. So a migration only adds (tables, columns with a default or nullable, indexes): renaming or dropping takes two versions, the first that stops using it, the next that drops it. The same goes for the API: a route or field an open page uses stays for one version.

## The site in development

`pnpm dev:web` serves the API on port 3000, and `pnpm --filter @archive-9/web dev:client` serves the client with Vite, which sends `/api` to it. The site needs the variables of its own block in `.env` (see [Site variables](self-hosting.md#site-variables)).

### The site on made-up data

`vite --mode mock` serves the client from `mock.html` on made-up data (`src/client/mock/`), with routes kept in memory, to look at the pages without a database. `vite build --mode mock` builds it into `dist/mock`, with relative paths so it opens from anywhere.

## Le direct in development

Run `pnpm dev:screen` and `pnpm --filter @archive-9/screen dev:client`, or go through the site: `pnpm dev:web` and `pnpm --filter @archive-9/web dev:client`, then `/direct` (with `SCREEN_URL=http://localhost:8090`). Le direct's server reads `SCREEN_DATABASE_URL` as `archive9_screen`, which the bot creates when `SCREEN_DB_PASSWORD` is set.

| Address | Effect |
|---|---|
| `?demo=1` | plays made-up events without a server |
| `?screen=<name>` | stays on one screen |
| `?play=<kind>` | plays one event |
| `?test=<animation>` | plays one animation of Admin's table |
| `?intro=0`, `?son=0`, `?musique=0` | no intro, no sound, no music |

`?screen=`, `?play=` and `?test=` skip the intro. `POST /api/dev/<kind>` on le direct's server sends one event through the real stream (never in production).

## The game in development

- **Text from members** (names, messages) reaches the page through `html` and `put` (`apps/game/src/client/ui/html.ts`): whatever is inserted is escaped. The lint refuses `innerHTML` and the like everywhere else in the game's page.
- **Several players on one machine**: with `GAME_SECRET=only-for-the-game-on-your-own-machine SITE_URL=http://localhost:5173 pnpm --filter @archive-9/game dev` and `dev:client`, no site is needed. `http://localhost:5173/jeu/?as=1` is the owner (several windows), `?as=2` to `?as=99` are other people. Without `?as`, the page plays alone. The purse is made up, in both cases; `?bourse=vraie` shows the server's. Vite signs these tickets itself, in development only. Progress then stays in the browser: the accounts need the built page, the site and `GAME_DATABASE_URL` (the site with `GAME_SAVES=on`).
- **The world's data**: Vite answers `/api/jeu/monde` itself, in development only, with a made-up server (`apps/game/src/client/dev/worlds.ts`). `?monde=` picks it: nothing for the server the kingdom was designed on, `vide` for one with nothing in it, `ordinaire` for a small server with its oddities (two channels of the same name, someone who left, no mood, a single reflection, a single model), `gros` for 80 channels and 150 dossiers, `robots` for the same with fifty bots, all out. Their Discord pictures are files of `apps/game/src/client/game/dev/pictures/`: nothing is asked of Discord. Some have none, and some have one that can't be read. `?monde=site` asks the real site instead, on the port `/api` is sent to.
- **Its life**: with a made-up server, the page plays one too (`apps/game/src/client/game/dev/made-up-life.js`: messages, decisions, a pass every 75 s, a day's journal), sent through the same functions as the real stream. `?monde=site` listens to the real one.
- **The panels' data**: Vite also answers the site's routes the panels read (`/api/me`, `/api/skills`, `/api/versions`, `/api/systeme`, `/api/waiting`, `/api/esprit`, `/api/relations`, `/api/dossiers/:id`, `/api/messages/:id`, `/api/jeu/cimetiere/:day`) for the same made-up server (`apps/game/src/client/dev/site.ts`). `?site=panne` makes them all fail, to see what the panels say then.
- **The entry's picture**: in development and in a trial, the character comes from a made-up avatar with a canned answer (`#ava=0` to `10`; `#entree=panne`, `plafond`, `change` for the cases). The real picture and the real request exist in the built page only.
- **Development tools** live in `apps/game/src/client/dev/` and `apps/game/src/client/game/dev/`, loaded behind `import.meta.env.DEV`. A test builds the page and fails if one of them, or an option read from the address, is in it.
- **What is being tried** ships at `/jeu-essai` and never at `/jeu`: `pnpm --filter @archive-9/game build:trial` builds that page (`vite build --mode trial`, in `dist/trial`), `build` the real one.
  - Each trial is one file in `apps/game/src/client/trial/trials/`, whose name is its id. It declares its French name, one sentence on what it changes (`about`, optional), its variants if it has some, and how to load its code (`Trial` in `trial/declare.ts`). The page, the owner's controls on the site and the banner all follow from it.

    ```ts
    export default {
      name: "Rendu",
      about: "La lumière, les halos et la brume.",
      variants: { complet: "complet", leger: "léger" }, // the first is the default
      load: async (variant) => {
        const { install } = await import("../../game/look/index.js");
        return () => { install(variant); }; // once the world stands
      },
    } satisfies Trial;
    ```

  - Import the game inside `load` only: the build reads these files outside a browser. A wrong declaration stops the build.
  - A trial shows what the owner chose on the site; the development server reads the address instead (`?beau=leger`, `?ui=1`, off when not named).
  - Code that can't wait for `load` goes behind `import.meta.env.DEV || import.meta.env.MODE === "trial"`, written out where it is used so the real build drops it.
  - List the folders of the code in `TRIED` in `apps/game/src/build.test.ts`: the test fails if the real page carries one of them, or if the trial's page lacks one or reads its address.
  - Cleaning up: when a trial is accepted, the change that loads its code for everyone deletes its file and its line in `TRIED`.
    Its control on the site and its name in the banner go with the file, and its saved choice is dropped.

## CI

| Job | Trigger | Steps |
|---|---|---|
| `check` | PRs and pushes to `main` | install, lint, typecheck, tests with coverage against Postgres 18 and the proxy of `docker-compose.yml` |
| `secrets` | PRs and pushes to `main` | gitleaks over the full history |
| `images` | after `check` and `secrets` | for `bot`, `web`, `screen` and `game`: `linux/amd64` build, a smoke test, then pushed to GHCR (`latest` and SHA) from `main` only |
| `Essai` (its own workflow) | pushes to the branch `essai` | builds that version of the game with `docker/essai.Dockerfile`, a smoke test, then pushed as `archive-9-game:essai`, which the host [picks up](self-hosting.md#trying-a-version-of-the-game) |
| `image` | after `images` | green only when every image built and passed its smoke test |

The smoke test starts the image without any variable: it must fail on environment validation, which only runs once every import has resolved, so a missing package fails in CI instead of in production. The game needs no variable: its image must start, answer its health check and stop cleanly.

The game's image also carries a fingerprint of its server, worked out in `check` by `apps/game/scripts/fingerprint.ts`: the host [restarts the game](self-hosting.md#updates) only when it changes. It follows the imports, so there is no list to keep. A test compares it with what Node really loads, and fails when the server starts reading another file of the repo: add that file to the script.

Dependabot opens weekly updates for npm packages, GitHub Actions and the Dockerfiles.

## Conventions

- Commits follow [Conventional Commits](https://www.conventionalcommits.org/).
- `main` is protected: changes go through a PR, with the `check`, `secrets` and `image` jobs passing.
- PRs are squashed, and the bot writes each version's changelog from those commits, title and body (see [Version and status](bot.md#version-and-status)). Write the PR text for that reader: say what is new and what only moved or changed name. A `feat` commit that touches the site bumps its minor version.
- A title whose scope is `game` (`feat(game): …`) stays out of the changelogs and of le direct, as long as the game isn't open to members.
- Code, comments and docs are in English. What members read (the bot's messages, the site, le direct) is in French.
- The bot reads these pages through its `howIWork` tool, and they ship in its image: keep them true to the code, and update them in the PR that changes the behaviour. It also reads its own code with `myCode`, so comments are read by it too.
