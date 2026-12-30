// Fills a local game server with made-up players who all run at once, the worst case, and prints what it costs.
//   node scripts/crowd.ts [players...]     (10 40 60 by default, 12 s each)
import { PROTOCOL_VERSION, SUBPROTOCOL, TICK_MS, toWire, type ServerMessage } from "@archive-9/game-protocol/protocol";
import { ARRIVAL } from "@archive-9/game-protocol/rules";
import { signTicket } from "@archive-9/game-protocol/ticket";
import { fork } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { WebSocket } from "ws";
import { SOCKET_PATH } from "../src/socket.ts";

const SECRET = "crowd".repeat(8);
const SECONDS = 10;
const crowds = process.argv.slice(2).map(Number);

async function run(players: number) {
  const child = fork(new URL("crowd-server.ts", import.meta.url), { env: { ...process.env, GAME_SECRET: SECRET } });
  const ask = async <T>(question?: string) => {
    const answer = once(child, "message") as Promise<[T]>;
    if (question) child.send(question);
    return (await answer)[0];
  };
  const { port } = await ask<{ port: number }>();
  let bytes = 0;
  let backs = 0;
  let closed = 0;
  const trips: number[] = [];
  const timers: NodeJS.Timeout[] = [];
  const sockets = Array.from({ length: players }, (_, i) => {
    const ticket = signTicket(SECRET, { id: String(100000000000000000n + BigInt(i)), name: `player ${String(i)}`, manyWindows: false });
    const ws = new WebSocket(`ws://127.0.0.1:${String(port)}${SOCKET_PATH}?v=${String(PROTOCOL_VERSION)}`, [SUBPROTOCOL, ticket], { origin: "http://crowd" });
    let n = 0;
    ws.on("message", (data: Buffer) => {
      bytes += data.length;
      const message = JSON.parse(data.toString()) as ServerMessage;
      if (message.t === "pong") trips.push(performance.now() - message.at);
      if (message.t === "back") {
        n = message.n;
        backs++;
      }
    });
    ws.on("close", () => closed++);
    ws.on("open", () => {
      const start = performance.now();
      const radius = 8 + (i % 20);
      timers.push(
        setInterval(() => {
          const angle = i + ((performance.now() - start) / 1000) * (14 / radius);
          const pose = toWire({ x: Math.sin(angle) * radius, y: 0, z: ARRIVAL.z + Math.cos(angle) * radius, heading: angle, motion: "run" });
          ws.send(JSON.stringify({ t: "move", n, at: Date.now(), pose }));
        }, TICK_MS),
        setInterval(() => {
          ws.send(JSON.stringify({ t: "ping", at: performance.now() }));
        }, 1_000),
      );
    });
    return ws;
  });
  await wait(2_000);
  await ask("start");
  [bytes, trips.length] = [0, 0];
  await wait(SECONDS * 1_000);
  const cost = await ask<{ cpu: number; rss: number }>("stop");
  const kBps = bytes / 1024 / SECONDS;
  trips.sort((a, b) => a - b);
  for (const timer of timers) clearInterval(timer);
  const left = closed;
  for (const ws of sockets) ws.terminate();
  child.kill();
  return {
    players,
    "cpu %": Number(cost.cpu.toFixed(1)),
    "memory MB": Math.round(cost.rss),
    "each gets KB/s": Number((kBps / players).toFixed(1)),
    "server sends Mbit/s": Number(((kBps * 8) / 1024).toFixed(1)),
    "round trip ms p50/p99": [0.5, 0.99].map((q) => (trips[Math.floor(trips.length * q)] ?? NaN).toFixed(1)).join(" / "),
    backs,
    dropped: left,
  };
}

const rows = [];
for (const players of crowds.length ? crowds : [10, 40, 60]) rows.push(await run(players));
console.table(rows);
