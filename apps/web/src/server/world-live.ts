import { ANALYSIS_TIMING, CONFIRMATION_MS, groupConversations, messageTokens, nextPass, versionName, type PassStepDone, type PublishedPass, type PublishedRead } from "@archive-9/core";
import {
  deployNow,
  dmChannels,
  gravesOf,
  liveActions,
  liveCalls,
  liveDecisions,
  liveFragments,
  liveGaps,
  liveMessages,
  liveRelations,
  liveSkills,
  liveSummaries,
  liveTidy,
  namesForgotten,
  pendingMessages,
  presentMembers,
  readBotStateKey,
  readSettings,
  type BotSettings,
  type Database,
} from "@archive-9/db";
import { fallbackWhy, liveEvents, PASS_STEP_NAMES, worldWaiting, type LiveEvent, type LivePass, type WorldWaiting } from "@archive-9/game-protocol/live";
import { hiddenOutcome, type JournalViewer } from "./journal.ts";
import type { Live } from "./live.ts";
import { codeOf, dmRooms, readsDm, type Dm } from "./world-dms.ts";
import { graveOf, naming, shared, voiceMembers, WORLD_CHANGES, type PerPlayer, type VoiceRooms } from "./world.ts";

/** One write is often several statements: the desk screen waits as long. */
const DEBOUNCE_MS = 400;
/** A missed notification (a reconnect, a long transaction) is caught by this pass. */
const SWEEP_MS = 60_000;
/** Two sweeps: a row written in a long transaction is dated from its start. */
const LOOKBACK_MS = 120_000;
/** An action is dated from when it was asked for, and its author has that long to confirm it. */
const ACTIONS_LOOKBACK_MS = CONFIRMATION_MS + LOOKBACK_MS;
/** The page asks no more often (REREAD_MS in the game's data/live.js): one player never gets the same answer twice. */
const WAITING_KEPT_MS = 5_000;
/** Messages waiting for the analysis that « En attente » reads too. */
const PENDING_READ = 1_500;
/** The bot's round when it hasn't said its own. */
const TICK_MS = 5 * 60_000;

/** What `bot_state.jobs` holds that the game shows. */
interface Jobs {
  selfId?: string;
  nextTickAt: string;
  tickMs: number;
  step: string | null;
  packet?: { index: number; of: number } | null;
  reading?: PublishedRead[] | null;
  pass?: PublishedPass | null;
}

/** Who may see what, as it stands now. */
interface Rights {
  open: ReadonlySet<string>;
  /**
   * A public channel's ID, or a private one's code. Null for what the bot's list doesn't hold, a thread above all: neither the
   * snapshot nor the Royaume page counts it in a channel, and nothing says whether it is private. What happens there isn't told.
   */
  room: (channelId: string) => string | null;
  /** What stands for a private channel or message. */
  code: (id: string) => string;
  /** What stands for a DM in the waiting room, from its first message there. Nothing ties it to a hut: the site doesn't say whether what waits is what was answered. */
  dmPile: (channelId: string, firstAt: string) => string;
  /** The code of the DM each decision is in. */
  dmRooms: () => ReturnType<typeof dmRooms>;
  /** The bot writes these itself: one that names a private channel is left out. */
  told: (text: string | null) => string | null;
  directory: BotSettings["channelDirectory"];
}

async function rightsNow(db: Database, secret: string): Promise<Rights> {
  const { channelDirectory } = await readSettings(db);
  const open = new Set(channelDirectory.filter((c) => c.isPublic === true).map((c) => c.id));
  const hidden = channelDirectory.filter((c) => !open.has(c.id));
  const closed = new Set(hidden.map((c) => c.id));
  const namesPrivate = naming(hidden);
  const code = (id: string) => codeOf(secret, "p", id);
  return { directory: channelDirectory, open, code, dmPile: (id, firstAt) => codeOf(secret, "d", `wait:${id}:${firstAt}`), dmRooms: () => dmRooms(db, secret), room: (id) => (open.has(id) ? id : closed.has(id) ? code(id) : null), told: (text) => (text && !namesPrivate(text) ? text : null) };
}

const isStep = (step: string | null): step is (typeof PASS_STEP_NAMES)[number] => PASS_STEP_NAMES.some((s) => s === step);

