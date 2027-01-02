import { FADERS, gameNotes, gameOptions, type GameNotes } from "@archive-9/game-protocol/account";
import { readClientMessage, type ClientMessage } from "@archive-9/game-protocol/client-message";
import { toLook } from "@archive-9/game-protocol/look";
import { ARCHIVE_IDS, SECRET_IDS, type FoundKind } from "@archive-9/game-protocol/places";
import { CLOSE, PROTOCOL_VERSION, SUBPROTOCOL, toWire, type Pose, type ServerMessage } from "@archive-9/game-protocol/protocol";
import { ARRIVAL, RUN_SPEED, WARP_MS } from "@archive-9/game-protocol/rules";
import { signTicket, type Ticket } from "@archive-9/game-protocol/ticket";
import { createDb, ensureGameRole, forgetMember, GAME_DB_ROLE, readGameAccount, schema } from "@archive-9/db";
import { openGameStore, type SavedGame } from "@archive-9/db/game-store";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { priceOf, REWARDS } from "@archive-9/game-protocol/shop";
import { Accounts, SAVE_MS, type Store } from "./accounts.ts";
import { royApi, type Roy } from "./roy.ts";
import { closeGameServer, createGameServer } from "./server.ts";
import { attachSocket, MESSAGE_MAX_BYTES } from "./socket.ts";
import { fakeRoy, KEY } from "./testing/fake-roy.ts";
import { World, type WorldMessage } from "./world.ts";

const LEO = "100000000000000001";
const SALON = "200000000000000001";
const ticket = (memberId = LEO): Ticket => ({ id: randomUUID(), memberId, name: "leo", manyWindows: true, expiresAt: 0 });
const pose = (x: number, z: number, y = 0): Pose => ({ x, y, z, heading: 0, motion: "still" });
const EMPTY: SavedGame = { found: [], owned: [], pets: [], emotes: [], look: null, pet: null, options: null, notes: null, pose: null };
const NOTES: GameNotes = { entered: true, photo: false, finales: {}, petKey: null, playedS: 0, walkedM: 0 };

/** A database in memory. */
function memory(saved: SavedGame | null = EMPTY) {
  const kept = { ...EMPTY, ...saved, found: [...(saved?.found ?? [])] };
  const store = {
    enter: vi.fn<Store["enter"]>(() => Promise.resolve(saved && { ...kept, found: [...kept.found] })),
    discover: vi.fn<Store["discover"]>((_, found) => Promise.resolve(void kept.found.push(...found))),
    save: vi.fn<Store["save"]>((_, change) => Promise.resolve(Boolean(Object.assign(kept, change)))),
    channels: () => Promise.resolve([{ id: SALON, place: 0 }]),
    remaining: vi.fn<Store["remaining"]>((ids) => Promise.resolve(new Set(ids))),
  };
  return { store, kept };
}

async function playing(saved?: Partial<SavedGame> | null) {
  const { store, kept } = memory(saved === null ? null : { ...EMPTY, ...saved });
  const errors: unknown[] = [];
  let now = 0;
  const world = new World();
  const closed: number[] = [];
  const accounts = new Accounts(store, {
    failed: (error) => errors.push(error),
    stored: (of, found) => {
      world.confirm(of, found);
    },
    gone: (memberId) => {
      world.forget(memberId, now);
    },
  });
  const account = await accounts.open(LEO, 0);
  const got: ServerMessage[] = [];
  const link = { send: (text: string) => got.push(JSON.parse(text) as ServerMessage), close: (code: number) => closed.push(code) };
  const player = world.enter(ticket(), link, 0, account);
  const say = (message: WorldMessage, later = 0) => {
    if (world.receive(player, message, (now += later))) void accounts.write(LEO);
    return got.at(-1);
  };
  /** Said, and what comes back once the database answered. */
  const find = async (kind: FoundKind, id: string, later = 0) => {
    say({ t: "found", kind, id }, later);
    await vi.waitFor(() => { expect(got.at(-1)).toMatchObject({ kind, id }); });
    return got.at(-1);
  };
  /** At a run, as a page does it. */
  const walk = (x: number, z: number, y = 0) => {
    const far = Math.hypot(player.pose.x - x, player.pose.z - z);
    const steps = Math.ceil(far / 10);
    const from = player.pose;
    for (let k = 1; k <= steps; k++) say({ t: "move", n: player.back, at: now, pose: toWire(pose(from.x + ((x - from.x) * k) / steps, from.z + ((z - from.z) * k) / steps, y)) }, 10_000 / RUN_SPEED);
    expect(player.pose).toMatchObject({ x, z });
  };
  return { world, account, accounts, store, kept, player, link, got, say, find, walk, errors, closed, now: () => now };
}

