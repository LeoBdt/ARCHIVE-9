import type { SqlClient } from "@archive-9/db";
import type { Context, MiddlewareHandler } from "hono";
import { setMetric, timing } from "hono/timing";
import { AsyncLocalStorage } from "node:async_hooks";

/** What one request spent in the database. */
interface SqlClock {
  queries: number;
  /** Queries running right now, and since when one has been. */
  running: number;
  since: number;
  /** Time with at least one query running: queries side by side count once. */
  ms: number;
}

const clocks = new AsyncLocalStorage<SqlClock>();
const TRACKED = Symbol("sql-timing");

/**
 * Every query sent through `client` is counted on the request that sent it.
 * A query's end is when postgres.js settles it, which is all drizzle waits for.
 */
export function trackQueries(client: SqlClient): void {
  const target = client as SqlClient & { [TRACKED]?: true };
  if (target[TRACKED]) return;
  target[TRACKED] = true;
  const unsafe = client.unsafe.bind(client);
  target.unsafe = ((...args: Parameters<SqlClient["unsafe"]>) => {
    const query = unsafe(...args);
    const clock = clocks.getStore();
    if (!clock) return query;
    clock.queries++;
    if (clock.running++ === 0) clock.since = performance.now();
    let done = false;
    const stop = () => {
      if (done) return;
      done = true;
      if (--clock.running === 0) clock.ms += performance.now() - clock.since;
    };
    // postgres.js settles a query through these two; wrapping them doesn't start it early.
    const settle = query as unknown as { resolve: (x: unknown) => void; reject: (x: unknown) => void };
    const { resolve, reject } = settle;
    settle.resolve = (x) => {
      stop();
      resolve(x);
    };
    settle.reject = (x) => {
      stop();
      reject(x);
    };
    return query;
  }) as SqlClient["unsafe"];
}

/** `Server-Timing` on every API answer: the total, then the time in SQL and how many queries. */
export function serverTiming(): MiddlewareHandler {
  const total = timing({ totalDescription: "total" });
  return async (c, next) => {
    const clock: SqlClock = { queries: 0, running: 0, since: 0, ms: 0 };
    await clocks.run(clock, () =>
      total(c, async () => {
        await next();
        const ms = clock.running > 0 ? clock.ms + performance.now() - clock.since : clock.ms;
        setMetric(c, "sql", ms, `${String(clock.queries)} ${clock.queries === 1 ? "query" : "queries"}`);
      }),
    );
  };
}

/** Times one step of a route; it shows next to the total in the browser. */
export async function step<T>(c: Context, name: string, work: () => Promise<T> | T): Promise<T> {
  const start = performance.now();
  try {
    return await work();
  } finally {
    setMetric(c, name, performance.now() - start);
  }
}

/** Same answer as `c.json`, with the time spent writing the JSON as its own step. */
export function timedJson(c: Context, value: unknown): Response {
  const start = performance.now();
  const body = JSON.stringify(value);
  setMetric(c, "json", performance.now() - start);
  return c.body(body, 200, { "content-type": "application/json" });
}
