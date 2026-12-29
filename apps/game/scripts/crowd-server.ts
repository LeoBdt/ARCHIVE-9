// The server crowd.ts loads, in a process of its own: only its own cost is measured.
import type { AddressInfo } from "node:net";
import { createGameServer } from "../src/server.ts";
import { attachSocket } from "../src/socket.ts";

const server = createGameServer();
attachSocket(server, { secret: process.env.GAME_SECRET ?? "", origin: "http://crowd" });
server.listen(0, "127.0.0.1", () => process.send?.({ port: (server.address() as AddressInfo).port }));

let cpu = process.cpuUsage();
let at = performance.now();
process.on("message", () => {
  const used = process.cpuUsage(cpu);
  const elapsed = performance.now() - at;
  process.send?.({ cpu: ((used.user + used.system) / 1000 / elapsed) * 100, rss: process.memoryUsage().rss / 1024 / 1024 });
  cpu = process.cpuUsage();
  at = performance.now();
});
