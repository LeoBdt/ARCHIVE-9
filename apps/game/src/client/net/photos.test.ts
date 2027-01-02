import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEVTOOLS } from "../game/engine/boot.js";
import { photoDone, photoOf } from "./photos.ts";

const BOT = { id: "100000000000000001", avatar: "a_3f1c" };

/** The pictures asked for, in order: each comes, or doesn't, when the test says so. */
let asked: { src: string; crossOrigin?: string; onload?: () => void; onerror?: () => void }[];
beforeEach(() => {
  vi.useFakeTimers();
  asked = [];
  vi.stubGlobal("Image", function (this: (typeof asked)[number]) {
    asked.push(this);
  });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ drawImage: () => undefined, fillRect: () => undefined }), toDataURL: () => "data:image/png;base64,AA" }) });
});
afterEach(() => {
  photoDone(BOT.id);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const settle = () => vi.advanceTimersByTimeAsync(0);

describe("a Discord picture", () => {
  it("is asked for once, still, from a page that may read it, then kept", async () => {
    expect(photoOf(BOT)).toBeUndefined();
    expect(photoOf(BOT)).toBeUndefined();
    expect(asked).toMatchObject([{ src: "https://cdn.discordapp.com/avatars/100000000000000001/a_3f1c.png?size=128", crossOrigin: "anonymous" }]);
    asked[0]?.onload?.();
    await settle();
    expect(photoOf(BOT)).toMatchObject({ canvas: { width: 128, height: 128 }, url: "data:image/png;base64,AA" });
    expect(asked).toHaveLength(1);
  });

  it("isn't asked for when they have none", () => {
    expect(photoOf({ id: BOT.id, avatar: null })).toBeNull();
    expect(photoOf({ id: BOT.id })).toBeNull();
    expect(asked).toHaveLength(0);
  });

  it("that can't be read is asked for again a minute later, then less and less often", async () => {
    photoOf(BOT);
    asked[0]?.onerror?.();
    await settle();
    expect(photoOf(BOT)).toBeNull();
    await vi.advanceTimersByTimeAsync(59_000);
    photoOf(BOT);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    // Still none to show while it is asked for again.
    expect(photoOf(BOT)).toBeNull();
    expect(asked).toHaveLength(2);
    asked[1]?.onerror?.();
    await settle();
    await vi.advanceTimersByTimeAsync(119_000);
    photoOf(BOT);
    expect(asked).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1_000);
    photoOf(BOT);
    asked[2]?.onload?.();
    await settle();
    expect(photoOf(BOT)).not.toBeNull();
  });

  it("counts as missing when it takes too long", async () => {
    photoOf(BOT);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(photoOf(BOT)).toBeNull();
  });

  it("gives way to the new one, and a late old one changes nothing", async () => {
    photoOf(BOT);
    expect(photoOf({ ...BOT, avatar: "bbbb" })).toBeUndefined();
    expect(asked[1]?.src).toContain("/bbbb.png");
    asked[0]?.onload?.();
    await settle();
    expect(photoOf({ ...BOT, avatar: "bbbb" })).toBeUndefined();
  });

  it("comes from the page's own files on a made-up server", () => {
    Object.assign(DEVTOOLS, { photo: (avatar: string) => `/pictures/${avatar}` });
    photoOf(BOT);
    Object.assign(DEVTOOLS, { photo: null });
    expect(asked[0]?.src).toBe("/pictures/a_3f1c");
  });
});
