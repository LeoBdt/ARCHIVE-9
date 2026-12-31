import type { Grave } from "@archive-9/game-protocol/grave";
import type { z } from "zod";
import { type JournalCase, affairShape, dossierShape, gravesShape, journalShape, machineShape, meShape, mindShape, placeShape, relationsShape, skillsShape, systemShape, versionsShape, waitingShape } from "./site-shapes.ts";

// What the panels show, read from the site's own routes with the player's session: the site decides what they may see.
// Nothing here is asked for before a panel needs it, but the journal, whose day lies open in the world; and nothing the world is built from comes from here (net/world.ts).

/** « En attente » reads in minutes: when the next reflection is, what waits. */
const MINUTE_FRESH_MS = 60_000;
/** The host's gauges: its services are checked as often. */
const MACHINE_FRESH_MS = 10_000;
/** The rest is written by a pass, one every 5 minutes, or changes less often. */
const PASS_FRESH_MS = 5 * 60_000;
/** Before asking again after a failure: a panel is redrawn twice a second. */
const RETRY_MS = 30_000;
/** The slowest of these routes takes a few seconds. */
const WAIT_MS = 15_000;

/** What is known of a route right now. */
export type Held<T> = { state: "ready"; data: T } | { state: "loading" | "failed"; data?: undefined };

/** What a panel says in place of what it doesn't have. */
export const siteWord = (held: Held<unknown>): string => (held.state === "failed" ? "Je n'arrive pas à le lire pour l'instant." : "Je vais le chercher…");

/** One route: asked for when a panel first reads it, kept, asked again once it is too old. */
export class SiteRoute<T> {
  readonly #url: string;
  readonly #shape: z.ZodType<T>;
  readonly #freshMs: number;
  #kept: { data: T; at: number } | null = null;
  #failedAt = -Infinity;
  #asking: Promise<void> | null = null;

  constructor(url: string, shape: z.ZodType<T>, freshMs: number) {
    this.#url = url;
    this.#shape = shape;
    this.#freshMs = freshMs;
  }

  /** Never waits, never throws: call it as often as a panel is drawn. */
  read(): Held<T> {
    const now = Date.now();
    const old = !this.#kept || now - this.#kept.at >= this.#freshMs;
    if (old && now - this.#failedAt >= RETRY_MS) void this.#start();
    if (this.#kept) return { state: "ready", data: this.#kept.data };
    return { state: this.#asking ? "loading" : "failed" };
  }

  /** What is already here, without asking for anything. */
  peek(): T | null {
    return this.#kept?.data ?? null;
  }

  /** Asks now, however fresh what is kept. Ends once the answer is there, or known to be missing. */
  async renew(): Promise<Held<T>> {
    await this.#start();
    return this.#kept ? { state: "ready", data: this.#kept.data } : { state: "failed" };
  }

  /** What it says has changed: it is asked again at the next look. */
  forget(): void {
    this.#kept = null;
  }

  /** Once the answer is there, or known to be missing. */
  async settled(): Promise<Held<T>> {
    if (this.read().state === "loading") await this.#asking;
    return this.read();
  }

  #start(): Promise<void> {
    this.#asking ??= this.#ask().finally(() => {
      this.#asking = null;
    });
    return this.#asking;
  }

  async #ask(): Promise<void> {
    try {
      const response = await fetch(this.#url, { signal: AbortSignal.timeout(WAIT_MS) });
      // Gone, or no longer theirs to see: what was kept goes too. After any other failure it stays.
      if ([401, 403, 404].includes(response.status)) this.#kept = null;
      if (!response.ok) throw new Error(String(response.status));
      this.#kept = { data: this.#shape.parse(await response.json()), at: Date.now() };
      this.#failedAt = -Infinity;
    } catch (error) {
      this.#failedAt = Date.now();
      console.warn(this.#url, error instanceof Error ? error.message : error);
    }
  }
}

/** One route per ID. */
function byId<T>(path: string, shape: z.ZodType<T>): (id: string) => SiteRoute<T> {
  const routes = new Map<string, SiteRoute<T>>();
  return (id) => {
    const route = routes.get(id) ?? new SiteRoute(path + encodeURIComponent(id), shape, PASS_FRESH_MS);
    routes.set(id, route);
    return route;
  };
}

/** The day of the graveyard's register on show. `count`: how many it holds, a new one is asked for again. */
let graves: { key: string; route: SiteRoute<Grave[]> } | null = null;
function gravesOf(day: string, count: number): SiteRoute<Grave[]> {
  const key = `${day} ${String(count)}`;
  if (graves?.key !== key) graves = { key, route: new SiteRoute(`/api/jeu/cimetiere/${day}`, gravesShape, PASS_FRESH_MS) };
  return graves.route;
}

/** The affairs opened, of the day on show only. */
const cases = { day: "", routes: new Map<string, SiteRoute<JournalCase>>() };
function affair(day: string, key: string): SiteRoute<JournalCase> {
  if (cases.day !== day) Object.assign(cases, { day, routes: new Map() });
  const route = cases.routes.get(key) ?? new SiteRoute(`/api/journal/affair?day=${day}&key=${encodeURIComponent(key)}`, affairShape, PASS_FRESH_MS);
  cases.routes.set(key, route);
  return route;
}

export const SITE = {
  me: new SiteRoute("/api/me", meShape, PASS_FRESH_MS),
  skills: new SiteRoute("/api/skills", skillsShape, PASS_FRESH_MS),
  versions: new SiteRoute("/api/versions", versionsShape, PASS_FRESH_MS),
  system: new SiteRoute("/api/systeme", systemShape, PASS_FRESH_MS),
  mind: new SiteRoute("/api/esprit", mindShape, PASS_FRESH_MS),
  relations: new SiteRoute("/api/relations", relationsShape, PASS_FRESH_MS),
  waiting: new SiteRoute("/api/waiting", waitingShape, MINUTE_FRESH_MS),
  dossier: byId("/api/dossiers/", dossierShape),
  message: byId("/api/messages/", placeShape),
  journal: new SiteRoute("/api/journal", journalShape, MINUTE_FRESH_MS),
  affair,
  graves: gravesOf,
  /** Only there when the owner shares « la machine ». */
  machine: new SiteRoute("/api/screen/machine", machineShape, MACHINE_FRESH_MS),
};