describe("what a player finds", () => {
  it("is refused when they aren't there, whatever their page says", async () => {
    const { say, account, player } = await playing();
    for (const id of SECRET_IDS.filter((s) => s !== "la-borne-zero")) expect(say({ t: "found", kind: "secret", id })).toEqual({ t: "unfound", kind: "secret", id });
    for (const id of ARCHIVE_IDS) expect(say({ t: "found", kind: "archive", id })).toMatchObject({ t: "unfound" });
    expect(say({ t: "found", kind: "sub", id: "keep" })).toMatchObject({ t: "unfound" });
    expect(say({ t: "found", kind: "zone", id: "castle" })).toMatchObject({ t: "unfound" });
    // A channel nobody may know of answers like one that doesn't exist.
    expect(say({ t: "found", kind: "sub", id: "salon-300000000000000009" })).toMatchObject({ t: "unfound" });
    expect(say({ t: "found", kind: "sub", id: "constructor" })).toMatchObject({ t: "unfound" });
    // Saying they stand there doesn't take them there.
    say({ t: "warp", n: 0, at: 0, pose: toWire(pose(-182, -84)) }, 2_000);
    expect(player.pose).toMatchObject({ ...ARRIVAL });
    expect(say({ t: "found", kind: "secret", id: "la-grotte" })).toMatchObject({ t: "unfound" });
    expect(account.toPage().found).toEqual([]);
  });

  it("is theirs once they walked there, once, in all their windows and in the database", async () => {
    const { world, find, walk, account, accounts, kept, got } = await playing();
    const other: ServerMessage[] = [];
    world.enter(ticket(), { send: (text) => other.push(JSON.parse(text) as ServerMessage), close: () => undefined }, 0, account);
    walk(118, -108);
    const first = await find("secret", "le-cimetiere-des-fragments");
    expect(first).toMatchObject({ t: "found", kind: "secret", id: "le-cimetiere-des-fragments" });
    expect(other.at(-1)).toEqual(first);
    walk(0, 100);
    // Said again from elsewhere: it is theirs, with its first date.
    expect(await find("secret", "le-cimetiere-des-fragments", 60_000)).toEqual(first);
    await accounts.write(LEO);
    expect(kept.found).toHaveLength(1);
    expect(got.filter((m) => m.t === "found")).toHaveLength(2);
  });

  it("includes the houses of the public channels", async () => {
    const { find, walk } = await playing();
    walk(34, 73);
    expect(await find("sub", `salon-${SALON}`)).toMatchObject({ t: "found" });
  });

  it("stays on the page when the server keeps no accounts", () => {
    const world = new World();
    const got: ServerMessage[] = [];
    const player = world.enter(ticket(), { send: (text) => got.push(JSON.parse(text) as ServerMessage), close: () => undefined }, 0);
    expect(got[0]).toMatchObject({ t: "welcome", account: null });
    world.receive(player, { t: "found", kind: "secret", id: "la-grotte" }, 0);
    world.receive(player, { t: "pet", pet: "cle" }, 0);
    world.receive(player, { t: "warp", n: 0, at: 0, pose: toWire(pose(-182, -84)) }, 0);
    expect(got).toHaveLength(1);
    expect(player).toMatchObject({ pet: "cle", pose: { x: -182 } });
  });
});

