// What « En attente » gets from the server. Shared by both sides.

export interface WaitingMessage {
  id: string;
  at: string;
  authorId: string;
  name: string;
  avatar: string | null;
  content: string;
}

export type WaitKind = "done" | "open" | "long" | "busy" | "reflection";

export interface WaitingConversation {
  id: string;
  where: string;
  /** A DM or private channel the viewer may not read: only its size shows. */
  hidden: boolean;
  people: string[];
  firstAt: string;
  lastAt: string;
  messages: WaitingMessage[];
  count: number;
  /** When and why it gets read, by the jobs' own rules. */
  plan: {
    kind: WaitKind;
    at: string;
    /** Messages read then. */
    read: number;
    /** For an ongoing one: when it counts as finished if nobody writes. */
    quietAt: string | null;
    /** Read in the analysis running now. */
    reading: boolean;
    /** Waits for the catch-up, which holds the analysis. */
    afterCatchUp: boolean;
  };
}

/** The packet being analysed; its messages count as read once its answer is applied. */
export interface WaitingPacket {
  index: number;
  of: number;
  messages: number;
  since: string;
  /** How long it should take, at the pace of the last 24 h; null without a measure. */
  expectedMs: number | null;
}

export interface WaitingCatchUp {
  channel: string;
  requester: string;
  via: "discord" | "site";
  startedAt: string;
  phase: "archivage" | "attente" | "analyse";
  found: number;
  stored: number;
  total: number;
  analysed: number;
  facts: number;
  costUsd: number;
  capUsd: number;
  waitingSince: string | null;
  analysingSince: string | null;
  packet: WaitingPacket | null;
  /** At the pace of what it read so far; before that, at the pace its first packet should take. */
  endsAt: string | null;
}

export interface WaitingPerson {
  memberId: string;
  name: string;
  avatar: string | null;
}

export interface WaitingView {
  now: string;
  /** The bot published its state in the last half hour. */
  online: boolean;
  /** The jobs' rules, from the code. */
  rules: { tickMs: number; finishedAfterMs: number; maxWaitMs: number; settleMs: number; memberThreshold: number; embedBatch: number };
  /** The next pass, null until the bot said where its grid is. */
  next: string | null;
  step: string | null;
  stepSince: string | null;
  pause: { until: string; reason: "budget" | "failure" } | null;
  budget: { spentUsd: number; capUsd: number };
  /** The analysis running now. */
  analysis: { packet: WaitingPacket | null; read: number } | null;
  catchup: WaitingCatchUp | null;
  /** Someone with enough messages waiting that ongoing conversations get read. */
  busy: { name: string; count: number } | null;
  conversations: WaitingConversation[];
  /** More messages wait than the page reads. */
  more: boolean;
  reflection: {
    /** The pass of the evening reflection, and the hour it waits for. */
    at: string | null;
    hour: number;
    midday: { at: string; label: number; previous: number | null } | null;
  };
  tidy: {
    items: (WaitingPerson & { facts: number; changed: boolean; tidiedAt: string | null })[];
    /** Why they are listed: changed since their last tidy, or the longest unread. */
    changed: number;
    older: number;
    /** The last evening tidy: dossiers read (out of those listed, when the bot still knows) and what it did. */
    last: {
      at: string;
      dossiers: number;
      of: number | null;
      budgetReached: boolean;
      removed: number;
      moved: number;
      rewritten: number;
      drawers: number;
      waiting: number;
    } | null;
  };
  redo: (WaitingPerson & { corrected: number; removed: number })[];
  /** Fragments without a vector, or null without the vector store. */
  vectors: number | null;
  requests: { id: string; label: string; by: WaitingPerson; at: string; status: string }[];
  voice: { channel: string; waiting: (WaitingPerson & { since: string })[] } | null;
  cooling: { id: string; reason: string; until: string }[];
}
