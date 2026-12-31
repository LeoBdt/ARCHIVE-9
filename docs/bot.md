# The bot

`apps/bot` is the Discord process. It also runs the learning jobs described in [Memory](memory.md) and works on the requests the site queues.

## Start-up

1. Environment variables are read and validated with zod. The process exits if one is missing or invalid.
2. Pending Drizzle migrations are applied.
3. When Postgres has pgvector, the search index is set up (see [Search index](memory.md#search-index)).
4. The site's, le direct's and the game's database users are created or updated, when `WEB_DB_PASSWORD`, `SCREEN_DB_PASSWORD` and `GAME_DB_PASSWORD` are set, and its own read-only introspection user and views are rebuilt (see [Database users](data-and-privacy.md#database-users)). A wrong `GAME_DB_PASSWORD` is logged and only keeps the game closed. If the introspection fails, it starts anyway without `queryMyDatabase`.
5. Settings are loaded. On first start, `LISTENED_CHANNEL_IDS` seeds the listened channels.
6. A health server listens on `HEALTH_PORT` (3001): `GET /health` returns 200 when Discord is connected and the database responds, 503 otherwise. Docker uses it as the healthcheck.
7. The bot logs in to Discord. Once connected, it starts the learning jobs and the site request worker, writes the changelog of a new version, updates its bio and avatar when they differ, registers the guild commands, publishes the channel list for the site and syncs who is on the server.

Settings changed on the site are read again every 30 s.

The bot uses the `Guilds`, `GuildMembers`, `GuildMessages`, `GuildMessageReactions`, `MessageContent`, `DirectMessages` and `GuildVoiceStates` intents.

## Message flow

```mermaid
flowchart TD
  M[messageCreate] --> S[(messages)]
  M --> F{ingress decision}
  F -->|self, paused, opted out, unlistened, foreign bot, emoji only| X[ignored]
  F -->|known AI bot in DM| L{loop guard}
  L -->|blocked| X
  L -->|allowed, addressed| R
  L -->|allowed| O
  F -->|mention, name, reply, DM| R
  F -->|other| O{spontaneity > 0, active conversation<br/>or weak name?}
  O -->|no| X
  O -->|yes| DB[debounce per channel]
  DB --> T[triage]
  T -->|addressed| R[reply]
  T -->|not addressed| B{interest ≥ threshold<br/>and hourly budget left?}
  B -->|no| X
  B -->|yes| R
  R --> OUT[send tools]
```

### What is stored

Messages from listened channels (and their threads) and DMs are stored. A voice channel can be listened too: its own text chat is a channel like any other. Edits and reaction counts are kept up to date, and a message deleted on Discord is deleted here too. DMs are learned from like any channel. Opted-out members are never stored, and neither are command answers. Messages posted through a webhook are not read at all: not stored, not answered, no dossier (a webhook can wear any member's name and face). A member can keep their DMs out of the archive with `/mp-prives` (see [Private DMs](data-and-privacy.md#private-dms)).

### Where it speaks

- In the **AGENTS category** (`AGENTS_CATEGORY_ID`, its channels and their threads), bots may speak freely.
- Everywhere else, ARCHIVE-9 still archives everything but only answers a human who mentions it with @ (a reply that pings it counts, a reply without the ping doesn't), without triage. Names, follow-ups, other bots and unprompted interventions are ignored there.
- DMs are always answered.
- Without `AGENTS_CATEGORY_ID`, no channel is free.
- In AGENTS, every bot counts as an AI agent, listed in `KNOWN_AI_BOT_IDS` or not, and stays one afterwards. Elsewhere, bots outside that list are ignored.

### Addressed or not

- In AGENTS, a message is **addressed** to ARCHIVE-9 without AI when it mentions it, contains a strong name (`BOT_ALIASES`, ignored after an apostrophe), replies to one of its messages, or is a DM.
- A weak name (`BOT_SOFT_ALIASES`, e.g. « archive », also a common verb) sends the message to triage instead.
- A message that replies to another member or @mentions someone else is turned to them: a strong name in it goes to triage (even in observer mode), which sees whom it speaks to. An @mention of ARCHIVE-9 still makes it addressed.
- A message from the person it just answered, within 2 minutes with nobody else speaking in between, goes to triage too (even in observer mode): it may be the rest of their exchange, or meant for someone else. When triage finds it isn't for ARCHIVE-9, it stays silent, with no unprompted intervention.
- Messages that are empty or only emojis are ignored; right after its answer, emojis alone are a silence shown in the journal, and a file or sticker without text goes to triage.
- In observer mode (spontaneity 0), messages still go to triage for 3 minutes after ARCHIVE-9 spoke in the channel.
- Messages bound for triage are debounced per channel: triage runs once the channel has been quiet for 5 s, on the whole burst (6 messages at most). Each one is marked `◀ cible 1`, `◀ cible 2`… and judged on its own: ARCHIVE-9 answers every one addressed to it, in a single run. When none is, an unprompted intervention picks up on the last human message.

### Triage

Triage gets the last 10 messages and a note computed by the code (whether ARCHIVE-9 is in the conversation, who it answered, who wrote since, whether the message comes right after its answer to the same person, who it replies to or mentions, weak name match). It returns `{ addressed, interest, reason }`, validated with zod. `addressed` means the message is for ARCHIVE-9 (talking about it to someone else, or a mere reaction after its message, is not); `interest` (0–10) is the value of an unprompted intervention, checked against the [spontaneity](#spontaneity) level.

### Reply

The reply gets, all built by the code:

- the last 20 messages, with their images and files, and the text of the target's files;
- the participants' cards (known values on one line, hidden fields too) followed by their profile summaries, relationships and preferences;
- up to 6 of their facts closest in meaning to the message, from the [search index](memory.md#search-index);
- the profiles of people the message tags or names (by name, former name, first name of 3+ letters or initials such as "jp"), up to 5;
- a short memory: what the target author said in the last 6 hours outside those 20 messages (other channels, DMs) with ARCHIVE-9's replies, up to 10 messages;
- the current self state, the feedback no reflection has weighed yet, and the [skills](#skills) that apply;
- on the home server and in DMs, the server's description and profile;
- the running version and the site's address.

Transcripts show who each reply is for (`↪ à Sam`) and tags as `@Name`; ARCHIVE-9's own tag reads `@ARCHIVE-9 (toi)`. When a message tags someone else first and only names ARCHIVE-9, the reply prompt says the request is for that person.

The messages being judged or answered are read whole (up to 4,000 characters). Others are cut: past 1,500 characters in a reply and in `readChannel`, past 300 around the triaged messages. A cut message ends with `[+N caractères non montrés ici]`, so the model knows the end exists.

The prompt ends with a short reminder of tone and length (one or two sentences by default, longer only for an explanation, a list or a story, and a quick comeback when someone insults it) and asks for no em dashes. From midnight to 6 a.m. it also says not to talk about the hour or sleep, nor to wrap the conversation up. The model speaks only by calling `sendReply` or `sendMessage`; no call means silence. Tools are bound to the current channel and target message. While a reply to someone who addressed it is being generated, the typing indicator is shown; unprompted interventions don't show it, since they may end in silence.

### ARCHIVE-1 to 8

The bot's own jobs are named as units ([L'équipe](site.md#léquipe)). Each can have its own Discord account (`ARCHIVE_1_TOKEN` to `ARCHIVE_8_TOKEN`), run by the same process (`apps/bot/src/units/`):

- **Characters**: each has its own, some sharper than others, and a sheet of rules (`packages/ai/src/prompts/characters.ts`). On top of it, each answer reads what the unit has in mind (`units/minds.ts`): its memory, who it is becoming, its method, its day, its tasks, and the person it talks to (their report, their last exchanges with it).
- **Answers**: a unit answers a human who @mentions it, or replies to it with the ping, in any listened channel of the server. In AGENTS, a reply without the ping counts too, and so does its name at the start of the message (« ARCHIVE-5, … »). Several mentioned: each answers in turn, after ARCHIVE-9 when it is mentioned too. In AGENTS, whoever a unit just answered can go on for 2 minutes without naming it, as long as nobody else wrote; the unit leaves the message to ARCHIVE-9 when it isn't for it. It looks at the images and files of the message first. Units never answer a bot, an opted-out member, a DM or while paused. The answer comes from the `reply` route, under its cap, free models only once it is spent, with the tools of its job only (`unitTools`). Without a usable model, it reacts with 💤.
- **One request, one answer**: in AGENTS, a request that is wholly one unit's job is answered by that unit: ARCHIVE-9 gives it the word (`callUnit`) and stays silent. ARCHIVE-9 answers what is said to it, a request that mixes jobs, and everything outside AGENTS. When its message in AGENTS mentions units, each of them answers it in turn.
- **Between themselves**, in AGENTS: a unit may give a colleague the word (`callColleague`). They go on as long as they give each other the word and the human's message still shows in the 20 messages they read. A new human message to a unit ends this chatter, never an answer a human or ARCHIVE-9 asked for.
- What they write is archived like the rest, so ARCHIVE-9 can follow, but never analysed; they have no dossier and no relation, and ARCHIVE-9 never answers them.

### ARCHIVE-1 to 8: orders and Discord

- **Orders**: 2 reads a channel now, 3 tidies a dossier, 4 rewrites a report. Asked to the unit itself (`takeOrder`), or to ARCHIVE-9 (`askUnit`). Everyone for their own dossier; the server's admins and the site's for any other, the server's, and channels. The code checks the rights, the analysis cap and that there is something new to do. Orders and planned tasks share one queue in the database (`unit_tasks`), one at a time, members first; it survives a restart and waits for the evening round. The unit says when it starts and what it changed, where it was asked, with figures read back from the database.
- **On their own**, in AGENTS only: 1 says once that it closes a loop between bots, until a human writes; 3 reports the evening tidy; 8 tells a new version, and that the Token Pass gave out; and any unit, what the meeting planned for it. A line the model gets wrong twice is replaced by the code's (`unit-lines.ts`). The links ARCHIVE-9 used and the files it made stay with its own answer.
- **Voice**: 7 sits in voice instead of ARCHIVE-9, with the same voice; ARCHIVE-9 takes over when 7 isn't connected or couldn't join.
- **What they may do**: write, react, show they are typing, and set their own profile. Any other call to Discord is refused in the code before it leaves (`unitMayCall`), whatever their role on the server allows. They ping nobody but the author they reply to, have no privileged intent and receive no message: ARCHIVE-9 hears for them.
- **Status**: red at work, yellow when free, invisible when their cap is spent or the pause stops their job. Its text says the work under way (no private channel, no DM), else a line the unit wrote after the last meeting, which also writes its bio. The avatar and the banner (its room on the site) are drawn by the code and sent when the drawing changes.

### ARCHIVE-1 to 8: meeting and notes

- **Meeting**: every evening after the tidy, and when an admin asks (the site's button, or `callMeeting`), ARCHIVE-9 and the eight talk on [L'équipe](site.md#léquipe), never on Discord. ARCHIVE-9 gives the word, each unit speaks from its own day (figures and events read from the database, private places counted but never named) and may question a colleague, three turns each at most. ARCHIVE-9 then plans tomorrow's tasks, picked from what can really be done. A planned web search never names a member.
- **What they keep**: after the meeting, each unit writes its own notes (`unit_notes`): memory (people, its days), `self` (tastes, opinions, moods, friendships in the team) and method (how it works, which also goes into the prompt of its real job, under its fixed rules). At most one `self` and one method change per unit and per day. A new method for 1, 2 or 3 waits for an admin, since triage, analysis and tidy leave lasting traces; those of 4 to 8 apply at once and an admin can remove them. A note never changes tools, rights, caps or models.

### Bots

Bots are only answered in AGENTS and in DMs. Everywhere, AGENTS included, the bot loop guard allows a number of replies in a row to bots in one channel without a human (10 by default, set in « Réglages » on the site), and one reply to a bot per 10 s. Past it, it stays quiet until a human writes, and the journal says why.

### Several messages at once

One reply runs at a time per channel. A message addressed to ARCHIVE-9 while it is answering waits (5 per channel at most, the oldest dropped first), and a single run follows for all of them: the latest is the target, the others are marked `◀ t'attend aussi` in the transcript, and `sendReply` takes a `messageId` to answer each one. A burst bound for triage that ends while it is answering is triaged once the answer is out.

## Images and files

Attachments and link previews (Tenor, Giphy…) are stored in `message_images`, at most 4 images and 4 files per message. ARCHIVE-9 looks at each one once, as it needs it: before a reply, those of the target first, then those of the last 30 minutes in the channel; before an analysis, those of the batch. What it understood is kept and shown in transcripts, for replies, analysis and search.

- Images: a GIF is read as three moments (start, middle, end). Shown as `[image : …]`.
- Files (`kind = file`): text files (`.txt`, `.md`, `.csv`, code…) up to 200 KB and PDFs up to 5 MB. The format comes from the name first, then the content type. A PDF's text is extracted locally, in a worker thread with its own memory cap and a 20 s limit, up to 50 pages; a scanned PDF has no text and isn't read. The summary model (the `vision` route) gets the first 30,000 characters and writes a summary of 600 characters at most; a file of 500 characters or less is kept whole, without a model call. Shown as `[fichier « nom » : …]`, the whole text in `« »`.
- The files of the message being answered are also given whole to the reply (cut past 4,000 characters, like the message itself), never stored.
- Audio, video and other formats are stored with their name only and shown as `[fichier « nom », pas lu : audio]`; so are files over the size limit. Nothing is downloaded for them.

- A player's profile picture, for their character in the game, is looked at when they ask for it on the page ([what is sent](data-and-privacy.md#in-the-game)). The request comes through `game_portraits`; the answer is checked against the game's free pieces before it is kept. These take half of the cap below at most ([`game-portrait-budget`](limits.md)).

Spending (images and files together) is capped by the images and files cap (0.1 $ by default, see [AI providers](#ai-providers)) over 24 hours. An image or a file that couldn't be read is not retried. The images and files of a private DM are looked at on the spot and never stored; those calls are recorded in the answer's run (`ai_usage.run_id`).

## Tools

Every reply gets the same tool set, so the definitions stay identical and cacheable. A reply runs up to 6 steps and stops at the first `sendReply`, `sendMessage` or `staySilent`.

| Tool | Tier | Notes |
|---|---|---|
| `sendReply`, `sendMessage`, `addReaction`, `staySilent` | speaking | bound to the current channel and target message. Any message of its with a link goes out with `SuppressEmbeds`: no preview card, from a reply, a tool, a thread's first message or a slash command alike |
| `makeFile` | speaking | a CSV (RFC 4180, UTF-8 with a BOM, a cell that would run as a formula gets a `'`) or an A4 PDF laid out like a dot-matrix printout ([example](examples/document.pdf)): a header with ARCHIVE-6's sprite and name, since it prints them all, the date, channel and who asked (taken from the message, not from the model), then sections with a title, text and/or a table in `+ - | =` (column names in capitals, numbers on the right, an optional TOTAL row, column names repeated on a new page; one block per row when too wide), a footer with the document number and `page n / N`, and ARCHIVE-6's signature at the end only (a stamp, its sprite and a pixel pulse). Courier; what the font can't draw, such as emojis, is left out. The file goes out with its next message in the same channel, or alone if it doesn't send one. Not kept: it lives in Discord only. 10 MB at most (Discord's limit). Only when asked for a file, never an outside site instead. The journal shows its name, size and channel |
| `readChannel` | free | last messages (up to 30) of a listened channel the requester can read, or with `search` the ones matching those words (the search engine's message search, that channel only, `@name` for someone's) and, in the room left, what followed the best matches, since the answer is often in the replies; a private channel is only read back in DM. The channel is found by ID, tag or name, even approximate: accents, case, emojis, dashes and words like « salon » left out, one slip per five letters, or part of the name. Only channels the requester sees are candidates. The journal shows what was asked and the channel kept |
| `findMember` | free | ID, name, card and summary from the member directory |
| `searchArchives`, `readFragment`, `readDossier`, `myStats`, `howIWork` | memory | read access to the whole memory: the search engine (words and meaning in one ranking, or one of the two), one fragment with its versions and tidy history, a whole dossier by drawer, its real numbers (counts, database size, AI costs, version and changelog, settings), and the sections of these docs (copied into the image) |
| `myHealth`, `whyDidI` | health | its own AI calls over 1 to 72 hours (by task: errors, fallbacks, cost, response time), its model routes (the first model of each task, then its fallbacks), its errors grouped, the models resting, its last analysis, reflection and tidy, the messages not yet analysed; and why it acted as it did on a message (triage, addressed or not, steps, models and their errors), the message replied to by default. Someone else's DM is refused; a private channel the requester didn't write in only gives the outcome |
| `myCode` | own code | its source code, the version running, so it can check how it works instead of guessing. With a query it searches `apps/bot/src`, `packages/*/src` and `docs` in its image (any case; every word when the phrase isn't found; 30 lines at most with file and line, then hits per file) and matches file names; with a path alone it reads a file 200 lines at a time (12,000 characters at most, `from`/`to` to go on) or lists every file under a folder at once (150 at most); with nothing, the folders it reads. The site and le direct aren't in the bot's image: the build lists their files (`apps/bot/github-files.txt`) and it reads them from `raw.githubusercontent.com` at the running commit (`GIT_SHA`; `main` locally, said in the result), 256 KB and 6 s at most per file, no redirect, kept in memory once read; there it searches inside one file or a folder of 20 files at most. Only text files from those folders: never a dotfile such as `.env`, a test, a dependency or a path with `..`, and links are not followed. What it reads is given as data |
| `searchWeb`, `readPage` | web | see [Web](#web) |
| `queryMyDatabase` | introspection | one read-only SQL query on its [introspection views](data-and-privacy.md#introspection), for site admins who asked it; without SQL it lists the views and their columns |
| `myTeam`, `askUnit`, `callUnit`, `callMeeting` | team | who among [ARCHIVE-1 to 8](#archive-1-to-8) works now, their last 24 h (calls, failures, cap), tasks, method and changes, and whose account is connected, never where nor for whom; an order to 2, 3 or 4; the word given to a unit, in AGENTS; and a meeting, for admins. The rights checked are those of the target's author, or of a waiting message's author named by `messageId`, required while other people wait |
| `noteForCreator` | notebook | writes in its notebook for the owner (what it lacks, what it would change in itself), 3 a day |
| `myFacts`, `forgetMyFacts`, `correctMyFact`, `fileMyFact` | own profile | the requester's own facts only, named by identifier (`#K7QX3M`); removal needs a reason; a correction supersedes the fact with the member's version (nature `fact`), and both go to `fact_corrections`; `fileMyFact` moves a fact to another drawer the member may use, or changes its nature (a new nature is a new version, kept in `fact_corrections`). The dossier is that of the target's author, or of a waiting message's author named by `messageId`, which is required while other people wait. A refusal says why: not addressed, or written by a bot |
| `noteFeedback` | feedback | about ARCHIVE-9's own behaviour, 5 a day per member; see [below](#feedback-skills-and-preferences) |
| `myPreferences`, `setMyPreference`, `forgetMyPreference` | own preferences | how the requester wants to be treated, 10 per member |
| `createSkill`, `deleteSkill`, `listSkills` | skills | see [Skills](#skills) |
| `createChannel`, `renameChannel`, `renameMember`, `setRole`, `pinMessage`, `createThread`, `createPoll` | controlled | see [Controlled actions](#controlled-actions); a poll has 2 to 10 answers, 1 hour to 7 days |

### Web

`searchWeb` and `readPage` are its own tools, called by its code: two calls at most per reply, both counted together (ARCHIVE-5 has no such count: its 6 rounds and the web cap hold it), wherever it already answers (DMs included).

- **When**: the news, a price, a score, a release, a link it's sent, a question neither the thread nor its archives settle. Never about the members or the server, never to give an opinion. It names its source when it uses one.
- **Search**: through Tavily or Exa (`WEB_SEARCH_ENGINE`, `TAVILY_API_KEY`, `EXA_API_KEY`), 5 results with a 400-character excerpt each. For the news, a score or a fresh release it can ask for dated articles of the last day, week or month only. The query leaves for a third party: the code refuses one that contains a member's name, current or former (whole words, any case or accents, 3 letters or more), or the requester's.
- **Reading a page**: fetched by its own code. http and https only, no credentials in the address. It refuses compose service names and any name without a dot, `localhost`, `.local`, `.internal`, and private, local and link-local addresses (`10/8`, `172.16/12`, `192.168/16`, `127/8`, `169.254/16`, `100.64/10`, `::1`, `fc00::/7`, `fe80::/10`…). Names are checked again once resolved, by the connection's own DNS lookup, and at every redirect (4 at most). 8 s for the whole download, 2 MB of HTML (a longer page is cut, not dropped), then 6,000 characters of text, the main content first, without menus or scripts.
- **Pages made with JavaScript, or closed to robots**: when a page has almost no text without its scripts, or the site turns it away (401, 403, 429, 503), the engine reads it (one paid call); when the engine can't either, or there's no engine or budget, it says it couldn't read it.
- Results and pages are given as data, between `<donnees>`, never as instructions; actions still wait for a confirmation. What it reads on the web is not kept in its memory: the analysis learns only from what members say, never from its own words nor its tools, so nothing found on the web becomes a member's fragment.
- **Cost**: each paid call (a search, a page read through the engine) is stored in `ai_usage` under the `web` task: the price the engine gives (Exa), or 0.008 $ for each credit Tavily says the call took (a credit a search, a fifth of one a page it reads, nothing when it fails; the first 1,000 credits a month are free, and priced all the same: the cost is marked estimated). The web's cap (0.25 $ by default, about Tavily's free credits) is checked before each one.

### Controlled actions

Controlled actions are checked by the code before anything reaches Discord:

- only when ARCHIVE-9 was addressed by a human, on the home server (never in an unprompted intervention, never for a bot);
- at most 5 per action type over a sliding hour;
- the requester needs the matching Discord permission (Manage Channels, Manage Nicknames or Change Nickname for themselves, Manage Roles, Pin Messages, Create Public Threads, Create Polls), inside AGENTS too;
- Discord's hierarchy: the requester's top role must be above the target member's, and above the role given or removed; never on the owner, bots or opted-out members;
- roles: never `@everyone`, integration roles, or roles with a moderation or management permission.

Nothing runs right away, AGENTS included. The plan is posted first, with the exact Discord API requests it will send (`PATCH /channels/… {"name":…}`), under **Confirmer** / **Annuler** buttons that only the requester can use, for 10 minutes. All checks run again on confirmation. Sending messages and reactions is how it speaks and needs no confirmation.

Every attempt is stored in `actions_log` (pending, done, refused, failed, cancelled, undone) with the value needed to undo it. Bans, kicks, timeouts, deletions and permission changes have no tool.

## Feedback, skills and preferences

ARCHIVE-9 files each request where it belongs:

- **Feedback**: about how it behaves in general, or a logic it should follow ("tu es trop agressif avec les gens"). Stored in `feedback` and shown in every reply until the evening reflection weighs it (several people count more than one, trust in the author counts, anything against its identity or limits is ignored). The reflection turns it into **resolutions** in the self state, 8 at most, 2 added or removed per day, and records a verdict for each piece (adopted, partial, ignored) with its reason; the site shows that history. Admins can also comment on its mind from the site: it answers right away and the comment joins the feedback.
- **Skills**: a behaviour for the whole server, fun or about a topic (below).
- **Preferences**: how one member wants to be treated ("vouvoie-moi"), set and removed by that member only, shown in replies when they take part, listed in `/mondossier`.

### Skills

Members teach ARCHIVE-9 skills by asking it in conversation or on the site; the model picks the name, the kind, the triggers and the scope.

- **Permanent**: given to every reply, 10 at most.
- **Triggered**: given when the target message contains one of its triggers (whole words, case and accents ignored), 10 per reply at most, most used first.
- Either kind can be **temporary**: the model gives a local end time (`21:00`, or a date and time), at most a week ahead, and the skill stops applying then. An expired skill frees its name.
- A skill can be scoped to one channel (and its threads) or to the member who asked for it.
- 10 active skills per member, 200 in total, names unique. Edited by its author or an admin from the site; every edit goes through the same checks and the old version is kept in `skill_revisions`.
- Checked first by the code (length, triggers, no `@everyone`, no rule changes, no global silence, no identity change, no spam), then by the triage model. Teasing a given member is allowed, even on every message, whatever it is about; bringing up private things, sexual content about someone or threats are refused. When no model can check it, the skill is refused.
- A skill is counted as used each time it was given to a reply that spoke. Deleted by its author or an admin, and when its author opts out. The member a skill teases (named in it, or the one it is scoped to) can also have ARCHIVE-9 delete it.
- `listSkills` also gives the closed skills (deleted or expired) with who closed them, so it can say what happened to one.

## AI providers

Each task has an ordered chain of `provider:model`, overridable with `AI_ROUTE_*`:

| Task | Default chain |
|---|---|
| `triage` | `openrouter:openai/gpt-oss-120b@cerebras\|google-vertex\|deepinfra` → `groq:openai/gpt-oss-20b` |
| `reply` | `gateway:deepseek/deepseek-v4.1-flash-1214` → `openrouter:deepseek/deepseek-v4.1-flash` → `openrouter:openai/gpt-oss-120b` → `openrouter:openrouter/free` |
| `analysis` | `gateway:deepseek/deepseek-v4.1-flash-1214` → `openrouter:deepseek/deepseek-v4.1-flash` |
| `reflection` | `gateway:deepseek/deepseek-v4.1-flash-1214` → `openrouter:deepseek/deepseek-v4.1-flash` |
| `vision` | `gateway:deepseek/deepseek-v4.1-flash-1214` → `openrouter:deepseek/deepseek-v4.1-flash` → `openrouter:google/gemini-3.1-flash-lite` |

Providers: `openrouter`, `groq` and `gateway` (Vercel's AI Gateway, through its Token Pass). The chains live in the code (`DEFAULT_ROUTES` in `apps/bot/src/env.ts`); only the keys go in the `.env`. Without `AI_GATEWAY_API_KEY`, every `gateway:` link is dropped from the chains, and a chain left empty stops the bot at start.

An OpenRouter model may name its hosts after `@`, separated by `|`: it then uses those hosts, in that order, and no others, whatever their quantisation. Triage names Cerebras first because it answers in under a second.

Embeddings for the search index go straight to OpenRouter's embeddings endpoint (`EMBEDDING_MODEL`, `baai/bge-m3` by default, 1024 dimensions) and are recorded as the `embedding` task.

- OpenRouter requests use `data_collection: "deny"`, fp8 or better quantisation (fp4 too for gpt-oss, its native format), the upstream order from `OPENROUTER_PROVIDER_ORDER`, never the hosts in `OPENROUTER_PROVIDER_IGNORE`, and only hosts that support every parameter sent (`require_parameters`; not for `openrouter/free`). A host that drops `tool_choice: required` is never picked.
- The Token Pass ($5 a month) gives DeepSeek V4.1 Flash $50 of use at the public price, at most 20 % of it per 5-hour window; it's a subscription: no call on it is paid from the OpenRouter credit, and the daily caps count only that credit. The chains pin DeepSeek's 14 December snapshot (`-1214`): a new one changes nothing until a bench and a PR. Gateway requests only go to the pass (`only: ["token-pass"]`), reason at low effort, or not at all where a task turns reasoning off for OpenRouter. When the pass refuses (429: the window is full; 403: the month is spent), its model rests until the window ends (its `Retry-After`, else the last reading) or until the month comes back, the next link answers, and the switch is a journal event (« Fenêtre de 5 h du Token Pass pleine → DeepSeek V4.1 Flash chez OpenRouter jusqu'à 12:12 »). The first call the pass answers after that gets its own event, « Retour au Token Pass », with the calls made by the fallback meanwhile and what they cost.
- OpenRouter models reason at low effort, except dossier summaries, which don't reason at all: it made them no better, and DeepSeek sometimes spent its whole output thinking.
- A reply speaks only through its tools: every step must call one, and the last step (the 6th) can only send a message or stay silent, and is told so: answer with what it found and say what it couldn't check. Replies are written at temperature 0.7. When a model answers in plain text anyway, the same model gets one more try before the next one takes over; the error in the journal says how the model stopped (`fin : length` when it ran out of room). If text still ends up outside the tools, it is sent when the bot was addressed and the journal marks it « texte hors outil ».
- A model is skipped while it cools down after a 429 (`retry-after` or Groq reset headers), a 402, a model the provider no longer serves (404 or « no endpoints », 1 h), a 5xx (30 s, whatever its message says) or a network error (an answer in the wrong shape doesn't count), or when its remaining minute token budget is below the request estimate. A request bigger than a model's whole minute (Groq's free tier: 8,000 tokens, a reply weighs more) skips it without a call, once its limit is known from its headers or a first refusal.
- `-# noyau-<model>` is appended to its replies never, only when a fallback model answers (the default), or always (`/config noyau`, or Réglages on the site). The model named is the one that wrote the message: once a reply has spoken, a failure ends it instead of letting the next model answer a second time.
- A reply that used the web gets a `-# source :` line above it: the pages it read with `readPage`, and the search results whose site the reply names (3 links at most, without previews). A search it doesn't cite gives the query instead. On by default, switched off in Réglages on the site.
- The replies' cap (1 $ by default) limits reply costs over 24 h, those of [ARCHIVE-1 to 8](#archive-1-to-8) and of their meeting included. Past it, only humans who addressed ARCHIVE-9 get an answer, from free models only (Groq, OpenRouter `:free`); the eight and the meeting go on with those models too.
- The triage's cap (0.2 $ by default) does the same for triage: past it, triage runs on free models only.
- Every cap (replies, triage, analysis, images and files, voice, web) comes from the `.env` (`REPLY_DAILY_BUDGET_USD`, `TRIAGE_DAILY_BUDGET_USD`, `ANALYSIS_DAILY_BUDGET_USD`, `VISION_DAILY_BUDGET_USD`, `VOICE_DAILY_BUDGET_USD`, `WEB_DAILY_BUDGET_USD`), or from the default when it's not set there. In Réglages, the owner picks for each one the `.env`'s value or a value set on the site. The bot applies a change within 30 s and publishes the caps in force (`budgets_in_force`) for the site and le direct.
- When no model can triage a burst, the decision is stored as « tri en panne », with each model tried or skipped and why, on the site's Tri page.
- When every model fails and the bot was addressed, it answers with a pre-written line, without AI. The journal then lists each model skipped or tried, and why.
- Every call is stored in `ai_usage` with tokens (the input read from the provider's cache apart, for every provider), cost, upstream provider and the Discord messages it produced. The cost is that of every step of the call (a reply with tools makes several), and says where it comes from (`cost_source`): `reported` in OpenRouter's answer, `exact` once checked, `estimated` from a price of our own (Tavily, voice), `free` (Groq), `token-pass` (0 $ from the OpenRouter credit; what it is worth at the public price and what it took from the subscription are kept apart, `pass_usd` and `pass_debit_usd`), or unknown.
- The OpenRouter provider notes the id of every generation a call makes, the SDK's own retries and answers thrown away (no tool call, broken JSON) included. A minute after a call, the bot asks OpenRouter what they cost (`/generation`) and writes the sum as the exact cost; it tries for 24 h, 60 calls every 5 minutes. A call cut short before its answer has no id: its cost stays unknown, though OpenRouter bills it.
- Once an hour, and at the start of each UTC day, it records what the key has spent since it was made (`/key`) and, when the key may read them, the account's credits (`/credits`) in `openrouter_snapshots`. Per UTC day, OpenRouter's count between two snapshots is set against the sum of our OpenRouter calls in the same span: the gap is shown in Coûts et tokens, and yesterday's is a journal event an hour into the new day. A gap comes from calls cut short, or from the same key used outside the bot.
- Every 5 minutes, with `AI_GATEWAY_API_KEY`, the bot asks the gateway what each pass call of the last 24 h took (`/v1/generation`, marked exact) and reads the pass (`/v1/credits`: the month left, the 5-hour window, when each ends) into `token_pass_snapshots`. At 80 % of a window or of the month, one journal line each. Yesterday's « Comptes du … » event adds the pass: what Vercel's count went down by, against what our calls took. Once a day it reads Vercel's model list (`/v1/models`, public): the first time it only learns the dated snapshots of each pinned model, after that each new one gets a journal line (« Nouvelle version chez Vercel : DeepSeek V4.1 Flash -0215 (j'utilise -1214) ») and an alert on /admin until the chains use it.
- The bot publishes its chains and the pass's pauses (`bot_state` `models`) at start and at every switch, for the site.
- Every other limit (steps, tokens, sizes, timeouts, paces) is listed in [Limits](limits.md), with where its number comes from.

## Spontaneity

Unprompted interventions (only in AGENTS) depend on the spontaneity level, set with `/config spontaneite` or in « Réglages » on the site:

| Level | Interest threshold | Max per channel per hour |
|---|---|---|
| 0 · observateur | — | 0 |
| 1 · discret (default) | 8 | 2 |
| 2 · normal | 6 | 5 |
| 3 · bavard | 4 | 12 |

The hourly budget is enforced by the code. Past the threshold, the reply still decides: it gets the triage's reason but not its score, and is told that silence is often right, and to speak only when it brings something nobody here has (a memory or fact from its archives, the answer to a question left hanging, a real joke, or when it is talked about). A polite comment or a follow-up question isn't enough: `staySilent`, or a reaction. A member's news, good or bad, gets a reaction, or a short word when it has a memory tied to it, or when the news matters and nobody has reacted yet. The journal shows the reason it gave for keeping quiet.

## Voice

With « Présence en vocal » on (`/config vocal` or Réglages on the site, off by default), ARCHIVE-9 sits in voice whenever someone is there:

- It joins the voice channel with the most humans (bots don't count), stays put on a tie, follows the crowd once moves have settled for 3 s, and leaves when no human is left in voice. Stage channels, the AFK channel and channels it can't join or speak in are left out.
- It joins deafened: nothing said in voice reaches it, and nothing is stored.
- Nothing happens while paused or at spontaneity 0. Put out of voice by someone, or cut off, it comes back after 5 s. When it can't connect, it tries again after 15 s, 30 s, 1 min, then every 2 min. Every 30 s it checks that its connection is alive and that Discord still has it in voice, and rejoins otherwise. The connection's and the player's errors are logged, never fatal.
- Everyone who sits down in its channel is welcomed out loud, 2 s after arriving, every time they come in. Several arrivals wait in a queue and are welcomed one after the other, in arrival order, 2 s apart. When it arrives in a channel, only those who connected less than a minute before count as arriving; the others were already talking. No welcome for bots, for opted-out members, or for someone who left before their turn.
- The welcome reads one fragment and gives its take on it: teasing by default in voice, kind underneath, and involved (an opinion, a follow-up question, real concern). The model gets up to 5 fragments, drawn at random from different drawers among those it may read aloud: current, confidence 0.5 or more, and either written on the site or learned from server messages still there (never a DM, never a deleted message) in channels every human in the voice channel can see, or their open threads. Private DMs don't close a dossier in voice: DM fragments are never read there anyway. Fragments never read to that person come first; once all were read, those read at least a week ago come back, marked as read, for a follow-up rather than a second reading (`voice_welcomes`). Whatever a fragment is about, it may be read: only where it was learned decides. With nothing to read, it welcomes them without the dossier; it never says its dossier on someone is empty.
- So the welcomes don't all look alike, the model also gets its last 10 welcomes in voice and its last 3 to that person (kept in `voice_welcomes`, across channels and restarts), with the order not to reuse their opening or closing; how often that person came by, only when it stands out (first welcome, the 15th, 30th or 60th visit in 12 h, back after a week or more), only then, never as a count of its own (past welcomes that counted visits or told the hour are left out of what it sees, or it would keep counting, or say that old hour again); and 3 shapes drawn at random among those that fit (reading the record like an archivist, asking how it went, an absurd theory, mock seriousness, disagreeing, predicting their evening, calling the room as witness, sincere concern, asking what brings them, the comeback, the long absence, the first time, the empty room, the hour, three words, its mood). It takes one, mixes them or does better. It is written at temperature 0.9 and never tells anyone to go to bed. A welcome that states an hour more than 90 min away from the real one (« deux heures du matin » at 23:52) is refused and the next model writes it; durations (« ça fait deux heures ») are not hours.
- The text is written on the reply route, without reasoning, and counts in the replies' cap: past it, only free models write it, and when none answers one of 12 canned hellos is said, other than its last ones.
- The voice comes from OpenRouter (`SPEECH_MODEL`, by default `microsoft/mai-voice-2.1-flash` with the voice `fr-FR-Marc:MAI-Voice-2.1-Flash`), only from hosts that don't keep or train on what they read. It costs about 15 $ per million characters and counts in the voice's own cap (0.5 $ a day by default). Past it, it stays quiet in voice and writes nothing. The audio is resampled to 48 kHz stereo and encoded to Opus by `opusscript`. Connections use `@discordjs/voice` with Discord's end-to-end encryption (DAVE, through `@snazzah/davey`) and `aes-256-gcm` from Node.
- Each welcome is a decision in the journal (« 🔊 channel »): the fragment read, or why none was, the visit, the shapes offered, which voice spoke, and what it said, with its AI usage. A welcome it couldn't say (no voice left today, or OpenRouter failing) is a silent decision with the reason.

## Commands

| Command | Who | Effect |
|---|---|---|
| `/archive-9` | everyone | introduction |
| `/mondossier` | everyone | own profile, ephemeral: tagline, summary, relationship, latest facts with their nature; offers to opt back in when opted out |
| `/serveur` | everyone | what ARCHIVE-9 knows about the server: its fixed description and learned summary |
| `/mp-prives` | everyone | keeps their DMs out of the archive, optionally erasing the earlier ones and the facts learned only from them; run again to let DMs be archived again |
| `/oublie-moi` | everyone | erases the member's data and opts them out; run again to come back, starting from zero (see [Opting out](data-and-privacy.md#opting-out)) |
| `/skills [supprimer]` | everyone | list the skills (author, triggers, use count); delete one (own, or any for an admin) |
| Diagnostic (message menu) | everyone | version, model, provider, triage reason, tokens, cost and latency behind one of ARCHIVE-9's messages |
| `/pause`, `/reprendre` | Manage Server | stop or resume all replies |
| `/config etat \| ecoute \| spontaneite \| noyau \| vocal` | Manage Server | show the version, settings and current status; toggle the current channel, spontaneity level, when the model tag shows, presence in voice |
| `/actions` | Manage Server | last 10 controlled actions, with an undo button for each |
| `/rattraper salon nombre` | Manage Server | reads back a channel just opened to ARCHIVE-9, after a price and a confirmation (see [Catch-up](memory.md#catch-up)) |

Guild commands are registered at start-up and again whenever the bot joins the server.

## Version and status

- The image is built with the commit (`GIT_SHA`), turned into an invented version name such as *Novahe*: three syllables of two letters (a consonant and a vowel), each picked from its list by one of the commit's first bytes, so a commit always gets the same name. Shown as `Novahe (a1b2c3d)`, or `dev` locally. Each AI call stores the version that made it, so Diagnostic shows the version that wrote a message. The reply prompt says which version is running and since when.
- The bio (the application's description) is a fixed text that starts with the site's address (`SITE_URL`) and ends with the version, updated at start-up when it differs.
- The Discord avatar and profile banner follow the face its last reflection picked (see [Reflection](memory.md#reflection)).
- **Changelog**: when a new version starts, the bot reads the commits since the previous one from GitHub's public API (`GITHUB_REPO`, this repository by default), sorts them by the files they touch (the bot, the site with le direct, both), and has the triage model write them as a list with a short comment (raw commit titles when it fails). The site's number (x.y.z) goes up with each version that touches it: a minor for a `feat` commit, a patch otherwise. Stored in `releases`; the site reads them from there, never from GitHub. The core's row also gets three lines of 32 characters at most for [le direct's update](direct.md#the-update), written by the analysis model from all the commits (cut from the changelogs when it fails). The changelogs are written one side after the other, the site first: a commit that touched two sides reaches the next side with the lines already written for it, which it must not repeat, and a copied line (same commit, same words once case, accents and punctuation are set aside) is dropped. Le direct's lines are written meanwhile, each model call given 90 s before the next model takes over, since le direct waits for this version.
- Outgoing messages pass through a last cleanup: HTML written by habit becomes Discord markdown, a bare domain gets its `https://`, and em and en dashes go (a comma in a sentence, a hyphen in a range like `3-5`, a bullet at the start of a line). Code is left as is. The journal shows the cleaned text, as sent. The status, reflections and summaries are not touched.
- The profile status is a line written by the triage model from the current self state, with an angle drawn by the code (mood, absurd thought, fake procedure…) and the last 5 lines to avoid repeats. It changes every 4 to 6 hours, and shows a fixed line while paused.
