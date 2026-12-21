import { describe, expect, it } from "vitest";
import { UNIT_COLORS, UNIT_IDS, UNIT_SPRITES, unitOfCall } from "./units.ts";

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
  });
});
