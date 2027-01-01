# Architecture

## Services

Everything runs from one `docker-compose.yml`.

```mermaid
flowchart LR
  D[Discord] <-->|gateway| BOT[bot]
  BOT -->|reply, analysis, reflection, vision, embeddings, voice| OR[OpenRouter]
  BOT -->|triage, fallbacks| G[Groq]
  BOT -->|changelog| GH[GitHub API]
  BOT --> PG[(postgres)]
  WEB[web] --> PG
  SCR[screen] --> PG
  GAME --> PG
  BK[backup] -->|daily pg_dump| PG
  U[Browsers and kiosks] --> CF[Cloudflare]
  CF --> T[tunnel]
  T --> P[proxy]
  P --> WEB
  P -->|game connections| GAME[game]
  WEB -.->|a trial of the game| TRIAL[game-essai]
  P -.->|its connections| TRIAL
  WEB -->|relays le direct| SCR
  WEB -.->|login| D
```

| Service | Image | `mem_limit` | Networks | Role |
|---|---|---|---|---|
| `postgres` | `archive-9-postgres:18`, built on the host from `docker/postgres.Dockerfile` (`postgres:18-alpine` with pgvector) | 1 GB | `db` | the database |
| `bot` | `ghcr.io/<owner>/archive-9-bot` | 448 MB | `db`, `egress` | the Discord process (ARCHIVE-9 and the accounts of ARCHIVE-1 to 8), the learning jobs and the site's requests |
| `web` | `ghcr.io/<owner>/archive-9-web` | 256 MB | `db`, `egress`, `essai` | the site: API, login and the built client |
| `screen` | `ghcr.io/<owner>/archive-9-screen` | 128 MB | `db` | le direct's server, relayed by the site at `/direct` |
| `game` | `ghcr.io/<owner>/archive-9-game` | 128 MB | `game`, `db`, `game-out` | the game's server, off unless the `game` profile is on: who is in it, where they stand and what they found, over WebSocket; keeps each player's game in the database, and pays and charges ROY through Royaume Games |
| `game-essai` | `ghcr.io/<owner>/archive-9-game:essai` | 128 MB | `essai` | a version of the game being tried at `/jeu-essai`, page and server together, off most of the time. It is not in `docker-compose.yml`: it is a compose project of its own ([`docker/essai.compose.yml`](../docker/essai.compose.yml)) |
| `proxy` | `caddy`, pinned version | 64 MB | `egress`, `game`, `essai` | relays to every running `web` container ([`docker/Caddyfile`](../docker/Caddyfile)), so an update starts the new one before stopping the old one; sends the game's connections to `game` |
| `tunnel` | `cloudflare/cloudflared`, pinned version | 128 MB | `egress` | Cloudflare Tunnel to `proxy:80` |
| `backup` | `postgres:18-alpine` | 64 MB | `db` | `pg_dump` at start-up then every 24 h, keeps `BACKUP_KEEP_DAYS` days |

- `db` is an internal network with no internet access. `postgres`, `screen` and `backup` are only on it. `game` is another one, between `proxy` and the game, and `essai` a third, between `web`, `proxy` and a trial of the game. From there the trial reaches neither the database nor the internet, nor the real game directly. It can reach `web` and `proxy`, like any visitor without a session, and has no ticket the real game accepts.
- The game's server also has `game-out`, a network of its own with internet access, to reach Royaume Games' ROY service, whose key it alone holds. No other service is on it. It isn't restricted to that one address (see [Game variables](self-hosting.md#game-variables)). A trial has neither the network nor the key.
- The game's server is also on `db`, for the players' accounts. From there it can reach Postgres, as its own user, and `screen`, whose `/api/snapshot` asks for no login: what le direct shows, read by the one server that players talk to without going through the site.
- No service publishes a port. The only way in is the tunnel, and it only reaches `proxy`, which only reaches `web`, `game` and `game-essai`.
- `web` and `screen` wait for `bot` to be healthy: the bot creates their database users at start-up.
- `game` waits for no service: the site only sends players to it once it can read the database, and until the bot has made its user, whoever tries to come in is turned away and their page tries again.
- No service waits for `game`: stopped or broken, the site and le direct go on without it.
- `bot`, `web`, `screen` and `game` each answer `GET /health`, which Docker uses as the healthcheck.

