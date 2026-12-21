# Le direct

`apps/screen`: a page for a small 1024×600 screen next to the server, and the Hono server behind it. The site serves the same page at `/direct` (its own Vite entry, `direct.html`, without React) and borrows the drawing and sound code (`gfx.ts`, `archiveRoom.ts`, `sound.ts`) to show the archive room on the hub's door and play the click.

## On the site

The browser only talks to the site. After the usual session check (401 without one), the site relays `/api/screen/snapshot`, `/api/screen/machine` and the `/api/screen/events` stream from `SCREEN_URL` (`http://screen:8090` by default) over the internal `db` network. The stream's `ready` event carries the site's build, so an open page reloads after a new version of the site.

If the screen's server does not answer, the site says 502 and the page shows « je me reconnecte » and tries again every 3 s; without a session it goes to `/acces`.

## Kiosks

- An admin makes a key in Admin › « Le direct »; only its SHA-256 is kept (`screen_keys`), and the key is shown once.
- `/direct?cle=<key>` swaps it for an HttpOnly cookie (400 days) and redirects to the same address without it.
- The cookie opens `/api/screen/*` only, in the name of the key's member, who must still be on the server.
- Revoking a key cuts its kiosks within a minute (keys are cached 60 s).
- Each key has a name (« Bureau »), required and different from every other key's, and editable later.