/** The bot's round as the game shows it. */
async function readPass(db: Database, { room, dmPile }: Rights): Promise<LivePass> {
  const jobs = await readBotStateKey<Jobs>(db, "jobs");
  const reading = jobs?.reading ?? [];
  const dms = await dmChannels(db, reading.map((r) => r.channelId).filter((id) => room(id) === null));
  const steps = Object.entries<PassStepDone>(jobs?.pass?.steps ?? {});
  const step = jobs?.step ?? null;
  return {
    kind: "pass",
    next: jobs ? new Date(nextPass(new Date(jobs.nextTickAt).getTime(), jobs.tickMs, Date.now())).toISOString() : null,
    tickMs: jobs?.tickMs ?? TICK_MS,
    step: isStep(step) ? step : null,
    done: steps.flatMap(([name, s]) => (isStep(name) && name !== step ? [{ step: name, worked: s.note !== "" }] : [])),
    packet: jobs?.packet ? { index: jobs.packet.index, of: jobs.packet.of } : null,
    reading: reading.flatMap((r) => {
      const where = dms.has(r.channelId) ? dmPile(r.channelId, new Date(r.fromAt).toISOString()) : room(r.channelId);
      return where ? [{ room: where, from: new Date(r.fromAt).toISOString(), to: new Date(r.toAt).toISOString() }] : [];
    }),
  };
}

/** Who is in the public voice channels. */
async function readVoiceRooms(db: Database, { directory }: Rights): Promise<Extract<LiveEvent, { kind: "voiceRooms" }>["rooms"]> {
  const [rooms, present] = await Promise.all([readBotStateKey<VoiceRooms>(db, "voice_rooms"), presentMembers(db)]);
  const listed = new Set(present.map((m) => m.id));
  return voiceMembers(rooms, directory, (id) => listed.has(id));
}

/** Where the new version under way stands, if there is one. */
async function readDeploy(db: Database): Promise<LiveEvent | null> {
  const now = await deployNow(db);
  return now && { kind: "deploy", at: now.at.toISOString(), version: versionName(now.sha), step: now.step };
}

type Waiting = WorldWaiting["conversations"][number];
/** `hidden`: only its size. `dm`: in a private conversation, the member it is with, who alone sees it whole. */
interface Conversation {
  hidden: Waiting;
  whole: Waiting;
  dm: { owner: string | null } | null;
}

/** The conversations waiting for the analysis, as « En attente » counts them: whole in a public channel, only their size in a private one. */
async function readWaiting(db: Database, secret: string): Promise<Omit<WorldWaiting, "conversations"> & { conversations: Conversation[] }> {
  const now = new Date();
  const rights = await rightsNow(db, secret);
  const selfId = (await readBotStateKey<Jobs>(db, "jobs"))?.selfId ?? "";
  const [pass, pending, present, catchUp] = await Promise.all([
    readPass(db, rights),
    selfId ? pendingMessages(db, selfId, now, PENDING_READ) : [],
    presentMembers(db),
    readBotStateKey<{ channelId: string; phase: string }>(db, "catchup"),
  ]);
  // The channel being caught up is read apart, thousands of messages at times.
  const catching = catchUp && catchUp.phase !== "fini" ? catchUp.channelId : null;
  const listed = new Set(present.map((m) => m.id));
  return {
    at: now.toISOString(),
    pass,
    conversations: groupConversations(pending.filter((m) => m.channelId !== catching), ANALYSIS_TIMING.finishedAfterMs).flatMap((list) => {
      const [first, last] = [list[0], list.at(-1)];
      const isDm = first?.guildId === null;
      const room = first ? (isDm ? rights.dmPile(first.channelId, first.createdAt.toISOString()) : rights.room(first.channelId)) : null;
      if (!first || !last || room === null) return [];
      const dm = isDm ? { owner: list.find((m) => m.authorId !== selfId)?.authorId ?? null } : null;
      const hidden: Waiting = {
        // A DM's letter goes by its message's code: its pile doesn't say it.
        id: isDm ? room : `${room}-${rights.code(first.id)}`,
        room,
        firstAt: first.createdAt.toISOString(),
        lastAt: last.createdAt.toISOString(),
        count: list.length,
        tokens: list.reduce((sum, m) => sum + messageTokens(m), 0),
        messages: [],
      };
      if (!isDm && !rights.open.has(first.channelId)) return [{ hidden, whole: hidden, dm }];
      const messages = list.map((m) => ({ id: m.id, at: m.createdAt.toISOString(), memberId: listed.has(m.authorId) ? m.authorId : null, name: m.authorName, self: m.authorId === selfId, replyTo: m.replyToId, text: m.content }));
      return [{ hidden, whole: { ...hidden, id: `${room}-${first.id}`, messages }, dm }];
    }),
  };
}

