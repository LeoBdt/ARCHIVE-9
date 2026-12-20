import { describe, expect, it } from "vitest";
import { currentRow, nextRow, took } from "./waiting-steps.ts";
import type { WaitingConversation, WaitingView } from "./waiting-types.ts";

const MIN = 60_000;
const T = Date.parse("2026-12-20T12:00:00Z");
const iso = (m: number) => new Date(T + m * MIN).toISOString();

function view(over: Partial<WaitingView> = {}): WaitingView {
  return {
    now: iso(0),
    online: true,
    rules: { tickMs: 5 * MIN, finishedAfterMs: 15 * MIN, maxWaitMs: 60 * MIN, settleMs: 10 * MIN, fullTokens: 8_000, embedBatch: 64, purgeEveryMs: 6 * 60 * MIN },
    next: iso(3),
    step: null,
    stepSince: null,
    pass: null,
    lastPass: null,
    analysisDone: null,
    purgeAt: null,
    pause: null,
    budget: { spentUsd: 0, capUsd: 0.1 },
    analysis: null,
    catchup: null,
    conversations: [],
    more: false,
    reflection: { at: null, kind: null, hour: 22, eveningAt: null },
    tidy: { items: [], changed: 0, older: 0 },
    redo: [],
    vectors: 0,
    requests: [],
    voice: null,
    cooling: [],
    ...over,
  };
}
const conv = { id: "c" } as WaitingConversation;

describe("a pass, step by step", () => {
  it("says how long a step took", () => {
    expect(took(400)).toBe("1 S");
    expect(took(38_000)).toBe("38 S");
    expect(took(62_000)).toBe("1 MIN 02");
  });

  it("shows the pass running: what each step did, the one running, what comes after", () => {
    const v = view({
      step: "analyse",
      stepSince: iso(-0.5),
      pass: { startedAt: iso(-1), reflection: "evening", steps: { vecteurs: { ms: 1_000, note: "64 fragments indexés" }, résumés: { ms: 3_000, note: "" } } },
      analysis: { packet: { index: 1, of: 2, messages: 41, tokens: 7_890, since: iso(-0.5), expectedMs: null }, read: 0 },
      tidy: { items: [{ memberId: "1", name: "Lou", avatar: null, facts: 3, changed: true, tidiedAt: null }], changed: 1, older: 0 },
    });
    const row = currentRow(v, T);
    expect(row?.purge).toMatchObject({ state: "skip", tag: "PAS CE TOUR" });
    expect(row?.vecteurs).toEqual({ state: "done", tag: "1 S", note: "64 fragments indexés" });
    expect(row?.["résumés"]).toMatchObject({ state: "skip", tag: "RIEN À FAIRE" });
    expect(row?.analyse).toEqual({ state: "on", tag: "00:30", note: "paquet 1 sur 2, 41 messages" });
    expect(row?.["réflexion"]).toMatchObject({ state: "todo", tag: "ENSUITE", note: "réflexion du soir" });
    expect(row?.rangement).toMatchObject({ state: "todo", note: "1 dossier" });
    expect(currentRow(view(), T)).toBeNull();
  });

  it("tells a held analysis from one that found nothing", () => {
    const pass = (held?: "pause" | "catchup") => view({ step: "réflexion", stepSince: iso(0), pass: { startedAt: iso(-1), reflection: "midday", steps: { analyse: { ms: 10, note: "", ...(held ? { held } : {}) } } } });
    expect(currentRow(pass(), T)?.analyse.tag).toBe("RIEN DE PRÊT");
    expect(currentRow(pass("pause"), T)?.analyse).toMatchObject({ state: "wait", tag: "EN PAUSE" });
    expect(currentRow(pass("catchup"), T)?.analyse).toMatchObject({ state: "wait", tag: "PASSÉE" });
    expect(currentRow(pass(), T)?.rangement.tag).toBe("PAS CE TOUR");
  });

  it("works out the next pass from the queues", () => {
    const next = T + 3 * MIN;
    const calm = nextRow(view({ purgeAt: iso(3 + 60), vectors: 131, conversations: [conv], reflection: { at: iso(3 + 600), kind: "evening", hour: 22, eveningAt: iso(3 + 600) } }), next, { messages: 0, conversations: 0 }, null);
    expect(calm.purge).toMatchObject({ state: "skip", note: expect.stringMatching(/^toutes les 6 h, vers /) as unknown });
    expect(calm.vecteurs).toMatchObject({ state: "todo", note: "64 sur 131 fragments" });
    expect(calm.analyse).toMatchObject({ state: "skip", tag: "RIEN DE PRÊT" });
    expect(calm["réflexion"]).toMatchObject({ state: "skip", note: expect.stringMatching(/^réflexion du soir à /) as unknown });

    const busy = nextRow(
      view({ purgeAt: iso(3), redo: [{ memberId: "1", name: "Lou", avatar: null, corrected: 1, removed: 0 }], conversations: [conv], reflection: { at: iso(3), kind: "evening", hour: 22, eveningAt: iso(3) } }),
      next,
      { messages: 29, conversations: 1 },
      null,
    );
    expect(busy.purge.state).toBe("todo");
    expect(busy["résumés"].note).toBe("rapport de Lou à relire : 1 fragment corrigé");
    expect(busy.analyse.note).toBe("29 messages, 1 conversation");
    expect(busy["réflexion"]).toMatchObject({ state: "todo", note: "réflexion du soir" });
    expect(busy.rangement.state).toBe("todo");

    expect(nextRow(view({ conversations: [conv], pause: { until: iso(40), reason: "budget" } }), next, { messages: 0, conversations: 0 }, null).analyse.tag).toBe("EN PAUSE");
    // A pause that ends before the pass doesn't hold it.
    expect(nextRow(view({ conversations: [conv], pause: { until: iso(1), reason: "budget" } }), next, { messages: 5, conversations: 1 }, null).analyse.tag).toBe("À FAIRE");
    expect(nextRow(view({ conversations: [conv] }), next, { messages: 0, conversations: 0 }, T + 20 * MIN).analyse).toMatchObject({ state: "wait", tag: "APRÈS LE RATTRAPAGE" });
  });
});
