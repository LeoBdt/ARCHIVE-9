import { describe, expect, it } from "vitest";
import { keepApart } from "./saves.ts";

/** A browser's storage, as far as names go. */
class FakeStorage {
  readonly kept: Map<string, string>;
  constructor(kept: Map<string, string>) {
    this.kept = kept;
  }
  get length() {
    return this.kept.size;
  }
  key(i: number) {
    return [...this.kept.keys()][i] ?? null;
  }
  getItem(name: string) {
    return this.kept.get(name) ?? null;
  }
  setItem(name: string, value: string) {
    this.kept.set(name, value);
  }
  removeItem(name: string) {
    this.kept.delete(name);
  }
  clear() {
    this.kept.clear();
  }
}

describe("a trial's saves", () => {
  it("never reads nor changes the real game's", () => {
    class Trial extends FakeStorage {}
    keepApart(Trial.prototype);
    const browser = new Map([["a9-progress", "real"]]);
    const trial = new Trial(browser);

    expect(trial.getItem("a9-progress")).toBeNull();
    trial.setItem("a9-progress", "tried");
    trial.setItem("a9-opts", "{}");
    expect(trial.getItem("a9-progress")).toBe("tried");
    expect(browser.get("a9-progress")).toBe("real");
    trial.removeItem("a9-opts");
    expect([...browser.keys()]).toEqual(["a9-progress", "a9-essai:a9-progress"]);
    trial.clear();
    expect([...browser]).toEqual([["a9-progress", "real"]]);
  });
});
