import type { UnitId } from "./units.ts";

/** What a unit can be given to do, now or later. The code runs them: a model only picks among these. */
export const UNIT_TASK_KINDS = ["read_channel", "tidy_dossier", "rewrite_report", "web_search", "health_check", "talk"] as const;
export type UnitTaskKind = (typeof UNIT_TASK_KINDS)[number];

/** Whose job each kind is. Null: anyone's, saying something in AGENTS at a given time. */
export const TASK_UNIT: Record<UnitTaskKind, UnitId | null> = {
  read_channel: 2,
  tidy_dossier: 3,
  rewrite_report: 4,
  web_search: 5,
  health_check: 8,
  talk: null,
};

/** order: a member asked; meeting: the evening's plan. */
export const UNIT_TASK_ORIGINS = ["order", "meeting"] as const;
export type UnitTaskOrigin = (typeof UNIT_TASK_ORIGINS)[number];

export const UNIT_TASK_STATUSES = ["waiting", "running", "done", "failed", "cancelled"] as const;
export type UnitTaskStatus = (typeof UNIT_TASK_STATUSES)[number];

/** What a task is about: a channel, someone's dossier, or a subject in plain words. */
export interface UnitTaskTarget {
  channelId?: string;
  memberId?: string;
  about?: string;
}

/**
 * memory: what it remembers of people and of its days; self: who it is becoming (tastes, opinions, mood,
 * friends and quarrels in the team), on top of a character that stays; method: how it works, read by its real job too.
 */
export const UNIT_NOTE_KINDS = ["memory", "self", "method"] as const;
export type UnitNoteKind = (typeof UNIT_NOTE_KINDS)[number];

/** proposed: a method that waits for an admin; dropped: by the unit, an admin, or replaced by another. */
export const UNIT_NOTE_STATUSES = ["proposed", "active", "refused", "dropped"] as const;
export type UnitNoteStatus = (typeof UNIT_NOTE_STATUSES)[number];

/**
 * What a unit's method reaches. It is added to its job's prompt, under the fixed rules: it can never
 * change its tools, its rights, its caps, its model, nor the shape of what it returns.
 * `admin`: what it touches lasts or concerns everyone, so an admin says yes first.
 */
export const METHOD_SCOPE: Record<Exclude<UnitId, 9>, { reaches: string; admin: boolean }> = {
  1: { reaches: "le tri : quand ARCHIVE-9 parle ou se tait", admin: true },
  2: { reaches: "l'analyse : ce qui devient un fragment", admin: true },
  3: { reaches: "le rangement : ce qui est fusionné, reformulé ou jeté", admin: true },
  4: { reaches: "les rapports et les cartes, réécrits à partir des mêmes fragments", admin: false },
  5: { reaches: "ses propres recherches et réponses", admin: false },
  6: { reaches: "ses propres réponses et documents", admin: false },
  7: { reaches: "ses phrases d'accueil", admin: false },
  8: { reaches: "ses propres explications", admin: false },
};

/** Its memory is read whole at each answer: about as long as its own rules, so who it is still weighs more. */
export const UNIT_MEMORY_CHARS = 2_500;
/** Who it is becoming: five ideas, next to a character sheet about as long. It only changes how it talks. */
export const UNIT_SELF_CHARS = 1_000;
/** Its method is added to a job's prompt at every call: a short paragraph next to that job's rules. */
export const UNIT_METHOD_CHARS = 600;
/** One note is one idea: twelve fit in its memory, five in its self, three in its method. */
export const UNIT_NOTE_CHARS = 200;

export const UNIT_NOTE_ROOM: Record<UnitNoteKind, number> = { memory: UNIT_MEMORY_CHARS, self: UNIT_SELF_CHARS, method: UNIT_METHOD_CHARS };

export interface MeetingTurn {
  unit: UnitId;
  text: string;
  at: string;
}

/** What the chief decided at the end, each line a task given to a unit. */
export interface MeetingPlanItem {
  unit: UnitId;
  kind: UnitTaskKind;
  target: UnitTaskTarget;
  why: string;
  dueAt: string;
  taskId: string | null;
}

/** A unit's day in numbers and facts, written by the code: what it reports from, and can't make up. */
export interface UnitDay {
  unit: UnitId;
  figures: { label: string; value: number }[];
  /** What went well or wrong, one sentence each: corrections of members, operations undone, failures. */
  signals: string[];
}
