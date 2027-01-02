import { expect, it } from "vitest";
import { follow, has, last, lasted, over, SILENT_MS, stages, woken, type Run, type Told } from "./steps.ts";

const T0 = Date.parse("2027-01-01T12:00:00.000Z");
const told = (step: Told["step"], s: number, version = "Novahe"): Told => ({ kind: "deploy", at: new Date(T0 + s * 1000).toISOString(), version, step });
const states = (run: Run | null, s: number) => (run ? stages(run, T0 + s * 1000).map((it) => `${it.state}${it.seconds === null ? "" : ` ${String(it.seconds)}`}`) : null);
const play = (steps: [Told["step"], number][], from: Run | null = null) => steps.reduce<Run | null>((run, [step, s]) => follow(run, told(step, s), T0 + s * 1000), from);

it("follows an update from its first step to its last, and when the bot came back", () => {
  let run = play([["pulled", 0]]);
  expect(states(run, 3)).toEqual(["done", "todo", "todo", "todo"]);
  run = play([["restarting", 5]], run);
  expect(states(run, 17)).toEqual(["done", "now 12", "todo", "todo"]);
  if (!run) throw new Error("no update");
  expect(woken(run, T0, T0)).toBe(run);
  run = woken(run, T0 + 20_000, T0 + 24_000);
  expect(states(run, 30)).toEqual(["done", "done 15", "now 6", "todo"]);
  run = play([["up", 41]], run);
  expect(states(run, 60)).toEqual(["done", "done 15", "done 21", "done"]);
  expect(run && [over(run), lasted(run, T0 + 60_000)]).toEqual([true, 41]);
});

it("says a step once, however often the stream opens again", () => {
  const run = play([["pulled", 0], ["restarting", 5]]);
  expect(follow(run, told("restarting", 5), T0 + 30_000)).toBe(run);
  expect(follow(run, told("pulled", 0), T0 + 30_000)).toBe(run);
});

it("takes an update where it stands for who comes in the middle, and leaves one that is over", () => {
  const late = follow(null, told("restarting", 5), T0 + 45_000);
  expect(states(late, 47)).toEqual(["done", "now 42", "todo", "todo"]);
  expect(follow(null, told("up", 41), T0 + 42_000)).toBeNull();
  expect(follow(null, told("failed", 41), T0 + 42_000)).toBeNull();
  expect(follow(null, told("restarting", 0), T0 + SILENT_MS + 1)).toBeNull();
});

it("knows what failed, and starts over when the host tries again", () => {
  const before = play([["pulled", 0], ["restarting", 5], ["failed", 90]]);
  expect(states(before, 91)).toEqual(["done", "failed", "todo", "failed"]);
  const back = play([["pulled", 0], ["restarting", 5]]);
  const after = back && follow(woken(back, T0 + 12_000, T0 + 15_000), told("failed", 90), T0 + 90_000);
  expect(states(after, 91)).toEqual(["done", "done 7", "failed 78", "failed"]);
  const again = play([["pulled", 120]], before);
  expect(again && [last(again), has(again, "failed")]).toEqual(["pulled", false]);
});

it("fills in the restart missed during a cut, without making up its time", () => {
  const run = play([["pulled", 0], ["up", 50]]);
  expect(states(run, 50)).toEqual(["done", "done", "done", "done"]);
});
