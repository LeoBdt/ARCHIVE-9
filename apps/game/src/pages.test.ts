import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXPEL_PATH, STATUS_PATH, trialPages, trialStatus } from "./pages.ts";
import { createGameServer } from "./server.ts";

let server: Server;
let url: string;

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), "a9-trial-"));
  await mkdir(join(dir, "assets"));
  await writeFile(join(dir, "index.html"), "<title>Essai</title>");
  await writeFile(join(dir, "assets", "main-abc.js"), "play()");
  await writeFile(join(dir, "assets", "song-abc.mp3"), "0123456789");
  server = createGameServer(await trialPages(dir, (ticket) => ticket === "good", () => trialStatus(3)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

describe("a trial's page", () => {
  it("comes with its files, beside the health check", async () => {
    expect(await (await fetch(`${url}/health`)).text()).toBe("ok");
    const page = await fetch(`${url}/jeu-essai/`);
    expect([page.status, page.headers.get("content-type"), await page.text()]).toEqual([200, "text/html; charset=utf-8", "<title>Essai</title>"]);
    const code = await fetch(`${url}/jeu-essai/assets/main-abc.js`);
    expect([code.headers.get("content-type"), await code.text()]).toEqual(["text/javascript; charset=utf-8", "play()"]);
  });

  it("hears that someone is out, with a good ticket only", async () => {
    const out = async (init: RequestInit) => (await fetch(url + EXPEL_PATH, init)).status;
    expect(await out({ method: "POST", headers: { authorization: "good" } })).toBe(204);
    expect([await out({ method: "POST", headers: { authorization: "bad" } }), await out({ method: "POST" }), await out({})]).toEqual([404, 404, 404]);
  });

  it("says how its server is doing", async () => {
    const status = (await (await fetch(url + STATUS_PATH)).json()) as ReturnType<typeof trialStatus>;
    expect(status.players).toBe(3);
    expect(Date.now() - Date.parse(status.startedAt)).toBeGreaterThanOrEqual(0);
    expect(status.memory).toBeGreaterThan(1024 * 1024);
    expect(status.memoryMax === null || status.memoryMax >= status.memory).toBe(true);
    expect((await fetch(url + STATUS_PATH, { method: "POST" })).status).toBe(404);
  });

  it("gives nothing else", async () => {
    for (const path of ["/", "/jeu/", "/jeu-essai/assets/nope.js", "/jeu-essai/assets/..%2findex.html", "/jeu-essai/assets", "//"]) expect((await fetch(url + path)).status, path).toBe(404);
    expect((await fetch(`${url}/jeu-essai/`, { method: "POST" })).status).toBe(404);
  });

  it("gives the part of a song that is asked for", async () => {
    const ask = async (range: string) => {
      const answer = await fetch(`${url}/jeu-essai/assets/song-abc.mp3`, { headers: { range } });
      return [answer.status, answer.headers.get("content-range"), await answer.text()];
    };
    expect(await ask("bytes=0-")).toEqual([206, "bytes 0-9/10", "0123456789"]);
    expect(await ask("bytes=2-4")).toEqual([206, "bytes 2-4/10", "234"]);
    expect(await ask("bytes=8-99")).toEqual([206, "bytes 8-9/10", "89"]);
    expect(await ask("bytes=99-")).toEqual([200, null, "0123456789"]);
  });

  it("needs a page", async () => {
    await expect(trialPages(await mkdtemp(join(tmpdir(), "a9-trial-")))).rejects.toThrow("no page");
  });
});