Postgres settings: `shared_buffers=256MB`, `effective_cache_size=640MB`, `work_mem=4MB`, `maintenance_work_mem=64MB`, `max_connections=30`.

How to run them is in [Self-hosting](self-hosting.md).

## Apps and packages

| App | Content |
|---|---|
| `apps/bot` | the Discord process: ingress, triage, replies, tools, commands, learning jobs, site requests, history backfill |
| `apps/web` | the site: a Hono server and a React client built by Vite |
| `apps/screen` | le direct: a Hono server and a canvas page, without React |
| `apps/game` | the game: its server on plain `node:http` and `ws`, and its page (three.js), built by Vite without React and served by the site |

| Package | Content |
|---|---|
| `core` | pure domain logic: ingress decision, bot loop guard, debouncer, transcript formatting, name matching, conversation grouping, relationship steps, self state limits, job schedules, fragment references, search query parsing, the sprite, voice channel choice, the welcome queue and its fragment draw, WAV and raw PCM handling, the daily caps, the list of every limit (`limits.ts`, checked against the code by a test) |
| `ai` | provider setup, fallback runtime with cooldowns, the tasks (triage, reply, analysis, summary, reflection, tidy, vision, file summaries, status line, changelog, skill check, voice welcome), embeddings, prompts |
| `db` | Drizzle schema, migrations and repositories |
| `game-protocol` | what the site and the game's server share: the tickets that let someone in, the messages, the speeds, the places and what counts as standing in one, the shape of a player's saved game, what a character can wear and what the model is asked about it (shared with the bot) |
| `config` | shared tsconfig and ESLint |

Dependencies flow one way: `apps → packages`. `core` depends on no other package. Among the packages, `db` is the only one that runs SQL; `apps/screen` also runs its own read queries. The one link between apps is the site's client, which builds le direct's page and borrows its drawing and sound code from `apps/screen`.

Each package exports its `.ts` sources directly. Node runs them through type stripping, which requires erasable TypeScript syntax (`erasableSyntaxOnly`): no `enum`, no `namespace`. There is no build step, except Vite for the browser clients.

## From a message to a reply

1. The `bot` receives the message from the Discord gateway. It stores it when it comes from a listened channel (or one of its threads) or a DM, unless the author opted out or keeps their DMs private.
2. The ingress decision, made by the code without AI, ignores the message, answers it, or sends it to triage.
3. Messages that go to triage wait a few seconds per channel, so a burst is read once. The triage model says whether the last message is for ARCHIVE-9 and how much an unprompted intervention would be worth.
4. The reply model gets a context built by the code (recent messages, profiles, relationships, recalled facts, skills, its self state) and speaks only by calling tools.
5. Every call to a model is stored in `ai_usage`, and what it decided about the message in `decisions`.

Later, in the background, finished conversations are analysed into facts and relationship changes, and twice a day it reflects on its day. The details are in [The bot](bot.md) and [Memory](memory.md).

## Where the site and le direct get their data

- The site reads the database as its own user, `archive9_web`. It never calls Discord, except to log people in: the bot publishes what the site needs (the channel list, who is on the server, the running version) in the database.
- The site writes what members and admins change, in a few tables. Settings reach the bot within 30 s; anything that needs the bot's work goes through `site_requests`, which the bot hears through `pg_notify` and works on.
- Live updates: Postgres triggers and the bot send `pg_notify('archive9', {type})`. The site keeps one `LISTEN` connection and pushes the type of change to open pages over Server-Sent Events.
- Le direct's server reads a few columns as `archive9_screen`, listens on the same channel, and streams events. Browsers and kiosks never reach it: the site relays it behind the login, at `/direct`.

See [The site](site.md), [Le direct](direct.md) and [Data and privacy](data-and-privacy.md#database-users).
