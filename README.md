# ARCHIVE-9

An archiving AI for Discord. It watches the channels it is given, gets to know each member, keeps a profile on everyone and speaks when it sees fit. A members-only site shows what it knows, and le direct, a small live screen, shows what it does as it happens.

- Answers when it is mentioned, and joins conversations on its own in one category, at a spontaneity level the admins set.
- Learns from conversations: facts about each member filed in drawers, its relationship with each one, a profile of the server.
- Reflects twice a day: a mood, opinions, running jokes and resolutions that change with members' feedback.
- Skills taught by members, and preferences for how each member wants to be treated.
- Discord actions (channels, nicknames, roles, pins, threads, polls), each confirmed by the person who asked.
- A site behind Discord login: dossiers, relations, search over its whole memory, its journal, its costs, and Admin.
- Le direct: a pixel art screen with animations and synthesised sound, in a browser or on a kiosk.
- `/mondossier`, `/mp-prives` and `/oublie-moi` for each member's own data.

## Quick start

Requirements: Node 24+, pnpm, Docker.

```sh
pnpm install
docker run -d --name archive9-pg -e POSTGRES_USER=archive9 -e POSTGRES_PASSWORD=change-me \
  -e POSTGRES_DB=archive9 -p 5432:5432 postgres:18-alpine
cp .env.example .env   # set DISCORD_TOKEN, DISCORD_GUILD_ID and the two AI keys
pnpm dev:bot
```

The other scripts are in [Development](docs/development.md#scripts). To run it for real, see [Self-hosting](docs/self-hosting.md).

## Documentation

- [Architecture](docs/architecture.md)
- [The bot](docs/bot.md)
- [Memory](docs/memory.md)
- [The site](docs/site.md)
- [Le direct](docs/direct.md)
- [Data and privacy](docs/data-and-privacy.md)
- [Self-hosting](docs/self-hosting.md)
- [Development](docs/development.md)

The [index](docs/README.md) says what each page covers.
