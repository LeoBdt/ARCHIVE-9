# Memory

## Background jobs

The learning jobs run in the bot process every 5 minutes, the first a minute after start-up. Each run, in order: the [purge](#purge) (every 6 hours), new fragments for the [search index](#search-index), a reread of the summaries of members whose dossier lost or corrected facts (see [summaries after a correction](#summaries-after-a-correction)), the [analysis](#analysis), then a [reflection](#reflection) when one is due, followed by the [tidy](#tidy), the day's summaries and the [team's meeting](bot.md#archive-1-to-8-meeting-and-notes) after the evening one. The reflection comes first because it reads the day's new fragments, which the tidy may rewrite or merge; if it fails, the tidy runs anyway, once an evening; a tidy cut by a restart is taken up again the same evening.

```mermaid
flowchart LR
  M[(messages)] -->|pending| G[finished conversations]
  G --> B[packets of ≤ 8,000 tokens]
  B --> A[analysis · DeepSeek]
  A --> S{sanitise}
  S --> F[(profile_facts)]
  S --> R[(relationships)]
  F --> P[summary · DeepSeek]
  P --> PS[(profile_summaries)]
  M --> RF[midday and evening reflections]
  F --> RF
  R --> RF
  RF --> SS[(self_state_versions)]
```

## Analysis

- Pending messages are grouped into conversations (same channel, no silence longer than 15 minutes). A conversation is analysed once it is finished, after 15 minutes of silence. One that keeps going is analysed anyway when its oldest pending message is an hour old, or when it weighs a whole packet (8,000 estimated tokens, ARCHIVE-9's replies included); a reflection pulls in every ongoing one, a catch-up those of its own channel. The last 10 minutes are then left for later. One function, `decideConversation` (`packages/core/src/schedule.ts`), decides for the jobs and for « En attente ». The numbers come from 4 weeks of prod: 90 % of the gaps between two messages of a channel are under 15 minutes, 89 % under 10.
- Conversations are packed by their estimated size (about 3 characters a token, a message counted up to 600 characters), 8,000 tokens of messages per packet: small conversations share a packet, a long one is split between messages. Packets go one after the other, so the facts one wrote are among the known facts of the next. Each conversation comes with up to 6 earlier, already analysed messages of its channel from the 45 minutes before it as context, so the second half of a split conversation sees the end of the first, and a conversation that starts again after a pause sees how the last one ended.
- The analysis keeps DeepSeek's reasoning, uncapped: every DeepSeek host behind OpenRouter ignores `reasoning.max_tokens`. A packet that comes back with no usable JSON (empty, cut short or broken) is cut in two, whole conversations or else its messages, and each half is tried once.
- The model gets the participants (summary, relationship, up to 40 current facts with their identifiers, and their last 15 corrections and removals, so it doesn't learn them back), the drawers (shared ones and the participants' own) and the transcripts with reactions, images and file summaries, and returns facts, retractions and relationship changes as JSON validated with zod.
- The output is sanitised by the code before anything is written: facts must be about a listed participant, other than ARCHIVE-9 and not opted out, and cite messages of the batch; a self-declared `fact` cited from someone else's message becomes `reported`, with its reporter; a correction or a retraction only touches a fact shown for the same member, by identifier, and a fact updated twice in one batch gets both versions; each retraction is logged in `fact_operations` (run `analysis`) with its reason; a personal drawer only takes its member's facts; at most 20 facts per batch. A fact in Chinese, Japanese or Korean is dropped unless one of its sources is written that way, and the usage journal counts them; relationship notes in those scripts are dropped too. Any subject may be noted; only passwords, keys (API, licences, access codes) and bank details never are, and the model lists what it left out by kind and message, never its content: the code keeps those from members' messages of the batch, once per message and kind, for the journal.
- A new fact that reads almost like a current one of the same member (trigram similarity ≥ 0.6) isn't added: the existing one gets its sources and the higher confidence.
- Affinity goes from −50 to 50 (starting at 0) and trust from 0 to 50 (starting at 25), with one decimal. Each change is a step of 0.1 to 0.5, and each axis moves by 1 at most per member over 24 hours, counted from when the conversation happened. Relationship rows created by the analysis don't count as an introduction.
- A batch is written in one transaction, which also marks its messages as analysed. Then a member's summary (≤ 700 characters, read by the reply prompt), tagline (one line in ARCHIVE-9's voice, shown in `/mondossier`) and [card](#card) values are rewritten, all from the same call: at once when they have no summary yet or a new Identity or Background fact; otherwise once a day, after the evening [tidy](#tidy), for every dossier with a fact newer than its summary (within the daily analysis budget). That one rewrite also takes the tidy's changes, so they need no reread. A member with no fact left loses their summary. Summaries are written without reasoning, and one in Chinese, Japanese or Korean is refused unless the facts hold some.
- Utility bots get no profile. Known AI bots do.
- The server has its own profile: a `members` row keyed by the guild ID with `is_server`, listed among the participants of every batch. Group-level facts go there (history, events, traditions, collective jokes, vocabulary), never as `reported`, and it has no relationship. Its summary (≤ 1000 characters) leaves out the fixed description of the server (`packages/ai/src/prompts/server.ts`), which is part of the persona and of the analysis and summary instructions.
- Analysis spending is capped (0.1 $ by default, from the `.env` or the site, see [AI providers](bot.md#ai-providers)) over the last 24 hours. A packet that still fails ends the run: its messages stay pending and are retried an hour later, and the journal says at what time. A Postgres advisory lock keeps two processes from analysing at once.
- After each run, `pg_notify('archive9', …)` announces the change.

## Follow-ups

Something someone said they will do on a date (an exam, a trip, a launch) can become a follow-up: the analysis notes up to 3 per batch, with the date (60 days ahead at most) and the message it comes from. Each person has 3 open at most; a new one pushes out the oldest. Once the date has passed, the next reply to that person gets it, and asks how it went if it fits; when the reply brings it up, it is marked as asked. A follow-up nobody asked about expires 7 days after its date. One noted from a DM only comes back in DMs, and never in a private DM.

## Reflection

Twice a day, at local hours set on the site (« Réglages », 12:00 and 22:00 by default), after a last analysis.

- **Midday**, a short one: what happened since the last reflection (14 hours at most, up to 100 messages). It rewrites the mood and the notes and may add or remove one running joke. Opinions and resolutions don't move.
- **Evening**, the big one: the last 24 hours, up to 150 messages, conversations it took part in first, plus the facts learned, the relationship changes and the pending feedback. It returns a new mood, notes, additions and removals for its opinions, running jokes and resolutions (2 of each at most, 10 entries per list), and a verdict per piece of feedback. Then the [tidy](#tidy) rereads dossiers.
- Both pick a face for the site among a fixed list (neutral, amused, curious, tired, annoyed, glitch).
- A reflection written partly in Chinese, Japanese or Korean is refused and goes to the next model, unless what it read holds some.
- The evening one also reads what it couldn't do that day (replies where a tool refused or failed), its active skills and its notebook with the owner's answers. It may give itself one skill (same checks as a member's, itself as author) and write up to 3 notes in its notebook: what it lacks (`gap`) or would change in itself (`wish`). The owner answers each note on the site (done, later, declined); open and recently answered notes are read back every evening, so it doesn't ask twice.
- Before writing, the evening one reads a health report built by the code over the same 24 hours: AI calls by task (errors, fallbacks, cost), the model routes (each task's first model, then its fallbacks), grouped errors and whether they recovered, models resting, decisions by outcome, messages waiting for analysis. It may then dig into its [introspection views](data-and-privacy.md#introspection) with up to 4 read-only queries (20 s and 200 rows each), and into its own code with up to 4 `myCode` lookups (to see the rule behind a problem, or check that a tool exists before asking for it), and write what it found in a few lines, read by the reflection. A notebook note that cites a rule names the file it was read in. That step is logged in `ai_usage` and never blocks the reflection. It also reads the skills closed that day and who closed them.
- Each reflection is a new row in `self_state_versions`, numbered in half steps: day N at midday is N, the evening is N,5; a rollback takes the next half step. Nothing happened: no reflection. An unreadable answer (JSON that doesn't parse) is tried again at once, 3 tries in all; then the reflection comes back an hour later and the evening tidy goes on without it (« Rangement sans réflexion ce soir » in the journal). Every failed try is in `ai_usage` with its number and its tokens.
- When the face changes, the Discord avatar (the sprite with that face, 512 px) and the profile banner (the visor blown up) follow, drawn by the code.

## Fragments and drawers

- Each fact has one identifier, drawn by the database and shown as `#K7QX3M` (6 characters, Crockford's alphabet), the only one shown anywhere: site, Journal, replies, tools, search and every prompt. A new fact never draws one any fact ever had, removed ones included. Every later version (a correction, a rewrite, a merge) keeps it, and links follow it to the current version. An arrival number in the dossier only sorts and is never shown.
- A fact removed by a merge keeps `merged_into`, the identifier of the one that absorbed it: `readFragment` says « merged into », and searching its identifier finds the absorbing one. `deleted_by` says who removed one: the member's ID, `archive-9` (the tidy), `analysis` or `mp-prives`.
- Archived messages stay after their facts go. When `searchArchives` or `readChannel` shows a message some fact was drawn from, and that fact was removed, merged or corrected since, a line goes with the message: removed by whom and why (by the person: not to be told as true), merged into which fact (nothing false, it lives there), or the person's corrected version. A fact removed with `/mp-prives` shows no text, only that it is private.
- Facts are filed in drawers (`fact_categories`): 13 shared ones to start with, and drawers ARCHIVE-9 opens for one person only (`member_id`), at most 6 per dossier.

## Tidy

- After the evening reflection, ARCHIVE-9 rereads whole dossiers: those whose facts changed since their last tidy, plus the 5 left unread the longest, so every dossier is reread within a couple of weeks (0.05 $ a night at most). It gets every current fact with its identifier, drawer, nature, confidence, sources and date, and the pairs the code finds close (trigram similarity ≥ 0.4, or vectors ≥ 0.86).
- It runs without reasoning: with it, DeepSeek thought 10,000 tokens or more and half the passes came back empty.
- A dossier over 6,000 estimated tokens of fragments (about 120) goes in parts, drawer by drawer, close pairs always in the same part. Each part starts with the whole dossier in short (identifier, drawer, text), the same for every part so the provider's prompt cache takes it, and may merge a fragment of its part with one from elsewhere; anything else only touches its part. Parts go one after the other on the dossier as the previous ones left it, with only the facts there when it started. A part with no usable answer is cut in two and each half tried once; one that still fails waits for the next tidy.
- It may merge duplicates (same nature only; the kept fact becomes a new version with every source and the best confidence), delete noise (a passing state, something too vague, or a fact replaced by a newer one it must name, which the code checks and keeps), rewrite a badly worded fact, move facts to the right drawer, and open a personal drawer when at least 3 facts share a theme. The code checks every reference and keeps one operation per fact.
- Every operation is logged in `fact_operations` with its reason and what the fact said before, in the same transaction as the change. With the dry run setting (« Réglages », on by default), merges and deletions are only `planned`: an admin applies or dismisses them on the site, and they apply then to the current versions of the same facts (a rewrite since is no reason to fail; a fact gone is). Planned operations nobody looked at are dismissed after 30 days.
- One dossier can be tidied [on order](bot.md#archive-1-to-8-orders-and-discord): that never counts as the evening's round, and two tidies of the same dossier never overlap. A dossier no model could read isn't marked as tidied.
- A one-shot big tidy over every dossier can be started from the site (0.50 $ at most), with its progress shown live.

## Card

- Every dossier but the server's has an identity card: six fields everyone has (Prénom, Âge, Ville, Études / travail, Joue surtout à, Langues), and lines ARCHIVE-9 adds for one person (`profile_field_keys` holds the line names used on the server, `member_extra_fields` when a dossier had a line and why).
- The summary fills the values. It gets the card as it stands and every fragment with its identifier and the day it was first noted: every Identity and Background fragment and those the card cites, whatever their age, then the most recent others. Each value comes with the fragments that say it (`#K7QX3M`), an optional short note (« depuis le 2 nov. ») and whether it is unsure. Once the card has been written, the prompt marks the fragments noted since as « NOUVEAU » and shows the fragments each value cites, and the model returns only the values to change. The code keeps a value only when it cites at least one fragment of the dossier; a value whose fragments are all still there only changes for a new fragment and is never cleared; a field the answer leaves out keeps what it holds. The summary no longer repeats what the card says.
- The tidy adds lines: a trait that represents the person in real life (a sport, their passions in one line, their system), never a joke, a nickname, an opinion or what one of the six fields covers. It takes a line name the server already uses before making a new one (32 characters at most; a longer name is refused, never cut). It removes a line when a recent fragment says it is no longer true. Lines have no cap and need no minimum of fragments.
- Values are kept with their history in `profile_fields`: each value, its fragments, when it was said and when it was replaced. A fragment merged since is followed to the one that absorbed it.
- On the site, the person or an admin can correct a value (100 characters at most) or hide a field. A value written on the site is kept by the summary unless a fragment noted after the correction says otherwise. Hiding is for the site only: the bot still reads the field. See [Data and privacy](data-and-privacy.md#who-sees-what).
- Dossiers summarised before the cards existed get their summary rewritten once with the card, within the daily analysis budget.
- Every change of a card is a row of `fact_operations` (`field_add`, `field_set`, `field_remove`, `field_hide`), shown in the [Journal](site.md#journal).

## Search index

When Postgres has pgvector, the bot creates `fact_embeddings` (one 1024-dimension vector per current fact, HNSW index) at start-up and embeds new facts every 5 minutes, 64 at a time; the same pass drops the vectors of replaced or deleted facts. It only serves finding: the drawer, nature and confidence stay on the fact. It is used for search by meaning, for the facts recalled in replies and for the tidy's lookalike pairs. Without pgvector, everything works and search is by words only.

The index uses pgvector's defaults: cosine distance, `m = 16`, `ef_construction = 64`, and `hnsw.ef_search = 40` at query time: the index hands over its 40 nearest candidates, and filters (people, drawer, nature, dates) are applied after. Postgres only walks the index when the filter keeps a large share of the facts; otherwise it reads the matching facts and sorts them all, which is exact. Iterative scans (`hnsw.iterative_scan`) are off.

ARCHIVE-9's `searchArchives` tool has three modes. `both` (the default) finds fragments by words and by meaning and merges them into one ranking (reciprocal rank fusion: what both find comes first, then the two lists take turns); fragments found by meaning need a similarity of 0.55. `text` is words only, with no embedding call. `vector` is meaning only, fragments only, down to 0.4, each with its score. `@name`, `tiroir:`, `nature:`, `après:` and `avant:` apply to meaning too; `#K7QX3M` and `type:` other than fragments are words only. The site's search bar is words only.

## Site requests

Corrections of facts, comments on its mind, skills taught or edited on the site and the big tidy go through `site_requests`. The site saves what it can at once (a correction is applied immediately), then queues the request; the bot hears it through the same `pg_notify` channel (and polls every 30 s), works on it, and appends each step to the row, which the page shows live.

A fact correction costs one analysis call: it retracts the facts the correction contradicts, may add up to two, rewrites the summary when it added some (else rereads it, as [after a correction](#summaries-after-a-correction)) and says what it understood. At most 30 requests per person a day and 200 using the AI for everyone; past that, corrections still apply without the follow-up. While a request runs, its window on the site can't be closed.

## Summaries after a correction

When facts of a member are corrected or removed after their summary was written (by them, an admin, the analysis, the tidy or `/mp-prives`), the model rereads the summary and its tagline against those changes, one line each (removed, corrected from what to what, merged into another fact that keeps it), without reasoning. It answers whether they still say something gone; only then is the summary rewritten from the facts. Otherwise the summary is kept and `profile_summaries.checked_at` marks it as reread, so the same changes don't ask again. With no answer, it is rewritten. The Journal shows each reread, kept or to redo, with the model's reason.

## Purge

Raw messages are kept forever by default. With `MESSAGE_RETENTION_DAYS` set, every 6 hours, those older than that many days are deleted, except those a fact or a relationship change cites as its source; their images and file summaries go with them. Facts, summaries, relationships and the journal are kept. The same pass dismisses planned tidy operations older than 30 days. See [Data and privacy](data-and-privacy.md#how-long-things-are-kept).

## Catch-up

`/rattraper salon nombre` (admins), or « Rattraper » in Réglages on the site, reads back a channel just opened to ARCHIVE-9 (or the text chat of a voice channel): listened, its oldest archived message less than 7 days old, never caught up before. It reads at most 1,000 of its last messages, counts those it doesn't have yet (opted-out members left out) with their authors, and prices their analysis. Nothing is stored before the same admin confirms, within 15 minutes. Then the messages are stored and analysed a turn at a time, between the regular jobs, and the spending stops at the highest estimate. It reads its own channel up to its last settled message; elsewhere, only conversations that are ready anyway. Its progress shows in « En attente » (messages archived, how long it waited for its turn, the packet it reads, an end estimated at its pace), and the journal notes the start and the end. One at a time.

## History backfill

`src/backfill.ts` reads the history of the listened channels (and their active threads, not DMs) through the Discord REST API, stores the messages that are missing and analyses them. It skips opted-out members and command answers, and never goes further back than `MESSAGE_RETENTION_DAYS` when it is set.

```sh
docker compose exec bot node src/backfill.ts --days 30 --dry-run    # counts and estimates the cost
docker compose exec bot node src/backfill.ts --days 30 --max-cost 0.5
docker compose exec bot node src/backfill.ts --days 30 --max-cost 0.1 --channel <id>
docker compose exec bot node src/backfill.ts --days 30 --max-cost 0.5 --reflect
docker compose exec bot node src/backfill.ts --days 30 --max-cost 0.1 --server
```

Packets run one after the other, about 30 seconds each, so a month of history takes most of an hour. The urgent summaries (see [analysis](#analysis)) are refreshed every 15 packets; the others wait for the evening.

- `--reflect` then reads the whole period (up to 400 messages, the conversations with the most reactions first, plus up to 60 facts) to build a first self state, with up to 5 additions per list, and returns up to 15 facts for the server's profile. It is saved as an `initial` version, so the evening reflection still runs that day.
- `--server` does the same reading for the server's profile only and leaves the self state as it is.

It holds the analysis lock for the whole run. When `--max-cost` is reached, the remaining backfilled messages are kept but marked as analysed, so the bot doesn't analyse them on its own budget. Useful at first start, after adding a channel, or after the bot was offline.
