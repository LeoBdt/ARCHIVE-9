# Limits

Every limit in the code, by area. This page is made from `packages/core/src/limits.ts`, where each limit names the line that sets it; the site shows the same list in Système, Coûts et tokens.

Where the number comes from: **measured on a bench**, **set after prod** (something went wrong), **picked by eye** (to check against data), **imposed** (Discord's limit) or **worked out** (from a price or a quota).

## Limits: reply

- **Steps per reply**: 6. Guards time, picked by eye. Each tool round adds a few seconds and a paid call. When reached: the last round may only send or stay silent, with what it found. (`packages/ai/src/reply.ts`)
- **Tokens written per round**: 2,000 tokens. Guards cost, picked by eye. A Discord message holds 2,000 characters at most: writing more would be lost. When reached: the call stops (fin : length) and the next model takes over. (`packages/ai/src/reply.ts`)
- **Message it replies to**: 1,500 characters. Guards context, set after prod. Long messages were cut too early in prod: the target is read almost whole. When reached: the end is cut with "…". (`apps/bot/src/pipeline.ts`)
- **Other messages in the thread**: 300 characters. Guards context, picked by eye. The thread stays readable without swelling the prompt. When reached: only the start of a long message is read. (`apps/bot/src/pipeline.ts`)
- **Short memory of the thread**: 6 h. Guards context, picked by eye. Yesterday's conversation doesn't mix with today's. When reached: it searches its archives. (`apps/bot/src/pipeline.ts`)
- **searchArchives results**: 12 results. Guards context, picked by eye. Enough to find, not enough to drown the prompt. When reached: it rephrases its search. (`apps/bot/src/tools/memory.ts`)
- **Doc section read by howIWork**: 2,500 characters. Guards context, picked by eye. The whole doc doesn't fit in a reply. When reached: the end of the section is cut; it reads the code with myCode. (`apps/bot/src/tools/memory.ts`)
- **Skills added to the prompt**: 10. Guards context, picked by eye. Past that, the rules step on each other. When reached: the others wait for another message. (`packages/core/src/skills.ts`)
- **Notebook notes a day**: 3. Guards context, picked by eye. The notebook stays readable for its creator. When reached: it keeps the idea for the evening reflection. (`apps/bot/src/tools/memory.ts`)
- **Dated follow-ups**: 3 / 3. Guards context, picked by eye. It shouldn't turn every chat into a calendar. When reached: the person's oldest follow-up goes. (`packages/core/src/follow-ups.ts`)
- **Reach of a follow-up**: 60 days / 7 days. Guards context, picked by eye. Past that, the question means nothing anymore. When reached: too far ahead, it isn't noted; never asked, it expires. (`packages/core/src/follow-ups.ts`)

## Limits: triage

- **Follow-up without a mention**: 2 min. Guards context, picked by eye. Right after an answer, the same person's next message is probably for it (ARCHIVE-1 to 8 too). When reached: it has to be mentioned, named or replied to. (`apps/bot/src/units/desk.ts`)
- **Tokens written by triage**: 2,000 tokens. Guards cost, picked by eye. Triage answers in a few lines. When reached: the pass fails and counts as an error. (`packages/ai/src/triage.ts`)

## Limits: analysis

- **Tokens written by the analysis**: 16,000 tokens. Guards cost, measured on a bench. At most 8,400 + 1,600 in 14 days of prod. When reached: cut in two and tried again, else it waits. (`packages/ai/src/analysis.ts`)
- **Messages read at once**: 8,000 tokens. Guards context, set after prod. 120 messages weigh 7,300 at the median: big packets are cut. When reached: one more packet. (`packages/core/src/schedule.ts`)
- **When a conversation is read**: 15 min / 1 h / 10 min. Guards time, set after prod. 4 weeks of prod: 90 % of gaps under 15 min, 89 % under 10. When reached: read whole once quiet; after 1 h or a full packet, its settled part. (`packages/core/src/schedule.ts`)
- **Conversation read before its end**: 8,000 tokens. Guards context, set after prod. A full packet, read in one go: 29 in 4 weeks of prod, in 24 min at the median. When reached: its settled part is read. (`packages/core/src/schedule.ts`)
- **Earlier messages shown as context**: 6 / 45 min. Guards context, set after prod. A third of messages after a 15 to 45 min pause answer one from before it. When reached: older ones are left out. (`apps/bot/src/learning/analyse.ts`)
- **Finished analysis kept on screen**: 15 s. Guards time, worked out. The page refreshes every 15 s: an open page sees the « done » card at least once. When reached: the card goes; the reading stays in the Journal. (`apps/web/src/client/waiting-steps.ts`)
- **Corrections reread**: 15. Guards context, set after prod. 47 in prod. When reached: older ones may come back. (`packages/db/src/repositories/learning.ts`)

## Limits: memory

- **Tokens written by tidying**: 16,000 tokens. Guards cost, measured on a bench. No reasoning: at most 2,800 on the bench. When reached: cut in two and tried again, else it waits. (`packages/ai/src/tidy.ts`)
- **Operations per tidy pass**: 20 / 10 / 10 / 10 / 2. Guards cost, set after prod. Uncapped, big dossiers filled 16,000 tokens and got cut. When reached: the rest waits a pass. (`packages/ai/src/tidy.ts`)
- **Fragments reread at once**: 6,000 tokens. Guards cost, measured on a bench. About 120 fragments, all answered on the bench. When reached: one more part, lookalikes together. (`packages/ai/src/tidy.ts`)
- **Tokens written by a reflection**: 8,000 tokens. Guards cost, picked by eye. Mood, journal, lists: room to spare. When reached: it fails and retries. (`packages/ai/src/reflection.ts`)
- **Reflection tries**: 3 / 1 h. Guards time, set after prod. 18/12: one unreadable answer, fine an hour later. When reached: back in 1 h, the tidy runs anyway. (`apps/bot/src/learning/reflect.ts`)
- **Tokens of a dossier summary**: 2,000 tokens. Guards cost, measured on a bench. With its card, 822 at most. When reached: redone later. (`packages/ai/src/summary.ts`)
- **Items per list of its state**: 10. Guards context, picked by eye. Read at every reply: kept short. When reached: the oldest goes. (`packages/core/src/self-state.ts`)
- **Changes per list**: 2. Guards safety, picked by eye. It changes its mind slowly. When reached: the rest waits for the next reflection. (`packages/core/src/self-state.ts`)
- **Affinity gained or lost a day**: 1. Guards safety, picked by eye. One evening doesn't make a best friend. When reached: the rest waits a day. (`packages/core/src/relationship.ts`)

## Limits: dossiers

- **Still here, on the Royaume page**: 45 min. Guards context, set after prod. The analysis' conversation window: past a 45 min pause, few messages answer one from before it. When reached: they leave the channel's door and « Qui est là ». (`packages/db/src/repositories/royaume.ts`)
- **Name of a card line**: 32 characters. Guards context, worked out. Two lines in the identity table's 150 px first column. When reached: refused, proposed again next tidy. (`packages/core/src/profile.ts`)
- **Value corrected on the site**: 100 characters. Guards context, worked out. Two lines in the identity table's VALUE column. When reached: the site asks for a shorter one. (`packages/core/src/profile.ts`)
- **Personal drawers**: 6. Guards context, picked by eye. Past that, tidying scatters. When reached: into a shared drawer. (`packages/db/src/repositories/categories.ts`)

## Limits: investigation

- **Evening SQL queries**: 4. Guards cost, picked by eye. Picked without measuring in lot 4. When reached: it writes with what it found. (`packages/ai/src/investigate.ts`)
- **Evening code reads**: 4. Guards cost, picked by eye. Copied from the 4 SQL queries. When reached: it says what it couldn't check. (`packages/ai/src/investigate.ts`)
- **Rows read in SQL**: 100 rows / 200 rows. Guards context, picked by eye. Enough to count, not to copy everything. When reached: it filters or counts instead of listing. (`packages/db/src/introspect.ts`)
- **SQL query timeout**: 10 s / 20 s. Guards time, picked by eye. A slow query doesn't hold the database. When reached: it is cancelled, and it says so. (`packages/db/src/introspect.ts`)
- **SQL cell**: 300 characters. Guards context, picked by eye. One long text doesn't fill the whole result. When reached: the value is cut. (`packages/db/src/introspect.ts`)
- **Code read at once**: 200 lines / 12,000 characters. Guards context, picked by eye. A whole file would drown the reply. When reached: it reads the rest separately. (`apps/bot/src/source.ts`)
- **Code search results**: 30 results. Guards context, picked by eye. Enough to find, with file and line. When reached: it narrows its search. (`apps/bot/src/source.ts`)
- **Files listed in a folder**: 150. Guards time, measured on a bench. On the lot 8a bench it walked the site folder by folder and ran out of steps. When reached: the list is cut; it searches instead. (`apps/bot/src/source.ts`)
- **Site code read on GitHub**: 20 / 256 KB / 6 s. Guards time, measured on a bench. Searching the whole site (~94 requests) went past GitHub's limits without an account (lot 8a bench). When reached: it says what it couldn't read. (`apps/bot/src/source.ts`)

## Limits: web

- **Web searches or reads**: 2. Guards cost, measured on a bench. On the lot 8b bench one search was nearly always enough; two to read a result in full. ARCHIVE-5 has no such count: it is its job. When reached: it answers with what it has. (`apps/bot/src/web.ts`)
- **Source links under a reply**: 3. Guards Discord, picked by eye. The line stays short under the message. When reached: it says how many more. (`apps/bot/src/web-sources.ts`)
- **Search results**: 5 results / 400 characters. Guards context, measured on a bench. On the lot 8b bench 5 were enough for a price, a score, a date. When reached: it reads the page in full. (`apps/bot/src/web.ts`)
- **Search timeout**: 10 s. Guards time, picked by eye. The engine usually answers in 1 to 4 s. When reached: it says the search failed. (`apps/bot/src/web.ts`)
- **Downloaded page**: 2 MB / 8 s. Guards safety, picked by eye. A huge or slow page doesn't hold the bot. When reached: too big: the rest is cut. Too slow: it says so. (`apps/bot/src/web.ts`)
- **Text kept from a page**: 6,000 characters. Guards context, picked by eye. Enough for an article, without menus. When reached: the end is cut. (`apps/bot/src/web.ts`)
- **Redirects followed**: 4. Guards safety, picked by eye. A loop stops quickly, and each hop goes through the internal network check again. When reached: it says there are too many redirects. (`apps/bot/src/web.ts`)

## Limits: files and images

- **Attached text file**: 200 KB. Guards context, picked by eye. A 10 MB log doesn't fit in a prompt. When reached: it says it's too big. (`apps/bot/src/files.ts`)
- **Attached PDF**: 5 MB / 50 pages / 20 s. Guards time, picked by eye. Reading a PDF keeps the bot busy while it lasts. When reached: it reads the start. (`apps/bot/src/files.ts`)
- **Text read from a file**: 30,000 characters. Guards cost, picked by eye. The summary costs by what it reads. When reached: it summarises the start. (`apps/bot/src/files.ts`)
- **Image looked at**: 8 MB. Guards cost, picked by eye. Large images cost a lot to describe. When reached: it doesn't look at it, and says so. (`apps/bot/src/vision.ts`)
- **Tokens of a description**: 3,000 tokens. Guards cost, picked by eye. A description, not a thesis. When reached: the description is cut. (`packages/ai/src/vision.ts`)

## Limits: pace

- **Messages read back per catch-up**: 1,000. Guards cost, picked by eye. Catch-up is paid analysis, not a backfill. When reached: it stops at the most recent ones. (`packages/db/src/repositories/catch-up.ts`)
- **Channel that can be caught up**: 7 days. Guards safety, picked by eye. Catch-up is for channels just opened to it, once. When reached: the channel is refused. (`packages/db/src/repositories/catch-up.ts`)
- **A catch-up estimate stays valid**: 15 min. Guards safety, picked by eye. The channel moves: an old price is worth nothing. When reached: the estimate has to be asked again. (`apps/bot/src/catchup.ts`)
- **Spontaneous replies an hour**: 2 / 5 / 12. Guards Discord, picked by eye. It doesn't take over AGENTS. When reached: it listens without a word. (`packages/core/src/spontaneity.ts`)
- **Confirmed actions an hour**: 5. Guards safety, picked by eye. No wave of channels made by mistake. When reached: it says to wait. (`packages/core/src/actions.ts`)
- **Time to confirm an action**: 10 min. Guards safety, picked by eye. A "yes" from an hour ago no longer counts. When reached: it has to be asked again. (`packages/core/src/actions.ts`)
- **Replies to another bot**: 10. Guards cost, picked by eye. Two bots never talk forever, AGENTS too. When reached: it stays quiet until a human writes. (`packages/db/src/repositories/settings.ts`)
- **Gap between two replies to a bot**: 10 s. Guards cost, picked by eye. Two fast bots don't run away. When reached: it lets the message go. (`packages/core/src/bot-loop.ts`)
- **Site AI requests a day**: 200. Guards cost, picked by eye. The site doesn't empty the budgets on its own. When reached: the site says to wait until tomorrow. (`packages/db/src/repositories/requests.ts`)
- **Site request timeout**: 90 s. Guards time, picked by eye. A stuck request doesn't wait forever. When reached: it fails, and the site says so. (`packages/ai/src/site-tasks.ts`)
- **Site shutdown**: 30 s. Guards time, worked out. 6× its longest wait (5 s relay). When reached: cut; pages retry. (`apps/web/src/server/drain.ts`)
- **Same problem in the journal**: 5 min. Guards safety, picked by eye. A repeating failure mustn't flood the journal. When reached: repeats aren't written down. (`apps/bot/src/main.ts`)
- **Voice tries for a welcome**: 2 / 1.5 s. Guards time, set after prod. 502s in a row once left welcomes silent: one more try. When reached: the welcome is given up and logged. (`apps/bot/src/voice/presence.ts`)

## Limits: budgets

- **Reply budget**: 1 $. Guards cost, picked by eye. Set in Admin. Shared with ARCHIVE-1 to 8 and their meeting. When reached: it only answers humans who address it, with free models. The eight and the meeting go on, with those models. (`packages/core/src/budgets.ts`)
- **Triage budget**: 0.2 $. Guards cost, picked by eye. Set in Admin. When reached: triage runs on free models. (`packages/core/src/budgets.ts`)
- **Analysis budget**: 0.1 $. Guards cost, picked by eye. Set in Admin. When reached: conversations wait; it tries again every hour. (`packages/core/src/budgets.ts`)
- **Images and files budget**: 0.1 $. Guards cost, picked by eye. Set in Admin. When reached: it stops looking at images and files. (`packages/core/src/budgets.ts`)
- **Voice budget**: 0.5 $. Guards cost, picked by eye. Set in Admin. When reached: it stays quiet in voice. (`packages/core/src/budgets.ts`)
- **Costs checked with OpenRouter**: 60 / 5 min. Guards time, worked out. 1,893 OpenRouter calls on the busiest day of 30: this checks 17,280 a day, 9 times more. When reached: the rest wait for the next round. (`apps/bot/src/costs.ts`)
- **Time to find an exact cost**: 24 h. Guards time, worked out. One UTC day, the one the gap with OpenRouter is counted on; OpenRouter knows a generation's cost within seconds. When reached: the cost stays as reported, or unknown. (`apps/bot/src/costs.ts`)
- **Token Pass alert**: 80 %. Guards cost, worked out. Asked by Léo. Past it, calls go to OpenRouter, paid from its credit; 80 % of the month leaves $1, about 20 days at the benched pace. When reached: one journal line per window and per month, and an alert on /admin while it holds. (`packages/core/src/budgets.ts`)
- **Web budget**: 0.25 $. Guards cost, worked out. About 31 searches, close to Tavily's 1,000 free credits a month. When reached: it says it can't search any more today. (`packages/core/src/budgets.ts`)

## Limits: skills

- **Skills per member**: 10. Guards context, picked by eye. No one fills the prompt alone. When reached: one has to go. (`packages/core/src/skills.ts`)
- **Skills on the server**: 200. Guards context, picked by eye. The list stays readable on the site. When reached: one has to go. (`packages/core/src/skills.ts`)
- **A skill's rule**: 400 characters. Guards context, picked by eye. A rule, not a novel. When reached: refused, to be shortened. (`packages/core/src/skills.ts`)
- **Length of a temporary skill**: 7 days. Guards context, picked by eye. A running gag doesn't last a year. When reached: it turns itself off. (`packages/core/src/skills.ts`)

## Limits: team

- **Steps per answer**: 6. Guards time, worked out. As many as ARCHIVE-9: enough to search, read and search again before writing. When reached: the last round may only write. (`packages/ai/src/unit.ts`)
- **Messages read before answering**: 20. Guards context, worked out. They talk among themselves as long as the person's message still shows in it. When reached: the last one concludes, without giving the word again. (`apps/bot/src/units/desk.ts`)
- **Notes of a unit: memory / self / method**: 2,500 characters / 1,000 characters / 600 characters. Guards context, worked out. Read whole at each answer: no longer than its own rules, so it stays itself. When reached: it has to drop a note before writing another. (`packages/core/src/unit-life.ts`)
- **One note**: 200 characters. Guards context, worked out. One note, one idea: twelve fit in memory, three in the method. When reached: refused, it writes it again, shorter. (`packages/core/src/unit-life.ts`)
- **Changes a day, of self and of method**: 1. Guards safety, worked out. It should show within days, without turning over in an hour. When reached: the next one waits for the next day's meeting. (`packages/ai/src/unit-meeting.ts`)
- **Turns in a meeting, per unit**: 3. Guards cost, worked out. Its day, a reaction, an answer to what came back: the talk always ends. When reached: it isn't given the word again. (`apps/bot/src/units/meeting.ts`)
- **Tokens written in a meeting: a turn / the plan or the notes**: 2,000 tokens / 4,000 tokens. Guards cost, worked out. As for a reply; twice that for a whole set of notes with their reasons. When reached: the call stops and the next model takes over. (`packages/ai/src/unit-meeting.ts`)
- **Past exchanges read again, and how much of each message**: 5 / 1,500 characters. Guards context, worked out. As many as ARCHIVE-9's short memory: 10 messages. When reached: older ones stay in the archives. (`apps/bot/src/units/minds.ts`)
- **An order waiting for the analysis: gap / tries**: 15 s / 40. Guards time, worked out. The evening round holds the analysis for a few minutes: the order waits instead of failing. When reached: the order fails and the unit says so. (`apps/bot/src/units/orders.ts`)
- **Status / bio**: 128 characters / 400 characters. Guards Discord, imposed. Discord's limits. The bio keeps 100 characters for the site's address. When reached: a shorter line, or the one before. (`apps/bot/src/units/accounts.ts`)

## Limits: game

- **A player's messages: per second / at once / size**: 120 / 1,200 / 1 KB. Guards safety, worked out. Twice what a page sends; a stalled network may deliver 10 s at once. The longest, a look, is 390 bytes. When reached: the connection is cut and the page comes back by itself. (`apps/game/src/socket.ts`)
- **Players at once**: 60. Guards safety, measured on a bench. The most that was measured: 23 % of a core, 42 Mbit/s when all run. When reached: the page says the game is full. (`apps/game/src/socket.ts`)
- **A player's backlog**: 256 KB. Guards safety, worked out. About 3 s of positions with 60 players: past that, the page no longer reads. When reached: the connection is cut instead of filling the memory. (`apps/game/src/socket.ts`)
- **A silent player**: 15 s. Guards time, imposed. Cloudflare cuts a silent connection after 100 s, and someone gone shouldn't be left standing there. When reached: no answer by the next one: the connection is cut. (`apps/game/src/socket.ts`)
- **Waiting for an answer to get in**: 30 s. Guards time, worked out. A ticket's life: after that it is worth nothing. Without an end, a lost request would leave the page outside for good. When reached: the page starts again with a new ticket. (`apps/game/src/client/net/connection.ts`)
- **The right to play, checked again**: 1 min. Guards safety, worked out. One small request to the site per player and per minute, and leaving the server counts within 2 min. When reached: no new ticket by the 2nd minute: the connection is cut. (`apps/game/src/world.ts`)
- **Running ahead**: 2 s. Guards safety, worked out. A slow network delivers several positions together; more would be teleporting. When reached: the player is put back where they were. (`packages/game-protocol/src/rules.ts`)
- **Moving somewhere at once**: 1 s. Guards safety, worked out. A door, the map, the arrival: the game never chains two within a second. Without a gap it would be running without limit. When reached: the player is put back where they were. (`packages/game-protocol/src/rules.ts`)
- **Look, pet, bench and emote: per second / at once**: 2 / 20. Guards safety, worked out. Each goes to everyone and redraws a character: with 60 players, 26 Mbit/s at worst. A stalled network may deliver 10 s at once. When reached: the page waits its turn; past that, the connection is cut. (`packages/game-protocol/src/rules.ts`)

## Limits: the players' games

- **A player's game, put in the database: position, look, Options / the page sending its Options**: 10 s / 1 s. Guards time, worked out. At most 6 small writes a second with 60 players. A discovery is written at once, and the rest too when the player leaves. A fader being dragged counts once a second. When reached: a server that falls loses those 10 s at most, never a confirmed discovery. (`apps/game/src/accounts.ts`)
- **Waiting for one's game on arrival**: 30 s. Guards time, worked out. The same wait as for getting in: a lost request shouldn't leave the page empty for good. When reached: the page says so and offers to reload, rather than show a game that isn't theirs. (`apps/game/src/client/net/saves.ts`)

## Limits: what the game reads

- **The game server's figures: time covered / written again on screen**: 5 s / 0.5 s. Guards safety, worked out. The page asks with its ping, every 5 s. Counted once for all: asking more often costs the server nothing and tells nothing more. Twice a second can still be read. When reached: the answer gives the same ones. (`apps/game/src/pulse.ts`)
- **The world's snapshot**: 1 min. Guards time, worked out. What it shows reads in minutes and hours (here for 2 min, the last hour): fresher wouldn't show, and all players share one computation. When reached: worked out again at the next request; at once when a setting, the channel list, a skill, its mind or a version changes, and for a page that starts listening. (`apps/web/src/server/world.ts`)
- **Versions in the world's snapshot**: 500. Guards time, worked out. What the Versions page loads, where the game reads their notes: the chronicles' wall shows 33 and the shelf one register a month, none that couldn't be opened. About 75 bytes each. When reached: the oldest are neither on the wall nor on the shelf, as on the site. (`packages/db/src/repositories/releases.ts`)
- **Versions of its mind**: 30. Guards context, worked out. Two reflections a day: about 15 days. The keep's tapestry shows 11 and the roll holds the rest; the Caboche page and the game read the same list. When reached: older ones stay in the database, not shown. (`packages/db/src/repositories/site-pages.ts`)
- **The game's panels: waiting room / the rest / after a failure / waiting for an answer**: 1 min / 5 min / 30 s / 15 s. Guards time, worked out. The waiting room reads in minutes; the rest changes with a pass, every 5 min. A panel is redrawn twice a second: without a gap, a failure would be asked again each time. When reached: asked again at the next look; meanwhile the old one stays. (`apps/game/src/client/net/site.ts`)
- **The Discord picture of a bot you meet, or in a sheet: side in pixels / size on screen to ask for it / next try**: 128 / 8 / 1 min. Guards time, worked out. A sheet shows it on 48 pixels, up to 2.6 points each. Under 8 pixels, the picture and the drawn portrait are the same few colours. The wait doubles at each failure: an outage mends by itself, a picture that is gone makes 6 requests in the first hour. When reached: the drawn portrait stays. (`apps/game/src/client/net/photos.ts`)

## Limits: the game, live

- **What happens, told to the game: grouping / full reading / how far back it goes / for a confirmed action**: 0.4 s / 1 min / 2 min / 12 min. Guards time, worked out. One action is written in several goes: the live screen waits as long. The full reading catches a lost notice from the database, and goes back twice its interval, as a row bears the time its writing began; an action bears the time it was asked for, and can be confirmed for 10 min. When reached: a lost notice shows at the next reading. (`apps/web/src/server/world-live.ts`)
- **Rows per reading of what happens, by table**: 200 lines. Guards time, worked out. Two minutes at 100 messages a minute, more than a busy evening: beyond that the town could no longer show each letter. When reached: the oldest aren't told; the snapshot's totals stay right. (`packages/db/src/repositories/world-live.ts`)
- **The waiting room, one answer for all players**: 5 s. Guards time, worked out. A page asks no more often, so it never gets the same one twice. When reached: worked out at the next request; at once when a setting or the round moves. (`apps/web/src/server/world-live.ts`)
- **The right to listen to the game's stream, checked again**: 25 s. Guards safety, worked out. The stream's own sign of life, as Cloudflare cuts a silent one after 100 s: two small queries per player. When reached: session over, gone from the server or other rights: the stream closes. (`apps/web/src/server/app.ts`)
- **Read again: world and waiting room / journal / after a cut**: 5 s / 1 min / 15 s. Guards time, worked out. A burst makes one reading; the Journal page's pace; a restart. When reached: what is shown stays. (`apps/game/src/client/game/data/live.js`)
- **A letter that waits: for a decision / for its pile**: 90 s / 40 s. Guards time, picked by eye. It decides within seconds, or never when read with the next one. The pile's reading takes 15 s at worst. When reached: it goes on without. (`apps/game/src/client/game/data/flows.js`)

## Limits: the game's places

- **The machine's figures: read again / distance from the dials, in metres**: 10 s / 30. Guards time, worked out. The desk screen reads them every 3 s, but it is alone: here each player asks. Beyond 30 m, the whole engine room, a dial can't be read. When reached: nothing is asked for while nobody is near the dials. (`apps/game/src/client/net/site.ts`)
- **The keep's tools and files: most used tools / the day's last files**: 6 / 5. Guards context, imposed. The table of orders has six places and the drying line five sheets. When reached: a tool used less isn't on the table; the day's older files are counted, not hung. (`packages/db/src/repositories/world-castle.ts`)
- **Graves: removed / merged / waiting**: 50 / 10 / 6. Guards context, imposed. The ground's places: fifty stones, ten vaults, six pits. When reached: the oldest have no grave; the graveyard's register has them all, day by day. (`packages/game-protocol/src/snapshot.ts`)
- **An update under way, told to the game: since its last step**: 15 min. Guards time, worked out. The live screen's delay: an update takes a few minutes. When reached: it is no longer told as under way. (`packages/db/src/repositories/world-castle.ts`)
- **The bot stopped, seen from the game: rounds late / with one under way**: 3 / 12. Guards time, worked out. A restart skips one or two rounds, and a pass under way delays the next. When reached: the game says it is silent, and no tent is his any more. (`apps/web/src/server/world.ts`)
- **Who is in voice: said again by the bot while someone is there / believed by the site**: 1 min / 3 min. Guards time, worked out. One row written a minute, only when someone is there. Three missed: the bot stopped, it isn't a slow database. When reached: the tents empty. (`apps/web/src/server/world.ts`)
- **The huts of private messages: how many / the silence that frees one**: 3 / 15 min. Guards time, worked out. The land by the east road holds three. The silence is what ends a conversation for the analysis. When reached: one more conversation has no hut until one is free: its letters don't show, its decisions count. (`packages/game-protocol/src/snapshot.ts`)

## Limits: a player's character

- **Profile pictures shown to the model: share of the pictures' budget over 24 h**: 50 %. Guards cost, picked by eye. Without a share of their own, an evening of newcomers would leave the bot blind to the server's pictures until the next day. What one costs isn't measured yet: to look at again with the first ones. When reached: nothing is sent, and the code's character stays. (`packages/game-protocol/src/portrait.ts`)
- **A member's requests to the model over 24 h**: 3. Guards cost, picked by eye. An answer is kept as long as the picture is the same: one is enough, the two others are for a failure. The Token Pass answers for 0 $, so the budget alone wouldn't stop them. When reached: nothing is sent. (`packages/game-protocol/src/portrait.ts`)
- **Waiting for the model on a picture: in all / per model / requests read again**: 60 s / 20 s / 10 s. Guards time, worked out. 15 s at most to download it and two DeepSeek models in a row make 55 s. Reading again catches a lost notice while the page still waits. When reached: the page says it didn't answer, and the request is never sent afterwards. (`packages/game-protocol/src/portrait.ts`)
- **The picture sent and the answer: side in pixels / tokens / what it saw**: 512 / 3,000 tokens / 200 characters. Guards context, picked by eye. A face reads at that size, and a profile picture is hardly bigger. The tokens are those of any picture. It is asked for 120 characters: past 200 the sentence would leave the sheet. When reached: the whole answer is refused, never cut: on to the next model. (`packages/game-protocol/src/portrait.ts`)
- **The profile picture, read by the game: before coming in without it / between two looks / requests at once**: 10 s / 1.5 s / 3. Guards time, picked by eye. The way in waits for it during the loading. A model answers in a few seconds. Three at once: one that hangs doesn't hold the others. When reached: the character comes from the ID, and the page says so. (`apps/game/src/client/net/portrait.ts`)

## Limits: the game's roy

- **An answer from the ROY service: per try / tries in a row**: 4 s / 2. Guards time, worked out. It answers in tens of ms, and a player is waiting at the counter. When reached: the movement waits and leaves again with the same number: it is paid once. (`apps/game/src/roy.ts`)
- **A ROY movement without an answer, sent again: first delay / at most**: 5 s / 10 min. Guards time, worked out. It doubles each time: a cut of a second hardly shows, and a night's failure makes 6 requests an hour per movement. When reached: a reward leaves again, for as long as it takes. A purchase has its own limit. (`apps/game/src/till.ts`)
- **A purchase without an answer, given up**: 10 min. Guards safety, worked out. It was sent seven times, and a cut or a restart is over. Past that, the player no longer expects to be charged. When reached: it is sent no more. Their transactions at the ROY service tell the end: there, the thing is given; absent, and the last sending over 60 s old, it is refused and nothing was paid; unreadable, it goes on waiting. (`apps/game/src/till.ts`)
- **A ROY movement kept for the server that sends it**: 60 s. Guards safety, worked out. Two tries and 10 pages of transactions to read, 4 s each, make 48 s. A refused purchase waits as long after a lost sending, which may still arrive. When reached: that server stopped: another one takes it over, with the same number. (`apps/game/src/till.ts`)
- **The purse asked for by the page, without an answer**: 10 s. Guards time, worked out. The server waits 4 s at most for a balance, then reads the database: past twice that, the answer is lost. When reached: the shop offers to try again, and the page asks by itself as long as it has nothing. (`apps/game/src/client/net/purse.ts`)
- **A player's balance, read again**: 5 s. Guards time, worked out. It also moves in the other games. Opening and closing the shop shouldn't make a request each time. When reached: the one just read is used; the payment itself is always checked by the ROY service. (`apps/game/src/till.ts`)

## Limits: a trial of the game

- **A trial of the game: its memory / free memory to start it**: 128 MB / 384 MB. Guards safety, worked out. The same as the real game, which takes 37 MB. Starting it also leaves room for the second site an update starts, 256 MB. When reached: the trial is killed, or doesn't start. Nothing else moves. (`docker/essai.sh`)
- **Waiting for a trial's answer**: 5 s. Guards time, worked out. The timeout of its health check: past that, Docker calls it sick too. When reached: the page says nothing is being tried. (`apps/web/src/server/game.ts`)
- **A trial's page and list of settings, as the site reads them**: 64 KB. Guards safety, worked out. Its page is 9 KB, and 64 KB are some 200 trials with five variants each. Counted once unpacked: an answer without end would take the site's memory. When reached: the page says nothing is being tried, or the trial can't be set. (`apps/web/src/server/game.ts`)
- **A trial's processor and threads: share of a core / threads**: 50 % / 64. Guards safety, worked out. Twice what the game takes with 60 people running (23 %). 11 threads at rest and 17 at most were measured. When reached: the trial slows down, or opens no more threads. Nothing else moves. (`docker/essai.compose.yml`)
- **A trial's log**: 2 MB. Guards safety, worked out. On the disk of the database. 2 MB are some 10,000 lines, and only the last 20 are read. When reached: the oldest lines go. (`docker/essai.compose.yml`)
- **Changes of a trial kept**: 200. Guards context, worked out. 200 times 200 bytes are 40 KB, read whole each time the page opens. When reached: the oldest goes. (`packages/db/src/repositories/settings.ts`)

## Limits: discord

- **Message sent**: 2,000 characters. Guards Discord, imposed. Discord's limit. When reached: the rest goes in another message, split on a sentence. (`packages/core/src/content.ts`)
- **Status dot of ARCHIVE-1 to 8**: 5 s. Guards Discord, imposed. Discord takes 5 status changes per 20 s and drops the connection past that. When reached: the last state asked for goes out once the wait is over. (`apps/bot/src/units/accounts.ts`)
- **Poll**: 10 / 55 characters / 168 h. Guards Discord, imposed. Discord's poll limits. When reached: refused, and it says so. (`apps/bot/src/tools/actions.ts`)
- **Nickname / channel name**: 32 characters / 100 characters. Guards Discord, imposed. Discord's limits. When reached: refused, and it says so. (`apps/bot/src/tools/actions.ts`)
- **File it posts**: 10 MB. Guards Discord, imposed. Discord's upload limit on a server without boosts, bots included. When reached: refused, and it says so. (`apps/bot/src/discord/send-tools.ts`)
