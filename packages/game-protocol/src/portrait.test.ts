import { describe, expect, it } from "vitest";
import { ownLook, PAID, PIECES, toLook, unowned, type Slot } from "./look.ts";
import { PORTRAIT_PROMPT, portraitAsk, portraitReply, readPortrait } from "./portrait.ts";

const CODE = toLook({ skin: "#e0ac85", hair: { color: "#5a3a1e", shape: "short", part: -1 }, top: { color: "#b3202f", style: "tunic" }, trousers: "#1d4f7a", shoeColor: "#2a2018", accent: "#1d4f7a", accent2: "#1d4f7a" });
const reply = (skin: object | null, verdict = "redo") => portraitReply.parse({ verdict, subject: "person", says: "Une personne, casquette verte.", skin });

describe("a character checked by the model", () => {
  it("keeps the free pieces and the colours it gives, and the code's for the rest", () => {
    const read = readPortrait(reply({ head: "cap", beard: "full", glasses: null, accent: "#1F6A45", hair: { shape: "long" } }), CODE);
    expect(read).toMatchObject({ state: "redo", subject: "person", says: "Une personne, casquette verte." });
    expect(read?.look).toEqual({ ...CODE, head: "cap", beard: "full", accent: "#1f6a45", hair: { ...CODE.hair, shape: "long" } });
  });

  it("drops what is for sale, what doesn't exist and what isn't a colour", () => {
    const read = readPortrait(reply({ head: "crown", back: "dragon", top: { style: "<b>", color: "red" }, legs: "constructor", glasses: "round", trousers: "url(x)" }), CODE);
    expect(read?.look).toEqual({ ...CODE, glasses: "round" });
    // Nothing left of it: the code's character stands.
    expect(readPortrait(reply({ head: "crown" }), CODE)).toMatchObject({ state: "ok", look: null });
  });

  it("says no more than it was asked", () => {
    expect(readPortrait(reply({ head: "cap" }, "ok"), CODE)).toMatchObject({ state: "ok", look: null });
    expect(readPortrait(reply(null), CODE)).toBeNull();
    expect(portraitReply.safeParse({ verdict: "ok", subject: "person", says: "a".repeat(201) }).success).toBe(false);
  });

  it("is only told of free pieces", () => {
    const told = new Set(PORTRAIT_PROMPT.split(/[^a-z]+/));
    for (const slot of Object.keys(PIECES) as Slot[]) for (const id of PIECES[slot]) expect(told.has(id), `${slot} ${id}`).toBe(!(PAID[slot] as readonly string[]).includes(id));
  });

  it("starts from free pieces and a picture's name, nothing else", () => {
    const ask = { avatar: "a_3f1c", look: CODE };
    expect(portraitAsk.safeParse(ask).success).toBe(true);
    for (const wrong of [{ ...ask, avatar: "../x" }, { ...ask, avatar: "" }, { ...ask, look: { ...CODE, head: "crown" } }, { ...ask, url: "https://evil.example" }]) expect(portraitAsk.safeParse(wrong).success).toBe(false);
  });
});

describe("a look and what is theirs", () => {
  it("loses the pieces they don't own", () => {
    const look = toLook({ ...CODE, head: "crown", back: "cape", top: { color: "#b3202f", style: "plate" }, hair: { ...CODE.hair, shape: "twin" } });
    const owned = new Set(["head:crown"]);
    expect(unowned(look, owned)).toEqual(["hair", "top"]);
    expect(ownLook(look, owned)).toEqual({ ...look, top: { color: "#b3202f", style: "waistcoat" }, hair: { ...CODE.hair, shape: "short" } });
    expect(unowned(look, new Set(["head:crown", "top:plate", "hair:twin"]))).toEqual([]);
    for (const slot of Object.keys(PIECES) as Slot[]) expect((PAID[slot] as readonly string[]).includes(PIECES[slot][0])).toBe(false);
  });
});
