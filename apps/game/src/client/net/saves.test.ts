import type { GameAccount } from "@archive-9/game-protocol/account";
import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import { toLook } from "@archive-9/game-protocol/look";
import { toWire, type Pose } from "@archive-9/game-protocol/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSaves, Saves, SAVES } from "./saves.ts";
import { Session, type Mine, type Theirs } from "./session.ts";

const AT = "2026-12-31T10:00:00.000Z";
const EMPTY: GameAccount = { found: [], owned: [], pets: [], emotes: [], look: null, pet: null, options: null, notes: null };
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
    const saves = using({ found: [{ kind: "sub", id: "mill", at: AT }], owned: [], pets: ["renard"], emotes: [], look, pet: "renard", options: { amb: false, mix: { music: 0.4 } }, notes: NOTES });
    expect(read(saves, "a9-progress")).toEqual({ ...PROGRESS, subs: { mill: AT }, playedS: 60, walkedM: 90, shop: { pet: "renard" } });
    expect(saves.owned).toEqual({ piece: [], pet: ["renard"], emote: [] });
    expect(read(saves, "a9-garde")).toEqual({ skin: look, owned: [], entree: true, ia: "no" });
    expect(read(saves, "a9-opts")).toMatchObject({ amb: false, mix: { music: 0.4 }, relief: false, admin: "owner" });
  });

  it("takes the character and the Options of this browser the first time, never what was found there", () => {
    browser.set("a9-progress", JSON.stringify({ ...PROGRESS, secrets: { "la-grotte": AT }, shop: { bal: 12, pet: "roy" } }));
    browser.set("a9-garde", JSON.stringify({ skin: { head: "hat" }, entree: true, ia: "yes" }));
    browser.set("a9-opts", JSON.stringify({ amb: false, devFly: true, music: 7 }));
    const saves = using(EMPTY);
    expect(read(saves, "a9-progress")).toEqual({ ...PROGRESS, shop: { pet: null } });
    expect(read(saves, "a9-garde")).toMatchObject({ skin: { head: "hat" }, entree: true });
    expect(read(saves, "a9-opts")).toMatchObject({ amb: false });
    saves.tell(send, 0);
    expect(sent).toEqual([{ t: "options", options: { amb: false } }, { t: "notes", notes: { ...NOTES, photo: true, playedS: 0, walkedM: 0 } }]);
  });

  it("keeps the first visit's character here until the account has it", () => {
    browser.set("a9-garde", JSON.stringify({ skin: { head: "hat" }, entree: true, ia: "yes" }));
    const saves = using(EMPTY);
    const save = read(saves, "a9-garde");
    saves.keep("a9-garde", JSON.stringify({ ...save, avatar: "3f1c" }));
    // The game's server never answered, and the page is loaded again.
    expect(read(using(EMPTY), "a9-garde")).toMatchObject({ skin: { head: "hat" }, entree: true, ia: "yes", avatar: "3f1c" });
  });

  it("keeps in the browser only what the account doesn't take", () => {
    const saves = using({ ...EMPTY, notes: NOTES, options: {} });
    saves.keep("a9-progress", JSON.stringify({ ...PROGRESS, secrets: { "la-grotte": AT }, shop: { bal: 5 } }));
    saves.keep("a9-garde", JSON.stringify({ skin: { head: "crown" }, owned: ["head:crown"], entree: true }));
    saves.keep("a9-opts", JSON.stringify({ amb: false, relief: true, v: 4 }));
    expect(inBrowser("a9-progress")).toBeNull();
    expect(inBrowser("a9-garde")).toEqual({});
    expect(inBrowser("a9-opts")).toEqual({ relief: true, v: 4 });
  });

  it("wears nothing that isn't theirs, whatever was bought in this browser before", () => {
    const paid = toLook({ head: "crown", back: "dragon", glasses: "round" });
    const known = toLook({ back: "dragon", glasses: "round" });
    browser.set("a9-garde", JSON.stringify({ skin: paid, owned: ["head:crown"], worn: paid, entree: true }));
    const account = { ...EMPTY, notes: NOTES, owned: ["back:dragon"] };
    const saves = using(account);
    expect(saves.shown(paid)).toEqual(known);
    expect(read(using({ ...account, look: known }), "a9-garde")).toMatchObject({ skin: known, owned: ["back:dragon"] });
    // The first visit takes the character from here: without the crown.
    expect(read(using({ ...EMPTY, owned: ["back:dragon"] }), "a9-garde")).toMatchObject({ skin: known, owned: ["back:dragon"] });
    // Bought while they play: the others see it from now on.
    saves.own({ piece: ["back:dragon", "head:crown"], pet: [], emote: [] });
    expect(saves.shown(paid)).toEqual(paid);
    // Without accounts nobody checks.
    expect(using(null).shown(paid)).toEqual(paid);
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
    const mine: Mine = { away: false, pose: pose(0), skin: null, pet: null, petPlayedAt: 0, seat: null, emote: null };
    const books: unknown[][] = [];
    const session = new Session({ mine: () => mine, put: nothing, stand: nothing, dress: nothing, place: nothing, pet: nothing, petPlays: nothing, sit: nothing, emote: nothing, drop: nothing, playing: nothing, book: (...args) => books.push(args), adopt: nothing }, send, saves);
    let time = 0;
    const frame = (ms = 17) => {
      session.frame((time += ms), ms / 1000, true);
    };
    const welcome = () => {
      session.receive({ t: "welcome", id: 1, memberId: "1", now: 0, pose: toWire(pose(0)), players: [], account: { ...EMPTY, notes: NOTES, found: [{ kind: "sub", id: "mill", at: AT }] } }, time);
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

describe("another machine changed the account meanwhile", () => {
  const nothing = () => undefined;
  const LOOKS = { old: toLook({ head: "hat" }), other: toLook({ head: "cap" }), mine: toLook({ head: "beret" }) };
  const SAVED: GameAccount = { ...EMPTY, look: LOOKS.old, pet: "renard", pets: ["renard", "roy"], options: { amb: true, bots: true }, notes: NOTES };
  /** Their page, open since `SAVED`. */
  const open = (saved: GameAccount | null = SAVED) => {
    const saves = using(saved);
    const mine: Mine = { away: false, pose: { x: 0, y: 0, z: 0, heading: 0, motion: "still" }, skin: LOOKS.old, pet: "renard", petPlayedAt: 0, seat: null, emote: null };
    const adopted: Theirs[] = [];
    const adopt = (theirs: Theirs) => {
      adopted.push(theirs);
      if (theirs.look) mine.skin = theirs.look;
      if (theirs.pet !== undefined) mine.pet = theirs.pet;
    };
    const session = new Session({ mine: () => mine, put: nothing, stand: nothing, dress: nothing, place: nothing, pet: nothing, petPlays: nothing, sit: nothing, emote: nothing, drop: nothing, playing: nothing, book: nothing, adopt }, send, saves);
    let time = 0;
    const later = (ms: number) => {
      session.frame((time += ms), 0.017, true);
    };
    const connect = (account: GameAccount | null, figures = false) => {
      sent = [];
      session.receive({ t: "welcome", id: 1, memberId: "1", now: 0, pose: toWire(mine.pose), players: [], account, ...(figures && { figures }) }, time);
      later(2_000);
      return adopted.at(-1);
    };
    const heard = () => {
      session.receive({ t: "pong", at: time, now: time }, time);
    };
    return { saves, mine, connect, later, heard };
  };
  const said = (t: ClientMessage["t"]) => sent.filter((m) => m.t === t);
  const FINALE = { secrets: AT };
  const ELSEWHERE: GameAccount = { ...SAVED, look: LOOKS.other, pet: "roy", options: { amb: false, bots: true }, notes: { ...NOTES, photo: true, finales: FINALE, playedS: 500 } };

  it("takes it all, and sends nothing old over it", () => {
    const page = open();
    page.connect(SAVED);
    page.later(2_000);
    page.heard();
    expect(page.connect(ELSEWHERE)).toEqual({ look: LOOKS.other, pet: "roy", options: ELSEWHERE.options, notes: ELSEWHERE.notes });
    expect(said("options")).toEqual([]);
    expect(said("notes")).toEqual([]);
    expect(said("look")).toEqual([{ t: "look", look: LOOKS.other }]);
    expect(said("pet")).toEqual([{ t: "pet", pet: "roy" }]);
  });

  it("keeps what this page changed and couldn't say, and takes the rest", () => {
    const page = open();
    page.connect(SAVED);
    page.heard();
    // The network is gone, and the page goes on.
    page.saves.keep("a9-opts", JSON.stringify({ amb: true, bots: false }));
    page.mine.skin = LOOKS.mine;
    expect(page.connect(ELSEWHERE)).toEqual({ pet: "roy", options: { amb: false, bots: false }, notes: ELSEWHERE.notes });
    expect(said("options")).toEqual([{ t: "options", options: { amb: false, bots: false } }]);
    expect(said("look")).toEqual([{ t: "look", look: LOOKS.mine }]);
  });

  it("says again what left on a connection that never answered", () => {
    const page = open();
    page.connect(SAVED);
    page.later(5_000);
    page.saves.keep("a9-opts", JSON.stringify({ amb: true, bots: false }));
    page.mine.pet = null;
    page.later(2_000);
    expect(said("options")).toHaveLength(1);
    // The server never read it: this account doesn't have it.
    expect(page.connect(SAVED)).toMatchObject({ options: { amb: true, bots: false } });
    expect(said("options")).toHaveLength(1);
    expect(said("pet")).toEqual([{ t: "pet", pet: null }]);
    // This time it did, and it was changed elsewhere since.
    page.later(2_000);
    page.heard();
    expect(page.connect(SAVED)).toMatchObject({ pet: "renard", options: SAVED.options });
  });

  it("keeps the figures' setting from a server that doesn't know it, and tells the next one", () => {
    const page = open();
    page.connect(SAVED);
    page.saves.keep("a9-opts", JSON.stringify({ amb: false, bots: true, stats: "line" }));
    page.later(2_000);
    page.heard();
    page.later(2_000);
    page.heard();
    expect(said("options")).toEqual([{ t: "options", options: { amb: false, bots: true } }]);
    const kept: GameAccount = { ...SAVED, options: { amb: false, bots: true } };
    expect(page.connect(kept, true)).toMatchObject({ options: { amb: false, bots: true, stats: "line" } });
    expect(said("options")).toEqual([{ t: "options", options: { amb: false, bots: true, stats: "line" } }]);
  });

  it("doesn't let what came from the browser win over a choice made elsewhere", () => {
    browser.set("a9-opts", JSON.stringify({ amb: true, bots: true }));
    browser.set("a9-garde", JSON.stringify({ skin: LOOKS.old, entree: true, ia: "no" }));
    const page = open(EMPTY);
    for (const name of ["a9-opts", "a9-garde"] as const) page.saves.read(name);
    expect(page.connect(ELSEWHERE)).toMatchObject({ look: LOOKS.other, options: ELSEWHERE.options, notes: { photo: true, finales: FINALE } });
    expect(said("options")).toEqual([]);
  });

  it("takes the entry from the browser even when a look came first", () => {
    // A page open before the accounts were only sent its look.
    browser.set("a9-garde", JSON.stringify({ skin: LOOKS.old, entree: true, ia: "yes" }));
    const saves = using({ ...EMPTY, look: LOOKS.other });
    expect(read(saves, "a9-garde")).toMatchObject({ skin: LOOKS.other, entree: true, ia: "yes" });
    saves.tell(send, 0);
    expect(sent).toMatchObject([{ t: "notes", notes: { entered: true, photo: true } }]);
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
