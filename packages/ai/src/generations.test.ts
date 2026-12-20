import { describe, expect, it } from "vitest";
import { generationFetch, withGenerations } from "./generations.ts";

const answer = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json", ...headers } });

describe("generation ids", () => {
  it("notes every answer of a call, the thrown-away ones too", async () => {
    let n = 0;
    const tracked = generationFetch(() => Promise.resolve(answer({ id: `gen-${String(++n)}`, choices: [] })));
    const { ids, outcome } = await withGenerations(async () => {
      await tracked("https://openrouter.test");
      const res = await tracked("https://openrouter.test");
      // The body is still there for the SDK.
      expect(await res.json()).toMatchObject({ id: "gen-2" });
      throw new Error("no tool call");
    });
    expect(ids).toEqual(["gen-1", "gen-2"]);
    expect(outcome).toMatchObject({ ok: false });
  });

  it("reads the header first, and ignores ids that aren't OpenRouter's", async () => {
    const tracked = generationFetch(() => Promise.resolve(answer({ id: "chatcmpl-1" }, { "x-generation-id": "gen-h" })));
    expect((await withGenerations(() => tracked("u"))).ids).toEqual(["gen-h"]);
    const other = generationFetch(() => Promise.resolve(answer({ id: "chatcmpl-1" })));
    expect((await withGenerations(() => other("u"))).ids).toEqual([]);
  });

  it("notes the gateway's ids, from its metadata or beside its error", async () => {
    const ok = generationFetch(() => Promise.resolve(answer({ content: [], providerMetadata: { gateway: { generationId: "gen_01A" } } })));
    expect((await withGenerations(() => ok("u"))).ids).toEqual(["gen_01A"]);
    const failed = generationFetch(() => Promise.resolve(answer({ error: { message: "used up", type: "rate_limit_exceeded" }, generationId: "gen_01B" })));
    expect((await withGenerations(() => failed("u"))).ids).toEqual(["gen_01B"]);
  });

  it("keeps calls apart when they run at the same time", async () => {
    let n = 0;
    const tracked = generationFetch(async () => {
      const id = `gen-${String(++n)}`;
      await new Promise((r) => setTimeout(r, n === 1 ? 20 : 1));
      return answer({ id });
    });
    const [a, b] = await Promise.all([withGenerations(() => tracked("a")), withGenerations(() => tracked("b"))]);
    expect([a.ids, b.ids]).toEqual([["gen-1"], ["gen-2"]]);
  });
});
