import type { SqlClient } from "@archive-9/db";
import type { StreamMessage } from "../shared/events.ts";
import { fold, LOOKBACK_MS, readCounts, readSource, SOURCES, SOURCES_BY_TABLE, withTotals, type FeedOptions, type Source } from "./feed.ts";

const DEBOUNCE_MS = 400;
/** An analysis writes its fragments one statement at a time: wait for the last one. */
const FRAGMENTS_DEBOUNCE_MS = 3000;
/** A missed notification (a reconnect, a long transaction) is caught by this pass. */
const SWEEP_MS = 60_000;
const SEEN_MAX = 5000;
const COUNTED = new Set(["fragment", "relation", "skill", "reply", "release"]);

export interface Watcher {
  subscribe: (listener: (message: StreamMessage) => void) => () => void;
  publish: (message: StreamMessage) => void;
  stop: () => void;
}

/**
 * Listens to the bot's `archive9` channel. A notification only names a table, so each one
 * reads that table's new rows again, and remembers their IDs to tell each event once.
 */
export async function startWatcher(sql: SqlClient, onError: (err: unknown) => void, startedAt = new Date(), options: FeedOptions = {}): Promise<Watcher> {
  const listeners = new Set<(message: StreamMessage) => void>();
  const seen = new Set<string>();
  const timers = new Map<Source, NodeJS.Timeout>();
  // A budget already spent when the screen starts is old news.
  for (const item of await readSource(sql, "budget", startedAt, 1, options)) seen.add(item.id);

  const publish = (message: StreamMessage) => {
    for (const listener of listeners) listener(message);
  };

  const poll = async (source: Source) => {
    const since = new Date(Math.max(startedAt.getTime(), Date.now() - LOOKBACK_MS[source]));
    const fresh = (await readSource(sql, source, since, 20, options)).filter((item) => !seen.has(item.id));
    for (const item of fresh) seen.add(item.id);
    for (const id of seen) {
      if (seen.size <= SEEN_MAX) break;
      seen.delete(id);
    }
    let events = fold(fresh);
    // The counts right after, for the screen to see a milestone.
    if (events.some((item) => COUNTED.has(item.event.kind))) events = withTotals(events, await readCounts(sql, options.timezone ?? "UTC"));
    for (const item of events) publish({ type: "event", event: item.event });
    if (events.length > 0) publish({ type: "refresh" });
  };

  const schedule = (source: Source) => {
    clearTimeout(timers.get(source));
    timers.set(
      source,
      setTimeout(() => {
        timers.delete(source);
        poll(source).catch(onError);
      }, source === "fragments" ? FRAGMENTS_DEBOUNCE_MS : DEBOUNCE_MS),
    );
  };

  const listening = await sql.listen("archive9", (payload) => {
    try {
      const { type } = JSON.parse(payload) as { type?: unknown };
      if (typeof type === "string") for (const source of SOURCES_BY_TABLE[type] ?? []) schedule(source);
    } catch (err) {
      onError(err);
    }
  });
  const sweep = setInterval(() => {
    for (const source of SOURCES) schedule(source);
  }, SWEEP_MS);
  sweep.unref();

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish,
    stop: () => {
      clearInterval(sweep);
      for (const timer of timers.values()) clearTimeout(timer);
      void listening.unlisten();
    },
  };
}
