// What the « L'équipe » API sends. Shared by the server (which builds it) and the page.
import type { MeetingTurn, UnitId, UnitNoteKind, UnitNoteStatus, UnitTaskKind, UnitTaskStatus } from "@archive-9/core";

interface Person {
  id: string;
  name: string;
}

/** The meeting something comes from. */
export interface MeetingRef {
  id: string;
  at: string;
}

/** Something a unit was given to do. */
export interface TeamTask {
  id: string;
  unit: UnitId;
  kind: UnitTaskKind;
  /** « Rangement du dossier de Lou ». Only its kind when the viewer may not read the rest. */
  what: string;
  status: UnitTaskStatus;
  /** Who asked; null for the meeting's plan, and for what the viewer may not know. */
  by: Person | null;
  meeting: MeetingRef | null;
  /** Asked in DM or in a private channel: neither who nor what is told to the others. */
  hidden: "dm" | "channel" | null;
  why: string | null;
  createdAt: string;
  dueAt: string;
  startedAt: string | null;
  endedAt: string | null;
  result: string | null;
  /** Its affair in the journal: the day it is on. Null while it waits. */
  day: string | null;
}

/** One idea a unit keeps: of someone, of its days, or of how it works. */
export interface TeamNote {
  id: string;
  unit: UnitId;
  kind: UnitNoteKind;
  status: UnitNoteStatus;
  content: string;
  reason: string | null;
  about: Person | null;
  meeting: MeetingRef | null;
  /** What it replaces, or would. */
  before: string | null;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  endedAt: string | null;
  canRemove: boolean;
  /** A method in force: its numbers of the 24 h before it was written. */
  then: Figure[] | null;
}

export interface Figure {
  label: string;
  value: number;
}

/** A method or a trait that came, changed or went. */
export interface TeamChange {
  id: string;
  at: string;
  kind: "method" | "self";
  /** Null for something new. */
  before: string | null;
  /** Null for something taken away. */
  after: string | null;
  reason: string | null;
  /** Who accepted it, or took it away; null for the unit itself. */
  by: string | null;
}

export interface TeamChanges {
  rows: TeamChange[];
  more: boolean;
}

/** What a unit has to do, how it works and what it remembers. ARCHIVE-9 has its own pages for that. */
export interface TeamLife {
  tasks: TeamTask[];
  method: TeamNote[];
  proposed: TeamNote[];
  /** Who it is becoming, on top of a character that stays. */
  self: TeamNote[];
  memory: TeamNote[];
  /** How many earlier versions there are: read on demand. */
  past: { method: number; self: number };
  canDecide: boolean;
}

export interface TeamPastNotes {
  rows: TeamNote[];
  more: boolean;
}

/** A meeting in the list. */
export interface TeamMeetingRow {
  id: string;
  at: string;
  endedAt: string | null;
  status: "running" | "done" | "stopped";
  /** The member who called it; null for the evening's. */
  calledBy: Person | null;
  /** In the order they first spoke. */
  units: UnitId[];
  messages: number;
}

export interface TeamMeeting extends TeamMeetingRow {
  turns: MeetingTurn[];
  /** Who is about to speak, while it runs and when the bot says so. */
  next: UnitId | null;
  plan: { unit: UnitId; what: string; why: string; dueAt: string; task: TeamTask | null }[];
  /** What each took away from it. */
  notes: TeamNote[];
}

export interface TeamMeetingPage {
  rows: TeamMeetingRow[];
  more: boolean;
}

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
  /** Null for ARCHIVE-9. */
  life: TeamLife | null;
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
  /** The meeting being held. */
  meeting: string | null;
}