Setting one up is in [A kiosk for le direct](self-hosting.md#a-kiosk-for-le-direct).

## Screens plugged in

The site keeps the open streams in memory. A kiosk takes its key's name. A browser is named after its member with the smallest number free among that member's browsers open at the same time (« Sam 1 », « Sam 2 »; a closed screen frees its number). Admin lists them, with whether they play sound and which part of the music, and sends `command` events (`reload`, `test`, `test:<animation>`) down the same stream. The stream gives the page its id in a `screen` event; the page posts what it plays to `/api/screen/now`, accepted only from that screen's own member.

## Settings, live

The stream starts with a `settings` event (the screens shown and their length, the reflection hours, the night hours, dimming and quiet, the music and its parts, volumes, each animation's image and sound), as that screen follows them, and sends it again whenever `live_screen` or a key's settings change.

A key can have its own settings, section by section: what passes on screen, the music, the night, what le direct shows and the animations. A section it doesn't set follows the general settings; the milestones and ages are the same everywhere. A browser always follows the general settings. In Admin, « Réglages de » picks « Tous les écrans » or one key, and each section has a « Propre à … » switch.

The machine and the names below follow each screen's settings. The machine stays off the rotation and `/api/screen/machine` answers 404 unless « Montrer la machine » is on. With « Montrer les pseudos » off, names in events and the snapshot become initials before they leave the site, and the profile pictures are left out.

## Drawing

One canvas of 256×150 pixels, shown four times bigger, with its own 3×5 font. The screens Admin turns on take turns, each for its own length. During the night hours (1 h to 8 h by default), only the sleeping head and the time stay.

## Screens

- The archive room (the clock on the wall, its mood, what it did last) and the weather of its mood share one turn: the room one time round and the weather the next. Rain when tired, an aurora when curious, sun and balloons when amused, a small storm over its head when annoyed, a calm sky otherwise.
- Its numbers, its server, and what it does.
- The map of its links: the 12 it answered last by name, the others as dots, closer when the affinity is higher, red when it is tense.
- Today's top: who wrote the most, the busiest channels and whom it answered the most since midnight.
- The countdown to its next reflection and its next monthly birthday, counted from its first self. At a reflection's hour the countdown comes on and says « je réfléchis… » until the reflection is written, five minutes at most.

## Events

The server keeps one `LISTEN archive9`. A notification only names a table, so it reads that table's new rows again and remembers their IDs to tell each one once. It folds a tidy's operations into one event, counted with `tallyTidy` like the journal (a merge of 3 takes 2 away; « 10 EN MOINS · 11 DÉPLACÉS · 4 RÉÉCRITS » on the card, the ticker and the scene alike; it reads the `screen_tidy` view, which gives each merge's count, never the text, and which members' dossiers it went through: the scene lists their names under the totals, as many as fit and « +N » for the rest, skipping anyone who opted out) and an analysis's fragments into one (with how many, a few of them, and who got their first fragment ever), and pushes events to the page over Server-Sent Events (`/api/events`). A pass every 60 s catches a missed notification.

## Animations

- Each event has its scene. An analysis with 1 to 4 fragments rolls a giant counter, 5 or more play the burst that ends in the « Mémoire » cabinet, and someone's first fragment opens their dossier right after.
- A relationship that moves slides the affinity gauge (-50 to +50).
- A new skill and the midday reflection fill the screen with their colour; the evening reflection plays as a film with its new mood.
- Someone who joins the server gets a welcome on a red carpet.
- The replies' spending over 24 h warns at 80 % and when it is spent (then no fallback glitch for it).
- The night starts with a sunset and ends with a sunrise, only when the clock crosses the hour. A page that opens, or hours changed in Admin, switch quietly: the page waits for the site's hours before telling night from day.
- The tidy and a real fallback keep their scenes; a new core version is [the update](#the-update), a new site version a strip. Replies, confirmed actions and notebook entries slide in as a strip. A welcome in voice counts as a reply but reads « J'ACCUEILLE · name EN VOCAL » (« ACCUEIL » in the journal and ticker); the screen spots it by the « 🔊 » the bot puts before voice channel names, since it can't read message ids.

Two events at once: the rarest plays and the other becomes a strip; otherwise they wait in turn, the rarest first, three at most. Everything at night becomes a strip. Admin can turn off the image (a strip instead) or the sound of each one, and test each one on the screens.

## Milestones

The server puts the count right after on the newest event of each counted kind (fragments, relations, skills, replies today, core versions), and the page compares it with the thresholds set in Admin. Passing one plays its milestone instead of the usual scene: the puzzle for fragments, the tower of drawers for the bigger fragment threshold, the constellation for relations, the tool wall for skills, the bubbles the first time the day's replies pass theirs, the medal after the update.

Its birthday (each month, every 100 days, each year, as Admin keeps them, counted from its first self) turns the birthday screen of the rotation into the cake all that day, instead of the count.

## The update

A deployment plays in three acts, yellow and black, as it really happens:

1. **The delivery**, when the host has downloaded the new images: a crate with the new version's name and commit comes down a beam, and the download fills up.
2. **The workshop**, while the containers restart: the old name breaks off syllable by syllable, two arms weld, and each step gets its line and its OK as it comes. It also stands in for the offline notice while the site restarts.
3. **The wake-up**, once the bot is back and has written its new version: its syllables slam in, the old name is crossed out, and « Ce qui change » types its three lines.

The steps come from `deploy_steps`, which the host's deploy script writes (`pulled`, `restarting`, `up` or `failed`, see [Updates](self-hosting.md#updates)); the new version from `releases`. A failed deployment ends the workshop with « Échec, je reste comme avant ». Without any step, only the wake-up plays, when the version arrives. Steps for the version already running (its containers swapped again) are left out, and a workshop with no new version 3 minutes after `up` closes quietly. While it waits for the version, « Il se réveille » has no OK yet and the bar keeps creeping from 80 % to 95 %.

The new version reloads the page in the middle of it. The page keeps in `sessionStorage` that it was in an update and how far the workshop was, skips the intro and carries on where it was: the lines already written stay and the bar keeps its place. The snapshot, which holds the last 15 minutes' steps and version, brings what it missed. A reload for a new version never plays the intro. A page that opens with nothing kept (reloaded some other way, or its storage lost) still joins a deployment the snapshot shows going on: the intro stops and the workshop takes over, as long as no step failed and the containers came back less than 3 minutes ago. At night, or with its image off in Admin, the version is a strip.

## Arrivals and budget

The bot stamps `members.joined_at` when someone joins while it runs (not when it syncs the list at start-up), which notifies the screen. The budget is the replies' cap the bot applies, read from the `screen_budgets` view (the only setting the screen can read); it checks the replies' cost over 24 h after each reply, at most one alert per level and per day.

## Intro

The page opens on a power-on, a boot listing the real numbers, the head gathered pixel by pixel, the logo, then the live screen (about 12 s); the hub plays the click before it. From the hub, le direct takes over the same page instead of loading a new one, so the click on the door also lets the sound in and turns it on. `?intro=0` skips it; events wait for it to end.

## Sound

- Synthesised with Web Audio, no audio file. Three buses (intro, effects, music), each with dry, echo and hall sends, into a compressor.
- The music is a 15 min loop in five parts of 3 min (Veille, Circuits, Orbite, Nuage, Retour), the same notes every time, and steps back while an effect plays. Each event, screen change, sunset and sunrise has its own sound, in D major.
- Admin sets the volumes, the parts and whether the night is quiet; `?son=0` and `?musique=0` turn them off for one screen.
- Browsers hold sound back until a click, so the page shows a sound button then, or when the mouse moves. A kiosk runs Chromium with `--autoplay-policy=no-user-gesture-required`.

## Machine stats

CPU, memory, disk, temperature and uptime of the host, read from `/proc`, `/sys/class/thermal` and the container's root disk every 2 s, with no extra mount or right. `postgres` is checked through the screen's own connection, and the services in `SCREEN_SERVICES` (`bot` and `web` by default) through their `/health`, every 10 s (`/api/machine`).

## Privacy and access

- The screen shows the kind of event, the member (with their Discord profile picture, drawn with hard pixels) and the drawer, never what was said; for messages, only who wrote and in which channel. Nothing comes from a DM or an opted-out member.
- The server connects as `archive9_screen`, which reads only a few columns and writes nothing (see [Database users](data-and-privacy.md#database-users)).
- No published port. Only the site reaches it, on the internal `db` network; a desk screen opens `/direct?cle=<key>` on the site like any kiosk.

Running it locally is in [Le direct in development](development.md#le-direct-in-development).
