import { PIECES, toLook } from "@archive-9/game-protocol/look";
import { CLOSE, PROTOCOL_VERSION, SUBPROTOCOL, type ServerMessage } from "@archive-9/game-protocol/protocol";
import { SIGNS_BURST, WARP_MS } from "@archive-9/game-protocol/rules";
import { signTicket } from "@archive-9/game-protocol/ticket";
import { once } from "node:events";
import type { Server } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { closeGameServer, createGameServer } from "./server.ts";
import { Courses } from "./courses.ts";
import { attachSocket, MESSAGE_MAX_BYTES, MESSAGES_BURST, SOCKET_PATH, TRIAL_SOCKET_PATH, type GameSocket } from "./socket.ts";

const SECRET = "s".repeat(32);
const SITE = "https://archive.example.org";
const LEO = { id: "100000000000000001", name: "leo", manyWindows: false };
const ADA = { id: "100000000000000002", name: "ada", manyWindows: false };

let server: Server;
let socket: GameSocket;
let port: number;
let logged: Record<string, unknown>[];

beforeEach(async () => {
  server = createGameServer();
  const lines: typeof logged = [];
  logged = lines;
  socket = attachSocket(server, { secret: SECRET, origin: SITE, log: (what, text) => lines.push({ ...what, text }) });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  port = (server.address() as AddressInfo).port;
});
afterEach(async () => {
  await closeGameServer(server, socket, 200);
});

interface Entry {
  origin?: string;
  path?: string;
  protocols?: string[];
}
const open = (ticket: string, { origin = SITE, path = `${SOCKET_PATH}?v=${String(PROTOCOL_VERSION)}`, protocols = [SUBPROTOCOL, ticket] }: Entry = {}) => {
  const ws = new WebSocket(`ws://127.0.0.1:${String(port)}${path}`, protocols, { origin });
  const got: ServerMessage[] = [];
  ws.on("message", (data: Buffer) => got.push(JSON.parse(data.toString()) as ServerMessage));
  return { ws, got };
};
/** What the door answered: the HTTP status of a refusal, or 101. */
const door = (ws: WebSocket) =>
  new Promise<number | undefined>((resolve) => {
    ws.on("unexpected-response", (_, response) => {
      resolve(response.statusCode);
    });
    ws.on("open", () => {
      resolve(101);
    });
  });
const closing = async (ws: WebSocket) => ((await once(ws, "close")) as [number])[0];

