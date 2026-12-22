import { createDb, getSiteRequest, type SiteRequest } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { pino } from "pino";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startRequestWorker, type RequestDeps } from "./requests.ts";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("a meeting asked from the site", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 3 });
  });
  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("opens it for whoever asked, and says why when it can't", async () => {
    const hold = vi.fn<RequestDeps["holdMeeting"]>().mockResolvedValueOnce({ ok: true, meetingId: "m1" }).mockResolvedValueOnce({ ok: false, reason: "l'équipe est déjà en réunion" });
    const ask = async () => {
      const [row] = await conn.client<{ id: string }[]>`insert into site_requests (kind, requester_id, payload) values ('unit_meeting', '1', '{}') returning id`;
      return row?.id ?? "";
    };
    const ids = [await ask(), await ask()];
    const stop = startRequestWorker({ db: conn.db, client: conn.client, log: pino({ level: "silent" }), holdMeeting: hold } as unknown as RequestDeps);
    let done: (SiteRequest | undefined)[] = [];
    await vi.waitFor(
      async () => {
        done = await Promise.all(ids.map((id) => getSiteRequest(conn.db, id)));
        expect(done.every((r) => r?.finishedAt)).toBe(true);
      },
      { timeout: 10_000, interval: 100 },
    );
    stop();
    expect(hold).toHaveBeenCalledWith("1");
    expect(done).toMatchObject([
      { status: "done", result: { meetingId: "m1" }, steps: [{ kind: "say" }] },
      { status: "failed", steps: [{ kind: "say", text: "Pas de réunion : l'équipe est déjà en réunion." }] },
    ]);
  }, 15_000);
});
