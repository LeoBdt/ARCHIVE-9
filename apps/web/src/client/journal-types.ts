// What the journal API sends. Shared by the server (which builds it) and the page.

export const JOURNAL_KINDS = [
  "reply",
  "triage",
  "voice",
  "analysis",
  "summary",
  "vision",
  "reflection",
  "inquiry",
  "status",
  "code",
  "search",
  "page",
  "setting",
  "access",
  "system",
  "fragment",
  "error",
] as const;
export type JournalKind = (typeof JOURNAL_KINDS)[number];

export type JournalSection =
  | { t: "p"; h?: string; text: string }
  | { t: "code"; h?: string; text: string }
  | { t: "list"; h?: string; items: string[]; bad?: boolean }
  | { t: "lock"; text: string }
  | { t: "long"; h?: string; text: string }
  /** what, before ("" when there was none, "rien" for something new), after, why. */
  | { t: "changes"; h?: string; items: [string, string, string, string][] }
  /** who, what they said, verdict, why. */
  | { t: "feedback"; h?: string; items: [string, string, string, string][] }
  | { t: "raw"; h: string; text: string };

export type JournalHero =
  | { t: "convo"; who: string; whoId: string; avatar: string | null; where: string; at: string | null; ask: string; sent: string | null }
  | { t: "diff"; key: string; before: string; after: string }
  | { t: "text"; h: string; icon: "bulb" | "page" | "frag" | "voice" | "image" | "chat"; text: string };

export interface JournalCall {
  task: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  costUsd: number | null;
  /** exact: checked with OpenRouter afterwards; reported: as the answer said; estimated: our own price; null: unknown. */
  costSource: "exact" | "reported" | "estimated" | "free" | null;
  ok: boolean;
}

export interface JournalStep {
  kind: JournalKind;
  at: string;
  what: string;
  costUsd: number;
  model: string | null;
  durationMs: number | null;
  sections: JournalSection[];
}

/** One row of the journal: everything that shares a run, the main step last. */
export interface JournalAffair {
  key: string;
  at: string;
  kind: JournalKind;
  what: string;
  source: string;
  costUsd: number;
  /** A DM or a private channel the viewer may not read: only the outcome shows. */
  private: "dm" | "channel" | null;
  steps: JournalStep[];
  hero: JournalHero | null;
  facts: [string, string][] | null;
  calls: JournalCall[];
  /** The message it answered, on the site and on Discord. */
  messageId: string | null;
  discord: string | null;
}

export type JournalRow = Omit<JournalAffair, "steps" | "hero" | "facts" | "calls"> & { steps: { kind: JournalKind; what: string; source?: string }[] };

export interface JournalDay {
  day: string;
  today: string;
  first: string;
  rows: JournalRow[];
}