describe("the game's door", () => {
  it("opens with a ticket, once", async () => {
    const ticket = signTicket(SECRET, LEO);
    const { ws, got } = open(ticket);
    expect(await door(ws)).toBe(101);
    expect(ws.protocol).toBe(SUBPROTOCOL);
    await vi.waitFor(() => {
      expect(got[0]).toMatchObject({ t: "welcome", players: [] });
    });
    expect(await door(open(ticket).ws)).toBe(404);
  });

  it("answers 404 to anything else", async () => {
    const good = () => signTicket(SECRET, LEO);
    const refused = [
      open(good(), { origin: "https://evil.example" }),
      open(good(), { path: "/other" }),
      open(good(), { protocols: ["other", good()] }),
      open(good(), { protocols: [SUBPROTOCOL] }),
      open(signTicket("x".repeat(32), LEO)),
      open(signTicket(SECRET, LEO, Date.now() - 60_000)),
    ];
    expect(await Promise.all(refused.map(({ ws }) => door(ws)))).toEqual(refused.map(() => 404));
    expect(socket.world.size).toBe(0);
  });

  it("is at another address for a trial", async () => {
    const trial = createGameServer();
    const there = attachSocket(trial, { secret: SECRET, origin: SITE, path: TRIAL_SOCKET_PATH });
    trial.listen(0, "127.0.0.1");
    await once(trial, "listening");
    const at = (path: string) => door(new WebSocket(`ws://127.0.0.1:${String((trial.address() as AddressInfo).port)}${path}?v=${String(PROTOCOL_VERSION)}`, [SUBPROTOCOL, signTicket(SECRET, LEO)], { origin: SITE }));
    expect([await at(SOCKET_PATH), await at(TRIAL_SOCKET_PATH)]).toEqual([404, 101]);
    await closeGameServer(trial, there, 200);
  });

  it("tells everyone who finished a course last, on a trial's server and nowhere else", async () => {
    const start = '{"t":"course","id":"ruines","at":"start","falls":0}';
    const trial = createGameServer();
    const there = attachSocket(trial, { secret: SECRET, origin: SITE, path: TRIAL_SOCKET_PATH, courses: new Courses() });
    trial.listen(0, "127.0.0.1");
    await once(trial, "listening");
    const url = `ws://127.0.0.1:${String((trial.address() as AddressInfo).port)}${TRIAL_SOCKET_PATH}?v=${String(PROTOCOL_VERSION)}`;
    const come = async (id: string, name: string) => {
      const ws = new WebSocket(url, [SUBPROTOCOL, signTicket(SECRET, { ...LEO, id, name })], { origin: SITE });
      const got: { t: string }[] = [];
      ws.on("message", (data: Buffer) => got.push(JSON.parse(data.toString()) as { t: string }));
      expect(await door(ws)).toBe(101);
      return { ws, got, last: () => got.filter((m) => m.t === "course").at(-1) };
    };
    const lou = await come("100000000000000021", "Lou");
    const nico = await come("100000000000000022", "Nico");
    const stand = (x: number, y: number, z: number) => { lou.ws.send(JSON.stringify({ t: "warp", n: 0, at: 0, pose: [x, y, z, 0, 0] })); };
    stand(-6490, 200, -19180);
    lou.ws.send(start);
    await vi.waitFor(() => { expect(nico.last()).toEqual({ t: "course", id: "ruines", by: null }); });
    await new Promise((resolve) => setTimeout(resolve, WARP_MS + 50));
    stand(-5600, 1940, -20800);
    lou.ws.send('{"t":"course","id":"ruines","at":"end","falls":3}');
    await vi.waitFor(() => { expect(nico.last()).toMatchObject({ by: { name: "Lou", falls: 3 } }); });
    const late = await come("100000000000000023", "Inès");
    await vi.waitFor(() => { expect(late.last()).toMatchObject({ by: { name: "Lou", falls: 3 } }); });
    await closeGameServer(trial, there, 200);

    // The real game hears it and says nothing.
    const { ws, got } = open(signTicket(SECRET, LEO));
    await door(ws);
    ws.send(start);
    ws.send('{"t":"ping","at":1}');
    await vi.waitFor(() => { expect(got.some((m) => (m as { t: string }).t === "pong")).toBe(true); });
    expect(got.some((m) => (m as { t: string }).t === "course")).toBe(false);
  });

  it("hangs up on a refused request that goes on sending", async () => {
    const client = connect(port, "127.0.0.1");
    await once(client, "connect");
    client.write(`POST ${SOCKET_PATH} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nContent-Length: 200000\r\n\r\n`);
    client.write(Buffer.alloc(100_000));
    client.resume();
    // Cut with bytes still unread, the connection may end by a reset: hung up all the same. once() would throw on it.
    client.on("error", () => undefined);
    await new Promise<void>((resolve) => client.once("close", () => { resolve(); }));
    const open = await new Promise<number>((resolve) => server.getConnections((_, count) => { resolve(count); }));
    expect(open).toBe(0);
  });

  it("tells an old page to reload", async () => {
    expect(await closing(open(signTicket(SECRET, LEO), { path: `${SOCKET_PATH}?v=0` }).ws)).toBe(CLOSE.outdated);
  });

  it("gives the game to the last window", async () => {
    const first = open(signTicket(SECRET, LEO));
    await door(first.ws);
    const closed = closing(first.ws);
    await door(open(signTicket(SECRET, LEO)).ws);
    expect(await closed).toBe(CLOSE.elsewhere);
    expect(socket.world.size).toBe(1);
  });

  it("closes on a message that isn't one, and on a flood", async () => {
    for (const bad of ["{", '{"t":"fly"}', '{"t":"ping","at":1,"more":2}', '{"t":"move","n":0,"at":0,"pose":[0,0,0.5,0,0]}', '{"t":"move","n":0,"pose":[0,0,0,0,0]}', Buffer.from([1, 2])]) {
      const { ws } = open(signTicket(SECRET, LEO));
      await door(ws);
      ws.send(bad);
      expect(await closing(ws), String(bad)).toBe(CLOSE.misbehaved);
    }
    const { ws } = open(signTicket(SECRET, LEO));
    await door(ws);
    for (let i = 0; i < MESSAGES_BURST + 50; i++) ws.send('{"t":"ping","at":1}');
    expect(await closing(ws)).toBe(CLOSE.misbehaved);
  });

  it("says how it is doing to who asks, and nothing of anyone", async () => {
    const [leo, ada] = [open(signTicket(SECRET, LEO)), open(signTicket(SECRET, ADA))];
    await Promise.all([door(leo.ws), door(ada.ws)]);
    await vi.waitFor(() => {
      expect(leo.got[0]).toMatchObject({ t: "welcome", figures: true });
    });
    // It has just started: nothing to say yet, and it still answers.
    leo.ws.send('{"t":"ping","at":1,"figures":true}');
    await vi.waitFor(() => {
      expect(leo.got.at(-1)).toEqual({ t: "pong", at: 1, now: expect.any(Number) as number });
    });
    vi.spyOn(process, "uptime").mockReturnValue(3_725);
    await vi.waitFor(() => {
      leo.ws.send('{"t":"ping","at":2,"figures":true}');
      const answer = leo.got.findLast((m) => m.t === "pong");
      expect(answer).toEqual({ t: "pong", at: 2, now: expect.any(Number) as number, figures: { work: expect.any(Number) as number, rate: expect.any(Number) as number, memory: expect.any(Number) as number, up: 62, places: 60 } });
    }, { timeout: 8_000, interval: 250 });
    ada.ws.send('{"t":"ping","at":3}');
    await vi.waitFor(() => {
      expect(ada.got.at(-1)).toEqual({ t: "pong", at: 3, now: expect.any(Number) as number });
    });
    ada.ws.send('{"t":"ping","at":4,"figures":"all"}');
    expect(await closing(ada.ws)).toBe(CLOSE.misbehaved);
  }, 12_000);

  it("refuses a look, an emote, a pet or a seat that isn't the game's", async () => {
    const look = toLook({});
    const bad = [
      { t: "look", look: { ...look, head: "<b>hat</b>" } },
      { t: "look", look: { ...look, skin: "red" } },
      { t: "look", look: { ...look, note: "hi" } },
      { t: "look", look: { ...look, hair: { ...look.hair, note: "hi" } } },
      { t: "emote", emote: { id: "fly", at: 0 } },
      { t: "emote", emote: { id: "gigue", at: 0, loud: true } },
      { t: "pet", pet: "lion" },
      { t: "sit", seat: -1 },
      { t: "warp", n: 0, pose: [0, 0, 0, 0, 0] },
    ];
    for (const message of bad) {
      const { ws } = open(signTicket(SECRET, LEO));
      await door(ws);
      ws.send(JSON.stringify(message));
      expect(await closing(ws), JSON.stringify(message)).toBe(CLOSE.misbehaved);
    }
  });

  it("lets everything through that the lists allow, in less than a message's size", async () => {
    const longest = Object.fromEntries(Object.entries(PIECES).map(([slot, ids]) => [slot, [...ids].sort((a, b) => b.length - a.length)[0]]));
    const look = toLook({ ...longest, beardColor: "#ABCDEF", hair: { shape: longest.hair, part: -1 }, top: { style: longest.top } });
    const message = JSON.stringify({ t: "look", look });
    expect(message.length).toBeLessThan(MESSAGE_MAX_BYTES / 2);
    const { ws, got } = open(signTicket(SECRET, LEO));
    await door(ws);
    ws.send(message);
    ws.send('{"t":"ping","at":1}');
    await vi.waitFor(() => {
      expect(got.at(-1)?.t).toBe("pong");
    });
  });

  it("cuts who changes looks without end", async () => {
    const { ws } = open(signTicket(SECRET, LEO));
    await door(ws);
    for (let i = 0; i < SIGNS_BURST + 2; i++) ws.send(`{"t":"pet","pet":${i % 2 ? '"zip"' : "null"}}`);
    expect(await closing(ws)).toBe(CLOSE.misbehaved);
  });

  it("renews with the same person's ticket only", async () => {
    const { ws, got } = open(signTicket(SECRET, LEO));
    await door(ws);
    const renew = vi.spyOn(socket.world, "renew");
    for (const member of [ADA, LEO]) ws.send(JSON.stringify({ t: "renew", ticket: signTicket(SECRET, member) }));
    ws.send('{"t":"ping","at":1}');
    await vi.waitFor(() => {
      expect(got.at(-1)?.t).toBe("pong");
    });
    expect(renew).toHaveBeenCalledTimes(1);
  });

  it("puts out at once whom the site names, and no one else", async () => {
    const leo = open(signTicket(SECRET, LEO));
    const ada = open(signTicket(SECRET, ADA));
    await Promise.all([door(leo.ws), door(ada.ws)]);
    const closed = closing(ada.ws);
    const ticket = signTicket(SECRET, ADA);
    for (const wrong of ["", "x", signTicket("t".repeat(32), LEO)]) expect(socket.expel(wrong)).toBe(false);
    expect(socket.expel(ticket)).toBe(true);
    expect(await closed).toBe(CLOSE.expired);
    expect(leo.ws.readyState).toBe(leo.ws.OPEN);
    // Used once: a copy of it does nothing.
    expect(socket.expel(ticket)).toBe(false);
  });

  it("logs who comes, who leaves and which page is turned away, without a name", async () => {
    const ticket = signTicket(SECRET, LEO);
    const { ws } = open(ticket);
    await door(ws);
    await door(open(ticket).ws);
    await door(open(ticket, { origin: "https://evil.example" }).ws);
    ws.send("{");
    await closing(ws);
    await vi.waitFor(() => {
      expect(logged).toEqual([
        { text: "player in", player: 1, players: 1 },
        { text: "turned away", why: "ticket already used" },
        { text: "player out", player: 1, players: 0, code: CLOSE.misbehaved, why: undefined },
      ]);
    });
  });

  it("sends everyone away when it stops", async () => {
    const { ws } = open(signTicket(SECRET, LEO));
    await door(ws);
    const closed = closing(ws);
    expect(await closeGameServer(server, socket)).toBe(true);
    expect(await closed).toBe(1001);
  });
});