describe("what discoveries open", () => {
  const all = (kind: string, ids: string[]) => ids.map((id) => ({ kind, id, at: new Date(0) }));

  it("keeps the two pets nobody sells for those who earned them", async () => {
    const nobody = await playing({ found: all("secret", SECRET_IDS.slice(1)), pet: "renard", pets: ["renard"] });
    nobody.say({ t: "pet", pet: "cle" });
    nobody.say({ t: "pet", pet: "mini9" });
    expect(nobody.player.pet).toBeNull();
    expect(nobody.account.pet).toBe("renard");
    const both = await playing({ found: [...all("secret", SECRET_IDS), ...all("archive", ARCHIVE_IDS)] });
    both.say({ t: "pet", pet: "cle" });
    expect(both.player.pet).toBe("cle");
    both.say({ t: "pet", pet: "mini9" });
    expect(both.account.pet).toBe("mini9");
    both.say({ t: "pet", pet: null });
    expect(both.account.pet).toBeNull();
  });

  it("shows no pet nor emote that is for sale and not theirs", async () => {
    const { say, player, account } = await playing({ pet: "renard", emotes: ["dragon"] });
    expect(player.pet).toBeNull();
    say({ t: "pet", pet: "renard" });
    expect(player.pet).toBeNull();
    say({ t: "emote", emote: { id: "eclipse", at: 0 } });
    expect(player.emote).toBeNull();
    say({ t: "emote", emote: { id: "dragon", at: 0 } });
    expect(player.emote).toMatchObject({ id: "dragon" });
    // Bought while they play.
    account.own({ piece: [], pet: ["renard"], emote: [] });
    say({ t: "pet", pet: "renard" });
    expect(account.pet).toBe("renard");
  });

  it("shows and keeps no paid piece they don't own", async () => {
    const { say, player, account, world } = await playing({ owned: ["head:crown"] });
    const others: ServerMessage[] = [];
    world.enter(ticket("100000000000000002"), { send: (text: string) => others.push(JSON.parse(text) as ServerMessage), close: () => undefined }, 0);
    const [free, theirs] = [toLook({ head: "cap" }), toLook({ head: "crown" })];
    say({ t: "look", look: free });
    // A modified page: one that isn't theirs, alone or beside one that is.
    for (const wrong of [{ head: "wizard" }, { head: "crown", back: "dragon" }, { top: { style: "plate" } }, { hair: { shape: "twin" } }]) say({ t: "look", look: toLook(wrong) });
    expect(player.look).toEqual(free);
    expect(account.look).toEqual(free);
    say({ t: "look", look: theirs });
    expect(others.filter((m) => m.t === "look").map((m) => m.look)).toEqual([free, theirs]);
    expect(account.look).toEqual(theirs);
  });

  it("takes off what was saved before it was checked", async () => {
    const { account } = await playing({ owned: ["back:dragon"], look: toLook({ head: "crown", back: "dragon", glasses: "round" }) });
    expect(account.toPage()).toMatchObject({ owned: ["back:dragon"], look: toLook({ back: "dragon", glasses: "round" }) });
    // Whoever has no account any more owns nothing either.
    expect((await playing(null)).account.mayWear(toLook({ head: "crown" }))).toBe(false);
  });

  it("lets the bird carry only who found it, to a place they know", async () => {
    const mill = pose(-112, 63);
    const fly = async (found: SavedGame["found"]) => {
      const { say, player } = await playing({ found });
      say({ t: "warp", n: 0, at: 0, pose: toWire(mill) }, 5_000);
      return player.pose.x === mill.x;
    };
    const bird = all("secret", ["le-pigeonnier-oublie"]);
    expect(await fly([])).toBe(false);
    expect(await fly(bird)).toBe(false);
    expect(await fly(all("sub", ["mill"]))).toBe(false);
    expect(await fly([...bird, ...all("sub", ["mill"])])).toBe(true);
  });

  it("still lets the game move them: the arrival, a door, a short hop", async () => {
    const { say, player, walk } = await playing();
    say({ t: "warp", n: 0, at: 0, pose: toWire(pose(0, 272)) });
    expect(player.pose.z).toBe(272);
    say({ t: "warp", n: 0, at: 0, pose: toWire(pose(0, 196)) }, WARP_MS * 1.2);
    expect(player.pose.z).toBe(196);
    walk(0, -10);
    say({ t: "warp", n: 0, at: 0, pose: toWire(pose(0, -19.5)) }, WARP_MS * 1.2);
    say({ t: "warp", n: 0, at: 0, pose: toWire(pose(0, -10.9)) }, WARP_MS * 1.2);
    say({ t: "warp", n: 0, at: 0, pose: toWire(pose(9, 0)) }, WARP_MS * 1.2);
    expect(player).toMatchObject({ back: 0, pose: { x: 9, z: 0 } });
  });
});