/** The waiting room, one reading for every player. Never late on a right, nor on the round: its piles go when a pass has read them. */
export function worldWaitingRoom(db: Database, deps: { live?: Live | undefined; secret: string }): PerPlayer {
  const waiting = shared(() => readWaiting(db, deps.secret), WAITING_KEPT_MS);
  deps.live?.subscribe((type) => {
    if (type === "bot_state" || WORLD_CHANGES.has(type)) waiting.renew();
  });
  return {
    read: async (viewer) => {
      const { conversations, ...rest } = await waiting.read();
      return JSON.stringify(worldWaiting.parse({ ...rest, conversations: conversations.map((c) => (c.dm && c.dm.owner !== viewer.id ? c.hidden : c.whole)) } satisfies WorldWaiting));
    },
    renew: waiting.renew,
  };
}

/** What happened in a DM: `event` is null when nothing of it shows, `seen` is for who may read it. */
interface InDm {
  event: LiveEvent | null;
  dm: Dm;
  seen: LiveEvent;
}
type Happened = { event: LiveEvent; dm?: undefined } | InDm;
/** What happened since `since`, with an ID to tell each once. */
type Told = ({ id: string } & Happened)[];
type Source = (db: Database, since: Date, rights: Rights, selfId: string) => Promise<Told>;

/** Sending a message or staying silent is the decision itself, not a tool it used. */
const NOT_TOOLS = new Set(["sendReply", "sendMessage", "addReaction", "staySilent"]);
const VOICE = "voice:";

