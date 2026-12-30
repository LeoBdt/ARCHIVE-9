import { createHmac } from "node:crypto";
import { ANALYSIS_TIMING, groupConversations, messageTokens, nextPass, type PassStepDone, type PublishedPass, type PublishedRead } from "@archive-9/core";
import {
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
  pendingMessages,
  presentMembers,
  readBotStateKey,
  readSettings,
  type Database,
} from "@archive-9/db";
import { fallbackWhy, liveEvents, PASS_STEP_NAMES, worldWaiting, type LiveEvent, type LivePass, type WorldWaiting } from "@archive-9/game-protocol/live";
import type { Live } from "./live.ts";
import { naming, WORLD_CHANGES } from "./world.ts";

/** One write is often several statements: the desk screen waits as long. */
const DEBOUNCE_MS = 400;
/** A missed notification (a reconnect, a long transaction) is caught by this pass. */
const SWEEP_MS = 60_000;
/** Two sweeps: a row written in a long transaction is dated from its start. */
const LOOKBACK_MS = 120_000;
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

/** Who may see what, as it stands now. A private channel goes by its code; what can't be placed isn't told at all. */
interface Rights {
  open: ReadonlySet<string>;
  room: (channelId: string) => string;
  /** The bot writes these itself: one that names a private channel is left out. */
  told: (text: string | null) => string | null;
}

/** Private IDs become codes with the game's secret: the same after a restart, and nobody can try IDs until one fits. */
const codeOf = (secret: string, id: string) => `p${createHmac("sha256", secret).update(`game-room:${id}`).digest("hex").slice(0, 16)}`;

async function rightsNow(db: Database, secret: string): Promise<Rights> {
  const { channelDirectory } = await readSettings(db);
  const open = new Set(channelDirectory.filter((c) => c.isPublic === true).map((c) => c.id));
  const namesPrivate = naming(channelDirectory.filter((c) => !open.has(c.id)));
  return { open, room: (id) => (open.has(id) ? id : codeOf(secret, id)), told: (text) => (text && !namesPrivate(text) ? text : null) };
}

const isStep = (step: string | null): step is (typeof PASS_STEP_NAMES)[number] => PASS_STEP_NAMES.some((s) => s === step);

/** The bot's round as the game shows it. */
async function readPass(db: Database, { room }: Rights): Promise<LivePass> {
  const jobs = await readBotStateKey<Jobs>(db, "jobs");
  const steps = Object.entries<PassStepDone>(jobs?.pass?.steps ?? {});
  const step = jobs?.step ?? null;
  return {
    kind: "pass",
    next: jobs ? new Date(nextPass(new Date(jobs.nextTickAt).getTime(), jobs.tickMs, Date.now())).toISOString() : null,
    tickMs: jobs?.tickMs ?? TICK_MS,
    step: isStep(step) ? step : null,
    done: steps.flatMap(([name, s]) => (isStep(name) && name !== step ? [{ step: name, worked: s.note !== "" }] : [])),
    packet: jobs?.packet ? { index: jobs.packet.index, of: jobs.packet.of } : null,
    reading: (jobs?.reading ?? []).map((r) => ({ room: room(r.channelId), from: new Date(r.fromAt).toISOString(), to: new Date(r.toAt).toISOString() })),
  };
}

/** The conversations waiting for the analysis, as « En attente » counts them: whole in a public channel, only their size in a private one. */
export async function readWaiting(db: Database, secret: string): Promise<WorldWaiting> {
  const now = new Date();
  const rights = await rightsNow(db, secret);
  const selfId = (await readBotStateKey<Jobs>(db, "jobs"))?.selfId ?? "";
  const [pass, pending, present] = await Promise.all([readPass(db, rights), selfId ? pendingMessages(db, selfId, now, PENDING_READ) : [], presentMembers(db)]);
  const listed = new Set(present.map((m) => m.id));
  return worldWaiting.parse({
    at: now.toISOString(),
    pass,
    conversations: groupConversations(pending.filter((m) => m.guildId !== null), ANALYSIS_TIMING.finishedAfterMs).flatMap((list) => {
      const [first, last] = [list[0], list.at(-1)];
      if (!first || !last) return [];
      const seen = rights.open.has(first.channelId);
      const room = rights.room(first.channelId);
      return [{
        id: `${room}-${seen ? first.id : codeOf(secret, first.id)}`,
        room,
        firstAt: first.createdAt.toISOString(),
        lastAt: last.createdAt.toISOString(),
        count: list.length,
        tokens: list.reduce((sum, m) => sum + messageTokens(m), 0),
        messages: seen ? list.map((m) => ({ id: m.id, at: m.createdAt.toISOString(), memberId: listed.has(m.authorId) ? m.authorId : null, name: m.authorName, self: m.authorId === selfId, replyTo: m.replyToId, text: m.content })) : [],
      }];
    }),
  } satisfies WorldWaiting);
}

