# Self-hosting

## Requirements

- A Linux host with Docker and Docker Compose. The images are built for `linux/amd64`.
- A clone of this repository on the host: `docker-compose.yml` builds the `postgres` image from `docker/postgres.Dockerfile`.
- A Discord application with a bot user.
- OpenRouter and Groq API keys.
- A Cloudflare account and a domain for the tunnel.
- The images the CI publishes on GHCR: `ghcr.io/<owner>/archive-9-bot`, `archive-9-web` and `archive-9-screen`.

## Discord application

1. Create an application in the Discord developer portal.
2. In **Bot**, copy the token (`DISCORD_TOKEN`) and turn on the **Server Members** and **Message Content** privileged intents: the bot asks for both.
3. In **OAuth2**, copy the client ID and secret (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`) and add the redirect `<SITE_URL>/api/auth/callback/discord`.
4. Invite the bot with the `bot` and `applications.commands` scopes. It needs to see the listened channels, read their history, send messages (in threads too) and add reactions. The [controlled actions](bot.md#controlled-actions) also need the matching permission on its role; leave out the ones you don't want it to use.

## Configuration

Copy `.env.example` to `.env` next to `docker-compose.yml` and fill it in.

Optional variables that the compose file passes without a value are only sent to the containers when they are set in `.env`. Leave them out or commented rather than empty: an empty value replaces the default, and an empty route stops the bot.

### Image variables

| Variable | Required | Default | What it is |
|---|---|---|---|
| `BOT_IMAGE` | yes | | the bot's image, e.g. `ghcr.io/<owner>/archive-9-bot:latest` |
| `WEB_IMAGE` | no | the site's image published by this repository | the site's image |
| `SCREEN_IMAGE` | no | le direct's image published by this repository | le direct's image |

### Discord variables

| Variable | Required | Default | What it is |
|---|---|---|---|
| `DISCORD_TOKEN` | yes | | the bot's token |
| `DISCORD_GUILD_ID` | yes | | the home server's ID, for the bot and the site |
| `ARCHIVE_1_TOKEN` … `ARCHIVE_8_TOKEN` | no | none | the tokens of the bots of ARCHIVE-1 to 8 (see [ARCHIVE-1 to 8](bot.md#archive-1-to-8)). Each needs its own Discord application, invited to the server with the `bot` scope and allowed to see the channels, write, attach files and react (7: connect and speak in voice), no privileged intent. A missing one is skipped; the same token twice stops the bot at start-up |
| `KNOWN_AI_BOT_IDS` | no | none | other AI bots on the server, comma separated |
| `LISTENED_CHANNEL_IDS` | no | none | channels archived on first start; change them later with `/config ecoute` or in « Réglages » |
| `AGENTS_CATEGORY_ID` | no | unset: no channel is free | the category where bots may speak freely (see [Where it speaks](bot.md#where-it-speaks)) |
| `BOT_ALIASES` | no | `ARCHIVE-9,ARCHIVE9,archive 9,A9` | names that count as a mention in that category |
| `BOT_SOFT_ALIASES` | no | `archive` | names that may also be a common word: the message goes to triage instead |
| `BOT_TIMEZONE` | no | `Europe/Paris` | local time for reflections, le direct and dates, in the bot, the site and le direct |

### AI variables

| Variable | Required | Default | What it is |
|---|---|---|---|
| `OPENROUTER_API_KEY` | yes | | OpenRouter key |
| `GROQ_API_KEY` | yes | | Groq key |
| `AI_GATEWAY_API_KEY` | no | | Vercel AI Gateway key, made with « Restrict to Token Pass only »; unset, the `gateway:` links of the chains are skipped |
| `OPENROUTER_PROVIDER_ORDER` | no | `deepinfra,inference-net,coreweave` | upstream providers OpenRouter tries first |
| `OPENROUTER_PROVIDER_IGNORE` | no | `baidu` | upstream providers OpenRouter never uses |
| `AI_ROUTE_TRIAGE`, `AI_ROUTE_REPLY`, `AI_ROUTE_ANALYSIS`, `AI_ROUTE_REFLECTION`, `AI_ROUTE_VISION` | no | see [AI providers](bot.md#ai-providers) | fallback chains, `provider:model` separated by commas; an OpenRouter model may name its hosts: `openrouter:model@host\|host` |
| `EMBEDDING_MODEL` | no | `baai/bge-m3` | OpenRouter embeddings model for the search index (needs the pgvector image) |
| `REPLY_DAILY_BUDGET_USD` | no | `1` | max spent on replies over 24 h, in USD; past it, only humans who address it get an answer, from free models |
| `TRIAGE_DAILY_BUDGET_USD` | no | `0.2` | max spent on triage over 24 h, in USD; past it, triage runs on free models only |
| `ANALYSIS_DAILY_BUDGET_USD` | no | `0.1` | max spent on analysis over 24 h, in USD |
| `VISION_DAILY_BUDGET_USD` | no | `0.1` | max spent on looking at images and reading files over 24 h, in USD |
| `VOICE_DAILY_BUDGET_USD` | no | `0.5` | max spent on its voice over 24 h, in USD; past it, it stays quiet in voice |
| `WEB_DAILY_BUDGET_USD` | no | `0.25` | max spent on web searches (and pages read through the engine) over 24 h, in USD; past it, it doesn't search |
| `WEB_SEARCH_ENGINE` | no | the one whose key is set, Tavily first | `tavily` or `exa` |
| `TAVILY_API_KEY`, `EXA_API_KEY` | no | | the search engine's key; with neither, it reads the links it's sent but never searches (see [Web](bot.md#web)) |

Each cap can also be set in Réglages on the site, by the owner only, who picks for each one the `.env`'s value or the site's (see [AI providers](bot.md#ai-providers)).
| `MESSAGE_RETENTION_DAYS` | no | unset: kept forever | raw messages are deleted after this many days (see [Purge](memory.md#purge)) |

### Site variables

| Variable | Required | Default | What it is |
|---|---|---|---|
| `SITE_URL` | yes | | the site's address, e.g. `https://archive.example.org`; the bot also puts it in its bio |
| `SITE_OWNER_ID` | yes | | Discord ID of the site's owner: always admin, names the other admins; the bot reads it too, for who may query its database |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | yes | | from the application's OAuth2 tab |
| `BETTER_AUTH_SECRET` | yes | | 32 characters or more (`openssl rand -base64 32`) |
| `WEB_DB_PASSWORD` | yes | | password of the site's database user, created by the bot: 16 or more letters and digits (`openssl rand -hex 24`) |
| `CLOUDFLARE_TUNNEL_TOKEN` | yes | | the tunnel's token |

### Le direct variables

| Variable | Required | Default | What it is |
|---|---|---|---|
| `SCREEN_DB_PASSWORD` | yes | | password of le direct's read-only database user, created by the bot: 16 or more letters and digits (`openssl rand -hex 24`) |

### Game variables

| Variable | Required | Default | What it is |
|---|---|---|---|
| `COMPOSE_PROFILES` | no | | `game` turns the game's server on, which then needs `GAME_SECRET`; without it, the service doesn't exist. One line only: several profiles are a comma list (`screen,game`) |
| `GAME_SECRET` | no | | signs the tickets the site gives and the game's server reads: 32 characters or more (`openssl rand -hex 32`); empty, the site has no game |
| `GAME_DB_PASSWORD` | no | | password of the game's database user, created by the bot: 16 or more letters and digits (`openssl rand -hex 24`). With it, each player's progress, character and Options are kept in the database; empty, each browser keeps its own and nothing is checked. A malformed one doesn't stop the bot, which logs « no database user for the game »; the game then lets nobody in until it is right. After adding it: `docker compose up -d bot web game` |
| `ROY_API_URL` | no | | address of Royaume Games' ROY service, in `https`, without a default: the development service (`https://dev-roy.leroyaume.fun`, whose ROY are fake) and the production one have different addresses, and a key belongs to one of them. The players' balances and the payments of the game's shop |
| `ROY_API_KEY` | no | | the key Royaume Games gave this game. Only the game's server has it. Without this line or the one above, or without `GAME_DB_PASSWORD`, the shop says it is closed; what the players win is written and paid once both are there. An address or a key of the wrong shape stops the game's server, whose log names the variable and not its value. After adding them: `docker compose up -d game` |
| `GAME_IMAGE` | no | `ghcr.io/leobdt/archive-9-game:latest` | the image it runs |
| `GAME_TRIAL_SECRET` | no | | signs the tickets of a [trial](#trying-a-version-of-the-game): 32 characters or more, never the value of `GAME_SECRET`. Empty, too short or the same, the site has no trial and starts all the same |
| `GAME_TRIAL_IMAGE` | no | `ghcr.io/leobdt/archive-9-game:essai` | the image a trial runs |

The `game` container has internet access through its own network, `game-out`, to reach the ROY service. Docker doesn't restrict it to that address: for that, add a rule to the host's firewall (the `DOCKER-USER` chain of iptables, for instance).

### Voice variables

| Variable | Required | Default | What it is |
|---|---|---|---|
| `SPEECH_MODEL` | no | `microsoft/mai-voice-2.1-flash` | OpenRouter speech model, with the OpenRouter key; empty, the bot never joins voice |
| `SPEECH_VOICE` | no | `fr-FR-Marc:MAI-Voice-2.1-Flash` | the voice of that model |

The switch itself is a setting: `/config vocal`, or « Présence en vocal » in Réglages, off by default (see [Voice](bot.md#voice)).

### Database, backup and log variables

| Variable | Required | Default | What it is |
|---|---|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | yes | | the database and its owner; the password takes letters and digits only, since it goes into a URL |
| `BACKUP_KEEP_DAYS` | no | `7` | how many days of dumps the `backup` service keeps |
| `LOG_LEVEL` | no | `info` | `fatal`, `error`, `warn`, `info`, `debug` or `trace` |

The last block of `.env.example` (`DATABASE_URL`, `SCREEN_DATABASE_URL`, `SCREEN_URL`) is for local development only: in compose, the URLs are built from the variables above and the site finds le direct's server at `http://screen:8090`. The apps also read `HEALTH_PORT`, `PORT`, `GITHUB_REPO`, `SCREEN_SERVICES` and `GAME_TRIAL_URL`, which the compose file doesn't pass; their defaults fit it.

## Starting

```sh
docker compose up -d
```

- `postgres` is built on the host the first time, then reused.
- On first start, the bot applies the migrations, creates the site's and le direct's database users, then logs in to Discord. `web` and `screen` start once the bot is healthy.
- To fill the memory from the history the channels already have, run the [history backfill](memory.md#history-backfill).

## Cloudflare tunnel

1. In Cloudflare, create a tunnel and copy its token into `CLOUDFLARE_TUNNEL_TOKEN`.
2. Give the tunnel a public hostname for the site (e.g. `archive.example.org`) that points to `http://proxy:80`.
3. Set `SITE_URL` to that address.

The `tunnel` service runs `cloudflared` and only reaches `proxy`, a Caddy that relays to every running `web` container. No service publishes a port, so nothing on the host is reachable from the internet.

## Updates

The CI publishes each image on every push to `main`, tagged `latest` and `sha-<short commit>`. The reference install deploys from a job on the host that checks `main` every minute: updates are pulled, never pushed to the host. `postgres` and `backup` are updated by hand.

The CI pushes the images one by one, as each build ends: the job deploys only once `bot`, `web` and `screen` all carry the same commit in their `org.opencontainers.image.revision` label, so it never starts on half a version.

The site stays up during an update: the new `web` container starts next to the old one, behind `proxy`, and the old one stops only once the new one is healthy. The bot and le direct restart as before. In order:

```sh
git pull
docker compose pull bot web screen
docker compose up -d --no-deps --wait bot screen       # the bot migrates
OLD=$(docker compose ps -q web)
docker compose up -d --no-deps --no-recreate --scale web=2 web
NEW=$(docker compose ps -q web | grep -vxF "$OLD")
# wait for $NEW to be healthy; if it never is, stop and remove $NEW: the old one stays
sleep 5                                                # the proxy sees it
docker stop -t 40 $OLD && docker rm $OLD               # it finishes its requests
docker compose up -d --no-deps --remove-orphans proxy tunnel
```

- `--no-recreate` keeps the old container as it is; the new one is created from the image just pulled.
- `proxy` looks the `web` containers up every second and sends a refused connection to the other one; it runs no health check of its own on them, so the job waits for Docker's.
- The old one gets `SIGTERM` and has 40 s: see [Shutdown](site.md#shutdown). For the few seconds both run, migrations and the API only add: see [Database migrations](development.md#database-migrations).
- A plain `docker compose up -d` afterwards leaves the remaining `web` container alone.
- A change to `docker/Caddyfile` needs `docker compose restart proxy`, a cut of a second.

The game's server is apart, so it never holds an update back. When the `game` profile is on, the job looks at it once everything else is up to date, and a failure there is only logged. Replacing it cuts every player for a few seconds, so an update that changes nothing it runs on leaves it running:

```sh
docker compose pull game                               # looked at only once it carries the commit of main
LABEL='{{ index .Config.Labels "archive-9.game-server" }}'
RUNNING=$(docker compose ps -q game)
docker image inspect --format "$LABEL" "$(docker compose config --images game)"            # the new one's server
docker container inspect --format "$LABEL" "$RUNNING"                                      # the running one's
docker compose config --hash game                                                          # its settings now
docker container inspect --format '{{ index .Config.Labels "com.docker.compose.config-hash" }}' "$RUNNING"   # the ones it started with
docker compose up -d --no-deps --wait game             # unless both pairs are the same and it is healthy
```

- **Its server**: the CI writes on each image what the game's server is made of, as a hash (`archive-9.game-server`): the files Node loads from `apps/game/src/main.ts` on, the npm packages they use at their exact version, `docker/game.Dockerfile`, `pnpm-workspace.yaml`, its networks, its rights in the database and the migrations that touch a table it uses; then the digest of its base image. `node apps/game/scripts/fingerprint.ts --list` shows each part. The bot, the site, the docs and the game's page aren't in it: the page ships with the site.
- **Its settings**: Compose's own hash of the service, `.env` values included. It changes with any variable of `game`, and says nothing of the values. An edit of `.env` is taken at the next update, or at once with `docker compose up -d game`.
- **Any doubt restarts it**: no label, no hash, not running, not healthy. One kept running is looked at every minute, and replaced by the latest image if it turns unhealthy.
- **Security updates** of `node:26-alpine` come with the next merge, which then restarts the game.
- The one kept running has the commit of its last real change in its first log line and its `org.opencontainers.image.revision` label. Nothing compares it with the commit of `main`.
- Keeping it is safe for a newer site and a newer page: the server of the new commit would be the same one.
- To restart it anyway: `flock "$XDG_RUNTIME_DIR/archive-9-deploy.lock" docker compose up -d --no-deps --force-recreate --wait game` (the lock is the one of the reference install).

When the profile is off, the job removes the container if there is one: taking `game` out of `COMPOSE_PROFILES` in `.env` stops the game within a minute.

For le direct to play [the update](direct.md#the-update) as it happens, the job writes each step in `deploy_steps` when it deploys: `pulled` after the pull, `restarting` just before restarting the bot, then `up` or `failed` (a new site that never gets healthy is `failed`, and the old one stays). The commit is the one in the bot image's `org.opencontainers.image.revision` label. It goes through the `postgres` container, so no password sits in the script, and a step that fails to write never stops the deployment:

```sh
deploy_step() {
  docker compose exec -T postgres sh -c "psql -q -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -c \"insert into deploy_steps (sha, step) values ('$SHA', '$1')\"" >/dev/null 2>&1 || true
}
```

`$SHA` must be checked as 40 hexadecimal characters first. A short pause between `pulled` and `restarting` (5 s) lets the screen show the delivery.

## Trying a version of the game

`/jeu-essai` runs a version of the game that isn't finished, beside the real one, for the owner and the people they let in (see [A trial of the game](site.md#a-trial-of-the-game)). It follows the branch `essai` of this repository: pushing to it is all there is to do.

It never touches production: it is another compose project (`archive-9-essai`), with its own image tag (`essai`), lock, log and limits, and the deploy job doesn't know it. It has no database, no internet and none of the site's secrets. Its script and compose file are the ones of `main`, never the trial's. It gets 128 MB, half a core, 64 threads and 2 MB of log at most ([limits](limits.md)).

### Once, on the host

1. The memory: a trial takes 128 MB at most, and only starts with 384 MB available, so an update of the site still has room for its second `web`.

   ```sh
   free -m                    # the « available » column
   docker stats --no-stream
   docker info --format '{{.MemoryLimit}} {{.PidsLimit}} {{.CPUCfsQuota}}'   # true true true
   ```

   The last line says whether Docker can limit memory, processes and processor. Rootless, that needs cgroup v2 and the three controllers delegated to the user; without them the trial refuses to start.

2. The secret, in `.env` and never the one of `GAME_SECRET` (the trial refuses to start with it), then the site, which reads it when its container is created. That is a cut of a few seconds; the lock keeps the deploy job out meanwhile (`archive-9-deploy.lock` is the one of the reference install).

   ```sh
   cd ~/ARCHIVE-9
   grep -q '^GAME_TRIAL_SECRET=' .env || printf '\nGAME_TRIAL_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env
   flock "$XDG_RUNTIME_DIR/archive-9-deploy.lock" docker compose up -d --no-deps --wait web
   ```

3. The timer, a systemd user unit that looks at the branch every minute. The user needs lingering (`loginctl enable-linger`) for it to run without a session.

   ```sh
   docker/essai.sh install
   ```

`docker/essai.sh uninstall` takes the timer, the container and the image away; without the `GAME_TRIAL_SECRET` line and after the same restart of `web`, `/jeu-essai` doesn't exist any more.

### Each time

1. In the branch to try, with `main` merged into it, each thing being tried declares itself (see [What is being tried](development.md#the-game-in-development)). There is no list to keep.
2. Send it: `git push --force origin <branch>:essai`.
3. GitHub builds it, then the host takes it within a minute. Until then `/jeu-essai` shows the version before, or « Aucun essai en cours ». A page already open keeps its version until it is reloaded, and says so when the trial's server comes back with another page ([A newer version while you play](site.md#the-game)).
4. Turn things on and off, or pick a variant, in « Régler l'essai » (`/jeu-reglages`), behind the hub's door « Le jeu »: no push, no build. Reload the trial's page to see it.

To stop: `git push origin --delete essai`. The host removes the container and its image within a minute.

A push to `essai` only builds the trial's image and replaces the container `game-essai`. No other image is built or pulled, no production container restarts, the proxy included, the deploy job doesn't run and nothing migrates; a test holds the script and the two workflows to it. The other way round, a deployment of `main` leaves a running trial as it is: its players only reconnect when the proxy itself is recreated.

What the host does:

- It runs a version only once the image carries the very commit of the branch. A build that fails changes nothing.
- A version that doesn't start, or crashes three times, is stopped and its image removed, with its last lines in `~/archive-9-essai.log`. It isn't tried again until another commit is pushed.
- Short of memory, it waits and looks again every minute. When GitHub doesn't answer, what runs goes on.
- `docker/essai.sh status` says what runs and what is free. `off` stops the trial whatever the branch says, until `on`, which also tries a failed version again.

Whoever can push to this repository can run code as the owner and the people let in: the branch `essai` is [trusted like `main`](site.md#a-trial-of-the-game).

A trial changes the game, its page and its server. What it asks the site is answered by the site in production: a change to `apps/web`, or a migration, can't be tried this way.

## Backups

The `backup` service runs `pg_dump -Fc` at start-up and then every 24 h into the `backups` volume, as `archive9-YYYY-MM-DD.dump`, and deletes dumps older than `BACKUP_KEEP_DAYS`. A dump that fails (Postgres still starting after a reboot) is tried again every 60 s. Copy that volume off the host regularly.

To restore a dump, from the `backup` container, which has the volume and the connection settings:

```sh
docker compose stop bot web screen
docker compose exec backup sh -c 'pg_restore --clean --if-exists -d "$PGDATABASE" /backups/archive9-YYYY-MM-DD.dump'
docker compose start bot web screen
```

## A kiosk for le direct

Le direct is drawn for a 1024×600 screen. To show it on a screen that stays on:

1. In Admin › « Le direct », under « Ton adresse d'écran », pick whether that screen plays sound, the intro and the music; the choices go in the address as `son=0`, `intro=0` and `musique=0`.
2. Give the screen a name (« Bureau ») and click « Créer une clé ». The key is shown once. The screen shows under that name in Admin, where it can have its own settings.
3. Copy the address or the whole command, and run it on the kiosk:

```sh
chromium --kiosk --noerrdialogs --autoplay-policy=no-user-gesture-required "https://archive.example.org/direct?cle=<key>&intro=0"
```

The first visit swaps the key for a cookie that lasts 400 days and takes it out of the address. The autoplay flag lets the sound start without a click. A key is revoked from the same page, and its kiosks lose access within a minute. See [Kiosks](direct.md#kiosks).
