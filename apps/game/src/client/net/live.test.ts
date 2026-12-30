import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { siteLive } from "./live.ts";

const AT = "2026-12-29T20:00:00.000Z";

class Stream extends EventTarget {
  static readonly CLOSED = 2;
  static opened: Stream[] = [];
  readyState = 1;
  readonly url: string;
  constructor(url: string) {
    super();
    this.url = url;
    Stream.opened.push(this);
  }
  tell(data: unknown) {
    this.dispatchEvent(new MessageEvent("events", { data: JSON.stringify(data) }));
  }
  drop(forGood: boolean) {
    this.readyState = forGood ? 2 : 0;
    this.dispatchEvent(new Event("error"));
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  Stream.opened = [];
  vi.stubGlobal("EventSource", Stream);
  vi.spyOn(console, "warn").mockReturnValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("what happens, from the site", () => {
  it("hands over what it knows and drops what it doesn't", () => {
    const events = vi.fn();
    siteLive.listen({ events, open: vi.fn() });
    const [stream] = Stream.opened;
    expect(stream?.url).toBe("/api/jeu/direct");
    stream?.tell([{ kind: "gap", at: AT, wish: true }]);
    stream?.tell([{ kind: "something new", at: AT }]);
    expect(events.mock.calls).toEqual([[[{ kind: "gap", at: AT, wish: true }]]]);
  });

  it("says each time it is connected, the first one included", () => {
    const open = vi.fn();
    siteLive.listen({ events: vi.fn(), open });
    const [stream] = Stream.opened;
    expect(open).not.toHaveBeenCalled();
    stream?.dispatchEvent(new Event("open"));
    expect(open).toHaveBeenCalledOnce();
    stream?.drop(false);
    expect(Stream.opened).toHaveLength(1);
    stream?.dispatchEvent(new Event("open"));
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("connects again when the browser gives up", () => {
    const open = vi.fn();
    siteLive.listen({ events: vi.fn(), open });
    Stream.opened[0]?.dispatchEvent(new Event("open"));
    Stream.opened[0]?.drop(true);
    vi.advanceTimersByTime(15_000);
    expect(Stream.opened).toHaveLength(2);
    Stream.opened[1]?.dispatchEvent(new Event("open"));
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("has no waiting room when the site says no, or says something else", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 404 })).mockResolvedValueOnce(Response.json({ at: AT })));
    expect(await siteLive.waiting()).toBeNull();
    expect(await siteLive.waiting()).toBeNull();
  });
});
