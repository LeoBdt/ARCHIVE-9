import type { UnitId, UnitJob } from "@archive-9/core";
import { writeBotState, type Database } from "@archive-9/db";
import type { Logger } from "./logger.ts";

/** A job stays published this long at least: a triage takes under a second, less than an open page needs to ask again. */
export const SHOWN_MS = 3_000;

/** Work the site reads elsewhere (the analysis, voice, a meeting): only the units' own Discord status needs it. */
export interface HeldWork {
  kind: "read" | "voice" | "meeting";
  /** The server channels read, never a DM. */
  channelIds?: string[];
}

/** What one unit does now, and the last job it finished. */
export interface Doing {
  jobs: UnitJob[];
  held: HeldWork[];
  last: UnitJob | null;
}

/** Who works on what right now, for « L'équipe ». Publishing never holds the work back, nor breaks it. */
export class AtWork {
  private readonly jobs = new Set<UnitJob>();
  private writing = false;
  private changed = false;
  private readonly held = new Map<unknown, HeldWork & { unit: UnitId }>();
  private readonly last = new Map<UnitId, UnitJob>();
  private accounts: UnitId[] = [];
  private listener: (() => void) | null = null;

  private readonly db: Database;
  private readonly log: Logger;

  constructor(db: Database, log: Logger) {
    this.db = db;
    this.log = log;
    // What a stopped bot left there is over.
    this.publish();
  }

  /** What everyone does now, latest last. */
  current(): readonly UnitJob[] {
    return [...this.jobs];
  }

  /** The units at work, the ones held included. */
  working(): Set<UnitId> {
    return new Set([...[...this.jobs].map((j) => j.unit), ...[...this.held.values()].map((h) => h.unit)]);
  }

  doing(unit: UnitId): Doing {
    return { jobs: this.current().filter((j) => j.unit === unit), held: [...this.held.values()].filter((h) => h.unit === unit), last: this.last.get(unit) ?? null };
  }

  /** Told each time someone starts or stops. */
  onChange(listener: () => void): void {
    this.listener = listener;
  }

  /** The units with their own Discord account connected, for the site. */
  setAccounts(units: UnitId[]): void {
    this.accounts = units;
    this.publish();
  }

  /** Marks a unit at work under `key`, or no longer. */
  mark(unit: UnitId, key: unknown, on: boolean, work: HeldWork = { kind: unit === 7 ? "voice" : "read" }): void {
    if (on === this.held.has(key)) return;
    if (on) this.held.set(key, { unit, ...work });
    else this.held.delete(key);
    this.listener?.();
  }

  /** Runs `task` with the unit marked at work. */
  async hold<T>(unit: UnitId, task: () => Promise<T>, work?: HeldWork): Promise<T> {
    const key = {};
    this.mark(unit, key, true, work);
    try {
      return await task();
    } finally {
      this.mark(unit, key, false);
    }
  }

  /** Runs `task` with this job published meanwhile. */
  async during<T>(job: Omit<UnitJob, "since">, task: () => Promise<T>): Promise<T> {
    const started = Date.now();
    const entry: UnitJob = { ...job, since: new Date(started).toISOString() };
    this.jobs.add(entry);
    this.publish();
    try {
      return await task();
    } finally {
      const remove = () => {
        this.jobs.delete(entry);
        this.last.set(entry.unit, entry);
        this.publish();
      };
      const left = SHOWN_MS - (Date.now() - started);
      if (left > 0) setTimeout(remove, left).unref();
      else remove();
    }
  }

  /** One write at a time: changes made meanwhile go together in the next one. */
  private publish(): void {
    this.listener?.();
    this.changed = true;
    if (this.writing) return;
    this.writing = true;
    void (async () => {
      while (this.changed) {
        this.changed = false;
        await writeBotState(this.db, "units", { jobs: [...this.jobs], accounts: this.accounts }).catch((err: unknown) => {
          this.log.warn({ err }, "units state not published");
        });
      }
      this.writing = false;
    })();
  }
}

/** The same without anyone to tell (scripts, tests). */
export const during = <T>(atWork: AtWork | undefined, job: Omit<UnitJob, "since">, task: () => Promise<T>): Promise<T> => (atWork ? atWork.during(job, task) : task());
