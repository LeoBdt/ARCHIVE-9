import type { UnitJob } from "@archive-9/core";
import { writeBotState, type Database } from "@archive-9/db";
import type { Logger } from "./logger.ts";

/** A job stays published this long at least: a triage takes under a second, less than an open page needs to ask again. */
export const SHOWN_MS = 3_000;

/** Who works on what right now, for « L'équipe ». Publishing never holds the work back, nor breaks it. */
export class AtWork {
  private readonly jobs = new Set<UnitJob>();
  private writing = false;
  private changed = false;

  private readonly db: Database;
  private readonly log: Logger;

  constructor(db: Database, log: Logger) {
    this.db = db;
    this.log = log;
    // What a stopped bot left there is over.
    this.publish();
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
        this.publish();
      };
      const left = SHOWN_MS - (Date.now() - started);
      if (left > 0) setTimeout(remove, left).unref();
      else remove();
    }
  }

  /** One write at a time: changes made meanwhile go together in the next one. */
  private publish(): void {
    this.changed = true;
    if (this.writing) return;
    this.writing = true;
    void (async () => {
      while (this.changed) {
        this.changed = false;
        await writeBotState(this.db, "units", { jobs: [...this.jobs] }).catch((err: unknown) => {
          this.log.warn({ err }, "units state not published");
        });
      }
      this.writing = false;
    })();
  }
}

/** The same without anyone to tell (scripts, tests). */
export const during = <T>(atWork: AtWork | undefined, job: Omit<UnitJob, "since">, task: () => Promise<T>): Promise<T> => (atWork ? atWork.during(job, task) : task());
