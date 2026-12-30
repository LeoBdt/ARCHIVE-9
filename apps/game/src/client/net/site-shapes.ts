import "./no-eval.ts";
import { z } from "zod";

// What the game reads of each of the site's routes, and the shape its panels want it in. Only the fields used are checked: the site can add others.

const date = z.iso.datetime();
const ms = (at: string) => Date.parse(at);
const msOrNull = date.nullable().transform((at) => (at === null ? null : ms(at)));

/** /api/me */
export const meShape = z.object({ id: z.string() });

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

/** /api/systeme: OpenRouter's credit, and the limits as [name, value, origin] by area, in the site's order. */
export const systemShape = z
  .object({
    openrouter: z.object({ balanceUsd: z.number().nullable(), takenAt: date.nullable() }),
    limits: z.object({
      items: z.array(z.object({ area: z.string(), origin: z.string(), name: z.string(), value: z.string() })),
      areas: z.array(z.tuple([z.string(), z.string()])),
      origins: z.array(z.tuple([z.string(), z.string()])),
    }),
  })
  .transform(({ openrouter, limits }) => ({
    credit: openrouter,
    areas: limits.areas.map(([key, label]) => ({ key, label, list: limits.items.filter((l) => l.area === key).map((l): [name: string, value: string, origin: string] => [l.name, l.value, l.origin]) })),
    origins: new Map(limits.origins),
  }));

const STAMPS: Record<string, [text: string, style: string]> = { fact: ["FAIT", ""], probable_joke: ["POUR RIRE", ""], inference: ["DÉDUIT ?", "dashed"] };
/** /api/dossiers/:id: its fragments by drawer key, in the order they came. */
export const dossierShape = z
  .object({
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
  .transform(({ facts }) => {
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
    return Map.groupBy(cards, (card) => card.category);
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
