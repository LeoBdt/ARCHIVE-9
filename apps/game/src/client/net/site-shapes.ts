import "./no-eval.ts";
import { gravesOfDay } from "@archive-9/game-protocol/grave";
import { z } from "zod";

// What the game reads of each of the site's routes, and the shape its panels want it in. Only the fields used are checked: the site can add others.

const date = z.iso.datetime();
const ms = (at: string) => Date.parse(at);
const msOrNull = date.nullable().transform((at) => (at === null ? null : ms(at)));

const share = z.object({ used: z.number(), total: z.number() }).nullable();
/** /api/screen/machine: the host everything runs on. */
export const machineShape = z.object({ cpu: z.number().nullable(), memory: share, disk: share, temperature: z.number().nullable(), uptime: z.number().nullable(), services: z.array(z.object({ name: z.string(), ok: z.boolean() })) });

/** /api/jeu/cimetiere/:day, newest first. */
export const gravesShape = gravesOfDay.transform((day) => day.graves);

/** /api/me */
export const meShape = z.object({ id: z.string(), name: z.string().optional(), avatar: z.string().nullish(), isOwner: z.boolean().optional() });

/** /api/skills, by ID. Without their names: private channels' skills are in it, the snapshot leaves them out. */
export const skillsShape = z
  .array(z.object({ id: z.string(), kind: z.string(), authorId: z.string().nullable(), author: z.string().nullable(), uses: z.number(), createdAt: date }))
  .transform((skills) => new Map(skills.map((k) => [k.id, { kind: k.kind, authorId: k.authorId, author: k.author ?? "quelqu'un", uses: k.uses, at: ms(k.createdAt) }])));

const KINDS = ["core", "site", "screen"];
/** /api/versions, newest first, only the sides the house of chronicles has a lectern for. */
export const versionsShape = z
  .array(
    z.object({
      kind: z.string(),
      label: z.string(),
      sha: z.string(),
      comment: z.string().nullable(),
      items: z.array(z.object({ text: z.string(), type: z.string().optional() })),
      commits: z.array(z.object({ sha: z.string(), title: z.string() })),
      createdAt: date,
    }),
  )
  .transform((all) => all.filter((r) => KINDS.includes(r.kind)).sort((a, b) => ms(b.createdAt) - ms(a.createdAt)));

/** /api/systeme: OpenRouter's credit, the Token Pass's past windows and tasks, and the limits as [name, value, origin] by area, in the site's order. */
export const systemShape = z
  .object({
    openrouter: z.object({ balanceUsd: z.number().nullable(), takenAt: date.nullable() }),
    pass: z
      .object({
        projectedShare: z.number().nullable(),
        windows: z.array(z.object({ startedAt: date, endsAt: date.nullable(), open: z.boolean(), usedUsd: z.number().nullable(), limitUsd: z.number().nullable(), calls: z.number(), fullAt: date.nullable(), fallbacks: z.number().nullable() })),
        byTask: z.array(z.object({ task: z.string(), passCalls: z.number(), passUsd: z.number(), fallbacks: z.number(), costUsd: z.number() })),
      })
      .nullable(),
    limits: z.object({
      items: z.array(z.object({ area: z.string(), origin: z.string(), name: z.string(), value: z.string() })),
      areas: z.array(z.tuple([z.string(), z.string()])),
      origins: z.array(z.tuple([z.string(), z.string()])),
    }),
  })
  .transform(({ openrouter, pass, limits }) => ({
    credit: openrouter,
    pass,
    areas: limits.areas.map(([key, label]) => ({ key, label, list: limits.items.filter((l) => l.area === key).map((l): [name: string, value: string, origin: string] => [l.name, l.value, l.origin]) })),
    origins: new Map(limits.origins),
  }));

const texts = z.array(z.string());
/** /api/esprit: what each version of its mind says, by version, and members' feedback. */
export const mindShape = z
  .object({
    history: z.array(z.object({ version: z.number(), createdAt: date, state: z.object({ mood: z.string(), notes: z.string(), resolutions: texts.default([]), opinions: texts, runningJokes: texts }) })),
    pending: z.array(z.object({ author: z.string(), content: z.string(), about: z.string().nullable(), source: z.string(), createdAt: date })),
    reviewed: z.array(z.object({ author: z.string(), content: z.string(), about: z.string().nullable(), source: z.string(), createdAt: date, verdict: z.string().nullable(), verdictReason: z.string().nullable(), reviewedLabel: z.number().nullable(), reviewedAt: date })),
  })
  .transform(({ history, pending, reviewed }) => ({ history, versions: new Map(history.map((v) => [v.version, v.state])), pending, reviewed }));

