import { DEFAULT_LIVE_SCREEN } from "@archive-9/db";
import { describe, expect, it } from "vitest";
import { hideNames, initials, kioskKey, pageSettings, ScreenRegistry } from "./direct.ts";

describe("le direct on the site", () => {
  it("turns names into initials", () => {
    expect(initials("Léo Bidot")).toBe("L. B.");
    expect(initials("mira")).toBe("M.");
    expect(initials("leo.bidot")).toBe("L. B.");
    expect(initials("  ")).toBe("?");
    expect(hideNames({ kind: "fragment", member: "Mira", category: "Travail" })).toEqual({ kind: "fragment", member: "M.", category: "Travail" });
    expect(hideNames({ kind: "skill", name: "pizza", author: "Tom Pouce" })).toEqual({ kind: "skill", name: "pizza", author: "T. P." });
  });

  it("finds the kiosk key among the cookies", () => {
    expect(kioskKey("a=1; a9_ecran=abc_DEF-123; b=2")).toBe("abc_DEF-123");
    expect(kioskKey("a9_ecran=xyz")).toBe("xyz");
    expect(kioskKey("other_a9_ecran=no")).toBeNull();
    expect(kioskKey(undefined)).toBeNull();
  });

  it("sends a page only the screens shown, without the machine unless allowed", () => {
    const s = pageSettings(DEFAULT_LIVE_SCREEN);
    expect(s.rotation.map((r) => r.key)).toEqual(["archives", "stats", "journal", "links", "countdown"]);
    expect(s.night).toEqual({ start: 1, end: 8, dim: true });
    const withMachine = pageSettings({ ...DEFAULT_LIVE_SCREEN, audience: { machine: true, names: true } });
    expect(withMachine.rotation.map((r) => r.key)).toContain("machine");
  });

  it("knows the open screens and reaches one or all", () => {
    const registry = new ScreenRegistry();
    const got: string[] = [];
    const closeA = registry.add({ name: "Léo 1", kind: "kiosque", sound: true }, (e, d) => got.push(`A ${e} ${d}`));
    registry.add({ name: "Mira 1", kind: "navigateur", sound: false }, (e, d) => got.push(`B ${e} ${d}`));
    const [a, b] = registry.list();
    expect([a?.name, b?.name]).toEqual(["Léo 1", "Mira 1"]);
    expect(registry.send(b?.id ?? "", "command", "test")).toBe(1);
    expect(registry.send("all", "command", "reload")).toBe(2);
    expect(got).toEqual(["B command test", "A command reload", "B command reload"]);
    closeA();
    expect(registry.list().map((s) => s.name)).toEqual(["Mira 1"]);
    expect(registry.send("nobody", "command", "test")).toBe(0);
  });
});
