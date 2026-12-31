import { AI_TASKS, BUDGET_KEYS, BUDGET_TASKS, type Budgets } from "@archive-9/core";
import {
  bornAt,
  channelPlaces,
  costByPerson,
  databaseMs,
  decisionsToday,
  FILES_SHOWN,
  fallbacksToday,
  gamePlayerIds,
  lastDiscoveries,
  graveCounts,
  gravesOfDay,
  listCategories,
  memoryOverview,
  milestones,
  modelUsage,
  namesForgotten,
  newestGraves,
  oldestFragment,
  readBotStateKey,
  readSettings,
  relationsOverview,
  releaseSizes,
  skillsOverview,
  spendingByTask,
  tokenPassNow,
  toolsToday,
  worldFigures,
  worldMessages,
  worldPeople,
  type BotSettings,
  type Database,
  type Grave as GraveRow,
} from "@archive-9/db";
import { grave as graveShape, type Grave, type GravesOfDay } from "@archive-9/game-protocol/grave";
import { fallbackWhy } from "@archive-9/game-protocol/live";
import { mindOf } from "@archive-9/game-protocol/mind";
import { GRAVE_PLACES, GUEST_LINES, SNAPSHOT_VERSION, worldSnapshot as schema, type WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import type { JournalViewer } from "./journal.ts";
import type { Live } from "./live.ts";
import { chainsState } from "./pass.ts";
import { hutsNow } from "./world-dms.ts";

const DAY_MS = 24 * 60 * 60_000;
/** What the snapshot shows reads in minutes and hours: fresher wouldn't show. */
const WORLD_KEPT_MS = 60_000;

/** The tables the snapshot can't be a minute late on: the game asks for it again when one changes. */
export const WORLD_CHANGES: ReadonlySet<string> = new Set(["settings", "setting_changes", "skills", "self_state_versions", "releases"]);

interface WorldDeps {
  timezone: string;
  /** The daily caps in force. */
  caps: (settings: BotSettings) => Budgets;
  live?: Live | undefined;
  secret: string;
  /** The game keeps accounts: it knows who came once. */
  accounts?: boolean;
}

const iso = (date: Date | string | null | undefined) => (date ? new Date(date).toISOString() : null);

/** Says whether a text names one of these channels, as a whole word, or holds its ID. The emoji before a name doesn't count, and its dashes may be spaces. */
export function naming(channels: readonly { id: string; name: string }[]): (text: string) => boolean {
  const words = channels
    .flatMap((c) => [c.id, c.name.replace(/^[^\p{L}\p{N}]+(?=[\p{L}\p{N}])/u, "")])
    .filter(Boolean)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[-_\s]+/g, "[-_\\s]+"));
  if (words.length === 0) return () => false;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join("|")})(?![\\p{L}\\p{N}])`, "iu");
  return (text) => pattern.test(text);
}

/** What the site may tell of a fragment removed or merged. A pass the game has no stone for is the evening's. */
export function graveOf({ at, run, reason, ...row }: GraveRow, told: (text: string | null) => string | null): Grave {
  const known = graveShape.shape.run.safeParse(run);
  return { ...row, at: at.toISOString(), run: known.success ? known.data : "nightly", reason: told(reason) };
}

/** Who the bot saw in each voice channel (its bot_state.voice_rooms). */
export interface VoiceRooms {
  at: string;
  rooms: { channelId: string; members: string[] }[];
}
/** The bot says it again every minute while someone is there (BEAT_MS): past three, it stopped. */
const VOICE_FRESH_MS = 3 * 60_000;

/** The public voice channels with who is in them, those the site lists only. Nobody once the bot no longer says it. */
export function voiceMembers(seen: VoiceRooms | null, directory: BotSettings["channelDirectory"], lists: (id: string) => boolean): { channelId: string; members: string[] }[] {
  const rooms = seen && Date.now() - Date.parse(seen.at) < VOICE_FRESH_MS ? seen.rooms : [];
  return directory.filter((c) => c.voice === true && c.isPublic === true).map(({ id }) => ({ channelId: id, members: (rooms.find((r) => r.channelId === id)?.members ?? []).filter(lists) }));
}

/** Rounds missed before the bot is held for gone; one under way can last. */
const MISSED_TICKS = 3;
const LONG_ROUND_TICKS = 12;
/** Whether the bot still says what it does: its next round isn't long overdue. */
export function botAlive(jobs: { nextTickAt: string; tickMs: number; step: string | null } | null, now = Date.now()): boolean {
  return jobs !== null && now < Date.parse(jobs.nextTickAt) + (jobs.step === null ? MISSED_TICKS : LONG_ROUND_TICKS) * jobs.tickMs;
}

/** The chains the bot publishes, each link with its calls. It keeps the search index's model out of them: that one is known by its calls. */
function chainsOf(chains: readonly { task: string; models: string[] }[], usage: Awaited<ReturnType<typeof modelUsage>>): WorldSnapshot["models"]["chains"] {
  const index = usage.find((u) => u.task === "embedding");
  const all = index && !chains.some((c) => c.task === "embedding") ? [...chains, { task: "embedding", models: [`${index.provider}:${index.model}`] }] : chains;
  return all.map(({ task, models }) => ({
    task,
    links: models.map((id) => {
      // A call is kept without the hosts its link asks for.
      const used = usage.find((u) => u.task === task && `${u.provider}:${u.model}` === id.split("@")[0]);
      return { id, calls: used?.calls ?? 0, fallbacks: used?.fallbacks ?? 0 };
    }),
  }));
}

/** The game's world as any member may see it: a private channel is counted, never named. The huts are each player's own. */
async function buildWorld(db: Database, { timezone, caps, accounts }: WorldDeps): Promise<WorldSnapshot> {
  const settings = await readSettings(db);
  const directory = settings.channelDirectory;
  const open = new Set(directory.filter((c) => c.isPublic === true).map((c) => c.id));
  const places = await channelPlaces(db, settings.listenedChannelIds);
  const steps = settings.liveScreen.milestones;
  const [messages, people, drawers, skills, memory, decisions, figures, oldest, spending, voice, releases, relations, usage, chains, pass, costs, fallbacks, tools, buriedLast, buried, reached, born, answerMs, rooms, jobs, forgotten, players] = await Promise.all([
    worldMessages(db, { timezone, directory, listened: settings.listenedChannelIds, places }),
    worldPeople(db),
    listCategories(db, "all"),
    skillsOverview(db),
    memoryOverview(db),
    decisionsToday(db, timezone),
    worldFigures(db, timezone),
    oldestFragment(db),
    spendingByTask(db, new Date(Date.now() - DAY_MS)),
    readBotStateKey<{ channelId: string | null }>(db, "voice"),
    releaseSizes(db),
    relationsOverview(db),
    modelUsage(db),
    chainsState(db),
    tokenPassNow(db),
    // Public channels only: the game shows what the other answers cost without a name, and this would give it.
    costByPerson(db, { id: "", isAdmin: false, open }),
    fallbacksToday(db, timezone),
    toolsToday(db, timezone, [...open]),
    newestGraves(db, [...open], GRAVE_PLACES),
    graveCounts(db, timezone),
    milestones(db, { facts: steps.facts ?? 50, relations: steps.relations ?? 10, skills: steps.skills ?? 5, versions: steps.versions ?? 10 }),
    bornAt(db),
    databaseMs(db),
    readBotStateKey<VoiceRooms>(db, "voice_rooms"),
    readBotStateKey<Parameters<typeof botAlive>[0]>(db, "jobs"),
    namesForgotten(db),
    accounts ? gamePlayerIds(db) : null,
  ]);

  const namesPrivate = naming(directory.filter((c) => !open.has(c.id)));
  /** The bot writes these itself: one that names a private channel is left out. */
  const told = (text: string | null | undefined) => (text && !namesPrivate(text) ? text : null);

  const why = (text: string | null) => (text && !forgotten(text) ? told(text) : null);

  const server = people.find((p) => p.isServer);
  const listed = people.filter((p) => !p.isServer);
  const known = new Set(listed.map((p) => p.id));
  const newest = listed.filter((p) => p.inGuild && p.joinedAt).sort((a, b) => Number(b.joinedAt) - Number(a.joinedAt))[0];
  const voiceRooms = directory.filter((c) => c.voice === true && open.has(c.id));
  const alive = botAlive(jobs);
  const seated = new Map(voiceMembers(rooms, directory, (id) => known.has(id)).map((r) => [r.channelId, r.members]));
  const inForce = caps(settings);
  const mind = memory.history[0];
  const window = pass?.window;
  const guestBook = accounts ? await lastDiscoveries(db, [...known], messages.channels.map((c) => c.id), GUEST_LINES) : [];

  return schema.parse({
    version: SNAPSHOT_VERSION,
    at: messages.now.toISOString(),
    server: {
      id: server?.id ?? null,
      name: server?.name ?? null,
      firstMessageAt: iso(messages.firstAt),
      today: { messages: messages.today.n, people: messages.today.people },
      record: messages.record && { day: messages.record.day, messages: messages.record.n, people: messages.record.people },
      members: messages.members,
      lastArrival: newest?.joinedAt ? { memberId: newest.id, at: newest.joinedAt.toISOString() } : null,
    },
    people: listed.map(({ id, name, avatar, isBot, inGuild }) => {
      const last = messages.lastOf.get(id);
      return { id, name, avatar, isBot, inGuild, last: last ? { channelId: last.channelId, at: last.at.toISOString() } : null, messages: messages.wroteOf.get(id)?.messages ?? 0, today: messages.wroteOf.get(id)?.today ?? 0, played: players?.has(id) ?? true };
    }),
    channels: messages.channels.map((c) => ({
      ...c,
      lastAt: iso(c.lastAt),
      here: c.here.filter((h) => known.has(h.memberId)).map((h) => ({ memberId: h.memberId, at: h.at.toISOString() })),
    })),
    privateChannels: messages.privateChannels,
    huts: [],
    voice: {
      channels: voiceRooms.map(({ id, name, category }) => ({ id, name, category, members: seated.get(id) ?? [] })),
      bot: alive && voice?.channelId && voiceRooms.some((c) => c.id === voice.channelId) ? { channelId: voice.channelId, people: seated.get(voice.channelId)?.length ?? 0 } : null,
    },
    drawers: drawers.filter((d) => d.memberId === null || d.memberId === server?.id || known.has(d.memberId)).map(({ key, label, color, memberId }) => ({ key, label, color: color.toLowerCase(), memberId })),
    dossiers: people
      .flatMap((p) => (p.dossier ? [{ memberId: p.id, ...p.dossier }] : []))
      .sort((a, b) => a.openedAt.getTime() - b.openedAt.getTime() || a.memberId.localeCompare(b.memberId))
      .map((d) => ({ ...d, openedAt: d.openedAt.toISOString(), changedAt: d.changedAt.toISOString(), summaryAt: iso(d.summaryAt) })),
    fragments: { oldest: oldest && { ref: oldest.ref, at: oldest.at.toISOString() }, removed: figures.removed },
    graves: { dryRun: settings.tidyDryRun, newest: buriedLast.map((g) => graveOf(g, why)), days: buried.days, merges: buried.merges, waiting: buried.waiting },
    skills: {
      count: skills.length,
      permanent: skills.filter((k) => k.kind === "permanent").length,
      list: skills.filter((k) => (k.channelId === null || open.has(k.channelId)) && !namesPrivate(k.name)).map(({ id, name }) => ({ id, name })),
    },
    today: {
      decisions: { ignored: 0, silent: 0, replied: 0, reacted: 0, offline: 0, unit: 0, ...decisions },
      images: figures.images,
      voiceWelcomes: figures.welcomes,
      webSearches: tools.searches,
      tools: tools.tools,
      files: { count: tools.files.count, names: tools.files.names.filter((name) => told(name) !== null).slice(-FILES_SHOWN) },
      tidy: { move: figures.moved_today, merge: figures.merged_today, delete: figures.deleted_today },
      fallbacks: fallbacks.map(({ task, id, count, at, reason }) => ({ task, id, count, last: { at: at.toISOString(), why: fallbackWhy(reason) } })),
    },
    notebook: { wishes: figures.wishes, gaps: figures.gaps },
    spending: {
      tasks: AI_TASKS.map((task) => {
        const cap = BUDGET_KEYS.find((key) => BUDGET_TASKS[key].includes(task));
        const spent = spending.get(task);
        return { task, spentUsd: spent?.costUsd ?? 0, passCalls: spent?.passCalls ?? 0, capUsd: cap ? inForce[cap] : null };
      }),
      totalUsd: figures.spent,
    },
    milestones: reached.map(({ kind, value, at }) => ({ kind, value, at: at.toISOString(), big: kind === "facts" && value % Math.max(1, Math.round(steps.bigFacts ?? 100)) === 0 })),
    repliesMilestone: Math.max(1, Math.round(steps.replies ?? 100)),
    releases: releases.map(({ kind, label, createdAt, changes }) => ({ kind, label, at: createdAt.toISOString(), changes })),
    mind: mindOf(memory, settings.reflectionHours),
    relations: {
      people: relations.people.filter((p) => known.has(p.id)).map(({ id, affinity, trust, week, weekTrust }) => ({ memberId: id, affinity, trust, week, weekTrust })),
      moves: relations.moves.filter((m) => known.has(m.memberId)).map((m) => ({ memberId: m.memberId, affinity: m.affinityDelta, trust: m.trustDelta, at: m.createdAt.toISOString() })),
    },
    models: { chains: chainsOf(chains.chains, usage), pauses: chains.pauses },
    tokenPass: pass && {
      takenAt: pass.takenAt,
      grantedUsd: pass.grantedUsd,
      usedUsd: pass.usedUsd,
      monthStartsAt: pass.monthStartsAt,
      monthEndsAt: pass.monthEndsAt,
      // Vercel gives a window whole or not at all.
      window: window?.endsAt && window.usedUsd !== null && window.limitUsd !== null ? { startedAt: window.startedAt, endsAt: window.endsAt, usedUsd: window.usedUsd, limitUsd: window.limitUsd, calls: window.calls } : null,
    },
    // A bot the site doesn't list may be among them: its bag stays out.
    costs: costs.filter((p) => known.has(p.id)).map(({ id, costUsd, replies }) => ({ memberId: id, costUsd, replies })),
    bot: {
      bornAt: iso(born),
      alive,
      paused: settings.paused,
      status: settings.paused ? null : told(settings.statusLines[0]),
      statusAt: iso(settings.statusAt),
      mood: told(mind?.state.mood),
      moodIcon: mind?.state.icon ?? null,
      moodAt: iso(mind?.createdAt),
      startedAt: iso(settings.botVersion?.startedAt),
    },
    guestBook,
    databaseMs: answerMs,
  } satisfies WorldSnapshot);
}

/** The fragments removed on one day, as the register of the graveyard lists them. */
export async function gravesThatDay(db: Database, day: string, timezone: string): Promise<GravesOfDay> {
  const { channelDirectory } = await readSettings(db);
  const namesPrivate = naming(channelDirectory.filter((c) => c.isPublic !== true));
  const forgotten = await namesForgotten(db);
  const graves = await gravesOfDay(db, channelDirectory.filter((c) => c.isPublic === true).map((c) => c.id), day, timezone);
  return { day, graves: graves.map((g) => graveOf(g, (text) => (text && !namesPrivate(text) && !forgotten(text) ? text : null))) };
}

export interface Shared<T> {
  read: () => Promise<T>;
  /** The next to ask gets a new one. */
  renew: () => void;
}

/** An answer worked out once for everyone who asks within `keptMs`, those who ask meanwhile included. */
export function shared<T>(build: () => Promise<T>, keptMs: number): Shared<T> {
  let kept: { answer: Promise<T>; until: number } | null = null;
  return {
    read: () => {
      if (kept && kept.until > Date.now()) return kept.answer;
      const fresh = { answer: build(), until: Date.now() + keptMs };
      kept = fresh;
      // A failure isn't kept: the next request tries again.
      fresh.answer.catch(() => {
        if (kept === fresh) kept = null;
      });
      return fresh.answer;
    },
    renew: () => {
      kept = null;
    },
  };
}

/** An answer whose shared part is worked out once for everyone, and the rest for each player. */
export interface PerPlayer {
  read: (viewer: JournalViewer) => Promise<string>;
  renew: () => void;
}

/** The snapshot, kept a minute; its huts are read each time. Each running site keeps its own: during an update two of them may differ by that minute. */
export function worldSnapshot(db: Database, deps: WorldDeps): PerPlayer {
  const world = shared(() => buildWorld(db, deps), WORLD_KEPT_MS);
  // Never late on what someone may no longer see: a channel made private is a setting, and /oublie-moi touches the skills.
  // Nor on what the game asks for again as it happens. Messages don't count: a busy evening would have it worked out at every request.
  deps.live?.subscribe((type) => {
    if (WORLD_CHANGES.has(type)) world.renew();
  });
  return {
    read: async (viewer) => {
      const [common, huts] = await Promise.all([world.read(), hutsNow(db, viewer, deps.secret)]);
      return JSON.stringify({ ...common, huts: schema.shape.huts.parse(huts) });
    },
    renew: world.renew,
  };
}