/** Which change of a bond: the snapshot and the site tell the same ones, by this. */
export const moveKey = (m: { memberId: string; createdAt: string; affinityDelta: number; trustDelta: number }) => [m.memberId, m.createdAt, m.affinityDelta, m.trustDelta].join(" ");
/** /api/relations: what it feels for each person, and why each change of the week. */
export const relationsShape = z
  .object({
    people: z.array(z.object({ id: z.string(), feeling: z.string().nullable() })),
    moves: z.array(z.object({ memberId: z.string(), affinityDelta: z.number(), trustDelta: z.number(), reason: z.string(), sourceMessageId: z.string().nullable(), createdAt: date })),
  })
  .transform(({ people, moves }) => ({ feelings: new Map(people.map((p) => [p.id, p.feeling])), moves: new Map(moves.map((m) => [moveKey(m), { reason: m.reason, sourceMessageId: m.sourceMessageId }])) }));

const STAMPS: Record<string, [text: string, style: string]> = { fact: ["FAIT", ""], probable_joke: ["POUR RIRE", ""], inference: ["DÉDUIT ?", "dashed"] };
/** /api/dossiers/:id: its fragments by drawer key, in the order they came, and what heads it. */
export const dossierShape = z
  .object({
    tagline: z.string().nullable(),
    firstSeenAt: date,
    /** Null for the server's own. */
    stats: z.object({ peers: z.array(z.object({ name: z.string(), n: z.number() })) }).nullable(),
    facts: z.array(
      z.object({
        ref: z.string(),
        category: z.string(),
        nature: z.string(),
        confidence: z.number(),
        content: z.string(),
        reportedByName: z.string().nullable(),
        sourceMessageId: z.string().nullable(),
        source: z.string().nullable(),
        number: z.number(),
        createdAt: date,
      }),
    ),
  })
  .transform(({ facts, tagline, firstSeenAt, stats }) => {
    const cards = facts
      .sort((a, b) => a.number - b.number)
      .map((f) => ({
        category: f.category,
        ref: f.ref,
        text: f.content,
        /** The stamp, and its class. */
        nat: STAMPS[f.nature] ?? ([f.reportedByName ? `SELON ${f.reportedByName.toUpperCase()}` : "RAPPORTÉ", ""] as [string, string]),
        /** Out of 5, like the site. */
        conf: Math.max(0, Math.min(5, Math.round(f.confidence * 5))),
        at: ms(f.createdAt),
        messageId: f.sourceMessageId,
        /** The message on Discord. */
        link: f.source?.startsWith("https://discord.com/channels/") ? f.source : null,
      }));
    return {
      drawers: Map.groupBy(cards, (card) => card.category),
      top: { tagline, since: ms(firstSeenAt), peers: (stats?.peers ?? []).slice(0, 3).map((p): [name: string, n: number] => [p.name, p.n]) },
    };
  });

/** /api/messages/:id: the channel it was written in. The site also names a channel whose messages it hides: that name stops here. */
export const placeShape = z
  .object({ found: z.boolean(), hidden: z.boolean().optional(), isDm: z.boolean().optional(), channelName: z.string().nullable().optional() })
  .transform((m) => ({ place: m.found && m.hidden === false && m.isDm === false ? (m.channelName ?? null) : null }));

/** /api/waiting: the board of appointments. Not `conversations`, `voice` nor `catchup`: they can name a private channel. */
export const waitingShape = z.object({
  rules: z.object({ tickMs: z.number(), finishedAfterMs: z.number(), maxWaitMs: z.number(), settleMs: z.number(), fullTokens: z.number(), embedBatch: z.number() }),
  reflection: z.object({ at: msOrNull, kind: z.enum(["midday", "evening"]).nullable(), hour: z.number(), eveningAt: msOrNull }),
  tidy: z.object({ items: z.array(z.object({ name: z.string(), facts: z.number(), changed: z.boolean(), tidiedAt: msOrNull })), changed: z.number(), older: z.number() }),
  redo: z.array(z.object({ name: z.string(), corrected: z.number(), removed: z.number() })),
  vectors: z.number().nullable(),
  requests: z.array(z.object({ id: z.string(), label: z.string(), by: z.object({ name: z.string() }).transform((by) => by.name), at: date.transform(ms), status: z.string() })),
  cooling: z.array(z.object({ id: z.string(), reason: z.string(), until: date.transform(ms) })),
});

