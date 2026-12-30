import { afterEach, describe, expect, it, vi } from "vitest";
import { any, FAMILIES, full, on, ST, setFamilies, setTier, shaderKey, TIERS } from "./families.js";

const ids = FAMILIES.map((family) => family.id);

afterEach(() => {
  ST.listen.length = 0;
  setTier("avant");
});

describe("the look's families and tiers", () => {
  it("starts with everything off, so the game draws as it always did", () => {
    expect(ids.filter((id) => on(id))).toEqual([]);
    expect(any()).toBe(false);
    expect(full()).toBe(false);
    expect(shaderKey()).toBe("");
  });

  it("never asks the light tier for the off-screen picture", () => {
    setTier("leger");
    expect(any()).toBe(true);
    expect(full()).toBe(false);
    for (const family of FAMILIES) expect(on(family.id), family.id).toBe(family.light === true);
  });

  it("turns everything on in the full tier, and everything back off", () => {
    setTier("complet");
    expect(ids.every((id) => on(id))).toBe(true);
    expect(full()).toBe(true);
    setTier("avant");
    expect(ids.some((id) => on(id))).toBe(false);
  });

  it("keeps a family out of the light tier when it needs the off-screen picture", () => {
    expect(FAMILIES.filter((family) => family.full && family.light)).toEqual([]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives every set of families its own shaders", () => {
    const keys = new Set<string>();
    for (const tier of Object.keys(TIERS)) {
      setTier(tier);
      keys.add(shaderKey());
    }
    for (const id of ids) {
      setTier("complet");
      setFamilies({ [id]: false });
      keys.add(shaderKey());
    }
    expect(keys.size).toBe(Object.keys(TIERS).length + ids.length);
  });

  it("tells who listens, once a change", () => {
    const heard = vi.fn();
    ST.listen.push(heard);
    setTier("leger");
    setFamilies({ eau: false });
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("refuses a tier that does not exist", () => {
    expect(() => {
      setTier("ultra");
    }).toThrow("ultra");
  });
});
