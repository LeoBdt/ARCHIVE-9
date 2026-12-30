import { readTrialChoices, saveTrialChoice, type Database } from "@archive-9/db";
import { signTicket } from "@archive-9/game-protocol/ticket";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Context, Env, Hono } from "hono";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Viewer } from "./app.ts";

export interface GameDeps {
  /** The game's built client, apart from the site's own files. Null in development, where Vite serves it. */
  dir: string | null;
  /** Shared with the game's server, which reads the tickets signed here. */
  secret: string;
}

/**
 * The game's page and files, for those `mayPlay` lets in. For anyone else these routes step aside,
 * so each address answers exactly what an address that doesn't exist would.
 */
export function gamePages<E extends Env>(app: Hono<E>, dir: string, mayPlay: (c: Context) => Promise<boolean>): void {
  let html: string | null = null;
  app.on("GET", ["/jeu", "/jeu/"], async (c, next) => {
    if (!(await mayPlay(c))) {
      await next();
      return;
    }
    html ??= await readFile(join(dir, "index.html"), "utf8");
    c.header("Cache-Control", "no-store");
    return c.html(html);
  });

  const files = serveStatic({ root: dir, rewriteRequestPath: (path) => path.replace(/^\/jeu/, "") });
  app.get("/jeu/assets/*", async (c, next) => {
    if (!(await mayPlay(c))) {
      await next();
      return;
    }
    const file = await files(c, () => Promise.resolve());
    if (!file) {
      // The other container while an update runs: never kept, the file is there a moment later.
      c.header("Cache-Control", "no-store");
      return c.notFound();
    }
    // `private`: Cloudflare keeps no copy it could give to someone else.
    file.headers.set("Cache-Control", "private, max-age=31536000, immutable");
    return file;
  });
}

export function gameTicket(deps: { secret: string }, member: { id: string; name: string; isOwner: boolean }): { ticket: string } {
  return { ticket: signTicket(deps.secret, { id: member.id, name: member.name, manyWindows: member.isOwner }) };
}

export interface TrialDeps {
  /** The trial's server on the internal network: it brings its own page. */
  url: string;
  /** Its own: a trial's ticket opens nothing in the real game. */
  secret: string;
  fetch?: typeof fetch;
}

export const TRIAL_TICKET = "/api/jeu-essai/ticket";
/** Past this without an answer, the trial counts as off. */
export const TRIAL_TIMEOUT_MS = 5_000;

