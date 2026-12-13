// What « En attente » gets from the server. Shared by both sides.

export interface WaitingMessage {
  id: string;
  at: string;
  authorId: string;
  name: string;
  avatar: string | null;
  content: string;
}

export interface WaitingConversation {
  id: string;
  where: string;
  /** A DM or private channel the viewer may not read: only its size shows. */
  hidden: boolean;
  people: string[];
  lastAt: string;
  /** Nobody wrote for 15 minutes: the next pass takes it. */
  done: boolean;
  messages: WaitingMessage[];
  count: number;
}

export interface WaitingCatchUp {
  channelId: string;
  channel: string;
  asked: number;
  requesterId: string;
  requester: string;
  via: "discord" | "site";
  startedAt: string;
  phase: "archivage" | "attente" | "analyse" | "fini";
  total: number;
  analysed: number;
  facts: number;
  costUsd: number;
  capUsd: number;
  finishedAt: string | null;
}

export interface WaitingView {
  now: string;
  /** The bot published its state in the last half hour. */
  online: boolean;
  jobs: { nextTickAt: string; tickMs: number; step: string | null; stepSince: string | null; analysisRetryAt: string | null; reflectionRetryAt: string | null } | null;
  analysis: { ready: number; waiting: number; spentUsd: number; capUsd: number; more: boolean };
  reflection: { at: string; last: { label: number; previous: number | null; at: string } | null; tidy: number };
  summaries: number;
  /** Fragments without a vector, or null without the vector store. */
  vectors: number | null;
  catchup: WaitingCatchUp | null;
  skills: { id: string; label: string; by: string; at: string; status: string }[];
  conversations: WaitingConversation[];
  tidy: { memberId: string; name: string; facts: number; changed: boolean; tidiedAt: string | null }[];
  redo: { memberId: string; name: string }[];
  requests: { id: string; label: string; by: string; at: string; status: string }[];
  voice: { channel: string; speaking: boolean; waiting: { name: string; since: string }[] } | null;
  cooling: { id: string; reason: string; until: string }[];
}
