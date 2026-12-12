# The site

`apps/web`: a Hono server (API, Better Auth, the built client) and a React client built by Vite. Pixel art look: Silkscreen and JetBrains Mono, served by the site itself.

The site reads the database. It never calls Discord except to log people in: channel names come from the list the bot publishes in `settings`.

## Access

- **Login**: Discord login with the `identify` scope only. Better Auth needs an email, so the user row gets `<discord id>@discord.invalid`, and the Discord ID is read back from it (an `input: false` field can't come from the profile). OAuth tokens are dropped before they are stored. The whole login is tested end to end against a fake Discord.
- **Members only**: a session is only created for someone the bot sees on the server, and every API call checks it again, so leaving the server closes the site at once. The bot syncs `members.in_guild` from the guild member list at start-up, then on every join and leave. Sessions last 7 days.
- **Admins**: `SITE_OWNER_ID` is always admin; the other admins are in `site_admins`, named by the owner in « Accès ».
- **Kiosks**: a kiosk key only opens le direct, in the name of the member it belongs to (see [Kiosks](direct.md#kiosks)).

## Pages

The login page is `/acces`. The hub at `/` has two doors: « Le direct » (`/direct`, see [Le direct](direct.md)) and « Le bureau ».

Le bureau has two bars that stay on screen: the pages, grouped (Accueil; « Vous »: Dossiers, Relations; « Moi »: Esprit, Skills, Journal; « Sous le capot »: Système; Admin for admins), and under them the sub-pages of the open page, or the sections of a long one. Admin's sub-pages have small pixel icons, with « Mon carnet » and « Le direct » each starting a group of their own. Every sub-page has its own address. Pop-up windows are drawn over the whole page.

| Page | Address | What it shows |
|---|---|---|
| Accueil | `/accueil` | the home page of le bureau |
| Dossiers | `/dossiers` | every dossier, with instant search on current and former names and 7 sorts |
| A dossier | `/dossiers/<id>` | ID card, summary, relationship with 30 days of curves and the events that moved it, facts in drawers, dated, with their source shown from the archived message when its channel is public; the member, or an admin, can correct or remove a fact and follow ARCHIVE-9's follow-up live; `?fragment=` opens a fact in its drawer |
| Relations | `/relations` | podium, this week's changes with their source, a map of affinity against trust, everyone |
| Archives | `/archives` | the [search engine](#search), reached from the field in the top bar, which also suggests pages and dossiers as you type |
| Esprit | `/esprit` | mood and recent moods, resolutions, opinions, running jokes, its journal page by page, feedback pending and decided, history; admins comment and roll back |
| Skills | `/skills` | search, 5 sorts, teach, edit, history |
| Journal | `/journal`, `/journal/appris`, `/journal/actions` | replies shown as the exchange, with trigger, people, skills, reasoning, steps and cost (a welcome in voice shows as « ACCUEILLI »: who arrived in which voice channel, and what it said out loud); what it learned as cards by day, each opening its fact in the dossier; actions |
| Système | `/systeme`, `/systeme/tri`, `/systeme/erreurs`, `/systeme/versions` | costs and tokens by day, task, model and person, the daily caps with what was spent over 24 h, and every limit of the code (its value, what it guards, where the number comes from, what happens when it's reached; filters by area and guard, and the ones picked by eye); triage with its reasoning; errors grouped with their attempts; versions of the core and the site |

### Admin

Admin pages sit side by side. « Erreurs », « Mon carnet » and « Rangement » show a number in the menu when something waits.

| Page | Address | What it holds |
|---|---|---|
| Réglages | `/admin` | pause, spontaneity, reflection hours, model tag, web sources under replies, replies in a row to bots, tidy dry run, presence in voice, daily caps, one row each (spent over 24 h, cap in force, and the `.env`'s value or the site's: the owner alone chooses), listened channels |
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
- `"phrase"`, `@name` (current or former name, username), `#K7QX3M`, `F012` with a person, `tiroir:`, `nature:`, `type:`, `après:` and `avant:` filter.
- Matches are highlighted and grouped by kind.

Profile pictures are the Discord avatars, fetched at 16 px and drawn with hard pixels.

## Live updates

Postgres triggers on the tables the site shows send `pg_notify('archive9', {type})`. The site keeps one `LISTEN` connection and pushes the change type to open pages over Server-Sent Events (`/api/live`, members only, a ping every 25 s for the tunnel); pages refetch what changed. Only the kind of change travels, never content. Polling stays as a fallback.

## Journal and decisions

The bot stores what it decided about every message it sees (`decisions`, 14 days): ignored with the reason, silent with the triage interest, or answered with its context, reasoning, tool steps and what it sent. Triage decisions keep what the model read and its reasoning, so the journal can show them. A DM reply shows only to its member and admins; a reply in a private DM shows only to its member (see [Private DMs](data-and-privacy.md#private-dms)).

## Writes from the site

- Same-origin only: any request other than `GET` must come from the site's own origin.
- Settings saved there reach the bot within 30 s.
- What needs ARCHIVE-9's work (corrections, comments on its mind, skills, the big tidy) goes through [site requests](memory.md#site-requests).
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

No published port. The `tunnel` service (`cloudflared`) reaches `web:3000`; the Cloudflare public hostname points there. See [Cloudflare tunnel](self-hosting.md#cloudflare-tunnel).

To look at the pages without a database, see [The site on made-up data](development.md#the-site-on-made-up-data).
