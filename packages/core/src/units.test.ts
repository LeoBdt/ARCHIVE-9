import { describe, expect, it } from "vitest";
import { UNIT_COLORS, UNIT_IDS, UNIT_SPRITES, unitCalled, unitDetail, unitOfCall, type UnitCall, type UnitId } from "./units.ts";

describe("units", () => {
  it("draws nine different 16×16 sprites, every pixel with a colour", () => {
    for (const id of UNIT_IDS) {
      expect(UNIT_SPRITES[id].map((r) => r.length), `ARCHIVE-${String(id)}`).toEqual(Array.from({ length: 16 }, () => 16));
      for (const ch of UNIT_SPRITES[id].join("")) if (ch !== ".") expect(UNIT_COLORS[ch], ch).toBeDefined();
    }
    expect(new Set(UNIT_IDS.map((id) => UNIT_SPRITES[id].join(""))).size).toBe(9);
  });

  it("knows whose work a call is, from what the bot writes in ai_usage", () => {
    expect(unitOfCall("triage", "adressé : non · intérêt 2/10")).toBe(1);
    expect(unitOfCall("reflection", "vérification de skill : acceptée")).toBe(1);
    expect(unitOfCall("analysis", "125 messages · lu : conversations finies")).toBe(2);
    expect(unitOfCall("analysis", "rangement Lou, morceau 1/2")).toBe(3);
    expect(unitOfCall("analysis", "dossier 400000000000000001")).toBe(4);
    expect(unitOfCall("analysis", "relecture 400000000000000001 · gardé")).toBe(4);
    expect(unitOfCall("web", "searchWeb")).toBe(5);
    expect(unitOfCall("vision", "image attachment")).toBe(6);
    expect(unitOfCall("voice", "vocal : voix")).toBe(7);
    expect(unitOfCall("reply", "vocal : accueil")).toBe(9);
    expect(unitOfCall("reflection", "changelog site Hub")).toBe(8);
    expect(unitOfCall("reflection", "evening")).toBe(9);
    expect(unitOfCall("reply", null)).toBe(9);
    expect(unitOfCall("embedding", "12 fragments")).toBeNull();
    // Its own answer goes through the reply route, and stays its own.
    expect(unitOfCall("reply", unitDetail(5, "réponse"))).toBe(5);
  });
});

describe("unitCalled", () => {
  const accounts = new Map<string, UnitId>([["505", 5], ["303", 3]]);
  const called = (content: string, over: Partial<UnitCall> = {}) => unitCalled({ content, mentionedIds: [...content.matchAll(/<@(\d+)>/g)].map((m) => m[1] ?? ""), repliedToId: null, inAgents: true, ...over }, accounts, "909");

  it("answers to its @mention anywhere, and leaves the message to ARCHIVE-9 when it is mentioned too", () => {
    expect(called("<@505> cherche le score", { inAgents: false })).toBe(5);
    expect(called("<@303> et <@505>, vous dormez ?")).toBe(3);
    expect(called("<@505> et <@909>, vous dormez ?")).toBeNull();
    expect(called("<@777> tu viens ?")).toBeNull();
  });

  it("answers a reply to its message: with the ping anywhere, without it in AGENTS only", () => {
    expect(called("et hier ?", { repliedToId: "505" })).toBe(5);
    expect(called("et hier ?", { repliedToId: "505", inAgents: false })).toBeNull();
    expect(called("et hier ?", { repliedToId: "505", mentionedIds: ["505"], inAgents: false })).toBe(5);
  });

  it("knows its name at the start of a message in AGENTS, and not the verb « archive »", () => {
    for (const said of ["ARCHIVE-5, t'es là ?", "archive5 cherche le score", "hé archive 5 : le score", "Salut ARCHIVE-5", "archive 5 tu fais quoi", "archive 5 t'es où"]) expect(called(said), said).toBe(5);
    for (const said of ["archive 5 messages stp", "archive 50, la suite", "ARCHIVE-55", "ARCHIVE-9 t'es là", "j'ai vu archive-5 hier", "archive ça", "ARCHIVE-2, tu lis ?"]) expect(called(said), said).toBeNull();
    expect(called("ARCHIVE-5, t'es là ?", { inAgents: false })).toBeNull();
    expect(called("ARCHIVE-5 a raison", { repliedToId: "777" })).toBeNull();
  });
});
