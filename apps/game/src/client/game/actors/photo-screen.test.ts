import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import { buildWorld } from "../../dev/no-browser.ts";
import { devWorld } from "../../dev/worlds.ts";
import { readAgain } from "../data/server-data.js";
import { showWorld } from "../data/refresh.js";
import { faceOf, memberOf } from "./member-looks.js";
import { wearFigure } from "./wear-figure.js";

interface Member { id: string; name: string; avatar: string | null }
const member = (name: string) => {
  const found = (memberOf as Map<string, Member>).get(name);
  if (!found) throw new Error(name);
  return found;
};
interface Figure { userData: { screen: Part | null; head: unknown; wearParts: unknown[][] } }
interface Part { parent: { parent: { parent: unknown } } }
const figure = (skin: object) => wearFigure(skin) as unknown as Figure;

describe("the Discord pictures of those you meet", () => {
  let onPage: <R>(run: () => R) => R;
  const world = devWorld("maquette");
  if (!world) throw new Error("no such world");
  const read = (people: WorldSnapshot["people"]) => {
    onPage(() => {
      (showWorld as (...args: unknown[]) => void)({ ...world, people }, readAgain, () => undefined);
    });
  };
  beforeAll(async () => {
    ({ onPage } = await buildWorld(world));
  }, 120_000);
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("take the place of a part of the head of its own, hung from the head", () => {
    const { screen, head, wearParts } = onPage(() => figure({ kind: "bot", shell: "#8d8d98", trim: "#7cc4ff", antenna: "single", face: "Glyphrain" }).userData);
    expect(screen?.parent.parent.parent).toBe(head);
    expect(wearParts.some(([part]) => part === screen)).toBe(true);
  });

  it("aren't on a bot without a portrait, nor on a unit", () => {
    for (const skin of [{ kind: "bot", shell: "#8d8d98", trim: "#7cc4ff", antenna: "none", face: false }, { kind: "unit", unit: 3 }]) expect(onPage(() => figure(skin).userData.screen)).toBeNull();
  });

  it("say whose they are, drawn or not", () => {
    const say = (name: string) => String(onPage(() => (faceOf as (m: Member) => unknown)(member(name))));
    expect(say("Théo")).toContain('alt="Portrait de Théo"');
    expect(say("Cum Slayer")).toContain('alt="Portrait de Cum Slayer"');
  });

  it("follow the snapshot, and leave with whoever left or asked to be forgotten", () => {
    expect([member("Nico").avatar, member("Lou").avatar, member("Jade").avatar, member("Théo").avatar]).toEqual(["chat", "montagne", "a_robot", null]);
    read(world.people.filter((p) => p.name !== "Jade").map((p) => ({ ...p, ...(p.name === "Nico" && { avatar: "lettre" }), ...(p.name === "Théo" && { avatar: "chat" }), ...(p.name === "Lou" && { inGuild: false }) })));
    expect([member("Nico").avatar, member("Lou").avatar, member("Jade").avatar, member("Théo").avatar]).toEqual(["lettre", null, null, "chat"]);
  });
});
