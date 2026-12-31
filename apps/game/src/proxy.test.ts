import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type IncomingMessage, type Server } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The real proxy with its real configuration, between stand-ins for the site and the games. CADDY_BIN is the version of docker-compose.yml.
const caddy = process.env.CADDY_BIN;
const config = readFileSync(fileURLToPath(new URL("../../../docker/Caddyfile", import.meta.url)), "utf8");

const UPGRADE = { connection: "Upgrade", upgrade: "websocket", "sec-websocket-version": "13", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==" };
const listen = async (server: Server) => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
};

describe.skipIf(!caddy)("the proxy", () => {
  /** What each server was asked. */
  let asked: { to: string; url: string; headers: IncomingHttpHeaders }[] = [];
  const note = (to: string, request: IncomingMessage) => asked.push({ to, url: request.url ?? "", headers: request.headers });

  const site = createServer((request, response) => {
    note("site", request);
    if (request.url === "/api/jeu-essai/door" && request.headers.cookie === "session=let-in") response.writeHead(204).end();
    else response.writeHead(404, { "x-from": "site" }).end(`unknown ${request.url ?? ""}`);
  });
  // The worst trial there can be: it takes everyone, and tries to change their session.
  const open = (to: string) => {
    const server = createServer((request, response) => {
      note(to, request);
      response.end("open");
    });
    server.on("upgrade", (request, socket) => {
      note(to, request);
      socket.on("error", () => undefined);
      socket.end("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSet-Cookie: session=stolen; Path=/\r\nSet-Cookie: b=c\r\n\r\nhello");
    });
    return server;
  };
  const [game, trial] = [open("game"), open("trial")];
  let port = 0;
  let running: ChildProcess;

  beforeAll(async () => {
    const free = createServer();
    port = await listen(free);
    await new Promise((resolve) => free.close(resolve));
    let text = config;
    for (const [from, to] of [
      [/dynamic a web 3000 \{[^}]*\}/g, `to 127.0.0.1:${String(await listen(site))}`],
      [/ game:8091/g, ` 127.0.0.1:${String(await listen(game))}`],
      [/ game-essai:8091/g, ` 127.0.0.1:${String(await listen(trial))}`],
      [/^:80 \{/gm, `http://127.0.0.1:${String(port)} {`],
    ] as const) {
      expect(text).toMatch(from);
      text = text.replace(from, to);
    }
    const dir = mkdtempSync(join(tmpdir(), "a9-proxy-"));
    writeFileSync(join(dir, "Caddyfile"), text);
    running = spawn(caddy ?? "", ["run", "--config", join(dir, "Caddyfile"), "--adapter", "caddyfile"], { stdio: "ignore", env: { ...process.env, HOME: dir, XDG_CONFIG_HOME: dir, XDG_DATA_HOME: dir } });
    await vi.waitFor(() => fetch(`http://127.0.0.1:${String(port)}/`), { timeout: 10_000, interval: 100 });
  }, 15_000);
  afterAll(() => {
    running.kill();
    for (const server of [site, game, trial]) {
      server.closeAllConnections();
      server.close();
    }
  });
  beforeEach(() => {
    asked = [];
  });

  /** The whole answer to a request to connect, as it goes over the wire. */
  const upgrade = (path: string, headers: Record<string, string> = {}) =>
    new Promise<string>((resolve, reject) => {
      const socket = connect(port, "127.0.0.1", () => {
        socket.write(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${String(port)}\r\n${Object.entries({ ...UPGRADE, ...headers }).map(([name, value]) => `${name}: ${value}\r\n`).join("")}\r\n`);
      });
      let got = "";
      const end = () => {
        socket.destroy();
        resolve(got);
      };
      socket.setTimeout(1_000, end);
      socket.on("data", (part: Buffer) => (got += part.toString()));
      socket.on("end", end);
      socket.on("error", reject);
    });

  it("lets a game connect, without the session going there nor a cookie coming back", async () => {
    for (const [to, path, cookie] of [["game", "/jeu/ws?v=1", "session=any"], ["trial", "/jeu-essai/ws?v=1", "session=let-in"]] as const) {
      const got = await upgrade(path, { cookie });
      expect(got, to).toMatch(/^HTTP\/1\.1 101 /);
      expect(got, to).toContain("hello");
      expect(got.toLowerCase(), to).not.toContain("set-cookie");
      const there = asked.filter((it) => it.to === to);
      expect(there.map((it) => [it.url, it.headers.cookie, it.headers.upgrade]), to).toEqual([[path, undefined, "websocket"]]);
    }
  });

  it("asks the site before anyone reaches the trial, whatever the trial would say", async () => {
    for (const headers of [{}, { cookie: "session=member" }] as Record<string, string>[]) {
      const got = await upgrade("/jeu-essai/ws?v=1", headers);
      expect(got).toMatch(/^HTTP\/1\.1 404 /);
      // The site's own answer to that very address.
      expect(got).toContain("unknown /jeu-essai/ws?v=1");
      expect(got.toLowerCase()).toContain("x-from: site");
    }
    expect(asked.filter((it) => it.to === "trial")).toEqual([]);
  });

  it("sends the trial nothing else", async () => {
    for (const path of ["/jeu-essai/ws", "/jeu-essai/out", "/jeu-essai/trials.json", "/jeu-essai/status", "/jeu-essai/"]) expect((await fetch(`http://127.0.0.1:${String(port)}${path}`, { method: "POST", headers: { cookie: "session=let-in" } })).status, path).toBe(404);
    expect(asked.filter((it) => it.to !== "site")).toEqual([]);
  });

  it("leaves the site's own pages about the game to the site", async () => {
    for (const path of ["/jeu-choix", "/jeu-reglages", "/jeu-choix/ws", "/jeu-reglages/ws?v=1"]) expect(await upgrade(path, { cookie: "session=let-in" }), path).toContain(`unknown ${path}`);
    expect(asked.filter((it) => it.to !== "site")).toEqual([]);
  });

  it("keeps the trial closed while the site is away", async () => {
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    expect(await upgrade("/jeu-essai/ws?v=1", { cookie: "session=let-in" })).not.toContain("101");
    expect(asked).toEqual([]);
  });
});
