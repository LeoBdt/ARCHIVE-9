import { signTicket } from "@archive-9/game-protocol/ticket";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Context, Env, Hono } from "hono";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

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

/**
 * The trial's page and files, handed over from its server for those `mayPlay` lets in. Only what is named
 * here crosses: the trial sees no cookie, and sets none.
 */
export function trialPages<E extends Env>(app: Hono<E>, trial: TrialDeps, mayPlay: (c: Context) => Promise<boolean>): void {
  const get = trial.fetch ?? fetch;

  app.on("GET", ["/jeu-essai", "/jeu-essai/", "/jeu-essai/assets/*"], async (c, next) => {
    if (!(await mayPlay(c))) {
      await next();
      return;
    }
    const isFile = c.req.path.startsWith("/jeu-essai/assets/");
    const range = c.req.header("range");
    const waiting = new AbortController();
    const timer = setTimeout(() => {
      waiting.abort();
    }, TRIAL_TIMEOUT_MS);
    const answer = await get(trial.url + (isFile ? c.req.path : "/jeu-essai/"), {
      headers: range ? { range } : {},
      redirect: "manual",
      signal: AbortSignal.any([waiting.signal, c.req.raw.signal]),
    }).catch(() => null);
    clearTimeout(timer);

    c.header("Cache-Control", "no-store");
    if (!answer || (answer.status !== 200 && answer.status !== 206)) {
      await answer?.body?.cancel();
      return isFile ? c.notFound() : c.html(OFF, 404);
    }
    if (isFile) c.header("Cache-Control", "private, max-age=31536000, immutable");
    for (const name of ["content-type", "content-length", "content-range", "accept-ranges"]) {
      const value = answer.headers.get(name);
      if (value) c.header(name, value);
    }
    c.status(answer.status);
    return answer.body ? c.body(answer.body) : c.body(null);
  });
}
