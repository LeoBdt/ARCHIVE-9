import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { SiteRoute, siteWord } from "./site.ts";

const answers = vi.fn<() => Promise<Response>>();
const ok = (n: number) => () => Promise.resolve(Response.json({ n, more: true }));
const refused = (status: number) => () => Promise.resolve(new Response("{}", { status }));
const route = () => new SiteRoute("/api/x", z.object({ n: z.number() }), 60_000);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", answers);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  answers.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a route of the site", () => {
  it("is asked for at the first look, once however often it is read", async () => {
    answers.mockImplementation(ok(1));
    const r = route();
    expect(r.peek()).toBeNull();
    expect(answers).not.toHaveBeenCalled();
    expect([r.read().state, r.read().state]).toEqual(["loading", "loading"]);
    expect(await r.settled()).toEqual({ state: "ready", data: { n: 1 } });
    r.read();
    expect(answers).toHaveBeenCalledTimes(1);
  });

  it("is asked again once too old, the old answer shown meanwhile", async () => {
    answers.mockImplementation(ok(1));
    const r = route();
    await r.settled();
    answers.mockImplementation(ok(2));
    vi.advanceTimersByTime(60_000);
    expect(r.read().data).toEqual({ n: 1 });
    await vi.advanceTimersByTimeAsync(0);
    expect(r.read().data).toEqual({ n: 2 });
    expect(answers).toHaveBeenCalledTimes(2);
  });

  it("says it failed, and waits before asking again", async () => {
    answers.mockImplementation(refused(500));
    const r = route();
    expect((await r.settled()).state).toBe("failed");
    for (let i = 0; i < 20; i++) r.read();
    expect(answers).toHaveBeenCalledTimes(1);
    answers.mockImplementation(ok(3));
    vi.advanceTimersByTime(30_000);
    expect(await r.settled()).toEqual({ state: "ready", data: { n: 3 } });
  });

  it("fails the same way without network or with an unknown shape", async () => {
    answers.mockRejectedValueOnce(new TypeError("offline"));
    expect((await route().settled()).state).toBe("failed");
    answers.mockResolvedValueOnce(Response.json({ n: "one" }));
    expect((await route().settled()).state).toBe("failed");
  });

  it.each([[500, true], [401, false], [403, false], [404, false]])("after a %i, keeps what it had: %s", async (status, kept) => {
    answers.mockImplementation(ok(1));
    const r = route();
    await r.settled();
    answers.mockImplementation(refused(status));
    vi.advanceTimersByTime(60_000);
    r.read();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.peek() !== null).toBe(kept);
  });
});

it("says in French what is missing", () => {
  expect(siteWord({ state: "loading" })).toBe("Je vais le chercher…");
  expect(siteWord({ state: "failed" })).toBe("Je n'arrive pas à le lire pour l'instant.");
});