describe("an account", () => {
  it("gives back what was chosen, and keeps what changes", async () => {
    const look = toLook({ hair: { shape: "bun" } });
    const { store, kept, say, accounts, player } = await playing({ look, pet: "renard", pets: ["renard"], options: { amb: false }, pose: [1200, 0, 3400, 0, 0], found: [{ kind: "sub", id: "mill", at: new Date(5) }] });
    expect(player.pose).toMatchObject({ x: 12, z: 34 });
    say({ t: "options", options: { amb: true, mix: { music: 0.4 } } });
    say({ t: "notes", notes: { ...NOTES, petKey: 2 } });
    say({ t: "look", look: toLook({ back: "cape" }) });
    await accounts.write(LEO);
    expect(kept).toMatchObject({ options: { amb: true, mix: { music: 0.4 } }, notes: { entered: true, petKey: 2 }, look: { back: "cape" }, pet: "renard" });
    await accounts.write(LEO);
    expect(store.save).toHaveBeenCalledTimes(1);
  });

  it("starts from nothing for what the database holds and nobody can read any more", async () => {
    const { account } = await playing({ look: { hat: "gone" }, pet: "dodo", options: { amb: "loud" }, notes: 3, pose: ["x"] });
    expect(account).toMatchObject({ look: null, pet: null, options: null, notes: null, pose: null });
  });

  it("lets time played and metres walked grow no faster than the clock", async () => {
    const { say, account } = await playing({ notes: { ...NOTES, playedS: 100, walkedM: 50 } });
    say({ t: "notes", notes: { ...NOTES, playedS: 1e9, walkedM: 1e9 } }, 10_000);
    expect(account.notes).toMatchObject({ playedS: 112, walkedM: 50 + 12 * RUN_SPEED });
    say({ t: "notes", notes: NOTES }, 10_000);
    expect(account.notes).toMatchObject({ playedS: 112, walkedM: 50 + 12 * RUN_SPEED });
  });

  it("tries again what the database refused, even once they left", async () => {
    vi.useFakeTimers();
    try {
      const { store, say, accounts, account, kept, got, errors } = await playing();
      store.discover.mockRejectedValueOnce(new Error("down")).mockRejectedValueOnce(new Error("still down"));
      say({ t: "found", kind: "secret", id: "la-borne-zero" });
      // 7.4 m from where they arrive, 4 m and a step around it: they walk a little first.
      expect(kept.found).toEqual([]);
      say({ t: "move", n: 0, at: 0, pose: toWire(pose(5, 196)) }, 1_000);
      say({ t: "found", kind: "secret", id: "la-borne-zero" });
      await accounts.close(account);
      expect(errors).toHaveLength(2);
      expect(kept.found).toEqual([]);
      // Not theirs yet: their page would never say it again.
      expect(got.some((m) => m.t === "found")).toBe(false);
      expect(account.toPage().found).toEqual([]);
      await vi.advanceTimersByTimeAsync(SAVE_MS);
      expect(kept.found).toMatchObject([{ kind: "secret", id: "la-borne-zero" }]);
      expect(got.at(-1)).toMatchObject({ t: "found", id: "la-borne-zero" });
      expect(kept.pose).toEqual(toWire(pose(5, 196)));
      await accounts.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("writes at once only what is new, whatever a page repeats", async () => {
    const { store, say, find } = await playing();
    say({ t: "move", n: 0, at: 0, pose: toWire(pose(5, 196)) }, 1_000);
    await find("secret", "la-borne-zero");
    await vi.waitFor(() => { expect(store.save).toHaveBeenCalledTimes(1); });
    for (let k = 0; k < 200; k++) {
      say({ t: "move", n: 0, at: 0, pose: toWire(pose(5 + (k % 2) / 10, 196)) }, 20);
      say({ t: "found", kind: "secret", id: k % 2 ? "la-borne-zero" : "la-grotte" });
    }
    await new Promise((resolve) => setImmediate(resolve));
    expect(store.save).toHaveBeenCalledTimes(1);
    expect(store.discover).toHaveBeenCalledTimes(1);
  });

  it("holds one write and one more behind it when the database stalls", async () => {
    const { store, say, account, accounts, kept } = await playing();
    const { promise, resolve: answer } = Promise.withResolvers<boolean>();
    store.save.mockReturnValueOnce(promise);
    say({ t: "options", options: { amb: false } });
    void accounts.write(LEO);
    await vi.waitFor(() => { expect(store.save).toHaveBeenCalledTimes(1); });
    say({ t: "options", options: { amb: true } });
    const waiting = new Set(Array.from({ length: 1_000 }, () => account.write(store)));
    expect(waiting.size).toBe(1);
    expect(store.save).toHaveBeenCalledTimes(1);
    answer(true);
    await Promise.all(waiting);
    expect(store.save).toHaveBeenCalledTimes(2);
    expect(kept.options).toEqual({ amb: true });
  });

  it("never unsees what was seen, whatever an older page says", async () => {
    const [first, later] = ["2026-12-30T10:00:00.000Z", "2026-12-31T10:00:00.000Z"];
    const { say, account } = await playing({ notes: { ...NOTES, finales: { secrets: first } } });
    say({ t: "notes", notes: { ...NOTES, entered: false, finales: {} } });
    expect(account.notes).toMatchObject({ entered: true, finales: { secrets: first } });
    say({ t: "notes", notes: { ...NOTES, finales: { secrets: later, places: later } } });
    expect(account.notes?.finales).toEqual({ secrets: first, places: later });
  });

  it("lets go of someone erased while they play", async () => {
    vi.useFakeTimers();
    try {
      const { world, store, accounts, account, closed } = await playing({ pose: [1200, 0, 3400, 0, 0] });
      await vi.advanceTimersByTimeAsync(SAVE_MS);
      expect(closed).toEqual([]);
      store.remaining.mockResolvedValue(new Set());
      store.enter.mockResolvedValue(null);
      await vi.advanceTimersByTimeAsync(SAVE_MS);
      expect(closed).toEqual([CLOSE.expired]);
      expect(world.size).toBe(0);
      // Back at once: nothing of before, not even where they stood. The old window's end doesn't touch the new one.
      const again = await accounts.open(LEO, 0);
      await accounts.close(account);
      const got: ServerMessage[] = [];
      world.enter(ticket(), { send: (text) => got.push(JSON.parse(text) as ServerMessage), close: () => undefined }, 0, again);
      expect(got[0]).toMatchObject({ pose: toWire({ ...pose(ARRIVAL.x, ARRIVAL.z), heading: Math.PI }), account: { found: [], look: null, notes: null } });
      expect(await accounts.open(LEO, 0)).toBe(again);
      await accounts.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps nothing of someone who asked to be forgotten", async () => {
    const { store, say, accounts } = await playing(null);
    say({ t: "move", n: 0, at: 0, pose: toWire(pose(5, 196)) }, 1_000);
    expect(say({ t: "found", kind: "secret", id: "la-borne-zero" })).toMatchObject({ t: "found" });
    await accounts.write(LEO);
    expect(store.discover).not.toHaveBeenCalled();
    expect(store.save).not.toHaveBeenCalled();
  });

  it("fits in a message with everything in it, and takes nothing else", () => {
    const at = "2026-12-31T10:00:00.000Z";
    const notes = { t: "notes", notes: { entered: true, photo: false, finales: { secrets: at, places: at, archives: at }, petKey: "used", playedS: 123456789.123456, walkedM: 123456789.123456 } };
    const options = { t: "options", options: { music: "x".repeat(40), musicRate: "normal", amb: false, bots: false, smooth: false, grain: "bc", seeDelay: 0.123456789012, seeTurn: 0.123456789012, zoneCam: false, emoFlash: false, stats: "line", mix: Object.fromEntries(FADERS.map((k) => [k, 0.55])) } };
    for (const message of [notes, options]) {
      expect(JSON.stringify(message).length).toBeLessThan(MESSAGE_MAX_BYTES);
      expect(readClientMessage(JSON.stringify(message))).toEqual(message);
    }
    expect(gameOptions.safeParse({ devFly: true }).success).toBe(false);
    expect(gameNotes.safeParse({ ...NOTES, secrets: {} }).success).toBe(false);
    for (const id of ["", "../x", "A", "x".repeat(41)]) expect(readClientMessage(JSON.stringify({ t: "found", kind: "sub", id }))).toBeNull();
  });
});

const base = process.env.TEST_DATABASE_URL;
describe.skipIf(!base)("a game in the real database", () => {
  const SECRET = "s".repeat(32);
  const SITE = "https://archive.example.org";
  const PASSWORD = "p".repeat(24);
  let test: Awaited<ReturnType<typeof createTestDatabase>>;
  let owner: ReturnType<typeof createDb>;
  let url: string;
  beforeAll(async () => {
    test = await createTestDatabase(base ?? "");
    owner = createDb(test.url);
    await owner.db.insert(schema.members).values({ id: LEO, username: "leo" });
    await ensureGameRole(owner.client, PASSWORD);
    const as = new URL(test.url);
    as.username = GAME_DB_ROLE;
    as.password = PASSWORD;
    url = as.toString();
  });
  afterAll(async () => {
    await owner.close();
    await test.drop();
  });

  /** A whole server, as main.ts makes it, and a way in. */
  const start = async (database = url, roy: Roy | null = null) => {
    const store = openGameStore(database);
    const server = createGameServer();
    const logged: string[] = [];
    const socket = attachSocket(server, { secret: SECRET, origin: SITE, store, roy, log: (_, text) => logged.push(text) });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const enter = async () => {
      const ws = new WebSocket(`ws://127.0.0.1:${String((server.address() as AddressInfo).port)}/jeu/ws?v=${String(PROTOCOL_VERSION)}`, [SUBPROTOCOL, signTicket(SECRET, { id: LEO, name: "leo", manyWindows: true })], { origin: SITE });
      ws.on("error", () => undefined);
      const got: ServerMessage[] = [];
      ws.on("message", (data: Buffer) => got.push(JSON.parse(data.toString()) as ServerMessage));
      const status = await new Promise<number | undefined>((resolve) => {
        ws.on("open", () => { resolve(101); });
        ws.on("unexpected-response", (_, response) => { resolve(response.statusCode); });
      });
      if (status === 101) await vi.waitFor(() => { expect(got).not.toEqual([]); });
      return { ws, got, status, say: (message: ClientMessage) => { ws.send(JSON.stringify(message)); } };
    };
    const stop = async () => {
      await closeGameServer(server, socket, 500);
      await socket.saved();
      await store.close();
    };
    return { enter, stop, logged };
  };

  it("is found again by another page, on another server", async () => {
    const first = await start();
    const here = await first.enter();
    expect(here.got[0]).toMatchObject({ t: "welcome", memberId: LEO, account: { found: [] } });
    here.say({ t: "found", kind: "secret", id: "le-pigeonnier-oublie" });
    here.say({ t: "move", n: 0, at: 0, pose: toWire(pose(4, 197)) });
    here.say({ t: "found", kind: "secret", id: "la-borne-zero" });
    here.say({ t: "look", look: toLook({ back: "cape" }) });
    here.say({ t: "pet", pet: "cle" });
    here.say({ t: "options", options: { amb: false } });
    await vi.waitFor(() => { expect(here.got.map((m) => m.t)).toEqual(expect.arrayContaining(["found", "unfound"])); });
    await first.stop();

    const second = await start();
    const there = await second.enter();
    expect(there.got[0]).toMatchObject({ t: "welcome", pose: toWire(pose(4, 197)), account: { found: [{ kind: "secret", id: "la-borne-zero" }], look: { back: "cape" }, options: { amb: false } } });
    expect(await readGameAccount(owner.db, LEO)).toMatchObject({ look: { back: "cape" }, pet: null, options: { amb: false } });

    // Forgotten while they play: nothing written after that brings them back.
    await forgetMember(owner.db, LEO);
    there.say({ t: "found", kind: "sub", id: "south-pass" });
    await second.stop();
    expect(await readGameAccount(owner.db, LEO)).toBeNull();
  });

  it("pays the letter to whoever found the castle, on whatever visit they claim it", async () => {
    await owner.client`update members set opted_out_at = null`;
    const service = await fakeRoy({ player: 1_000 });
    const visit = async (paid: number) => {
      const game = await start(url, royApi({ url: service.url, key: KEY }));
      const { got, say } = await game.enter();
      const purses = () => got.filter((m) => m.t === "purse");
      await vi.waitFor(() => { expect(purses()).toHaveLength(1); });
      say({ t: "letter" });
      say({ t: "purse" });
      await vi.waitFor(() => { expect(purses().length).toBeGreaterThan(1); });
      await vi.waitFor(() => { expect(purses().at(-1)?.purse.balance).toBe(1_000 + paid); });
      await game.stop();
      expect(service.applied).toHaveLength(paid ? 1 : 0);
      expect(await owner.client`select 1 from game_moves where kind = 'letter'`).toHaveLength(paid ? 1 : 0);
    };
    await visit(0);
    await owner.client`insert into game_discoveries (member_id, kind, place_id, found_at) values (${LEO}, 'zone', 'castle', now())`;
    await visit(REWARDS.letter);
    await visit(REWARDS.letter);
    await service.close();
    // The next test begins again, the castle found.
    await owner.client`delete from game_moves`;
  });

  it("pays a secret and a letter once, and sells to both windows at once", async () => {
    await owner.client`update members set opted_out_at = null`;
    const service = await fakeRoy({ player: 20_000 });
    const all = await start(url, royApi({ url: service.url, key: KEY }));
    const [here, there] = [await all.enter(), await all.enter()];
    const purse = (got: ServerMessage[]) => got.findLast((m) => m.t === "purse")?.purse;
    await vi.waitFor(() => { expect(purse(here.got)).toMatchObject({ shop: "open", balance: 20_000, moves: [] }); });
    here.say({ t: "letter" });
    there.say({ t: "letter" });
    here.say({ t: "move", n: 0, at: 0, pose: toWire(pose(4, 197)) });
    here.say({ t: "found", kind: "secret", id: "la-borne-zero" });
    const won = REWARDS.letter + REWARDS.secret;
    await vi.waitFor(() => { expect(purse(there.got)?.balance).toBe(20_000 + won); });

    const price = priceOf("pet", "renard") ?? 0;
    for (const page of [here, there]) page.say({ t: "buy", kind: "pet", id: "renard", price });
    await vi.waitFor(() => { for (const { got } of [here, there]) expect(got.at(-1)).toMatchObject({ t: "deal", id: "renard" }); });
    for (const { got } of [here, there]) expect(purse(got)).toMatchObject({ balance: 20_000 + won - price, owned: { pet: ["renard"] } });
    here.say({ t: "pet", pet: "renard" });
    await vi.waitFor(() => { expect(there.got.at(-1)).toMatchObject({ t: "pet", pet: "renard" }); });
    here.say({ t: "buy", kind: "pet", id: "renard", price: price - 1 });
    await vi.waitFor(() => { expect(here.got.at(-1)).toMatchObject({ t: "deal", end: "price" }); });
    await all.stop();

    // Everything again on the next server: nothing more is paid.
    const next = await start(url, royApi({ url: service.url, key: KEY }));
    const back = await next.enter();
    expect(back.got[0]).toMatchObject({ account: { pet: "renard", pets: ["renard"] } });
    back.say({ t: "letter" });
    await vi.waitFor(() => { expect(purse(back.got)?.moves).toHaveLength(3); });
    await next.stop();
    expect(service.applied).toHaveLength(3);
    await service.close();
  });

  it("closes the shop without a key, and plays all the same", async () => {
    const { enter, stop } = await start();
    const { got, say } = await enter();
    await vi.waitFor(() => { expect(got.at(-1)).toMatchObject({ t: "purse", purse: { shop: "closed", balance: null } }); });
    say({ t: "buy", kind: "emote", id: "dragon", price: priceOf("emote", "dragon") ?? 0 });
    await vi.waitFor(() => { expect(got.at(-1)).toMatchObject({ t: "deal", end: "closed" }); });
    await stop();
  });

  it("lets nobody in without their game", async () => {
    const down = await start("postgres://nobody:x@127.0.0.1:1/none");
    expect((await down.enter()).status).toBe(404);
    expect(down.logged).toContain("turned away, account unread");
    await down.stop();
  });
});
