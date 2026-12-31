import type { GameAccount } from "@archive-9/game-protocol/account";
import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import { toLook } from "@archive-9/game-protocol/look";
import { toWire, type Pose } from "@archive-9/game-protocol/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSaves, Saves, SAVES } from "./saves.ts";
import { Session, type Mine } from "./session.ts";

const AT = "2026-12-31T10:00:00.000Z";
const EMPTY: GameAccount = { found: [], look: null, pet: null, options: null, notes: null };
const NOTES = { entered: true, photo: false, finales: {}, petKey: null, playedS: 60, walkedM: 90 };
const PROGRESS = { v: 1, zones: {}, subs: {}, secrets: {}, archives: {}, finales: {}, playedS: 0, walkedM: 0 };

let browser: Map<string, string>;
let sent: ClientMessage[];
const send = (message: ClientMessage) => sent.push(message) > 0;
const read = (saves: Saves, name: Parameters<Saves["read"]>[0]) => JSON.parse(saves.read(name) ?? "null") as Record<string, unknown>;
const inBrowser = (name: string) => JSON.parse(browser.get(name) ?? "null") as Record<string, unknown>;
const using = (account: GameAccount | null) => {
  const saves = new Saves();
  saves.use(account);
  return saves;
};

beforeEach(() => {
  browser = new Map();
  sent = [];
  vi.stubGlobal("localStorage", { getItem: (name: string) => browser.get(name) ?? null, setItem: (name: string, text: string) => browser.set(name, text) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  SAVES.use(null);
});

describe("without an account", () => {
  it("leaves everything to the browser", () => {
    const saves = using(null);
    saves.keep("a9-progress", '{"v":1,"secrets":{"la-grotte":"x"}}');
    expect(saves.read("a9-progress")).toBe('{"v":1,"secrets":{"la-grotte":"x"}}');
    expect(browser.size).toBe(1);
    saves.claim(send);
    saves.tell(send, 0);
    expect(sent).toEqual([]);
    expect(saves.counts("archive", "8", { x: 0, y: 0, z: 0 })).toBe(true);
  });

  it("goes on when the browser refuses its storage", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("refused"); }, setItem: () => { throw new Error("refused"); } });
    const saves = using(null);
    saves.keep("a9-opts", "{}");
    expect(saves.read("a9-opts")).toBeNull();
  });
});

describe("with an account", () => {
  it("shows what the account holds, whatever this browser says", () => {
    browser.set("a9-progress", JSON.stringify({ ...PROGRESS, secrets: { "la-grotte": AT }, playedS: 1e9, shop: { bal: 12, own: { pet: ["roy"], emote: [] }, pet: "roy" } }));
    browser.set("a9-garde", JSON.stringify({ skin: { head: "crown" }, owned: ["head:crown"], entree: false }));
    browser.set("a9-opts", JSON.stringify({ amb: true, relief: false, admin: "owner" }));
    const look = toLook({ head: "hat" });
    const saves = using({ found: [{ kind: "sub", id: "mill", at: AT }], look, pet: "renard", options: { amb: false, mix: { music: 0.4 } }, notes: NOTES });
    expect(read(saves, "a9-progress")).toEqual({ ...PROGRESS, subs: { mill: AT }, playedS: 60, walkedM: 90, shop: { bal: 12, own: { pet: ["roy"], emote: [] }, pet: "renard" } });
    expect(read(saves, "a9-garde")).toEqual({ skin: look, owned: ["head:crown"], entree: true, ia: "no" });
    expect(read(saves, "a9-opts")).toMatchObject({ amb: false, mix: { music: 0.4 }, relief: false, admin: "owner" });
  });

  it("takes the character and the Options of this browser the first time, never what was found there", () => {
    browser.set("a9-progress", JSON.stringify({ ...PROGRESS, secrets: { "la-grotte": AT }, shop: { bal: 12, pet: "roy" } }));
    browser.set("a9-garde", JSON.stringify({ skin: { head: "crown" }, entree: true, ia: "yes" }));
    browser.set("a9-opts", JSON.stringify({ amb: false, devFly: true, music: 7 }));
    const saves = using(EMPTY);
    expect(read(saves, "a9-progress")).toEqual({ ...PROGRESS, shop: { bal: 12, pet: "roy" } });
    expect(read(saves, "a9-garde")).toMatchObject({ skin: { head: "crown" }, entree: true });
    expect(read(saves, "a9-opts")).toMatchObject({ amb: false });
    saves.tell(send, 0);
    expect(sent).toEqual([{ t: "options", options: { amb: false } }, { t: "notes", notes: { ...NOTES, photo: true, playedS: 0, walkedM: 0 } }]);
  });

  it("keeps in the browser only what the account doesn't take", () => {
    const saves = using({ ...EMPTY, notes: NOTES, options: {} });
    saves.keep("a9-progress", JSON.stringify({ ...PROGRESS, secrets: { "la-grotte": AT }, shop: { bal: 5 } }));
    saves.keep("a9-garde", JSON.stringify({ skin: { head: "crown" }, owned: ["head:crown"], entree: true }));
    saves.keep("a9-opts", JSON.stringify({ amb: false, relief: true, v: 4 }));
    expect(inBrowser("a9-progress")).toEqual({ shop: { bal: 5 } });
    expect(inBrowser("a9-garde")).toEqual({ owned: ["head:crown"] });
    expect(inBrowser("a9-opts")).toEqual({ relief: true, v: 4 });
  });

  it("sends a change once, and no more than one a second", () => {
    const saves = using({ ...EMPTY, notes: NOTES, options: { amb: true } });
    for (const music of [0.1, 0.2, 0.3]) saves.keep("a9-opts", JSON.stringify({ amb: true, mix: { music } }));
    saves.tell(send, 1_000);
    saves.keep("a9-opts", JSON.stringify({ amb: false }));
    saves.tell(send, 1_900);
    expect(sent).toEqual([{ t: "options", options: { amb: true, mix: { music: 0.3 } } }]);
    saves.tell(send, 2_000);
    saves.tell(send, 9_000);
    expect(sent).toHaveLength(2);
    // A connection that doesn't take it: later.
    saves.keep("a9-opts", JSON.stringify({ amb: true }));
    saves.tell(() => false, 20_000);
    saves.tell(send, Infinity);
    expect(sent.at(-1)).toEqual({ t: "options", options: { amb: true } });
  });

  it("counts a meeting only from where the server would", () => {
    const saves = using(EMPTY);
    expect(saves.counts("archive", "8", { x: 0, y: 0, z: 100 })).toBe(false);
    expect(saves.counts("archive", "8", { x: 37, y: 0, z: -36 })).toBe(true);
  });
});

