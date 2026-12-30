import { describe, expect, it } from "vitest";
import { arriving, fresh, merged, next, parse, resumed, type Event, type Onboarding } from "./state.ts";

const AT = "2026-12-30T12:00:00.000Z";
const play = (...events: Event[]) => events.reduce((state, event) => next(state, event, AT), fresh());
const TO_WALK: Event[] = [{ t: "mine" }, { t: "word", word: "hello" }, { t: "landed" }];

describe("the first minutes", () => {
  it("go from the pass to the end, one step at a time", () => {
    const end = play(...TO_WALK, { t: "given" }, { t: "read" }, { t: "chosen" });
    expect(end).toEqual({ v: 1, step: "done", word: "hello", learned: [], paid: true, end: "played", at: AT });
  });

  it("go from the road straight to the boards when there is no letter to give", () => {
    const walk: Onboarding = { ...fresh(), step: "walk" };
    expect(next(walk, { t: "arrived" }, AT)).toMatchObject({ step: "free", paid: false });
    expect(next(fresh(), { t: "arrived" }, AT).step).toBe("pass");
  });

  it("ignore what does not belong to the step", () => {
    const state = play({ t: "mine" });
    for (const event of [{ t: "mine" }, { t: "landed" }, { t: "given" }, { t: "read" }, { t: "chosen" }] as Event[]) expect(next(state, event, AT)).toBe(state);
    expect(next(state, { t: "back" }, AT).step).toBe("pass");
  });

  it("can be skipped from any step, for good", () => {
    for (const events of [[], [{ t: "mine" }], TO_WALK, [...TO_WALK, { t: "given" }]] as Event[][]) {
      const state = play(...events, { t: "skip" });
      expect(state).toMatchObject({ step: "done", end: "skipped" });
      expect(next(state, { t: "mine" }, AT)).toBe(state);
    }
  });

  it("pay the first letter once: a skip pays nothing, a replay does not pay again", () => {
    expect(play(...TO_WALK, { t: "skip" }).paid).toBe(false);
    expect(fresh(true).paid).toBe(true);
  });

  it("learn each thing once, even after the end", () => {
    const done = play({ t: "skip" });
    const waved = next(done, { t: "learned", lesson: "wave" }, AT);
    expect(waved.learned).toEqual(["wave"]);
    expect(next(waved, { t: "learned", lesson: "wave" }, AT)).toBe(waved);
  });
});

describe("who comes in", () => {
  it("is new without a save, unless they played before", () => {
    expect(arriving(null, false)).toBe("new");
    expect(arriving(null, true)).toBe("back");
  });

  it("goes straight in once it is over, played or skipped", () => {
    expect(arriving(play({ t: "skip" }), false)).toBe("back");
    expect(arriving(play(...TO_WALK), true)).toBe("resume");
  });

  it("starts again where it makes sense", () => {
    const at = (...events: Event[]) => resumed(play(...events)).step;
    expect(at({ t: "mine" })).toBe("pass");
    expect(at({ t: "mine" }, { t: "word", word: "what" })).toBe("walk");
    expect(at(...TO_WALK, { t: "given" })).toBe("walk");
    expect(at(...TO_WALK, { t: "given" }, { t: "read" })).toBe("free");
  });
});

describe("the save", () => {
  it("comes back as it was written", () => {
    const state: Onboarding = { ...play(...TO_WALK), learned: ["walk", "turn"] };
    expect(parse(JSON.stringify(state))).toEqual(state);
  });

  it("is dropped when it can't be read, cleaned when it holds something else", () => {
    for (const text of [null, "", "{", "null", '{"v":2,"step":"walk"}', '{"v":1,"step":"moon"}']) expect(parse(text)).toBeNull();
    expect(parse('{"v":1,"step":"walk","word":"rude","learned":["walk","fly"],"paid":"yes"}')).toEqual({ v: 1, step: "walk", word: null, learned: ["walk"], paid: false, end: null, at: "" });
  });

  it("keeps the further of two windows, and what either learned", () => {
    const near = { ...play({ t: "mine" }), learned: ["wave" as const] }, far = { ...play(...TO_WALK, { t: "given" }, { t: "read" }), learned: ["walk" as const] };
    expect(merged(near, far)).toEqual({ ...far, learned: ["walk", "wave"] });
    expect(merged(far, near)).toMatchObject({ step: "free", paid: true });
    expect(merged(near, null)).toBe(near);
  });
});