/** The page that asks, as the browser says it (Referrer-Policy: same-origin gives the whole address). */
export function fromTrial(referer: string | undefined): boolean {
  return /^https?:\/\/[^/]+\/jeu-essai(?:[/?#]|$)/.test(referer ?? "");
}

const OFF = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Essai · ARCHIVE-9</title><p>Aucun essai en cours.</p></html>`;

/** One request to the trial's server. Null when it doesn't answer in time. */
async function askTrial(trial: TrialDeps, path: string, init: { headers?: Record<string, string>; signal?: AbortSignal } = {}): Promise<Response | null> {
  const waiting = new AbortController();
  const timer = setTimeout(() => {
    waiting.abort();
  }, TRIAL_TIMEOUT_MS);
  const answer = await (trial.fetch ?? fetch)(trial.url + path, {
    headers: init.headers ?? {},
    redirect: "manual",
    signal: init.signal ? AbortSignal.any([waiting.signal, init.signal]) : waiting.signal,
  }).catch(() => null);
  clearTimeout(timer);
  return answer;
}

/** The owner's choices, in a tag the page reads (apps/game/src/client/trial). */
function withChoices(html: string, choices: Record<string, string>): string {
  const content = JSON.stringify(choices).replace(/[&"<>]/g, (char) => `&#${String(char.charCodeAt(0))};`);
  return html.replace(/<head[^>]*>/i, (head) => `${head}<meta name="trial-choices" content="${content}">`);
}

/**
 * The trial's page and files, handed over from its server for those `mayPlay` lets in. Only what is named
 * here crosses: the trial sees no cookie, and sets none.
 */
export function trialPages<E extends Env>(app: Hono<E>, db: Database, trial: TrialDeps, mayPlay: (c: Context) => Promise<boolean>): void {
  app.on("GET", ["/jeu-essai", "/jeu-essai/", "/jeu-essai/assets/*"], async (c, next) => {
    if (!(await mayPlay(c))) {
      await next();
      return;
    }
    const isFile = c.req.path.startsWith("/jeu-essai/assets/");
    const range = c.req.header("range");
    const answer = await askTrial(trial, isFile ? c.req.path : "/jeu-essai/", { headers: range && isFile ? { range } : {}, signal: isFile ? c.req.raw.signal : AbortSignal.timeout(TRIAL_TIMEOUT_MS) });

    c.header("Cache-Control", "no-store");
    if (!answer || (answer.status !== 200 && answer.status !== 206)) {
      await answer?.body?.cancel();
      return isFile ? c.notFound() : c.html(OFF, 404);
    }
    if (!isFile) {
      const html = await answer.text().catch(() => null);
      return html === null ? c.html(OFF, 404) : c.html(withChoices(html, await readTrialChoices(db)));
    }
    c.header("Cache-Control", "private, max-age=31536000, immutable");
    for (const name of ["content-type", "content-length", "content-range", "accept-ranges"]) {
      const value = answer.headers.get(name);
      if (value) c.header(name, value);
    }
    c.status(answer.status);
    return answer.body ? c.body(answer.body) : c.body(null);
  });
}

/** More than any version declares: some 200 trials with five variants each. */
export const TRIAL_LIST_MAX = 64 * 1024;

const trialList = z.object({
  version: z.string(),
  trials: z.array(z.object({ id: z.string(), name: z.string(), variants: z.array(z.object({ id: z.string(), name: z.string() })), default: z.string() })),
});
type TrialList = z.infer<typeof trialList>;

/** What the running version lets one choose. "off": nothing runs. "unreadable": it runs, and its list makes no sense. */
async function runningTrials(trial: TrialDeps): Promise<TrialList | "off" | "unreadable"> {
  const answer = await askTrial(trial, "/jeu-essai/trials.json", { signal: AbortSignal.timeout(TRIAL_TIMEOUT_MS) });
  if (!answer) return "off";
  if (answer.status !== 200 || !(Number(answer.headers.get("content-length") ?? NaN) <= TRIAL_LIST_MAX)) {
    await answer.body?.cancel();
    return "unreadable";
  }
  const read = trialList.safeParse(await answer.json().catch(() => null));
  return read.success ? read.data : "unreadable";
}

/** Every trial can be off; without variants, it is only on or off. */
const choicesOf = (it: TrialList["trials"][number]) => [{ id: "off", name: "éteint" }, ...(it.variants.length ? it.variants : [{ id: "on", name: "allumé" }])];

const SAYS = { off: "Aucun essai ne tourne.", unreadable: "Cet essai ne dit pas ce qu'on peut y régler.", empty: "Cette version n'a rien à régler." };

/**
 * The owner's controls, exactly those the running trial declares. The words come from here too: the site's
 * own code goes to everyone, and nobody else knows that there is a trial.
 */
export function trialControls(app: Hono<{ Variables: { viewer: Viewer } }>, db: Database, trial: TrialDeps): void {
  const show = async (list: Awaited<ReturnType<typeof runningTrials>>) => {
    const title = "Essai du jeu";
    if (typeof list === "string") return { title, running: list !== "off", version: null, link: list === "off" ? null : { href: "/jeu-essai", text: "Ouvrir l'essai" }, says: SAYS[list], items: [] };
    const saved = await readTrialChoices(db);
    const items = list.trials.map((it) => {
      const choices = choicesOf(it);
      return { id: it.id, name: it.name, choices, choice: choices.find((one) => one.id === saved[it.id])?.id ?? it.default };
    });
    return { title, running: true, version: list.version, link: { href: "/jeu-essai", text: "Ouvrir l'essai" }, says: items.length ? "Recharge la page de l'essai pour voir un changement." : SAYS.empty, items };
  };

  app.get("/api/settings/trials", async (c, next) => {
    if (!c.var.viewer.isOwner) {
      await next();
      return;
    }
    return c.json(await show(await runningTrials(trial)));
  });
  app.post("/api/settings/trials", async (c, next) => {
    if (!c.var.viewer.isOwner) {
      await next();
      return;
    }
    const body = z.object({ id: z.string(), choice: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const list = await runningTrials(trial);
    // Another version may have come since the page was opened.
    const it = typeof list === "string" ? undefined : list.trials.find((one) => one.id === body.data.id);
    if (typeof list === "string" || !it || !choicesOf(it).some((one) => one.id === body.data.choice)) return c.json({ error: "gone" }, 409);
    await saveTrialChoice(db, it.id, body.data.choice, list.trials.map((one) => one.id), c.var.viewer.id);
    return c.json(await show(list));
  });
}