/** What happened since `since`, with an ID to tell each once. */
type Told = { id: string; event: LiveEvent }[];
type Source = (db: Database, since: Date, rights: Rights, selfId: string) => Promise<Told>;

/** Sending a message or staying silent is the decision itself, not a tool it used. */
const NOT_TOOLS = new Set(["sendReply", "sendMessage", "addReaction", "staySilent"]);
const VOICE = "voice:";

const SOURCES: Record<string, Source> = {
  messages: async (db, since, { open, room }, selfId) =>
    (await liveMessages(db, since))
      // Its own answers are told with the decision they come from.
      .filter((m) => m.author !== selfId)
      .map((m) => {
        const seen = open.has(m.channel);
        return { id: m.id, event: { kind: "message", id: seen ? m.id : room(m.id), at: m.at.toISOString(), room: room(m.channel), memberId: seen && m.listed ? m.author : null, name: seen && !m.listed ? m.name : null, replyTo: seen ? m.reply_to : null } };
      }),
  decisions: async (db, since, { open, room, told }) =>
    (await liveDecisions(db, since)).flatMap((d): Told => {
      const at = d.at.toISOString();
      const seen = open.has(d.channel);
      if (d.message.startsWith(VOICE)) return seen && d.listed && d.outcome === "replied" ? [{ id: d.id, event: { kind: "voice", at, memberId: d.author, channelId: d.channel } }] : [];
      const tools = (d.tools ?? []).filter((t) => !NOT_TOOLS.has(t.tool));
      return [
        ...tools.map((t, i) => ({ id: `${d.id}-${String(i)}`, event: { kind: "tool" as const, at, tool: t.tool, file: seen ? told(t.file) : null, room: seen ? d.channel : null } })),
        {
          id: d.id,
          event: {
            kind: "decision",
            message: seen ? d.message : room(d.message),
            at,
            room: room(d.channel),
            memberId: seen && d.listed ? d.author : null,
            outcome: d.outcome,
            reason: seen ? told(d.reason) : null,
            reply: d.link === null ? null : { id: seen ? d.sent : null, link: d.link, fallback: d.fallback === null ? null : fallbackWhy(d.fallback), costUsd: d.cost ?? 0, passUsd: d.pass },
          },
        },
      ];
    }),
  ai_usage: async (db, since) => {
    const [calls, summaries] = await Promise.all([liveCalls(db, since), liveSummaries(db, since)]);
    return [
      ...calls.map((c) => ({ id: c.id, event: { kind: "call" as const, at: c.at.toISOString(), task: c.task, link: c.link, fallback: c.fallback === null ? null : fallbackWhy(c.fallback), costUsd: c.cost, passUsd: c.pass } })),
      ...summaries.map((s) => ({ id: s.id, event: { kind: "summary" as const, at: s.at.toISOString(), memberId: s.member } })),
    ];
  },
  profile_facts: async (db, since, { open }) =>
    (await liveFragments(db, since)).map((f) => ({ id: f.id, event: { kind: "fragment", at: f.at.toISOString(), ref: f.ref, memberId: f.member, drawer: f.drawer, room: f.channel !== null && open.has(f.channel) ? f.channel : null } })),
  fact_operations: async (db, since) => (await liveTidy(db, since)).map(({ id, at, op, member, to, ref, drawer }) => ({ id, event: { kind: "tidy", at: at.toISOString(), op, memberId: member, to, ref, drawer } })),
  relationship_events: async (db, since) => (await liveRelations(db, since)).map((r) => ({ id: r.id, event: { kind: "relation", at: r.at.toISOString(), memberId: r.member, affinity: r.affinity, trust: r.trust } })),
  actions_log: async (db, since, { open }) => (await liveActions(db, since)).map((a) => ({ id: a.id, event: { kind: "tool", at: a.at.toISOString(), tool: a.tool, file: null, room: a.channel !== null && open.has(a.channel) ? a.channel : null } })),
  skills: async (db, since, { open, told }) =>
    (await liveSkills(db, since)).flatMap((k): Told => ((k.channel === null || open.has(k.channel)) && told(k.name) !== null ? [{ id: k.id, event: { kind: "skill", at: k.at.toISOString(), skillId: k.id, name: k.name, memberId: k.author } }] : [])),
  capability_gaps: async (db, since) => (await liveGaps(db, since)).map((g) => ({ id: g.id, event: { kind: "gap", at: g.at.toISOString(), wish: g.wish } })),
};
/** A minute at most between a change here and the page asking for the snapshot again. */
const isWorld = (type: string) => WORLD_CHANGES.has(type) || type === "releases" || type === "setting_changes";