/** A game card shows a paragraph or a list: the site's other blocks become one of the two. What the models received and gave back stays on the site. */
export type JournalBlock = { t: "p"; h?: string; text: string } | { t: "list"; h?: string; items: string[] };
const four = z.tuple([z.string(), z.string(), z.string(), z.string()]);
const title = { h: z.string().optional() };
const block = z.union([
  z.object({ t: z.enum(["p", "code", "long"]), ...title, text: z.string() }).transform((s): JournalBlock[] => [{ t: "p", h: s.h, text: s.text }]),
  z.object({ t: z.literal("lock"), text: z.string() }).transform((s): JournalBlock[] => [{ t: "p", text: s.text }]),
  z.object({ t: z.literal("list"), ...title, items: z.array(z.string()) }).transform((s): JournalBlock[] => [{ t: "list", h: s.h, items: s.items }]),
  z
    .object({ t: z.literal("changes"), ...title, items: z.array(four) })
    .transform((s): JournalBlock[] => [{ t: "list", h: s.h, items: s.items.map(([what, from, to, why]) => `${what} : ${from === "" || from === "rien" ? to : `${from} → ${to}`}${why ? ` (${why})` : ""}`) }]),
  z
    .object({ t: z.literal("feedback"), ...title, items: z.array(four) })
    .transform((s): JournalBlock[] => [{ t: "list", h: s.h, items: s.items.map(([who, said, verdict, why]) => `${who} : ${said} · ${verdict}${why ? ` (${why})` : ""}`) }]),
  z.object({ t: z.string() }).transform((): JournalBlock[] => []),
]);

const affairFields = {
  key: z.string(),
  at: date.transform(ms),
  kind: z.string(),
  what: z.string(),
  source: z.string(),
  costUsd: z.number(),
  passUsd: z.number(),
  via: z.enum(["pass", "openrouter", "fallback"]).nullable(),
  private: z.enum(["dm", "channel"]).nullable(),
  messageId: z.string().nullable(),
};

/** /api/journal: the day's affairs, newest first. */
export const journalShape = z.object({ day: z.string(), rows: z.array(z.object({ ...affairFields, steps: z.array(z.object({ kind: z.string(), what: z.string() })) })) });
export type JournalPage = z.infer<typeof journalShape>;

const hero = z.discriminatedUnion("t", [
  z.object({ t: z.literal("convo"), who: z.string(), whoId: z.string(), at: msOrNull, ask: z.string(), sent: z.string().nullable() }).transform(({ who, whoId, at, ask, sent }) => ({ talk: { who, whoId, at, ask, sent } })),
  z.object({ t: z.literal("diff"), key: z.string(), before: z.string(), after: z.string() }).transform((h) => ({ block: { t: "p" as const, h: h.key, text: `${h.before} → ${h.after}` } })),
  z.object({ t: z.literal("text"), h: z.string(), text: z.string() }).transform((h) => ({ block: { t: "p" as const, h: h.h, text: h.text } })),
]);

/** /api/journal/affair: one of them whole. */
export const affairShape = z.object({
  ...affairFields,
  hero: hero.nullable(),
  steps: z.array(z.object({ kind: z.string(), at: date.transform(ms), what: z.string(), costUsd: z.number(), sections: z.array(block).transform((all) => all.flat()) })),
  calls: z.array(
    z.object({
      task: z.string(),
      model: z.string(),
      inputTokens: z.number(),
      outputTokens: z.number(),
      durationMs: z.number(),
      costUsd: z.number().nullable(),
      costSource: z.string().nullable(),
      passUsd: z.number().nullable(),
      fallback: z.string().nullable(),
    }),
  ),
});
export type JournalCase = z.infer<typeof affairShape>;
