import { DEFAULT_LIVE_SCREEN } from "@archive-9/db";
import { describe, expect, it } from "vitest";
import { hideNames, initials, kioskKey, pageSettings, ScreenRegistry, screenSettings } from "./direct.ts";

describe("le direct on the site", () => {
  it("turns names into initials", () => {
    expect(initials("Léo Bidot")).toBe("L. B.");
    expect(initials("mira")).toBe("M.");
    expect(initials("leo.bidot")).toBe("L. B.");
    expect(initials("  ")).toBe("?");
    expect(hideNames({ kind: "fragment", member: "Mira", category: "Travail" })).toEqual({ kind: "fragment", member: "M.", category: "Travail" });
    expect(hideNames({ kind: "skill", name: "pizza", author: "Tom Pouce" })).toEqual({ kind: "skill", name: "pizza", author: "T. P." });
    const card = (member: string) => ({ member, category: "Jeux", ref: "K7QX3M" });
    expect(hideNames({ kind: "fragment", member: "Mira", items: [card("Mira"), card("Tom Pouce")], firsts: [card("Tom Pouce")] })).toMatchObject({
      member: "M.",
      items: [{ member: "M." }, { member: "T. P." }],
      firsts: [{ member: "T. P." }],
    });
    // The snapshot: every name, at any depth; channel names stay.
    expect(hideNames({ links: { people: [{ member: "Mira", affinity: 3 }], last: { member: "Tom Pouce", delta: 1 } }, top: { channels: [{ name: "jeux", count: 4 }], repliedTo: { member: "Mira", count: 2 } } })).toEqual({
      links: { people: [{ member: "M.", affinity: 3 }], last: { member: "T. P.", delta: 1 } },
      top: { channels: [{ name: "jeux", count: 4 }], repliedTo: { member: "M.", count: 2 } },
    });
    // No picture either: they are keyed by name and show who it is.
    expect(hideNames({ born: null, faces: { Mira: "https://cdn.discordapp.com/avatars/1/abc.png?size=32" } })).toEqual({ born: null });
  });

  it("finds the kiosk key among the cookies", () => {
    expect(kioskKey("a=1; a9_ecran=abc_DEF-123; b=2")).toBe("abc_DEF-123");
    expect(kioskKey("a9_ecran=xyz")).toBe("xyz");
    expect(kioskKey("other_a9_ecran=no")).toBeNull();
    expect(kioskKey(undefined)).toBeNull();
  });

  it("sends a page only the screens shown, without the machine unless allowed", () => {
    const s = pageSettings(DEFAULT_LIVE_SCREEN);
    expect(s.rotation.map((r) => r.key)).toEqual(["archives", "weather", "stats", "journal", "links", "countdown", "birthday"]);
    expect(s.reflections).toEqual({ midday: 12, evening: 22 });
    expect(s.night).toEqual({ start: 1, end: 8, dim: true, mute: true, sunrise: true });
    expect(s.sound).toEqual({ music: true, musicVolume: 70, effectsVolume: 90, parts: { idle: true, circuits: true, orbit: true, cloud: true, back: true } });
    const withMachine = pageSettings({ ...DEFAULT_LIVE_SCREEN, audience: { machine: true, names: true } });
    expect(withMachine.rotation.map((r) => r.key)).toContain("machine");
  });

  it("gives a kiosk the sections it sets for itself, and every screen's settings for the rest", () => {
    expect(screenSettings(DEFAULT_LIVE_SCREEN, undefined)).toBe(DEFAULT_LIVE_SCREEN);
    const night = { start: 23, end: 7, mute: false, dim: true, sunrise: false };
    const own = screenSettings(DEFAULT_LIVE_SCREEN, { night, rotation: [{ key: "stats", seconds: 30, on: true }] });
    expect(own.night).toEqual(night);
    expect(own.music).toBe(DEFAULT_LIVE_SCREEN.music);
    expect(own.milestones).toBe(DEFAULT_LIVE_SCREEN.milestones);
    // Its order first; a screen it never set comes after, as everywhere else.
    expect(own.rotation[0]).toEqual({ key: "stats", seconds: 30, on: true });
    expect(own.rotation.map((r) => r.key).sort()).toEqual(DEFAULT_LIVE_SCREEN.rotation.map((r) => r.key).sort());
  });

  it("names a kiosk's screen after its key, and sends each screen its own settings", () => {
    const reg = new ScreenRegistry();
    const got: string[] = [];
    reg.add({ memberId: "1", member: "Léo", kind: "kiosque", sound: true, keyId: "k1", keyName: "Bureau" }, (_e, d) => got.push(`bureau:${d}`));
    reg.add({ memberId: "1", member: "Léo", kind: "navigateur", sound: false }, (_e, d) => got.push(`browser:${d}`));
    expect(reg.list().map((s) => [s.name, s.keyId])).toEqual([["Bureau", "k1"], ["Léo 1", null]]);
    expect(reg.keyIds()).toEqual(new Set(["k1", null]));
    reg.sendByKey("settings", new Map([["k1", "own"], [null, "general"]]));
    expect(got).toEqual(["bureau:own", "browser:general"]);
  });

  it("knows the open screens and reaches one or all", () => {
    const registry = new ScreenRegistry();
    const got: string[] = [];
    const { close: closeA } = registry.add({ memberId: "1", member: "Léo", kind: "kiosque", sound: true }, (e, d) => got.push(`A ${e} ${d}`));
    registry.add({ memberId: "2", member: "Mira", kind: "navigateur", sound: false }, (e, d) => got.push(`B ${e} ${d}`));
    const [a, b] = registry.list();
    expect([a?.name, b?.name]).toEqual(["Léo 1", "Mira 1"]);
    expect(registry.send(b?.id ?? "", "command", "test")).toBe(1);
    expect(registry.send("all", "command", "reload")).toBe(2);
    expect(got).toEqual(["B command test", "A command reload", "B command reload"]);
    closeA();
    expect(registry.list().map((s) => s.name)).toEqual(["Mira 1"]);
    expect(registry.send("nobody", "command", "test")).toBe(0);
  });

  it("numbers a member's screens by those open at the same time", () => {
    const registry = new ScreenRegistry();
    const push = () => undefined;
    const { close: one } = registry.add({ memberId: "1", member: "Léo", kind: "kiosque", sound: true }, push);
    registry.add({ memberId: "1", member: "Léo", kind: "navigateur", sound: true }, push);
    registry.add({ memberId: "2", member: "Mira", kind: "navigateur", sound: true }, push);
    expect(registry.list().map((s) => s.name)).toEqual(["Léo 1", "Léo 2", "Mira 1"]);
    expect(registry.nextNumber("1")).toBe(3);
    one();
    // Léo 1 closed: its number is free again, and the next one takes it.
    expect(registry.nextNumber("1")).toBe(1);
    registry.add({ memberId: "1", member: "Léo", kind: "kiosque", sound: true }, push);
    expect(registry.list().map((s) => s.name).sort()).toEqual(["Léo 1", "Léo 2", "Mira 1"]);
  });

  it("takes what a screen plays from its own member only", () => {
    const registry = new ScreenRegistry();
    const { id } = registry.add({ memberId: "1", member: "Léo", kind: "kiosque", sound: true }, () => undefined);
    expect(registry.list()[0]?.music).toBeNull();
    expect(registry.report(id, "2", { sound: false, music: null })).toBe(false);
    expect(registry.report(id, "1", { sound: true, music: "orbit" })).toBe(true);
    expect(registry.list()[0]).toMatchObject({ sound: true, music: "orbit" });
    expect(registry.report("s99", "1", { sound: true, music: null })).toBe(false);
  });
});
