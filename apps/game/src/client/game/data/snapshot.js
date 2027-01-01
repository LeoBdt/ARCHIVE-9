import { placesOf as placeOfRank } from "@archive-9/game-protocol/places";
import { hash, short } from "../engine/boot.js";

/* ---------- the site's snapshot (packages/game-protocol/src/snapshot.ts), in the shapes the game reads: server-data.js ---------- */
// The game still looks people and channels up by name, so two that share one must differ: the oldest account or channel (the smallest id) keeps
// it, the next ones are « Nico (2) », « Nico (3) ». The real ids go along: CH[].id, CH[].hereId, DOSSIERS[].id, PEOPLE[].id.
export const KINGDOM = "Le Royaume"; // the server's own dossier goes by this name everywhere
// names the game keeps for itself, and those an empty object already answers to (CH[].at and CH[].ago are looked up by name)
const RESERVED = [KINGDOM, "Toi", "toi", ...Object.getOwnPropertyNames(Object.prototype)];
const older = (a, b) => a.id.length - b.id.length || (a.id < b.id ? -1 : 1);
// `kept`: names already given in this visit, by id. They don't change under the game's feet.
export function uniqueNames(list, same = (name) => name, kept = new Map()) {
  const used = new Set([...RESERVED, ...[...kept.values()].map(same)]), all = new Set(list.map((x) => same(x.name))), out = new Map(kept);
  for (const { id, name } of [...list].sort(older)) {
    if (kept.has(id)) continue;
    let shown = name; for (let k = 2; used.has(same(shown)) || (shown !== name && all.has(same(shown))); k++) shown = `${name} (${k})`;
    used.add(same(shown)); out.set(id, shown);
  }
  return out;
}

const day = (d, more = {}) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris", ...more }), NONE = "—";
// the site's own rule for a channel livelier than usual (Royaume.tsx's Scene, busy): people and bots of the last hour, against the 90-day mean of this hour
const lively = (n, usual) => (n > 0 && n > usual ? 1 : 0);
// The snapshot counts the fragments of each drawer, not their order. They are dealt as the design's were, from the dossier's name: each one goes in
// the drawer its draw says, or in the next one that still has room.
export function dealItems(name, counts) {
  const left = [...counts], total = left.reduce((s, n) => s + n, 0);
  return Array.from({ length: total }, (_, i) => { let d = hash(name + i) % left.length; while (!left[d]) d = (d + 1) % left.length; left[d]--; return d; });
}
// tasks with a column in the machine room, in its order. at: where their coin comes from
const COLUMNS = [["triage", "tri", "tri"], ["reply", "réponses", "keep"], ["analysis", "analyse", "atelier"], ["vision", "images", "keep"], ["reflection", "réflexion", "keep"], ["embedding", "vecteurs", "atelier"]];
const MOOD_COLORS = { curious: "#1d4f7a", neutral: "#1f6a45", tired: "#6b6b75", amused: "#7a5400", annoyed: "#8a2a33", glitch: "#3d2a4f" };
const HIDDEN_SKILL = "skill d'un salon privé"; // counted by the site, never named

/** The day `at` falls on for the site, « 2026-12-20 ». */
export const parisDay = (at) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(at);
// a row of the graveyard (packages/game-protocol/src/grave.ts), with the names the game shows
export const graveRow = (g, name, drawer) => ({ id: g.id, op: g.op, ref: g.ref, who: name ?? "quelqu'un", drawer, run: g.run, status: g.status, why: g.reason, at: Date.parse(g.at), merged: g.merged });

// The last 24 h of a channel, laid on the hours of the day the snapshot was taken: hours[23] is the last 60 minutes, so what stands at « 14 h » is up
// to an hour older than the clock says. What is left of yesterday isn't kept. Bots are counted with people: the site doesn't tell them apart here.
// `usual` is only known for the hour of the snapshot, the chart's current hour for the whole visit.
export const parisHour = (at = Date.now()) => +new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(at);
export function dayHours(hours, usual, at) {
  const h = parisHour(at);
  return { h, usual, today: Array.from({ length: 24 }, (_, i) => (i <= h ? hours[23 - h + i] ?? 0 : 0)) };
}

// Which place each rank gets, in the ranks' order; the last ones have none when the land is full.
export const placesOf = (ranks, count) => placeOfRank(ranks, count).filter((k) => k !== undefined);