describe("what is found, told to the server", () => {
  const pose = (x: number): Pose => ({ x, y: 0, z: 0, heading: 0, motion: "still" });
  const nothing = () => undefined;
  const start = () => {
    const saves = using({ ...EMPTY, notes: NOTES, found: [{ kind: "sub", id: "mill", at: AT }] });
    const mine: Mine = { away: false, pose: pose(0), skin: null, pet: null, seat: null, emote: null };
    const books: unknown[][] = [];
    const session = new Session({ mine: () => mine, put: nothing, stand: nothing, dress: nothing, place: nothing, pet: nothing, sit: nothing, emote: nothing, drop: nothing, playing: nothing, book: (...args) => books.push(args) }, send, saves);
    let time = 0;
    const frame = (ms = 17) => {
      session.frame((time += ms), ms / 1000, true);
    };
    const welcome = () => {
      session.receive({ t: "welcome", id: 1, memberId: "1", now: 0, pose: toWire(pose(0)), players: [], found: [{ kind: "sub", id: "mill", at: AT }] }, time);
    };
    const find = (secrets: object) => {
      saves.keep("a9-progress", JSON.stringify({ ...PROGRESS, subs: { mill: AT }, secrets }));
    };
    const claims = () => sent.filter((m) => m.t === "found");
    welcome();
    return { session, mine, frame, welcome, find, claims, books };
  };

  it("waits until the server knows where they are", () => {
    const { mine, frame, find, claims } = start();
    frame();
    // Carried far away: the warp waits for its turn, the claim behind it.
    mine.pose = pose(90);
    find({ "la-grotte": AT });
    frame();
    expect(claims()).toEqual([]);
    mine.away = true;
    frame(1_300);
    expect(claims()).toEqual([]);
    mine.away = false;
    frame();
    expect(sent.slice(-3).map((m) => m.t)).toContain("warp");
    expect(claims()).toEqual([{ t: "found", kind: "secret", id: "la-grotte" }]);
    expect(sent.findIndex((m) => m.t === "found")).toBeGreaterThan(sent.findLastIndex((m) => m.t === "warp"));
    frame();
    expect(claims()).toHaveLength(1);
  });

  it("says it again on a new connection until it has an answer, and takes a refusal back", () => {
    const { session, frame, welcome, find, claims, books } = start();
    find({ "la-grotte": AT, "la-borne-zero": AT });
    frame();
    expect(claims()).toHaveLength(2);
    session.receive({ t: "found", kind: "secret", id: "la-grotte", at: AT }, 0);
    welcome();
    frame(1_300);
    expect(claims()).toHaveLength(3);
    session.receive({ t: "unfound", kind: "secret", id: "la-borne-zero" }, 0);
    expect(books).toContainEqual(["secret", "la-grotte", AT]);
    expect(books.at(-1)).toEqual(["secret", "la-borne-zero", null]);
    // Out of the book, it can be found again, for real this time.
    find({ "la-grotte": AT, "la-borne-zero": AT });
    frame();
    expect(claims()).toHaveLength(4);
  });
});

describe("asking the site for the account", () => {
  const answer = (status: number, body: unknown) => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response(JSON.stringify(body), { status })));
  };
  it("plays with it, without one, or not at all", async () => {
    answer(200, EMPTY);
    expect([await loadSaves(), SAVES.account]).toEqual([true, true]);
    answer(404, { error: "not_found" });
    expect([await loadSaves(), SAVES.account]).toEqual([true, false]);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const [status, body] of [[500, {}], [200, { found: "all" }]] as const) {
      answer(status, body);
      expect(await loadSaves()).toBe(false);
    }
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("down")));
    expect(await loadSaves()).toBe(false);
  });
});
