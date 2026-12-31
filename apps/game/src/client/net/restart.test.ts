import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import { PROTOCOL_VERSION, SUBPROTOCOL, TICK_MS, type Pose } from "@archive-9/game-protocol/protocol";
import { signTicket } from "@archive-9/game-protocol/ticket";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { Connection, type Status } from "./connection.ts";
import { Session } from "./session.ts";
import { closeGameServer, createGameServer } from "../../server.ts";
import { attachSocket } from "../../socket.ts";

// Every update replaces the game's server. Until the new one listens, the proxy gives the site's page to whoever connects.
const SECRET = "s".repeat(32);
const SITE = "https://archive.example.org";
const HERE: Pose = { x: 12, y: 0, z: 34, heading: 0, motion: "still" };

const listen = async (server: Server, port = 0) => {
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return (server.address() as AddressInfo).port;
};
const game = async (port = 0) => {
  const server = createGameServer();
  const socket = attachSocket(server, { secret: SECRET, origin: SITE });
  return { server, socket, port: await listen(server, port) };
};

it("brings the player back where they stood when the game's server is replaced", async () => {
  const first = await game();
  const { port } = first;
  const seen: Status[] = [];
  const refused: (number | undefined)[] = [];
  const nothing = () => undefined;
  const connection = new Connection({
    askTicket: () => Promise.resolve(signTicket(SECRET, { id: "100000000000000001", name: "leo", manyWindows: true })),
    openSocket: (ticket) => {
      const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/jeu/ws?v=${String(PROTOCOL_VERSION)}`, [SUBPROTOCOL, ticket], { origin: SITE });
      ws.on("error", nothing);
      ws.on("unexpected-response", (_, response) => {
        refused.push(response.statusCode);
        ws.terminate();
      });
      return ws as unknown as globalThis.WebSocket;
    },
    onStatus: (status) => seen.push(status),
    onMessage: (message) => {
      session.receive(message, performance.now());
    },
  });
  const mine = { away: false, pose: HERE, skin: null, pet: null, petPlayedAt: 0, seat: null, emote: null };
  const session = new Session({ mine: () => mine, put: nothing, stand: nothing, dress: nothing, place: nothing, pet: nothing, petPlays: nothing, sit: nothing, emote: nothing, drop: nothing, playing: nothing, book: nothing, adopt: nothing }, (message: ClientMessage) => connection.send(message));
  const frames = setInterval(() => {
    session.frame(performance.now(), TICK_MS / 1000, seen.at(-1) === "playing");
  }, TICK_MS);
  connection.start();
  await vi.waitFor(() => {
    expect(seen.at(-1)).toBe("playing");
  });

  await closeGameServer(first.server, first.socket);
  const site = createServer();
  site.on("upgrade", (_, socket) => socket.end("HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"));
  await listen(site, port);
  await vi.waitFor(() => {
    expect(refused).toEqual([200]);
  }, 3_000);
  site.close();
  await once(site, "close");

  const second = await game(port);
  const moved = vi.spyOn(second.socket.world, "receive");
  await vi.waitFor(() => {
    expect(moved.mock.calls.map(([player]) => player.pose)).toContainEqual(HERE);
  }, 5_000);
  expect(seen).toEqual(["connecting", "playing", "lost", "lost", "playing"]);
  clearInterval(frames);
  connection.stop();
  await closeGameServer(second.server, second.socket);
}, 15_000);