export interface WorldLive {
  /** `push` gets what happens from now on, the bot's round first. */
  subscribe: (push: (events: LiveEvent[]) => void) => () => void;
}

/**
 * Tells the game what happens, as the desk screen's server does: a notification only names a table, so its new rows are
 * read again and their IDs remembered. One reading for every player, and none at all while nobody plays.
 */
export function worldLive(db: Database, deps: { live: Live; secret: string; onError: (err: unknown) => void }): WorldLive {
  const listeners = new Set<(events: LiveEvent[]) => void>();
  let running: { stop: () => void } | null = null;

  const start = () => {
    const startedAt = Date.now();
    // Per source, with the time it was told: forgotten once no reading can bring it back.
    const seen = new Map<string, number>();
    const timers = new Map<string, NodeJS.Timeout>();
    let present: Map<string, unknown> | null = null;
    let lastPass = "";
    let stopped = false;

    const publish = (events: LiveEvent[]) => {
      if (stopped || events.length === 0) return;
      const checked = liveEvents.parse(events);
      for (const push of listeners) push(checked);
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
    const poll = async (type: string) => {
      if (type === "members") {
        publish(await pollMembers());
        return;
      }
      const rights = await rightsNow(db, deps.secret);
      if (type === "bot_state") {
        const pass = await readPass(db, rights);
        // The bot also writes there what the game doesn't show.
        if (JSON.stringify(pass) === lastPass) return;
        lastPass = JSON.stringify(pass);
        publish([pass]);
        return;
      }
      const source = SOURCES[type];
      if (!source) return;
      const now = Date.now();
      const selfId = type === "messages" ? ((await readBotStateKey<Jobs>(db, "jobs"))?.selfId ?? "") : "";
      const rows = await source(db, new Date(Math.max(startedAt, now - LOOKBACK_MS)), rights, selfId);
      const fresh = rows.filter((r) => !seen.has(`${type} ${r.id}`));
      for (const r of fresh) seen.set(`${type} ${r.id}`, now);
      for (const [key, at] of seen) if (at < now - 2 * LOOKBACK_MS) seen.delete(key);
      publish(fresh.map((r) => r.event));
    };
    const schedule = (type: string) => {
      // The first of a burst sets the time: a busy channel never holds the rest back.
      if (timers.has(type)) return;
      timers.set(type, setTimeout(() => {
        timers.delete(type);
        if (type === "world") publish([{ kind: "world", at: new Date().toISOString() }]);
        else poll(type).catch(deps.onError);
      }, DEBOUNCE_MS));
    };
    const all = [...Object.keys(SOURCES), "bot_state", "members"];
    const unsubscribe = deps.live.subscribe((type) => {
      if (isWorld(type)) schedule("world");
      if (all.includes(type)) schedule(type);
    });
    const sweep = setInterval(() => {
      for (const type of all) schedule(type);
    }, SWEEP_MS);
    sweep.unref();
    schedule("members");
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
    subscribe: (push) => {
      listeners.add(push);
      running ??= start();
      rightsNow(db, deps.secret).then((rights) => readPass(db, rights)).then((pass) => {
        if (listeners.has(push)) push(liveEvents.parse([pass]));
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
