import { toLook } from "@archive-9/game-protocol/look";
import { PORTRAIT_WAIT_MS, type PortraitState } from "@archive-9/game-protocol/portrait";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultPicture, pictureUrl, readPortrait, sendPortrait } from "./portrait.ts";

const LOOK = toLook({ skin: "#e0ac85" });
const state = (answer: PortraitState["answer"], avatar = "3f1c"): PortraitState => ({ avatar, cap: false, answer });
const answer = (name: "waiting" | "ok" | "cap") => ({ state: name, subject: null, says: null, look: null });

let calls: [string, string][];
let answers: unknown[];
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  calls = [];
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    calls.push([init.method ?? "GET", typeof init.body === "string" ? init.body : url]);
    const next = answers.length > 1 ? answers.shift() : answers[0];
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next instanceof Response ? next.clone() : new Response(JSON.stringify(next)));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const send = async () => {
  const sent = sendPortrait("3f1c", LOOK);
  await vi.advanceTimersByTimeAsync(PORTRAIT_WAIT_MS + 5_000);
  return sent;
};

describe("a picture shown to the model", () => {
  it("leaves by its name, once, and waits for the answer", async () => {
    answers = [state(answer("waiting")), state(answer("waiting")), new Error("lost"), state({ ...answer("ok"), says: "Lui." })];
    expect(await send()).toMatchObject({ state: "ok", says: "Lui." });
    expect(calls.map(([method]) => method)).toEqual(["POST", "GET", "GET", "GET"]);
    expect(JSON.parse(calls[0]?.[1] ?? "")).toEqual({ avatar: "3f1c", look: LOOK });
  });

  it("gives up after a while, or at once when nothing answers", async () => {
    answers = [state(answer("waiting"))];
    expect(await send()).toMatchObject({ state: "down" });
    for (const wrong of [new Error("down"), new Response("{}", { status: 403 }), { answer: "yes" }]) {
      calls = [];
      answers = [wrong];
      expect(await send()).toMatchObject({ state: "down" });
      expect(calls).toHaveLength(1);
    }
  });

  it("says the budget is spent, and that the picture changed meanwhile", async () => {
    answers = [state(answer("cap"))];
    expect(await send()).toMatchObject({ state: "cap" });
    answers = [state(answer("waiting")), state(null, "bbbb")];
    expect(await send()).toMatchObject({ state: "gone" });
  });

  it("isn't offered when the site can't say", async () => {
    answers = [new Response("{}", { status: 404 })];
    expect(await readPortrait()).toBeNull();
    answers = [state(null)];
    expect(await readPortrait()).toEqual(state(null));
    expect(calls.every(([method]) => method === "GET")).toBe(true);
  });

  it("knows where Discord keeps it", () => {
    expect(pictureUrl("100000000000000001", "a_3f1c", 64)).toBe("https://cdn.discordapp.com/avatars/100000000000000001/a_3f1c.png?size=64");
    expect(defaultPicture("100000000000000001")).toBe(Number((100000000000000001n >> 22n) % 6n));
    expect(pictureUrl("0", null, 64)).toBe("https://cdn.discordapp.com/embed/avatars/0.png");
  });
});
