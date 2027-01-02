# Data and privacy

## What is archived

- Messages from listened channels (and their threads) and DMs, with reaction counts. Edits update the stored text; a message deleted on Discord is deleted here too.
- Command answers are not stored, and neither is anything from an opted-out member.
- Messages posted through a webhook are never stored: a webhook is no one, and can borrow anyone's name.
- Images, GIFs and files of those messages, at most 4 images and 4 files per message, with what ARCHIVE-9 understood of each: a description, or a summary of a text or PDF file. The files themselves are not kept (see [Images and files](bot.md#images-and-files)).
- What it learns: facts, summaries, relationships, its own state (see [Memory](memory.md)). Any subject can become a fact (health, orientation, religion, politics, origins, an address, a phone number); only passwords, keys (API, licences, access codes) and bank details are never noted, nor copied from a file's summary. Who may see a fact depends on where it was learned, never on its subject.
- What it decided about each message, every AI call with its cost, and every controlled action.
- Nothing from voice channels: it joins them deafened and hears nothing. It notes who is in the public voice channels at this moment, for the game: no private channel, nobody who used `/oublie-moi`, no history. The note is overwritten at each move, emptied when the bot stops, and believed for 3 minutes ([`game-voice`](limits.md)). Its welcomes there are decisions like its replies, and `voice_welcomes` keeps who it welcomed, when, what it said, and which fragment it read. A welcome only reads a fragment written on the site or learned in a channel every human in the voice channel can see, never one from a DM. Its text goes to OpenRouter to be spoken, only to hosts that don't keep or train on it, like the rest of what its models read.

Discord IDs are stored as `text`. Dates are `timestamptz`.

## How long things are kept

| What | Kept |
|---|---|
| Raw messages | forever, or `MESSAGE_RETENTION_DAYS` when set, except those a fact or a relationship change cites as its source; `/oublie-moi` erases a member's |
| Images of a message | as long as the message |
| Facts, summaries, relationships | until removed: by the member, an admin, the tidy, or `/oublie-moi` |
| The journal: decisions, AI calls and what each model received and gave back, events, setting changes | until `/oublie-moi` erases its part of it |
| Notes, tasks and meetings of ARCHIVE-1 to 8 | forever, earlier versions included, except what `/oublie-moi` erases |
| Follow-ups | until asked, or 7 days after their date |
| Planned tidy operations nobody looked at | dismissed after 30 days |
| Who may try the game being prepared: their Discord ID, how far they may go, when they were let in and by whom, when they last opened it (`settings`, `game_testers` and `game_tester_dates`; the owner alone reads the dates) | until the owner takes them out, or `/oublie-moi` |
| What was changed there, by whom, and who was let in or out (`settings`, `game_trial_log`) | the last 200 changes; `/oublie-moi` erases those about the member and their name on the others |
| A player's game (`game_players`, `game_discoveries`, `game_items`, `game_moves`): when they first came in, what they found and when, their character, their pet, the Options they chose, where they last stood, how long they played and how far they walked. What they bought, and each purchase and reward in ROY: the thing, the amount, when, and whether it was paid. Their balance is read from Royaume Games and not kept | until `/oublie-moi` |
| A profile picture shown to the model for their character (`game_portraits`): the name Discord gives the picture, the character the page made of it, the model's (pieces, colours, the kind of subject and one sentence on what it saw), what it cost and when. Never the picture | the last request until `/oublie-moi`, the others a day |
| Site sessions | 7 days |
| Backups | `BACKUP_KEEP_DAYS` (7 by default) |

The purge runs every 6 hours (see [Purge](memory.md#purge)).

## Opting out

`/oublie-moi` spells out what will be erased, with the member's own numbers. On confirmation it deletes:

- their messages, and their DM conversations entirely (ARCHIVE-9's answers included);
- their facts, and the facts they reported about others;
- their summary, relationship, corrections, feedback, preferences, voice welcomes and follow-ups;
- their decisions, and what the models read or wrote about them (the exchanges of their replies, and any exchange naming them); journal events lose their name and data, setting changes who made them;
- the notes ARCHIVE-1 to 8 wrote about them, the orders they gave or that were about them, and what meetings said of them; a method keeps its rule but loses a reason that names or quotes them, and a unit's bio or status line that names them goes at once;
- their skills, their name history, their place among those who may try the game being prepared, and their game: progress, character, pet, Options, what they own, their purchases and rewards, and what the model said of their profile picture. A picture about to be sent isn't. If they are playing at that moment, nothing more of them is written, and the game's server closes their game and lets go of it within 10 seconds or so.

They are then opted out: no more archiving, no more replies. Run again when opted out, `/oublie-moi` offers to come back, starting from zero. `/mondossier` also offers to opt back in.

A webhook that posted before it was ignored may have left a dossier. At each start the bot asks Discord about its unchecked bots: an ID that answers « Unknown User » (code 10013) is no account, and its dossier is marked `members.is_webhook` (any other failure marks nothing). The owner can delete a marked dossier from the site: the bot asks Discord again, then erases the same things as `/oublie-moi`, including what the webhook made others' dossiers say, and removes the member row.

Deleting a member row cascades to their messages, facts, summary and relationship.

## Private DMs

- `/mp-prives` keeps a member's DMs out of the archive (theirs and ARCHIVE-9's answers), and can erase the earlier ones with the facts learned only from them. Run again, it lets DMs be archived again.
- ARCHIVE-9 still answers, from the conversation read on Discord. What it decides about them shows in the journal to that member only, even when it couldn't answer: nobody else reads it, admins included. A message written while their DMs were private stays so if they open them later.
- The images and files of a private DM are looked at on the spot and never stored. In the journal, the calls that looked at them are part of the answer and follow its rule: what the model received and wrote shows to that member only.
- Once their DMs are private, what was read in them before is closed too: to everyone but that member, admins included, the journal says what happened without a word of it (« privé, dit en MP »). That covers their earlier DMs with ARCHIVE-9 and every line about a fragment read there, whoever it is about: added, rewritten, moved, merged, deleted, corrected or waiting for an admin, with its reason, and the card's values drawn from it. The same goes for the tidy's page, the older versions and past card values of a dossier, the reasons of relationship changes, and an admin's search in messages. Opening their DMs again shows it again, except what was erased.
- A fragment counts as read in a DM as soon as one of its messages, or of its earlier versions' or of those merged into it, was. A message that is gone is looked up in the decisions; with no trace of where it was said, it counts as a DM nobody may read.
- A fragment they chose to keep stays in the dossier, for everyone, as long as it is current.
- It only concerns DMs: the dossier still opens in voice welcomes, which never read DM fragments anyway.
- Everyone else gets a fixed line, added by the code to ARCHIVE-9's first reply in their DMs, saying DMs are archived and how to keep them out.

## Who sees what

- The site is for members only: someone the bot sees on the server, checked again on every API call.
- Messages show on the site when their channel is public. A member also finds their own DMs in search; admins find all DMs but those of members who made theirs private. The replies search finds are those the viewer may read in the journal.
- In the journal, a reply in a public channel shows to everyone, one in a private channel to its author and admins, a DM to its member and admins, a private DM to its member alone. Others see only that it happened. What a model received and gave back follows the same rule; for work without a conversation (analysis, reflection), admins only. An exchange that names a message or a fragment of [closed DMs](#private-dms), by its identifier, isn't shown to others at all. See [Journal](site.md#journal).
- « En attente » shows a DM to its member alone, and a private channel to admins: the others get its size and its times, with a code that changes when the site restarts instead of its IDs, and no name. A catch-up of a private channel, or the private voice channel ARCHIVE-9 sits in, isn't named to them either, nor who waits there for a welcome; whoever waits there sees it.
- In « Coûts et tokens », what each person cost counts only the replies the viewer may read in the journal: the others show there with their cost and no name, and the two figures compared would give it. The totals by day, task and model count everything, for everyone.
- When a dossier last changed is when a fragment was last written or removed. What went with a member's erased DMs doesn't move it.
- A follow-up noted from a DM is only brought up in DMs.
- Only the owner sees who may try the game being prepared; the journal, the setting changes and what ARCHIVE-9 reads of itself leave it out.
- Live updates carry only the kind of change, never content.
- `/mondossier` is ephemeral: only the member sees it.
- A member or an admin can hide a field of the member's card on the site: others see « masqué par » and no value, past ones included. The bot still knows it and still reads it before replying.
- `whyDidI` never explains someone else's DM; for a private channel, only the outcome, unless the requester wrote the message.

## On the web

Web searches go to a third party (Tavily or Exa): the code refuses a query that contains a member's name, and the bot is told never to put anything from a dossier or a DM in one. Only the query is checked: a page address is read as given, even when it holds a name (a GitHub link, say). Pages are fetched by the bot itself, never from the internal network. What it reads on the web never goes into its memory and never becomes a member's fragment. See [Web](bot.md#web).

## On le direct

The screen shows the kind of event, the member (with their Discord profile picture, drawn with hard pixels) and the drawer, never what was said; for messages, only who wrote and in which channel. Nothing comes from a DM or an opted-out member. With « Montrer les pseudos » off, names become initials and profile pictures are left out before anything leaves the site.

## In the game

Only the owner can open the game; the people they let into [a trial](site.md#a-trial-of-the-game) read the same world there, by the rules below. The snapshot its world is built from holds nothing a simple member couldn't see on the site, except whose private conversations are under way, told to who may read them (below):

- Counts, dates (when a dossier was opened and last changed among them) and names (members, public channels, drawers, skills), and the bot's own status and mood. No message, no fragment text, no channel topic.
- Of its mind, only figures: when each version was written, its face, how many things changed, how many resolutions and opinions it has, a colour per running joke, how much feedback waits and the verdict of the rest, how many wishes and gaps its notebook holds. Of its relations, the affinity, the trust and this week's changes. What it wrote (past moods, notes, opinions, jokes, feelings, reasons) and what members told it stay on the Caboche and Relations pages; the game reads them there, with the player's own session, when they look.
- What the Système page shows everyone: the model chains and their calls, the Token Pass, and the few people whose replies cost most.
- Private channels are a number. Their name and ID are never there, nor who writes in them: « who is there » and a member's last message only look at the public channels shown. A skill made for a private channel is counted, not listed, and a status, a mood or a skill's name that names one is left out.
- Of a fragment removed or merged: when, by which pass, its reference, whose dossier, which drawer and why. Never what it said. The reason only shows when every message the fragment was read from, and those of the fragments a merge took in, is still archived in a public channel. One from a DM, a private channel or a thread hides it, and so does a message that is gone (deleted, or erased by `/mp-prives`) or a fragment without a source. It is also left out when it holds the fragment's exact words, or names a private channel or someone who used `/oublie-moi`. A reason that says the same thing in other words isn't recognised: what it tells was said in public.
- The tools it used, its web searches and the files it made: those of public channels only.
- How many messages each person has in the public channels shown, in all and today. Their site page counts the private ones and the DMs too.
- Who is in a public voice channel, stages included. A private one is neither named nor counted.
- An opted-out member isn't in it, nor among those in voice.
- Whether each person has connected to the game at least once: only those walk in it as villagers. So a villager tells the other players that this member has played, and nothing about when or how much.

- The last five lands, places and secrets players found, on the square's guest book: the player's name and the name of what they found, newest first. A secret goes without its name or its ID. Neither the date, nor where it is, nor how it was found. A channel's house only shows while its channel is public, and someone who used `/oublie-moi` isn't there.

The rest of what a player found, their Options and their time played go to them alone (`GET /api/jeu/compte` answers with the asker's own, whoever they are). The others see their character, their pet and where they are while they play.

**The pictures of those you meet.** The player's browser reads them at Discord, as on the rest of the site: tiny for every member the kingdom shows, larger for a bot that comes near and for whoever's sheet they open. The game's server never sees one. None is read for someone who left the server, nor for someone who used `/oublie-moi`, who isn't in what the page receives; one already shown goes with the next snapshot.

**Their profile picture.** The page reads it at Discord, in the player's browser, and makes the character itself. A model only sees it if the member clicks « Envoyer à l'IA », for that picture: another one is asked for again. Refusing sends nothing.

- What leaves: the picture at 512 × 512 (a moving one, its first image), the character's pieces and colours, and the instructions the page shows behind « Voir la requête ». No name, no ID, no message.
- Who gets it: the DeepSeek models of the `vision` route, through the same providers and hosts as the pictures posted on the server (Vercel, or OpenRouter and whoever runs the model for it, told not to keep it). If the first one fails, the next one gets it too. A model from anyone else in that route is never sent one: that isn't what the member agreed to.
- What comes back only counts if it is made of the game's own free pieces and of colours. The model is told to describe the picture, not to guess who it is, nor an age, a gender or an origin.
- What it says goes to that member alone (`GET /api/jeu/portrait` answers with the asker's own). The journal, open to all members, counts the call like any other picture, without whose it is, what was sent or what came back; so do the costs.
- The account keeps their yes or no, and the name of the picture their character was settled on, to notice that it changed.

What happens while they play (`/api/jeu/direct`, `/api/jeu/attente`) follows the same rule, with the rights as they stand when it is told:

- In a public channel: who wrote, the bot's decision and its reason, and the text of the messages that wait for the analysis, as the site shows them.
- In a private channel: that a message came, was sorted, left in silence or answered, or waits, and what the answer cost. No author, no text, no reason, no model, no tool, no file, for admins too. The channel and the message go by a code made with the game's secret (the trial's, on a site without the game), which can't be turned back into an ID.
- In a thread: nothing. The bot stores what is said in the threads of its channels but doesn't publish them, so the site can't tell a private one from a public one. As on the Royaume page, a thread counts in the day's totals and in no channel.
- In a private conversation with the bot: what the site's Journal shows of it to this player, by the same rule (`canRead`). The member it is with sees it whole. The site's admins, owner included, do too, unless the member made their DMs private. Everyone else sees that a letter went out and what became of it (sorted, silent or answered), with no name, no text, no reason and no tool; in the snapshot, that a hut is taken. Only its decisions count, as in the Journal: a message shows once it is decided, and one set aside while the bot is paused never does. The conversation goes by a code, another one for each conversation, and not the same for who may read it and for the others: knowing whose one was says nothing of the next. Neither the model nor why another answered is said of an answer they can't read; every model call is told on its own, without what it was for.

  | Player | An open DM of someone else | A private DM of someone else | Their own, open or private |
  |---|---|---|---|
  | The owner, an admin | whose, reason, tools | a letter, no name | everything |
  | A member | a letter, no name | a letter, no name | everything |

  What waits for the analysis follows « En attente » instead: the text to its author alone, how many messages to the others. Its pile has a code of its own, tied to no hut. Decisions from before a member made their DMs private are closed to the others too. The people whose replies cost most are counted on their replies in public channels only, the same for every player, and a dossier's last change leaves out what its member erased with their DMs. The fragments that come from a DM aren't told as they are written.
- A reason, a file or a skill's name that names a private channel is left out.

The day's ledger isn't in either: the game reads the site's Journal with the player's own session, and shows what that page would show them.

**Royaume Games** receives, when the shop has its key, the Discord ID of whoever opens the game (to read their balance, which opens them an account there if they had none) and, for each purchase or reward, that ID, the amount and a reason. Anyone can read the reasons on its page of transactions, so they name the thing bought (`Familier « Bloop » acheté dans le jeu d'ARCHIVE-9`), and for a reward only say that it is a secret or the first letter, never which secret. What it keeps is not erased by `/oublie-moi`.

## Database users

| User | Used by | Rights |
|---|---|---|
| `POSTGRES_USER` | `bot`, `backup` | owns the schema; the bot runs the migrations and creates the users below |
| `archive9_web` | `web` | reads every table; writes its login tables (`web_user`, `web_session`, `web_account`, `web_verification`), `site_admins` and `screen_keys`; inserts and updates `profile_facts`, `fact_corrections`, `settings`, `self_state_versions`, `site_requests`, `skills`, `fact_operations`, `capability_gaps` and `game_portraits` (what a member asks for); updates only the decision of `unit_notes` (`status`, `decided_at`, `decided_by`, `ended_at`) |
| `archive9_introspect` | `bot` | reads only the views of the `introspect` schema, see [below](#introspection) |
| `archive9_screen` | `screen` | reads only the columns listed in [`packages/db/src/screen-role.ts`](../packages/db/src/screen-role.ts) (no message, fragment, skill or notebook text), plus the `screen_budgets` and `screen_tidy` views (the caps in force; the tidy's operations with each merge's count), writes nothing |
| `archive9_game` | `game` | reads and writes `game_players`, `game_discoveries` and `game_items`; reads, adds to and updates `game_moves`, without erasing; reads the `id` and `opted_out_at` of `members`, and the `game_channels` view (the ID and rank of the public text channels, nothing of the private ones). No message, no fragment, no name |

- `archive9_web` is created by the bot after its migrations from `WEB_DB_PASSWORD`, `archive9_screen` from `SCREEN_DB_PASSWORD` and `archive9_game` from `GAME_DB_PASSWORD`. These passwords need 16 or more letters and digits. Without one, that user is not created.
- The bot sets the rights again at every start, so a new table is readable by the site on its next start, and a column dropped from the screen's list is really taken back.
- The site never migrates.

## Introspection

ARCHIVE-9 can read its own database through views, for site admins who ask (`queryMyDatabase`) and before its evening reflection.

- The views are listed in [`packages/db/src/introspect.ts`](../packages/db/src/introspect.ts): AI calls, decisions, messages, members, fragments and their operations and corrections, drawers, summaries, relationships, self states, feedback, skills, actions, notebook, releases, images, its settings (value, who changed each last and when; an opted-out member's ID is blanked), le direct's screen keys (name, settings, dates, size; never the key or its hint), and per-table row counts, dead rows, size and last vacuum.
- Left out: message text, triage reasons for any message (only `ai_calls.detail` of other tasks), the reason and channel of a DM decision, the site's accounts and sessions, kiosk keys and their hints, and every row about an opted-out member.
- The bot rebuilds the views and the `archive9_introspect` user at every start, with a new random password, and queries through its own connection as that user. It belongs to no other role, so a query can't take the bot's rights back.
- One `select` (or `with … select`) per call, in a read-only transaction. In conversation: 100 rows and 10 s; before the reflection: 200 rows and 20 s, 4 queries. Values are cut at 300 characters.
- Site admins are `SITE_OWNER_ID` and those in `site_admins`; the request must address ARCHIVE-9 and not come from a bot.

## Tables

| Table | Content |
|---|---|
| `members` | members and bots seen on the server, nickname history, opt-out, private DMs, whether they are on the server, when they joined, last tidy; one row for the server's own profile |
| `messages` | raw messages from listened channels and DMs, with reactions and analysis status |
| `message_images` | images, GIFs and files seen in messages, with what ARCHIVE-9 understood of each, or why it couldn't read a file |
| `profile_facts` | one learned fact per row: identifier, arrival number, category, nature, confidence, sources, reporter, who removed it and, after a merge, the identifier it went into; a new version replaces a row through `superseded_by` and keeps its identifier and number |
| `fact_categories` | the drawers facts are filed in, with who opened them and why; a personal one belongs to one member |
| `fact_corrections` | facts a member took off their own profile, with their reason; shown to the analysis so they aren't learned again |
| `fact_operations` | what the tidy did or plans to do to facts: move, rewrite, merge, delete, personal drawer, with the reason and the text before |
| `fact_embeddings` | vectors of current facts for search by meaning (only with pgvector, created by the bot) |
| `profile_summaries` | short summary of each profile, used in replies, and a tagline |
| `relationships` | ARCHIVE-9's affinity (−50 to 50), trust (0 to 50) and feeling toward each member |
| `relationship_events` | history of relationship changes |
| `self_state_versions` | ARCHIVE-9's evolving state, one version per row, numbered in half steps |
| `feedback` | members' feedback on ARCHIVE-9's behaviour (and admins' comments from the site), with the evening reflection's verdict |
| `member_preferences` | how each member asked to be treated |
| `skills` | rules taught by members: name, kind (`permanent` or `triggered`), triggers, scope, author, use count |
| `skill_revisions` | earlier versions of edited skills |
| `voice_welcomes` | who it welcomed in voice, when, what it said, and the reference of the fragment it read (none for a plain hello), so its welcomes change and it doesn't read the same fragment again as new |
| `capability_gaps` | its notebook for the owner: what it lacks and would change in itself, with the owner's answer |
| `actions_log` | Discord actions: tool, tier, status (pending, done, refused, failed, cancelled, undone), refusal reason, value before the change, undo |
| `ai_usage` | AI calls: task, model (and the one a router really served), provider, tokens (cached input apart), cost and where it comes from, for a Token Pass call its value at the public price and what it took from the subscription, the generation ids (OpenRouter's or the gateway's), duration, error cause, triage reason or tools used, produced messages, version |
| `openrouter_snapshots` | every hour, what the OpenRouter key has spent since it was made, and the account's credits bought and spent |
| `token_pass_snapshots` | every 5 minutes, Vercel's count of the Token Pass: the month's allowance and what is left, the 5-hour window (cap, used, start, end) |
| `decisions` | what ARCHIVE-9 decided about each message it saw, or which of ARCHIVE-1 to 8 answered it, with the why of each reply and the run it belongs to |
| `ai_exchanges` | for each AI call, what the model received and what came back, step by step, or the provider's error |
| `bot_events` | the journal's events: restarts, status, budget reached, catch-ups, access, commands, problems; some for admins only, some private to one member |
| `setting_changes` | every change of a setting: before, after, who |
| `bot_state` | what the bot is doing, for « En attente »: its jobs and next passes, the pass running step by step and the last one, the next purge, the packet being analysed, why the analysis is paused, the voice queue, who is in each public voice channel now (overwritten at each move), a running catch-up and its progress; and for « L'équipe », who works on what (where, for whom, how much, never what was said) and which accounts are connected; who speaks next in a meeting; the version of each unit's Discord profile, and the bio and line it wrote |
| `unit_tasks` | orders given to ARCHIVE-1 to 8 and tasks their meeting planned: what, about whom or which channel, who asked, when, and the result; private when asked in a DM |
| `unit_notes` | what each of them keeps: memory, who it is becoming, method, with the reason, the member it is about, who decided and the version it replaces |
| `unit_meetings` | their meetings: each unit's day, every turn, the plan |
| `follow_ups` | dated things to ask someone about once the date has passed, noted by the analysis; private when noted from a DM |
| `site_requests` | what the site asked ARCHIVE-9, with each step it took |
| `releases` | versions of the core and the site, with their changelog and, for the core, three short lines for le direct |
| `deploy_steps` | the steps of each deployment, written by the host's deploy script for le direct; kept 30 days |
| `settings` | settings editable at runtime, plus the running version, the channel list and the status lines |
| `web_user`, `web_session`, `web_account`, `web_verification` | site logins (Better Auth), with a placeholder email and no OAuth tokens |
| `site_admins` | site admins named by the owner |
| `screen_keys` | kiosk keys for le direct: their member, name, the SHA-256 of the key, its first characters, last use, and the screen's own settings |

The schema is in [`packages/db/src/schema.ts`](../packages/db/src/schema.ts) and migrations in [`packages/db/migrations`](../packages/db/migrations).
