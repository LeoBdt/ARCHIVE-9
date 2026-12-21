// What the « L'équipe » API sends. Shared by the server (which builds it) and the page.
import type { UnitId } from "@archive-9/core";

/** One thing a unit did. */
export interface TeamWork {
  at: string;
  what: string;
  /** Its affair in the journal, and that affair's day; null when it has none. */
  key: string | null;
  day: string;
  /** It failed, or was refused. */
  bad?: boolean;
}

export interface TeamUnit {
  id: UnitId;
  /** Everything since `from`, latest first. */
  works: TeamWork[];
  /** Four numbers of the same span: the value, then its label. */
  figures: [string, string][];
  /** The model that answered last; the chain's first one when none did. */
  model: string | null;
  /** Its cap, in OpenRouter credit. `stops`: past it, the unit waits; the others go on with free models. */
  cap: { label: string; spentUsd: number; capUsd: number; stops: boolean; freeAt: string | null } | null;
  /** What it took from the Token Pass. */
  passUsd: number;
}

export interface TeamView {
  /** Start of the first half hour shown: 48 of them, up to now. */
  from: string;
  units: TeamUnit[];
}

/** What changes by the second, asked again on its own. */
export interface TeamNow {
  now: string;
  /** The bot stopped giving news since then. */
  offlineSince: string | null;
  /** On pause since then: replies, triage, web and voice stop, the rest goes on. */
  pausedSince: string | null;
  jobs: { unit: UnitId; what: string; since: string }[];
  /** Those with their own Discord account connected; ARCHIVE-9 always. */
  accounts: UnitId[];
}