const SOURCES: Record<string, Source> = {
  messages: async (db, since, { open, room, code }, selfId) =>
    (await liveMessages(db, since))
      // Its own answers are told with the decision they come from.
      .filter((m) => m.author !== selfId)
      .flatMap((m): Told => {
        const where = room(m.channel);
        if (where === null) return [];
        const seen = open.has(m.channel);
        return [{ id: m.id, event: { kind: "message", id: seen ? m.id : code(m.id), at: m.at.toISOString(), room: where, memberId: seen && m.listed ? m.author : null, name: seen && !m.listed ? m.name : null, replyTo: seen ? m.reply_to : null } }];
      }),
  decisions: async (db, since, { open, room, code, dmRooms, told }) => {
    const rows = await liveDecisions(db, since);
    const rooms = rows.some((d) => d.dm) ? await dmRooms() : null;
    return rows.flatMap((d): Told => {
      const at = d.at.toISOString();
      const reply = d.link === null ? null : { link: d.link, fallback: d.fallback === null ? null : fallbackWhy(d.fallback), costUsd: d.cost ?? 0, passUsd: d.pass };
      if (d.dm) {
        const where = rooms?.get(d.id);
        if (!where) return [];
        const of = { channel: d.channel, owner: d.author, private: d.private };
        const who = { memberId: d.listed ? d.author : null, name: d.listed ? null : d.name };
        return [
          // The Journal tells decisions, not messages: the letter goes out with its own.
          { id: `${d.id}-message`, dm: of, event: { kind: "message", id: code(d.message), at, room: where.sealed, memberId: null, name: null, replyTo: null }, seen: { kind: "message", id: d.message, at, room: where.seen, ...who, replyTo: d.reply_to } },
          // The Journal says nothing of the tools of a conversation it hides.
          ...(d.tools ?? []).filter((t) => !NOT_TOOLS.has(t.tool)).map((t, i) => ({ id: `${d.id}-${String(i)}`, dm: of, event: null, seen: { kind: "tool" as const, at, tool: t.tool, file: told(t.file), room: null } })),
          {
            id: d.id,
            dm: of,
            event: { kind: "decision", message: code(d.message), at, room: where.sealed, memberId: null, outcome: hiddenOutcome(d.outcome), reason: null, reply: reply && { ...reply, id: null, link: null, fallback: null } },
            seen: { kind: "decision", message: d.message, at, room: where.seen, memberId: who.memberId, outcome: d.outcome, reason: told(d.reason), reply: reply && { id: d.sent, ...reply } },
          },
        ];
      }
      const seen = open.has(d.channel);
      if (d.message.startsWith(VOICE)) return seen && d.listed && d.outcome === "replied" ? [{ id: d.id, event: { kind: "voice", at, memberId: d.author, channelId: d.channel } }] : [];
      const where = room(d.channel);
      const tools = (d.tools ?? []).filter((t) => !NOT_TOOLS.has(t.tool));
      return [
        // A tool would tell what a private conversation is about.
        ...(seen ? tools : []).map((t, i) => ({ id: `${d.id}-${String(i)}`, event: { kind: "tool" as const, at, tool: t.tool, file: told(t.file), room: d.channel } })),
        ...(where === null ? [] : [{
          id: d.id,
          event: {
            kind: "decision" as const,
            message: seen ? d.message : code(d.message),
            at,
            room: where,
            memberId: seen && d.listed ? d.author : null,
            outcome: seen ? d.outcome : hiddenOutcome(d.outcome),
            reason: seen ? told(d.reason) : null,
            reply: reply && (seen ? { id: d.sent, ...reply } : { ...reply, id: null, link: null, fallback: null }),
          },
        }]),
      ];
    });
  },
  ai_usage: async (db, since) => {
    const [calls, summaries] = await Promise.all([liveCalls(db, since), liveSummaries(db, since)]);
    return [
      ...calls.map((c) => ({ id: c.id, event: { kind: "call" as const, at: c.at.toISOString(), task: c.task, link: c.link, fallback: c.fallback === null ? null : fallbackWhy(c.fallback), costUsd: c.cost, passUsd: c.pass } })),
      ...summaries.map((s) => ({ id: s.id, event: { kind: "summary" as const, at: s.at.toISOString(), memberId: s.member } })),
    ];
  },
  profile_facts: async (db, since, { open }) =>
    (await liveFragments(db, since)).map((f) => ({ id: f.id, event: { kind: "fragment", at: f.at.toISOString(), ref: f.ref, memberId: f.member, drawer: f.drawer, room: f.channel !== null && open.has(f.channel) ? f.channel : null } })),
  fact_operations: async (db, since, { open, told }) => {
    const rows = await liveTidy(db, since);
    const forgotten = await namesForgotten(db);
    const graves = new Map((await gravesOf(db, [...open], rows.filter((o) => o.op !== "move").map((o) => o.id))).map((g) => [g.id, graveOf(g, (text) => (text && !forgotten(text) ? told(text) : null))]));
    return rows.map(({ id, at, op, member, to, ref, drawer }) => ({ id, event: { kind: "tidy", at: at.toISOString(), op, memberId: member, to, ref, drawer, grave: graves.get(id) ?? null } }));
  },
  relationship_events: async (db, since) => (await liveRelations(db, since)).map((r) => ({ id: r.id, event: { kind: "relation", at: r.at.toISOString(), memberId: r.member, affinity: r.affinity, trust: r.trust } })),
  // Dated from this reading, right after it was done: by the time it was asked for, the page would take it for old news.
  actions_log: async (db, since, { open }) => (await liveActions(db, since)).flatMap((a): Told => (a.channel !== null && open.has(a.channel) ? [{ id: a.id, event: { kind: "tool", at: new Date().toISOString(), tool: a.tool, file: null, room: a.channel } }] : [])),
  skills: async (db, since, { open, told }) =>
    (await liveSkills(db, since)).flatMap((k): Told => ((k.channel === null || open.has(k.channel)) && told(k.name) !== null ? [{ id: k.id, event: { kind: "skill", at: k.at.toISOString(), skillId: k.id, name: k.name, memberId: k.author } }] : [])),
  capability_gaps: async (db, since) => (await liveGaps(db, since)).map((g) => ({ id: g.id, event: { kind: "gap", at: g.at.toISOString(), wish: g.wish } })),
};

export interface WorldLive {
  /** `push` gets what this player may see of what happens from now on, the bot's round first. */
  subscribe: (viewer: JournalViewer, push: (events: LiveEvent[]) => void) => () => void;
}

/**
 * Tells the game what happens, as the desk screen's server does: a notification only names a table, so its new rows are
 * read again and their IDs remembered. One reading for every player, each getting what they may see, and none at all while nobody plays.
 */
