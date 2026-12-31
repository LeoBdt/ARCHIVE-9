// What « En attente » gets from the server. Shared by both sides.

/** The steps of a pass, in the order the jobs run them (PASS_STEPS in core). */
export type PassStep = "purge" | "vecteurs" | "résumés" | "analyse" | "réflexion" | "rangement";
export interface PassStepDone {
  ms: number;
  note: string;
  held?: "pause" | "catchup";
  endedAt?: string;
  read?: { messages: number; facts: number; failed: boolean };
}

export interface WaitingMessage {
  id: string;
  at: string;
  authorId: string;
  name: string;
  avatar: string | null;
  content: string;
}

export type WaitKind = "done" | "open" | "long" | "full" | "reflection" | "catchup" | "order";

export interface WaitingConversation {
  /** Tells it apart in the list; a code when hidden. */
  id: string;
  where: string;
  /** A DM or private channel the viewer may not read: only its size shows. */
  hidden: boolean;
  people: string[];
  firstAt: string;
  lastAt: string;
  messages: WaitingMessage[];
  count: number;
  /** What it weighs for the analysis, in estimated tokens. */
  tokens: number;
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
  /** Estimated; null from a bot before lot 14. */
  tokens: number | null;
  since: string;
  /** How long it should take, at the pace of the last 24 h; null without a measure. */
  expectedMs: number | null;
}

export interface WaitingCatchUp {
  /** Null for a private channel the viewer may not see. */
  channel: string | null;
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
  rules: { tickMs: number; finishedAfterMs: number; maxWaitMs: number; settleMs: number; fullTokens: number; embedBatch: number; purgeEveryMs: number };
  /** The next pass, null until the bot said where its grid is. */
  next: string | null;
  step: string | null;
  stepSince: string | null;
  /** The pass running now, step by step. */
  pass: {
    startedAt: string;
    reflection: "midday" | "evening" | null;
    steps: Partial<Record<PassStep, PassStepDone>>;
    /** What the running reflection rereads; avis (opinions on its caboche) only in the evening. */
    reflectionReads?: { messages: number; conversations: number; facts: number; feedback: number | null };
    /** The stage the reflection is at, among the stages this run goes through. */
    reflectionStage?: { stage: "rassembler" | "enquête" | "réfléchir" | "écrire"; stages: ("rassembler" | "enquête" | "réfléchir" | "écrire")[] };
    /** The dossier the evening tidy is on. */
    tidy?: { index: number; of: number; since: string; name: string };
  } | null;
  /** The pass before, for one line: the rest is in the Journal. */
  lastPass: { at: string; ms: number } | null;
  /** The analysis that just ended, in this pass or the last: shown a few seconds as « terminé ». Null when it read nothing. */
  analysisDone: { endedAt: string; messages: number; facts: number; failed: boolean } | null;
  /** The pass that runs the next purge, null from a bot that doesn't say. */
  purgeAt: string | null;
  pause: { until: string; reason: "budget" | "failure" } | null;
  budget: { spentUsd: number; capUsd: number };
  /** The analysis running now. */
  analysis: { packet: WaitingPacket | null; read: number } | null;
  catchup: WaitingCatchUp | null;
  conversations: WaitingConversation[];
  /** More messages wait than the page reads. */
  more: boolean;
  reflection: {
    /** The pass of the next reflection, midday or evening, and the hour it waits for. */
    at: string | null;
    kind: "midday" | "evening" | null;
    hour: number;
    /** The evening one's pass: the tidy follows it. */
    eveningAt: string | null;
  };
  tidy: {
    items: (WaitingPerson & { facts: number; changed: boolean; tidiedAt: string | null })[];
    /** Why they are listed: changed since their last tidy, or the longest unread. */
    changed: number;
    older: number;
  };
  redo: (WaitingPerson & { corrected: number; removed: number })[];
  /** Fragments without a vector, or null without the vector store. */
  vectors: number | null;
  requests: { id: string; label: string; by: WaitingPerson; at: string; status: string }[];
  voice: { channel: string; waiting: (WaitingPerson & { since: string })[] } | null;
  cooling: { id: string; reason: string; until: string }[];
}
