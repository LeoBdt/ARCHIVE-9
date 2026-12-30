import { once } from "node:events";
import type { Server } from "node:http";
import { connect, type AddressInfo, type Socket } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseGameEnv } from "./env.ts";
import { closeGameServer, createGameServer } from "./server.ts";

let server: Server;

async function start() {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return (server.address() as AddressInfo).port;
}

beforeEach(() => {
  server = createGameServer();
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
});

describe("the game's server", () => {
  it("answers its health check and nothing else", async () => {
    const url = `http://127.0.0.1:${await start()}`;
    const health = await fetch(`${url}/health?from=docker`);
    expect([health.status, await health.text()]).toEqual([200, "ok"]);
    expect((await fetch(`${url}/`)).status).toBe(404);
    expect((await fetch(`${url}/health`, { method: "POST" })).status).toBe(404);
  });

  it("stands an address that isn't one", async () => {
    const url = `http://127.0.0.1:${await start()}`;
    expect((await fetch(`${url}//`)).status).toBe(404);
    expect((await fetch(`${url}/health`)).status).toBe(200);
  });

  it("stops at once when nothing is open", async () => {
    await start();
    expect(await closeGameServer(server)).toBe(true);
  });

  it("cuts a connection that never ends", async () => {
    const port = await start();
    const arrived = once(server, "connection");
    const socket = connect(port, "127.0.0.1");
    // The server cuts it: the client may see a reset.
    socket.on("error", () => undefined);
    const [seen] = (await arrived) as [Socket];
    socket.write("GET /health HTTP/1.1\r\n");
    // Until its first bytes are read, the server takes it for an idle connection and closes it cleanly.
    await vi.waitFor(() => { expect(seen.bytesRead).toBeGreaterThan(0); });
    const closed = once(socket, "close");
    expect(await closeGameServer(server, undefined, 50)).toBe(false);
    await closed;
  }, 5_000);
});

describe("the game's environment", () => {
  it("needs the site's address and their shared secret", () => {
    const env = { SITE_URL: "https://archive.example.org/", GAME_SECRET: "s".repeat(32) };
    expect(parseGameEnv(env)).toMatchObject({ GAME_PORT: 8091, LOG_LEVEL: "info", SITE_URL: "https://archive.example.org", GAME_TRIAL: false });
    expect(parseGameEnv({ ...env, GAME_TRIAL: "1" }).GAME_TRIAL).toBe(true);
    for (const bad of [{}, { ...env, GAME_SECRET: "" }, { ...env, SITE_URL: "archive" }, { ...env, GAME_PORT: "http" }]) expect(() => parseGameEnv(bad)).toThrow("Invalid environment");
  });
});
