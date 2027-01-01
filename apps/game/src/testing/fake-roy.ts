import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as wait } from "node:timers/promises";

export const KEY = "fake-key-of-the-tests";

/**
 * How the service treats one request about money. down: refused before it reads it. lost: applied, and the connection dies before the answer.
 * late: applied after `LATE_MS`, past the time we wait. garbage: applied, and an answer that isn't the service's.
 */
type Mood = "ok" | "down" | "lost" | "late" | "garbage" | "moved";
export const LATE_MS = 400;

interface Entry {
  transactionID: string;
  discordID: string;
  amount: number;
  reason: string;
}

/** The ROY service as its public description says it behaves: one transaction per number, whatever is sent again. */
export async function fakeRoy({ bank = 100_000, player = 1_000 } = {}) {
  const service = {
    bank,
    balances: new Map<string, number>(),
    applied: [] as Entry[],
    /** Every request about money, duplicates too. */
    asked: [] as Entry[],
    /** One for each next request; then `mood`. */
    next: [] as Mood[],
    mood: "ok" as Mood,
    key: KEY,
    url: "",
    /** What a payment waits for before it is read. */
    gate: Promise.resolve(),
    of: (id: string) => service.balances.get(id) ?? player,
    close: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };

  const apply = (path: string, entry: Entry): [number, object] => {
    if (service.applied.some((a) => a.transactionID === entry.transactionID)) return [200, { status: "duplicate", transactionID: entry.transactionID }];
    const pays = path === "/bank/payments";
    const balance = service.of(entry.discordID);
    if (pays && balance < entry.amount) return [422, { status: "insufficient_funds", balance }];
    if (!pays && service.bank < entry.amount) return [422, { status: "bank_insufficient_funds" }];
    const after = balance + (pays ? -entry.amount : entry.amount);
    service.balances.set(entry.discordID, after);
    service.bank += pays ? entry.amount : -entry.amount;
    service.applied.push(entry);
    return [200, { status: "applied", transactionID: entry.transactionID, balance: after }];
  };

  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    const say = (status: number, body: object) => response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    const { pathname } = new URL(request.url ?? "/", "http://roy");
    const mood = (request.method === "POST" ? service.next.shift() : undefined) ?? service.mood;
    if (mood === "down") return void request.socket.destroy();
    if (mood === "moved") return void response.writeHead(307, { Location: `${service.url}/elsewhere` }).end();
    if (request.headers.authorization !== `Bearer ${service.key}`) return say(401, { error: "unauthorized" });
    if (request.method === "GET") {
      const [, , id = "", list] = pathname.split("/");
      if (!list) return say(200, { discordID: id, balance: service.of(id) });
      return say(200, service.applied.filter((a) => a.discordID === id).map((a, n) => ({ entryID: String(n), transactionID: a.transactionID })));
    }
    let text = "";
    for await (const part of request) text += String(part);
    const entry = JSON.parse(text) as Entry;
    service.asked.push(entry);
    await service.gate;
    if (mood === "late") await wait(LATE_MS);
    const [status, body] = apply(pathname, entry);
    if (mood === "lost") return void request.socket.destroy();
    if (mood === "garbage") return void response.writeHead(200).end("<html>");
    return say(status, body);
  };
  const server = createServer((request, response) => void answer(request, response));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  service.url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return service;
}
export type FakeRoy = Awaited<ReturnType<typeof fakeRoy>>;