export function worldLive(db: Database, deps: { live: Live; secret: string; onError: (err: unknown) => void }): WorldLive {
  const listeners = new Map<(events: LiveEvent[]) => void, JournalViewer>();
  let running: { stop: () => void } | null = null;

  const start = () => {
    const startedAt = Date.now();
    // Per source, until when: forgotten once no reading can bring it back.
    const seen = new Map<string, number>();
    const timers = new Map<string, NodeJS.Timeout>();
    let present: Map<string, unknown> | null = null;
    let lastPass = "";
    let lastRooms = "";
    let lastDeploy = "";
    let stopped = false;

    const publish = (happened: Happened[]) => {
      if (stopped || happened.length === 0) return;
      for (const [push, viewer] of listeners) {
        const events = happened.flatMap((h) => (h.dm && readsDm(h.dm, viewer) ? [h.seen] : (h.event ?? [])));
        if (events.length > 0) push(liveEvents.parse(events));
      }
    };
    const pollMembers = async (): Promise<LiveEvent[]> => {
      const at = new Date().toISOString();
      const now = new Map((await presentMembers(db)).map((m) => [m.id, m]));
      const before = present;
      present = now;
      if (!before) return [];
      return [
        ...[...now.values()].filter((m) => !before.has(m.id)).map((m) => ({ kind: "member" as const, at, memberId: m.id, name: m.name, avatar: m.avatar, isBot: m.bot })),
        ...[...before.keys()].filter((id) => !now.has(id)).map((memberId) => ({ kind: "left" as const, at, memberId })),
      ];
    };
    /** What a source holds that wasn't told yet. */
    const read = async (type: string, source: Source, rights: Rights, since: number, keptMs: number) => {
      const selfId = type === "messages" ? ((await readBotStateKey<Jobs>(db, "jobs"))?.selfId ?? "") : "";
      const rows = await source(db, new Date(since), rights, selfId);
      const now = Date.now();
      const fresh = rows.filter((r) => !seen.has(`${type} ${r.id}`));
      for (const r of fresh) seen.set(`${type} ${r.id}`, now + 2 * keptMs);
      for (const [key, until] of seen) if (until < now) seen.delete(key);
      return fresh;
    };
    // An action asked for before the first player came may be confirmed after: those already done are only remembered.
    let actionsKnown = false;
    const pollActions = async (source: Source, rights: Rights) => {
      const events = await read("actions_log", source, rights, Date.now() - ACTIONS_LOOKBACK_MS, ACTIONS_LOOKBACK_MS);
      if (actionsKnown) publish(events);
      actionsKnown = true;
    };
    const poll = async (type: string) => {
      if (type === "members") {
        publish((await pollMembers()).map((event) => ({ event })));
        return;
      }
      if (type === "deploy_steps") {
        const deploy = await readDeploy(db);
        if (deploy && JSON.stringify(deploy) !== lastDeploy) publish([{ event: deploy }]);
        lastDeploy = JSON.stringify(deploy);
        return;
      }
      const rights = await rightsNow(db, deps.secret);
      if (type === "bot_state") {
        const [pass, rooms] = await Promise.all([readPass(db, rights), readVoiceRooms(db, rights)]);
        // The bot also writes there what the game doesn't show.
        if (JSON.stringify(pass) !== lastPass) publish([{ event: pass }]);
        lastPass = JSON.stringify(pass);
        if (JSON.stringify(rooms) !== lastRooms) publish([{ event: { kind: "voiceRooms", at: new Date().toISOString(), rooms } }]);
        lastRooms = JSON.stringify(rooms);
        return;
      }
      const source = SOURCES[type];
      if (!source) return;
      if (type === "actions_log") await pollActions(source, rights);
      else publish(await read(type, source, rights, Math.max(startedAt, Date.now() - LOOKBACK_MS), LOOKBACK_MS));
    };
    const schedule = (type: string) => {
      // The first of a burst sets the time: a busy channel never holds the rest back.
      if (timers.has(type)) return;
      timers.set(type, setTimeout(() => {
        timers.delete(type);
        if (type === "world") publish([{ event: { kind: "world", at: new Date().toISOString() } }]);
        else poll(type).catch(deps.onError);
      }, DEBOUNCE_MS));
    };
    const all = [...Object.keys(SOURCES), "bot_state", "deploy_steps", "members"];
    const unsubscribe = deps.live.subscribe((type) => {
      if (WORLD_CHANGES.has(type)) schedule("world");
      if (all.includes(type)) schedule(type);
    });
    const sweep = setInterval(() => {
      for (const type of all) schedule(type);
    }, SWEEP_MS);
    sweep.unref();
    schedule("members");
    poll("actions_log").catch(deps.onError);
    return {
      stop: () => {
        stopped = true;
        unsubscribe();
        clearInterval(sweep);
        for (const timer of timers.values()) clearTimeout(timer);
      },
    };
  };

  return {
    subscribe: (viewer, push) => {
      listeners.set(push, viewer);
      running ??= start();
      rightsNow(db, deps.secret).then((rights) => Promise.all([readPass(db, rights), readDeploy(db)])).then((now) => {
        if (listeners.has(push)) push(liveEvents.parse(now.filter((e) => e !== null)));
      }).catch(deps.onError);
      return () => {
        listeners.delete(push);
        if (listeners.size > 0) return;
        running?.stop();
        running = null;
      };
    },
  };
}
