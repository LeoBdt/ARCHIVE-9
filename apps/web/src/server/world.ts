import { AI_TASKS, BUDGET_KEYS, BUDGET_TASKS, type Budgets } from "@archive-9/core";
import {
  decisionsToday,
  latestReleases,
  listCategories,
  memoryOverview,
  oldestFragment,
  readBotStateKey,
  readSettings,
  skillsOverview,
  spendingByTask,
  worldFigures,
  worldMessages,
  worldPeople,
  type BotSettings,
  type Database,
} from "@archive-9/db";
import { SNAPSHOT_VERSION, worldSnapshot as schema, type WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import type { Live } from "./live.ts";

const DAY_MS = 24 * 60 * 60_000;
/** What the snapshot shows reads in minutes and hours: fresher wouldn't show. */
const WORLD_KEPT_MS = 60_000;

interface WorldDeps {
  timezone: string;
  /** The daily caps in force. */
  caps: (settings: BotSettings) => Budgets;
  live?: Live | undefined;
}

const iso = (date: Date | string | null | undefined) => (date ? new Date(date).toISOString() : null);

/** Says whether a text names one of these channels, as a whole word, or holds its ID. */
function naming(channels: readonly { id: string; name: string }[]): (text: string) => boolean {
  const words = channels.flatMap((c) => [c.id, c.name]).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return () => false;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join("|")})(?![\\p{L}\\p{N}])`, "iu");
  return (text) => pattern.test(text);
}

/** The game's world as any member may see it: a private channel is counted, never named. */
async function buildWorld(db: Database, { timezone, caps }: WorldDeps): Promise<WorldSnapshot> {
  const settings = await readSettings(db);
  const directory = settings.channelDirectory;
  const [messages, people, drawers, skills, memory, decisions, figures, oldest, spending, voice, releases] = await Promise.all([
    worldMessages(db, { timezone, directory, listened: settings.listenedChannelIds }),
    worldPeople(db),
    listCategories(db, "all"),
    skillsOverview(db),
    memoryOverview(db, 1),
    decisionsToday(db, timezone),
    worldFigures(db, timezone),
    oldestFragment(db),
    spendingByTask(db, new Date(Date.now() - DAY_MS)),
    readBotStateKey<{ channelId: string | null; people?: number }>(db, "voice"),
    Promise.all((["core", "site", "screen"] as const).map(async (kind) => (await latestReleases(db, kind, 1)).map((r) => ({ kind, label: r.label, at: r.createdAt.toISOString() })))),
  ]);

  const open = new Set(directory.filter((c) => c.isPublic === true).map((c) => c.id));
  const namesPrivate = naming(directory.filter((c) => !open.has(c.id)));
  /** The bot writes these itself: one that names a private channel is left out. */
  const told = (text: string | null | undefined) => (text && !namesPrivate(text) ? text : null);

  const server = people.find((p) => p.isServer);
  const listed = people.filter((p) => !p.isServer);
  const known = new Set(listed.map((p) => p.id));
  const newest = listed.filter((p) => p.inGuild && p.joinedAt).sort((a, b) => Number(b.joinedAt) - Number(a.joinedAt))[0];
  const voiceRooms = directory.filter((c) => c.voice === true && open.has(c.id));
  const inForce = caps(settings);
  const mind = memory.history[0];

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
      return { id, name, avatar, isBot, inGuild, last: last ? { channelId: last.channelId, at: last.at.toISOString() } : null };
    }),
    channels: messages.channels.map((c) => ({
      ...c,
      lastAt: iso(c.lastAt),
      here: c.here.filter((h) => known.has(h.memberId)).map((h) => ({ memberId: h.memberId, at: h.at.toISOString() })),
    })),
    privateChannels: messages.privateChannels,
    voice: {
      channels: voiceRooms.map(({ id, name, category }) => ({ id, name, category })),
      bot: voice?.channelId && voiceRooms.some((c) => c.id === voice.channelId) ? { channelId: voice.channelId, people: voice.people ?? 0 } : null,
    },
    drawers: drawers.filter((d) => d.memberId === null || d.memberId === server?.id || known.has(d.memberId)).map(({ key, label, color, memberId }) => ({ key, label, color: color.toLowerCase(), memberId })),
    dossiers: people
      .flatMap((p) => (p.dossier ? [{ memberId: p.id, ...p.dossier }] : []))
      .sort((a, b) => a.openedAt.getTime() - b.openedAt.getTime() || a.memberId.localeCompare(b.memberId))
      .map((d) => ({ ...d, openedAt: d.openedAt.toISOString() })),
    fragments: { oldest: oldest && { ref: oldest.ref, at: oldest.at.toISOString() }, removed: figures.removed },
    skills: {
      count: skills.length,
      list: skills.filter((k) => (k.channelId === null || open.has(k.channelId)) && !namesPrivate(k.name)).map(({ id, name }) => ({ id, name })),
    },
    today: {
      decisions: { ignored: 0, silent: 0, replied: 0, reacted: 0, offline: 0, unit: 0, ...decisions },
      images: figures.images,
      voiceWelcomes: figures.welcomes,
    },
    spending: {
      tasks: AI_TASKS.map((task) => {
        const cap = BUDGET_KEYS.find((key) => BUDGET_TASKS[key].includes(task));
        const spent = spending.get(task);
        return { task, spentUsd: spent?.costUsd ?? 0, passCalls: spent?.passCalls ?? 0, capUsd: cap ? inForce[cap] : null };
      }),
      totalUsd: figures.spent,
    },
    releases: releases.flat(),
    bot: {
      paused: settings.paused,
      status: settings.paused ? null : told(settings.statusLines[0]),
      statusAt: iso(settings.statusAt),
      mood: told(mind?.state.mood),
      moodIcon: mind?.state.icon ?? null,
      moodAt: iso(mind?.createdAt),
      startedAt: iso(settings.botVersion?.startedAt),
    },
  } satisfies WorldSnapshot);
}

/**
 * The snapshot as JSON, worked out once for everyone who asks within a minute, those who ask meanwhile included.
 * Each running site keeps its own: during an update two of them may differ by that minute.
 */
export function worldSnapshot(db: Database, deps: WorldDeps): () => Promise<string> {
  let kept: { json: Promise<string>; until: number } | null = null;
  // Never late on what someone may no longer see: a channel made private is a setting, and /oublie-moi touches the skills.
  // Messages don't count: a busy evening would have it worked out at every request.
  deps.live?.subscribe((type) => {
    if (type === "settings" || type === "skills") kept = null;
  });
  return () => {
    if (kept && kept.until > Date.now()) return kept.json;
    const fresh = { json: buildWorld(db, deps).then((world) => JSON.stringify(world)), until: Date.now() + WORLD_KEPT_MS };
    kept = fresh;
    // A failure isn't kept: the next request tries again.
    fresh.json.catch(() => {
      if (kept === fresh) kept = null;
    });
    return fresh.json;
  };
}