// `kept`: { names, rooms } of an earlier reading in the same visit
export function fromSnapshot(w, kept = {}) {
  const now = Date.parse(w.at), ago = (at) => Math.max(0, (now - Date.parse(at)) / 60000);
  const names = uniqueNames(w.people, undefined, kept.names), rooms = uniqueNames(w.channels, short, kept.rooms), tents = uniqueNames(w.voice.channels);
  const CH = w.channels.map((c) => {
    const here = c.here.filter((h) => names.has(h.memberId)).map((h) => [names.get(h.memberId), h]);
    return {
      id: c.id, place: c.place, name: rooms.get(c.id), discordName: c.name, unheard: !c.listened, cat: c.category, n: c.messages.people + c.messages.bots, hours: dayHours(c.hours, c.usual, now), hp: c.lastHour.people, hb: c.lastHour.bots, lively: lively(c.lastHour.people + c.lastHour.bots, c.usual),
      here: here.map(([n]) => n), ago: Object.fromEntries(here.map(([n, h]) => [n, ago(h.at)])), hereId: Object.fromEntries(here.map(([n, h]) => [n, h.memberId])),
    };
  });
  const byId = new Map(CH.map((c) => [c.id, c]));
  // last: their last message of the last 24 h, { c: the channel, ago: minutes }; null: longer ago, or never
  const PEOPLE = w.people.map((p) => ({ id: p.id, name: names.get(p.id), bot: p.isBot, inGuild: p.inGuild, avatar: p.avatar, messages: p.messages, today: p.today, played: p.played, last: p.last && byId.has(p.last.channelId) ? { c: byId.get(p.last.channelId), ago: ago(p.last.at) } : null }));

  const DRAWERS = w.drawers.map((d) => [d.label, d.color]);
  const dossier = (id, name, d) => ({ id, name, changedAt: d ? Date.parse(d.changedAt) : 0, summaryAt: d?.summaryAt ? Date.parse(d.summaryAt) : null, items: dealItems(name, w.drawers.map((x) => d?.drawers[x.key] ?? 0)) });
  const own = w.dossiers.find((d) => d.memberId === w.server.id);
  // the server's first (its place in the gallery and on the shelves), then the order they were opened in
  const DOSSIERS = [dossier(w.server.id, KINGDOM, own), ...w.dossiers.filter((d) => d !== own && names.has(d.memberId)).map((d) => dossier(d.memberId, names.get(d.memberId), d))];

  const spent = (task) => { const t = w.spending.tasks.find((x) => x.task === task); return { spent: t?.spentUsd ?? 0, cap: t?.capUsd ?? null }; };
  const RELEASES = w.releases.map((r) => ({ kind: r.kind, label: r.label, createdAt: r.at, changes: r.changes })).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)); // newest first
  const release = (kind) => RELEASES.find((r) => r.kind === kind)?.label ?? NONE;
  const { firstMessageAt: first, record, lastArrival: last } = w.server, oldest = w.fragments.oldest;
  const skills = w.skills.list.map((s) => s.name);
  const known = new Map(PEOPLE.map((p) => [p.id, p]));
  // its mind, without its words: { version, label, source, createdAt, icon, page: new notes, changes: { resolutions, added, removed } or null }, newest first
  const MIND = { hours: w.mind.hours, history: w.mind.versions.map(({ at, ...v }) => ({ ...v, createdAt: at })), lists: w.mind.lists, pending: w.mind.feedback.pending, reviewed: w.mind.feedback.reviewed };
  const BONDS = {
    people: w.relations.people.filter((p) => known.has(p.memberId)).map(({ memberId, ...p }) => ({ id: memberId, name: names.get(memberId), isBot: known.get(memberId).bot, ...p })),
    moves: w.relations.moves.filter((m) => known.has(m.memberId)).map((m) => ({ memberId: m.memberId, name: names.get(m.memberId), affinityDelta: m.affinity, trustDelta: m.trust, createdAt: m.at })),
  };
  const drawerOf = new Map(w.drawers.map((d) => [d.key, d.label]));
  const models = new Set(w.models.chains.flatMap((c) => c.links.map((l) => l.id))), resting = new Set(w.models.pauses.map((p) => p.id)), up = [...models].filter((m) => !resting.has(m)).length;
  const links = (task) => w.models.chains.find((c) => c.task === task)?.links ?? [];
  return {
    at: now, NAMES: names, SERVER_ID: w.server.id,
    MIND, BONDS,
    CHAINS: Object.fromEntries(COLUMNS.map(([task]) => [task, links(task)])), // { id, calls, fallbacks } in the order they are tried; none: the bot says nothing of that task
    PAUSES: w.models.pauses,
    TOKEN_PASS: w.tokenPass, // null before Vercel's first reading
    COSTS: w.costs.filter((p) => known.has(p.memberId)).map((p) => ({ name: names.get(p.memberId), costUsd: p.costUsd, replies: p.replies })),
    CH, PEOPLE, DRAWERS, DOSSIERS, RELEASES,
    DRAWER_KEYS: w.drawers.map((d) => d.key),
    DRAWER_OWNERS: w.drawers.map((d) => d.memberId),
    BOTS: new Set(PEOPLE.filter((p) => p.bot).map((p) => p.name)),
    PRIVATE: w.privateChannels,
    TALKING: w.huts, // the DMs under way: { room, memberId, name, lastAt }
    // [name, who is there, how many when nobody says who (ARCHIVE-9's own count of the channel it sits in), id]
    VOICE: w.voice.channels.map((c) => [tents.get(c.id), c.members.filter((m) => names.has(m)).map((m) => names.get(m)), w.voice.bot?.channelId === c.id ? w.voice.bot.people : 0, c.id]),
    DEC: { ...w.today.decisions },
    TASKS: COLUMNS.map(([id, label, at]) => ({ id, label, ...spent(id), at })),
    OTHER_TASKS: { voice: spent("voice"), web: spent("web") }, // no column of their own
    PASS_CALLS: { n: w.spending.tasks.reduce((s, t) => s + t.passCalls, 0) },
    SKILLS: { n: w.skills.count, permanent: w.skills.permanent },
    SKILL_IDS: w.skills.list.map((s) => s.id), // of the first SKILL_NAMES: the others are private channels'
    SKILL_NAMES: [...skills, ...Array.from({ length: Math.max(skills.length ? 0 : 1, w.skills.count - skills.length) }, () => HIDDEN_SKILL)],
    VERSIONS: [["cœur", release("core")], ["site", release("site")], ["écran", release("screen")]],
    SERVER: {
      members: w.server.members.people, spentAll: w.spending.totalUsd, firstAt: first && Date.parse(first), first: first ? day(first, { year: "numeric" }) : NONE,
      busiest: record ? [day(record.day + "T12:00:00Z"), record.messages, record.people] : [NONE, 0, 0],
      last: last && names.has(last.memberId) ? [names.get(last.memberId), day(last.at)] : [NONE, NONE], oldest: oldest ? [oldest.ref, day(oldest.at)] : [NONE, NONE],
    },
    TOOLS: w.today.tools.map((t) => [t.tool, t.count]), FILES: w.today.files.names, printed: w.today.files.count,
    // what the engine room's three lamps say: is the bot there, how fast the database answers, how many models aren't in pause
    HEALTH: [["Discord", w.bot.alive ? "connecté" : "déconnecté, le bot ne répond pas"], ["Base", `${Math.round(w.databaseMs)} ms`], ["Modèles", models.size ? `${up} sur ${models.size} répond${up > 1 ? "ent" : ""}` : "pas de nouvelles"]],
    // newest: the rows the graveyard has places for; days: how many fragments were removed, by day, oldest first
    BURIED: { dryRun: w.graves.dryRun, newest: w.graves.newest.map((g) => graveRow(g, g.memberId === w.server.id ? KINGDOM : names.get(g.memberId), drawerOf.get(g.drawer) ?? null)), days: w.graves.days.map((d) => ({ ...d })), merges: { ...w.graves.merges }, waiting: w.graves.waiting },
    MILES: w.milestones.map((m) => ({ ...m, at: new Date(m.at) })), REPLIES_STEP: w.repliesMilestone, BORN_AT: w.bot.bornAt && Date.parse(w.bot.bornAt),
    GUESTS: w.guestBook.filter((g) => names.has(g.memberId)).map((g) => ({ ...g, who: names.get(g.memberId) })), // { memberId, who, kind, id }, newest first; a secret has no id
    images: w.today.images, welcomes: w.today.voiceWelcomes,
    webSearches: w.today.webSearches, tidy: w.today.tidy, notebook: w.notebook, fallbacks: w.today.fallbacks,
    status: w.bot.status ?? "",
    mood: w.bot.mood ? [w.bot.mood, MOOD_COLORS[w.bot.moodIcon] ?? MOOD_COLORS.neutral, w.bot.moodIcon ?? "neutral"] : ["inconnue", MOOD_COLORS.tired, "neutral"],
  };
}
