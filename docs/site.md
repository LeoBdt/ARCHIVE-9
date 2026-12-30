# The site

`apps/web`: a Hono server (API, Better Auth, the built client) and a React client built by Vite. Pixel art look: Silkscreen and JetBrains Mono, served by the site itself.

The site reads the database. It never calls Discord except to log people in: channel names come from the list the bot publishes in `settings`.

## Access

- **Login**: Discord login with the `identify` scope only. Better Auth needs an email, so the user row gets `<discord id>@discord.invalid`, and the Discord ID is read back from it (an `input: false` field can't come from the profile). OAuth tokens are dropped before they are stored. The whole login is tested end to end against a fake Discord.
- **Members only**: a session is only created for someone the bot sees on the server, and every API call checks it again, so leaving the server closes the site at once. The bot syncs `members.in_guild` from the guild member list at start-up, then on every join and leave. Sessions last 7 days.
- **Admins**: `SITE_OWNER_ID` is always admin; the other admins are in `site_admins`, named by the owner in « Accès ».
- **Kiosks**: a kiosk key only opens le direct, in the name of the member it belongs to (see [Kiosks](direct.md#kiosks)).

## Pages

The login page is `/acces`. The hub at `/` has two doors: « Le direct » (`/direct`, see [Le direct](direct.md)) and « Le bureau ». A third one shows to those the [game](#a-trial-of-the-game) is open to.

Le bureau has two bars that stay on screen: the pages, each with a pixel icon (Accueil; Dossiers, with « Les dossiers » and « Relations »; Royaume; Caboche; Skills; Système, with « Journal », « En attente », « L'équipe », « Coûts et tokens » and « Versions »; Admin for admins), and under them the sub-pages of the open page, or the sections of a long one. Admin's sub-pages have small pixel icons, with « Mon carnet » and « Le direct » each starting a group of their own. Every sub-page has its own address. Pop-up windows are drawn over the whole page.

| Page | Address | What it shows |
|---|---|---|
| Accueil | `/accueil` | the home page of le bureau |
| Dossiers | `/dossiers` | every dossier, with instant search on current and former names and 7 sorts |
| A dossier | `/dossiers/<id>` | a band (avatar, names, last message, tagline, and six figures: fragments, archived messages, days on the server, last message, busiest hours, fields known), then three tabs. « Qui c'est »: the [card](memory.md#card) as a table (value, note, reliability, fragments, when it was said, the value before; « inconnu », « masqué par », « peu sûr », and an « ajoutée » pill on lines ARCHIVE-9 added), the report with what ARCHIVE-9 thinks of them, activity computed from their server messages each time the page opens (90 days: an hour-by-day heat map, messages a week, channels, private ones grouped), their entourage (replies and mentions both ways over 90 days, as a map and a table, with the fragments that link them) and the dossier's composition; numbered jumps to each part, and one search that marks what matches. The whole tab can be read as it was today, yesterday, 7 days ago or any day from a calendar. Any field or figure opens as a card on top of the page, with its fragments and the values it had; the person or an admin corrects (100 characters at most) or hides a field there, and the change is written at once. « Fragments »: a rail of drawers grouped by theme (personal ones last), one search over the text, identifier, stamps, reporter and drawer, what is new since the last visit, three sorts, register or cards (remembered on the device), 4 per drawer past 20 fragments until it is opened. A fragment opens in full with its source message when its channel is public, and « Corriger » for the member or an admin, followed live. « Entre nous »: affinity and trust over 30 days next to what ARCHIVE-9 thinks of them; hovering a day shows its values and what moved and tints its rows, a click goes down to them; below, every change of the last 30 days, one row each, grouped by week with the week's total, 8 at a time. A row opens as a card with the change and its source message. `?fragment=` opens a fragment, `?onglet=fragments` and `?onglet=entre-nous` the other tabs. The server's own dossier (`members.is_server`) opens on the Royaume page |
| Relations | `/relations` | podium, this week's changes with their source, a map of affinity against trust, everyone |
| Royaume | `/royaume` | the server itself, from its messages each time it opens and again on every new message (the live stream carries only the table name). A switch « Avec les bots » (off by default) changes every figure. « Le serveur »: a pixel scene of the kingdom, its sky following the hour in Paris (day 7 h – 19 h), animations off with reduced motion: one building per public channel with messages (AGENTS towers, TEXTUEL houses, stalls for channels without a category), as tall as its messages (log), lit windows for the last hour, smoke or a glowing orb when busier than usual at this hour (same hour over 90 days), who wrote there in the last 45 minutes at the door, ARCHIVE-9's castle with its status line in full, private channels as shut huts never named; hover for the figures, click for a channel's sheet (Discord topic, messages, last hour, who is there, the server's fragments that came from it, its 5 top writers over 90 days). Then today's messages, people awake, members, days since the first archived message; « En ce moment »: the race to the record day (before today), messages per hour against the usual same weekday (90 days), who is here, the busiest channels this hour, the server's fragments noted today; « Ce que je sais »: the server's report, its in-jokes drawer (latest 5) and the running jokes of the latest reflection; « Qui parle avec qui »: the 8 strongest pairs by replies and mentions over 90 days, as a map and a table with the Liens fragment that links them. « Fragments »: the server dossier's drawers, as on a dossier. `?onglet=fragments` and `?fragment=` work as on a dossier; `/dossiers/serveur` and `/dossiers/<server id>` lead here |
| Archives | `/archives` | the [search engine](#search), reached from the field in the top bar, which also suggests pages and dossiers as you type |
| Caboche | `/caboche` | mood and recent moods, resolutions, opinions, running jokes, its journal page by page, feedback pending and decided, history; admins comment and roll back (`/esprit` and `/memoire` lead here) |
| Skills | `/skills` | search, 5 sorts, teach, edit, history |
| Journal | `/journal` | [everything it did](#journal), one day at a time |
| En attente | `/attente` | [what waits](#en-attente), live |
| L'équipe | `/equipe` | [ARCHIVE-1 to 9](#léquipe): who works right now, on what, their last 24 h, their tasks, method and memory, and their meetings, live |
| Coûts et tokens | `/systeme` | costs (what the OpenRouter credit paid; with the Token Pass, its subscription counted as a fixed cost of the month) and tokens (cached input apart) by day, task, model (with its provider, cache share and what it took from the pass) and person, the Token Pass (the 5-hour window, then the month, as Vercel counts them, with a countdown to the window's end; our own count of what the calls took from the pass, and the share of the public price Vercel counts DeepSeek at; where the month ends at the pace of the last 7 days; the windows of the last 7 days, a full one with its fallback calls; each task's calls on the pass and on the fallback), each task's chain as the bot published it (a paused pass link in orange with when it comes back), the daily bars with the pass's part striped on top, in dollars of the subscription and out of the day's total, the OpenRouter caps with what the credit paid over 24 h (the pass doesn't count) and the calls the pass answered meanwhile, OpenRouter's count against ours per UTC day (the gap, calls without a known cost, the account's balance when the key may read it) and how many costs are exact, reported, estimated, free or unknown over 30 days, and every limit of the code (its value, what it guards, where the number comes from, what happens when it's reached; filters by area and guard, and the ones picked by eye) |
| Versions | `/systeme/versions` | the last version of the core, the site and le direct: a card shows its text and how many lines are new, changed, fixed or removed; « Détails » opens every line, and folded below, the commit of each line and the version's commits; every version below, 10 at a time |

The old addresses lead to the journal filtered: `/journal/appris` to fragments, `/journal/actions` to replies, `/systeme/tri` to triage, `/systeme/erreurs` to errors.

### Admin

Admin pages sit side by side. « Mon carnet » and « Rangement » show a number in the menu when something waits.

| Page | Address | What it holds |
|---|---|---|
| Réglages | `/admin` | at the top, one line per Token Pass alert while it holds (80 % of the window or the month, the pass resting and until when, a new Vercel version the chains don't use), then pause, spontaneity, reflection hours, model tag, web sources under replies, replies in a row to bots, tidy dry run, presence in voice, OpenRouter caps, one row each (spent over 24 h, cap in force, and the `.env`'s value or the site's: the owner alone chooses), listened channels (a voice channel's text chat with a speaker icon instead of `#`), and « Rattraper » for a listened channel just opened (as [`/rattraper`](bot.md#commands): the bot reads it and gives a price, then starts on confirmation) |
| Accès | `/admin/acces` | owner only: who is admin, with Discord username and ID |
| Mon carnet | `/admin/carnet` | its notebook, which the owner answers |
| Rangement | `/admin/rangement` | what the tidy did or waits to do, with apply and dismiss |
| Tiroirs | `/admin/tiroirs` | the drawers it opened |
| Stockage | `/admin/stockage` | counts and sizes of the database |
| Le direct | `/admin/direct` | the screens showing it, with « Recharger » and « Tester »; what it shows and for how long, its music, its night hours, milestones, what it shows of the machine and the members (for everyone watching, admins included), animations; kiosk keys with their name and owner, and each key's own settings over the general ones; the address of a screen; the general settings are saved in the `live_screen` setting, a key's in `screen_keys` |

### Voice

ARCHIVE-9 speaks in the first person on public pages; buttons talk to the reader; the settings page talks about it in the third person.

## Search

One bar for everything: fragments, messages (public channels, and one's own DMs; all DMs for admins), image descriptions, dossiers, skills, its replies and relationship changes.

- Free words use French full-text search with accents ignored, plus trigrams for typos and parts of words.
- `"phrase"`, `@name` (current or former name, username), `#K7QX3M` (a merged fragment's identifier finds the one that absorbed it), `tiroir:`, `nature:`, `type:`, `après:` and `avant:` filter.
- Matches are highlighted and grouped by kind.

Profile pictures are the Discord avatars, fetched at 16 px and drawn with hard pixels.

## Live updates

Postgres triggers on the tables the site shows send `pg_notify('archive9', {type})`. The site keeps one `LISTEN` connection and pushes the change type to open pages over Server-Sent Events (`/api/live`, members only, a ping every 25 s for the tunnel); pages refetch what changed. Only the kind of change travels, never content. Polling stays as a fallback.

## Journal

Everything ARCHIVE-9 did, in one place, one day at a time: a bar of the last 7 days and a calendar for earlier ones, back to the first day anything was kept. Nothing is purged.

- A row is an affair: everything that shares a run (`run_id` in `ai_usage`) goes together, the main step last. A reply comes with its triage, its tools (web, its code, its database) and the models that failed on the way; the evening reflection with the investigation before it and each failed try (its number, tokens and error); a reflection that failed all its tries shows among the reflections too, with its error and when it comes back; an analysis pass with its packets, why each was read then (« Pourquoi maintenant : 2 conversations finies, 1 qui remplit un paquet »), and what it did to the fragments (« 12 fragments gardés, 3 mis à jour, 1 retiré »: new ones, new versions, and those its person said were no longer true), and what it left out for safety (« 1 info écartée pour sécurité : mot de passe », only the kind, never the content), a tidy with the parts of its dossier. The day's tidy also has one summary row (« Bilan du rangement : 9 dossiers, 12 fragments en moins, 11 changés de tiroir »), each dossier a step with its own summary and, opened, its fragments in detail (the text before and after, the ones merged into it, the drawer a fragment left for, the ones removed, and why); it counts with `tallyTidy` (`packages/core/src/tidy.ts`): fragments really gone (a merge of 3 takes 2 away), moved, rewritten, drawers opened, waiting for an admin. A packet or a part cut in two after an unusable answer shows as one step, its halves as the next ones, and a failure says when the messages come back. Each call of an analysis or a tidy shows its reasoning and answer tokens. A new version of a fragment (a merge, a rewrite) is never shown as a new fragment. A summary reread after a correction has its row, kept or to redo, with the model's reason. Every change of a card is there: the values a summary wrote, under its row (« Sa carte »), with their fragments; the lines a tidy added or removed, with its operations (« 2 lignes ajoutées aux cartes »); a value corrected or a field hidden on the site, on its own row with who did it and the value before. A fragment removed by its person or an admin (on the site, or by asking on Discord) says who, from where, why and the text removed; a merge or a deletion shows the fragments it took away with their text and reason; fragments erased with private DMs are counted in their member's private event, without their text. Fragments, corrections and tidy operations without a model (a merge or a removal an admin validated or dismissed has a row on the day it was decided), setting changes (before and after, by whom) and events (restarts, status, budget reached, a tidy its budget stopped with the dossiers left for the next one, an evening tidy that ran without the reflection, catch-ups, access, problems) have their own rows.
- Each row shows the face of the unit that did the work, ARCHIVE-1 to 9 ([L'équipe](#léquipe)). `/journal?jour=YYYY-MM-DD&affaire=<key>` opens one affair.
- A piece of work says where it comes from: « Demandé par X », « Plan de la réunion du JJ/MM » (with a link to it), « Tour du soir » or « Grand ménage ». An order given to a unit is one affair: who gave it and where, when it started, the work with its calls, how it ended and what came of it (`ai_usage.run_id` is the task's id). Orders kept before tasks existed show as plain events. A meeting is one affair too, with a link to read it, and so is each change a unit makes to its method, to who it is or to its memory. « Équipe » filters on these three.
- Filters: replies, triage, analysis, fragments, reflections, code, web, voice, team, settings, system, errors, with their counts, and a search in the day. Picking another day keeps the bar, filters and calendar in place: the list dims until the new day arrives.
- An affair opens with the exchange or the change, its numbered steps (folded), its calls and cost, and the message it answered. Each call's cost says how it is known: exact, annoncé, estimé, gratuit, Token Pass or inconnu, with its model and provider, its cached input and reasoning tokens. A row's model call shows who served it under its source (TOKEN PASS, OPENROUTER, OPENROUTER · SECOURS), and its cost is what the OpenRouter credit paid, then « + … du pass » (what the call took from the subscription); a reply on the pass shows its model, provider, what it took from the pass (and its value at the public price), what the OpenRouter credit paid if anything, and the 5-hour window it fell in, a fallback why the pass was resting. The pass's switches, its return, its 80 % alerts and Vercel's new versions are system events. Each UTC day has a « Comptes du … » event (system): what OpenRouter says the key spent, what we counted, the gap and the balance, and with the pass what Vercel counted against what our calls took. Those allowed see what each model received and gave back (`ai_exchanges`).
- Who sees what: a reply in a public channel, everyone; in a private channel, admins and its author; a DM, its author and admins; a private DM, its author alone. An order given in a DM is its member's alone, admins included: its sheet only says that there is one. Others see only that it happened. Raw exchanges follow the same rule, and those without a conversation are for admins. Admin-only events and someone's private events stay hidden.

The bot stores what it decided about every message it sees (`decisions`): ignored with the reason, silent with the triage interest, or answered with its context, reasoning, tool steps and what it sent.

## L'équipe

The bot's jobs as nine units, each in its own room. ARCHIVE-9 replies, reflects and decides; 1 sorts messages and checks skills, 2 analyses conversations, 3 tidies the dossiers, 4 writes their reports and cards, 5 goes on the web, 6 looks at images and files and makes documents, 7 speaks in voice, 8 follows failures and versions. They are parts of the same program (`UNIT_NAMES` and `unitOfCall` in `packages/core/src/units.ts`), and each can have its own [Discord account](bot.md#archive-1-to-8).

- A room lights up while its unit works, with what it does (« Range le dossier de Lou, 5 sur 12 »), from the bot's state; it goes dark at rest, freezes when the bot is paused (triage, replies, web and voice) or offline, and closes when a cap that stops the work is spent, with the hour it frees up.
- The sheet of the picked unit: four numbers and its works of the last 24 h (each opens in the journal), what it can and can't do, its model, its cap in OpenRouter credit, what it took from the Token Pass, and « Sur Discord » when its account is connected.
- The sheet of ARCHIVE-1 to 8 also has:
  - « À faire »: the tasks running and waiting, with who asked or the meeting that planned it, and since when or at what time.
  - « Sa méthode »: the rules in force, each with its date and reason, and what it reaches (`METHOD_SCOPE`). A rule that started from a day's figures shows them beside those of the last 24 h, same labels, without a verdict. Admins accept or refuse a proposal and remove a rule.
  - « Ce qu'il devient »: what it decided about itself. Admins can remove a line.
  - « Ce qui a changé »: every change of its method and of itself, latest first, the text before and after.
  - « Sa mémoire »: its notes, with their date, reason and the member they are about, who can remove them, like admins.
  - Earlier versions stay behind a button, ten at a time.
- « Leurs réunions »: the team's meetings, latest first, seven at a time. Opened, one shows the whole discussion, then the plan with what became of each task, then what each unit kept from it. The one being held is open by itself, marked « EN DIRECT »: each message appears as it is said, and the one about to speak is shown when the bot says who (`bot_state`, `meeting`). `/equipe?reunion=<id>` opens one. Admins have « Lancer une réunion », a site request the bot answers, with its reason when it says no.
- « Leurs dernières 24 h » counts each unit's works by half hour.
- A memory or a trait someone took away is shown nowhere again, its earlier versions about the same member included; a method an admin removed stays in the history.
- Privacy is the journal's: a DM or a private channel only shows that something happened. An order given in a private channel says « Demande d'un salon privé », without a name, to those who can't see it. A job never carries what was said or searched.

## En attente

What waits, refreshed live from the bot's state (`bot_state`, written by the bot). The clock runs from the server's time, moved by how long since that answer came back.

- **The desk**: ARCHIVE-9 says in a sentence what it does, next to a countdown: to the next pass, to the end of the pause (budget spent or a failed packet), to the end of a catch-up, or how long the running pass has lasted. Under it, the hour ahead with one notch per pass, a thicker red line for now, and above the notches labels for what they do: the conversations read then, the next purge, the pass running. Labels too close go up a second level; both levels are always reserved, so the block keeps its height. The analysis budget of the last 24 h shows there too.
- **The pass, step by step**: under the hour ahead, the six steps of a pass in their order (ménage, vecteurs, résumés, analyse, réflexion, rangement). « Prochain tour » says what each will do, from the queues: the purge every 6 hours, the fragments to index, the summaries to reread, the messages ready, a reflection due, the tidy after the evening one. While a pass runs, « Ce tour » comes above it: the bot publishes each step it ran with how long it took and one line of what it did, the step running, and what follows; the next pass is skipped if this one hasn't finished. « En cours » has a bar for the two long steps: the evening tidy (« dossier 3 sur 12 » with the name in hand, the bar counting the dossiers done) and the reflection (« étape 2 sur 4 », the real stages of that run: gathering, the inquiry when there is something to look into, thinking, writing; no timing guess); the bot publishes both with its steps. Between passes, one line gives when the last one started and how long it took, with a link to the Journal.
- **En cours**: a catch-up with its five steps (read, archived, waiting for its turn, analysis, done), the packet it reads, how many messages it read, an end estimated at its pace so far and what it spent; or the analysis running now with its packet (messages and tokens) and the conversations it reads, each with the rule that reads it; or the reflection running (midday or evening), with what it rereads once it has read it: the messages and conversations it picked, the fragments learned, and in the evening the opinions given on its caboche; or the job step running. The panel stays on screen, with its bar, when nothing runs. When an analysis ends the bot publishes when it ended and what it read (`endedAt` and `read` on its step), and the panel shows « Terminé » for 15 seconds (the page's refresh period, `ANALYSIS_DONE_SHOWN_MS`): full bar, messages read and fragments kept, a button to the Journal's analysis rows; it survives a reload since it comes from the published state. A packet's messages count as read only once its answer is applied, so while it runs the bar fills at the pace of the last 24 h of analysis (time per token sent, from `ai_usage`), never to the end before the answer; before the first packet comes back, the end is estimated the same way.
- **Messages à analyser**: the waiting messages grouped by conversation, the last 5 then older ones. Each says when it is read and why, worked out by `planConversation` (`packages/core/src/waiting.ts`), which asks the jobs' own `decideConversation` at each pass to come: finished (15 minutes quiet), its oldest message waiting for an hour or a whole packet's worth of tokens (only the messages older than 10 minutes are read, a line marks the rest), a reflection that comes first, or after a catch-up, which holds the analysis and reads the oldest messages first. Three gauges show the three ways to be read, the one that reads it highlighted: silence (x / 15 min, a new message starts it again), waiting (x / 60 min, from its oldest message) and weight (x / 8 000 tokens, ARCHIVE-9 included, counted as the analysis counts them). While the analysis runs, the bot publishes what it reads, conversation by conversation with the rule, and the page shows that rather than working it out. A DM or a private channel the viewer can't read shows only its size.
- **Mes autres rendez-vous**: only what comes next (what is done is in the Journal). The next reflection, midday or evening, counted down in h:mm:ss, seconds running, to the first pass after its hour; the tidy, which has no countdown of its own as it starts when the reflection ends, with the dossiers it will read (changed since their last tidy, plus the 5 longest unread); and what each pass keeps up to date: the summaries of dossiers with a fragment corrected or removed, to reread (and rewrite only if they still say it), and the fragments still to index for the search by meaning.
- **Le reste**: one tile per queue (dossiers to tidy tonight, reports to reread, fragments to index, site requests, voice welcomes, models resting), with who and when, in three columns: each tile goes to the shortest, and the empty ones, stacked together, too.
- **Quand je lis vos messages**: the four rules, with the numbers of the code.

## Writes from the site

- Same-origin only: any request other than `GET` must come from the site's own origin.
- Settings saved there reach the bot within 30 s.
- What needs ARCHIVE-9's work (corrections, comments on its mind, skills, the big tidy) goes through [site requests](memory.md#site-requests).
- The owner can delete the dossier of a webhook (« Supprimer ce dossier », after a confirmation that counts what goes). Dossiers of webhooks carry a WEBHOOK mark in Dossiers; real members never get the button, they have `/oublie-moi`. The bot runs it as a site request (`webhook_delete`), asks Discord again first, and the Journal gets one line without content.
- The site's database user writes only a few tables (see [Database users](data-and-privacy.md#database-users)). The site never migrates.

## Security

- Content-Security-Policy with `'self'` only, except images, which may also come from Discord's CDN (profile pictures) and `data:` URLs.
- HSTS, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`.
- `HttpOnly`, `SameSite=Lax` cookies, `Secure` in production.
- Better Auth origin checks and rate limit (30 requests a minute); the client IP comes from `CF-Connecting-IP`.

## Indexing and link preview

- `robots.txt` disallows everything except the home page and its preview image for `Discordbot`. Every response has `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`, and the page has the matching `meta robots`.
- Open Graph tags are built from `SITE_URL` when the page is served, with a 1200×630 card. The card, favicon and touch icon are drawn from the sprite by `apps/web/scripts/icons.ts`.

## Network

No published port. The `tunnel` service (`cloudflared`) reaches `proxy:80`, a Caddy that relays to every running `web` container; the Cloudflare public hostname points there. See [Cloudflare tunnel](self-hosting.md#cloudflare-tunnel).

## Timing

Every `/api/*` answer carries a `Server-Timing` header: `total` (the whole request, sign-in check included), and `sql`, the time with at least one database query running (parallel queries count once), with the number of queries. `/api/journal` adds its steps: `span` (first and current day), `base` (the day's rows and names), `build` (the affairs), `names` (mentions turned into pseudos) and `json` (the answer written out); `/api/journal/affair` has `base`, `build`, `names` and `json`. Chrome shows them under Network → the request → Timing. Streams (`/api/live`) carry it too, measured until the stream opens.

## The game

`/jeu` is open to the owner only (`SITE_OWNER_ID`, on the server), and only when `GAME_SECRET` is set. For anyone else, admins included, its page, its files and its routes answer exactly what an address that doesn't exist answers; a test compares the two.

- Its files are built into `dist/jeu`, apart from the site's `dist/client`, and sent with `Cache-Control: private`, so Cloudflare keeps no copy.
- `POST /api/jeu/ticket` gives a ticket for the game's server: the member's Discord ID and name, signed, valid 30 s and once.

The page then connects to `/jeu/ws`, which the proxy hands to the game's server. The ticket travels in the WebSocket's subprotocol, not in the address, so no log keeps it. Without a good one, from another site's page or while the game is off, the proxy gives the site's own answer: that address doesn't seem to exist either.

- **Positions**: the page moves its own character at once and sends where it stands 60 times a second as long as it moves, then once standing. The server checks the speed and the edges, puts back anyone who cheats, and tells everyone the whole way each one went, even when the network delivers it in one go. Each position carries the moment it was true.
- **How late others are shown**: as late as the network asks, for each of them, so that the next position is always there: the worst of the last 3 s. When that changes, they are played a few percent faster or slower rather than moved at once. A longer hold-up stops them in mid-step, and they go on from there.
- **Doors, the map, the arrival**: when the game itself moves you, the page says so (`warp`) and the speed isn't checked, once a second at most and inside the world. On connecting, the page tells where the game put you.
- **Look, pet, bench and emotes** are sent when they change, from closed lists, and the server keeps them for whoever comes in later. It doesn't check yet that you own what you wear or play. A bench place goes to the first who asks.
- **Shows** over a region or the whole kingdom are seen by everyone, but only their author's camera moves: the others are offered to watch. Someone who comes in halfway through doesn't see it; a dance is joined on its beat.
- **Not shared**: villagers, visitors of the scenery and what they do run in each page by itself. During the bird's flight, the others see you where you left, then where you land.
- **Why 60 a second, in JSON**: someone else's move shows about 50 ms after it was made on a local network and 120 ms at 30 ± 10 ms each way, network included, more when a page draws slowly. With 60 people all running, the worst case, the server uses 23 % of a core (M2) and sends 42 Mbit/s, 89 KB/s to each page. Compression takes five times the processor.
- **One window per account**: the last one opened plays; the other says « Tu joues dans une autre fenêtre » and can take over again. The owner's windows all play, to test alone.
- **Who may still play**: the server asks for a new ticket every minute. Someone who left the Discord server gets none and is out within two and a half minutes: a ticket holds for 30 seconds, then two minutes pass without a new one.
- **Cuts**: the page reconnects by itself, 1 s then up to 10 s apart, and resumes where it stood: the page keeps its place, even when the server is replaced, and the server remembers it for 5 min. An update replaces the game's server: everyone is cut for a few seconds, and a page that tries meanwhile gets the site's own answer (« bad response » in the browser's console). The ticket and the connection each have 30 s to answer ([`game-answer`](limits.md)), then the page starts again.
- **Its log**: `docker compose logs game` says who comes and leaves, by number and never by name, with the closing code (`CLOSE` in `packages/game-protocol/src/protocol.ts`; 1001: the page closed, or the server stopped, which its log also says) and `why` when the server cut a dead connection, and why it turned one of our pages away.
- **Leaving the page**: going to another page leaves the game at once; coming back joins it again. After an update that changes the messages, it asks to reload.

### A trial of the game

`/jeu-essai` shows a version of the game being tried, beside the real one. It exists only when `GAME_TRIAL_SECRET` is set, for the owner and the people they let in. Anyone else, admins included, gets the answer of an address that doesn't exist, whether a trial runs or not. With none running, those let in read « Aucun essai en cours ». How to run one is in [Self-hosting](self-hosting.md#trying-a-version-of-the-game).

| | `/jeu` | `/jeu-essai` | « Régler l'essai » | who may enter |
|---|---|---|---|---|
| Owner | yes | yes | yes | yes |
| Let in, « l'essai et ses réglages » | no | yes | yes | no |
| Let in, « l'essai » | no | yes | no | no |
| Anyone else | no | no | no | no |

The server checks this at every request: page, files, ticket, settings. Taking someone out holds from their next request, and the site tells the trial's server, which closes their game at once. If that message doesn't get through, their game ends within two and a half minutes, like anyone's who may no longer play.

- **The hub's third door**, « Le jeu », shows only to someone it leads somewhere. With one way behind it, it is that link; with several, it opens `/portes`: the game, the trial, « Régler l'essai » (`/portes/reglages`). These are ordinary links, since the game may only play sound after a click on one. `GET /api/me` carries the door, its words and its addresses for those people only.
- **Who may enter** is set by the owner alone, at the bottom of « Régler l'essai »: a member of the server, by Discord ID, with one of the two levels. It is one row of `settings` (`game_testers`). `/oublie-moi` takes a member out of it.
- The site checks who asks, then hands over the page and files of the trial's server (`game-essai`), under the site's own content security policy. It reads the page and the list of settings up to 64 KB ([`game-trial-list`](limits.md)). The trial's server never sees the session, and the site and the proxy drop any cookie it tries to set.
- `POST /api/jeu-essai/ticket` gives its tickets, signed with its own secret: they open nothing in the real game. Its connections go to `/jeu-essai/ws`: before one reaches the trial's server, the proxy asks the site (`GET /api/jeu-essai/door`) whether this person may enter. With the site away, nobody does.
- **Real data**: its page calls the site's API as the person playing. Any request from it that would change something is refused (403 `trial_read_only`), by the address of the page that asks. This guards against accidents only: a page can hide or change the address it asks from.
- **Trusted like `main`**: the trial's page runs on the site's own address with the visitor's session. Whatever its code does, it does as them: read what they may read, change what they may change, read the real game's saves, sign them out. So what is pushed to `essai` is trusted exactly as much as what is merged into `main`. The limits on its server protect the host, not the visitor; only another hostname for the trial would keep its page apart from their session.
- **Its own progress**: saves in the browser get the prefix `a9-essai:`, so a trial starts from nothing and the game's code leaves the real progress alone.
- **What is on** is set in « Régler l'essai » while the trial runs: each thing being tried can be turned off, and its variant picked. It applies when the trial's page is reloaded. The address changes nothing.
  - The controls are what the running version declares (`trials.json`, read on the internal network), new ones on by default. With no trial running, or one that declares nothing readable, the page says so.
  - The choices are one row of `settings` (`game_trials`), left out of the change history, the journal and what the bot can read of itself. The page gets them in a tag the site adds to it.
  - A choice for something the running version doesn't declare is ignored, and dropped at the next change.
- **« Essai »** stays in the bottom right corner. It opens on the version, what is on, and for those who may, « Régler », which leads to the controls; the first click or key in the game folds it.

## Shutdown

On `SIGTERM` the site stops taking connections, lets the requests in flight finish for up to 30 s ([`site-shutdown-grace`](limits.md)), and closes its open streams (`/api/live`, `/api/screen/events`) at once: the pages reconnect through the proxy to the other container. While it stops, `/health` answers 503 and every response carries `Connection: close`. Then it closes its database connections and exits. Compose gives it 40 s (`stop_grace_period`) before killing it. A request still running when it is killed loses its transaction, which Postgres rolls back whole.

During an [update](self-hosting.md#updates) the old and the new site run side by side for a few seconds, on the already migrated database: a page loaded on the old version keeps calling the new server. Built files carry a hash in their name, and a file of another build answers 404, never the page. The only file loaded later is le direct's: when it is gone, the hub opens `/direct` as a new page, which then follows its own build.

To look at the pages without a database, see [The site on made-up data](development.md#the-site-on-made-up-data).
