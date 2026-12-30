// Swaps the network for the fake server in data.ts. Only the mock build loads this file.
import type { UnitId } from "@archive-9/core";
import * as data from "./data.ts";
import { hubMessage, relMessage } from "./hub.ts";
import { changes, figures, meetings, meetingWhole, pastNotes } from "./life.ts";
import { royaume, royaumeRoom } from "./royaume.ts";
import { team, teamNow } from "./team.ts";

const routes: [RegExp, (m: RegExpMatchArray, url: URL) => unknown][] = [
  [/^\/api\/me$/, () => data.VIEWER],
  [/^\/api\/home$/, () => data.home()],
  [/^\/api\/dossiers$/, () => data.dossiers()],
  [/^\/api\/dossiers\/([^/]+)$/, (m) => data.dossier(m[1] ?? "")],
  [/^\/api\/royaume$/, (_m, url) => royaume(url.searchParams.get("bots") === "1")],
  [/^\/api\/royaume\/salons\/([^/]+)$/, (m, url) => royaumeRoom(m[1] ?? "", url.searchParams.get("bots") === "1")],
  [/^\/api\/relations$/, () => data.relations()],
  [/^\/api\/esprit$/, () => data.esprit()],
  [/^\/api\/skills$/, () => data.skills()],
  [/^\/api\/skills\/[^/]+\/history$/, () => data.skillHistory()],
  [/^\/api\/journal$/, (_m, url) => data.journal(url.searchParams.get("day"))],
  [/^\/api\/journal\/affair$/, (_m, url) => data.journalAffair(url.searchParams.get("key") ?? "")],
  [/^\/api\/journal\/calendar$/, (_m, url) => data.journalCalendar(url.searchParams.get("month") ?? "")],
  [/^\/api\/waiting$/, () => data.waiting()],
  [/^\/api\/equipe$/, () => team()],
  [/^\/api\/equipe\/maintenant$/, () => teamNow()],
  [/^\/api\/equipe\/reunions$/, (_m, url) => meetings(url.searchParams.get("avant"))],
  [/^\/api\/equipe\/reunions\/([^/]+)$/, (m) => meetingWhole(m[1] ?? "")],
  [/^\/api\/equipe\/([1-8])\/anciennes$/, (m, url) => pastNotes(Number(m[1]) as UnitId, url.searchParams.get("genre") ?? "")],
  [/^\/api\/equipe\/([1-8])\/changements$/, (m) => changes(Number(m[1]) as UnitId)],
  [/^\/api\/equipe\/[1-8]\/chiffres$/, () => figures()],
  [/^\/api\/versions$/, () => data.versions()],
  [/^\/api\/systeme$/, () => data.system()],
  [/^\/api\/pass-alerts$/, () => ({ alerts: [{ kind: "window", share: 0.82, usedUsd: 0.82, limitUsd: 1, endsAt: new Date(Date.now() + 3_600_000).toISOString() }, { kind: "version", version: "deepseek/deepseek-v4.1-flash-0215", pinned: "deepseek/deepseek-v4.1-flash-1214", seenAt: new Date().toISOString() }], chains: data.system().chains.chains })],
  [/^\/api\/settings$/, () => data.settings()],
  [/^\/api\/settings\/trials\/people$/, () => data.testers()],
  [/^\/api\/settings\/trials$/, () => data.trials()],
  [/^\/api\/access$/, () => data.access()],
  [/^\/api\/technique$/, () => data.technique()],
  [/^\/api\/direct$/, () => data.direct()],
  [/^\/api\/direct\/screens$/, () => data.direct().screens],
  [/^\/api\/search$/, (_m, url) => data.search(url.searchParams.get("q") ?? "")],
  [/^\/api\/messages\/hub-(\w+)-(\d+)$/, (m) => hubMessage(m[1] ?? "", Number(m[2]))],
  [/^\/api\/messages\/rel-(\w+)-(\d+)$/, (m) => relMessage(m[1] ?? "", Number(m[2]))],
  [/^\/api\/messages\/[^/]+$/, () => data.message()],
  [/^\/api\/requests\/([^/]+)$/, (m) => data.request(m[1] ?? "r")],
];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href);
  const method = (init?.method ?? "GET").toUpperCase();
  // Writes do nothing: hand back a request id so the "working…" sheets finish.
  if (method !== "GET") return Promise.resolve(json({ requestId: `mock-${String(Date.now())}`, ok: true }));
  for (const [pattern, handler] of routes) {
    const m = url.pathname.match(pattern);
    if (m) {
      const body = handler(m, url);
      return new Promise((resolve) => setTimeout(() => { resolve(body === null ? json({ error: "not_found" }, 404) : json(body)); }, 120));
    }
  }
  return Promise.resolve(json({ error: "not_found" }, 404));
};

// No live stream in the mock.
class Silent {
  addEventListener(): void {
    // nothing ever arrives
  }
  close(): void {
    // nothing to close
  }
}
Object.defineProperty(window, "EventSource", { value: Silent, configurable: true });
