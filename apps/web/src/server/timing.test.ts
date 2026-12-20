import { createDb } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serverTiming, step, timedJson, trackQueries } from "./timing.ts";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("server timing", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    trackQueries(conn.client);
    trackQueries(conn.client);
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  const parse = (header: string | null) =>
    Object.fromEntries(
      (header ?? "").split(",").map((m) => {
        const [name = "", ...rest] = m.split(";");
        const fields = Object.fromEntries(rest.map((r) => [r.slice(0, r.indexOf("=")), r.slice(r.indexOf("=") + 1)]));
        return [name, { dur: Number(fields.dur), desc: fields.desc }];
      }),
    );

  it("counts each request's queries, side by side once", async () => {
    const app = new Hono();
    app.use("*", serverTiming());
    app.get("/slow", async (c) => {
      await Promise.all([conn.db.execute(sql`select pg_sleep(0.1)`), conn.db.execute(sql`select pg_sleep(0.1)`)]);
      const n = await step(c, "work", () => conn.db.execute(sql`select 1 as n`));
      return timedJson(c, { n: n[0]?.n });
    });
    app.get("/none", (c) => c.json({ ok: true }));
    app.get("/broken", async (c) => {
      await conn.db.execute(sql`select nope`).catch(() => null);
      return c.json({});
    });

    // Two requests at once: each sees only its own queries.
    const [slow, none] = await Promise.all([app.request("/slow"), app.request("/none")]);
    expect(await slow.json()).toEqual({ n: 1 });
    expect(slow.headers.get("content-type")).toBe("application/json");
    const t = parse(slow.headers.get("server-timing"));
    expect(Object.keys(t)).toEqual(["work", "json", "sql", "total"]);
    expect(t.sql?.desc).toBe('"3 queries"');
    // Two 100 ms sleeps in parallel: about 100 ms, not 200.
    expect(t.sql?.dur).toBeGreaterThanOrEqual(95);
    expect(t.sql?.dur).toBeLessThan(190);
    expect(t.total?.dur).toBeGreaterThanOrEqual(t.sql?.dur ?? 0);
    expect(parse(none.headers.get("server-timing")).sql?.desc).toBe('"0 queries"');
    expect(parse((await app.request("/broken")).headers.get("server-timing")).sql?.desc).toBe('"1 query"');
  });
});
