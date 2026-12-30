import { accessList, namesFor, readTesters, readTrialChoices, saveTester, saveTrialChoice, TESTER_LEVELS, type Database, type TesterLevel } from "@archive-9/db";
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
  /** What happens in the game couldn't be read this time. */
  onError?: (err: unknown) => void;
  /** How often an open stream says something and checks its viewer again. */
  heartbeatMs?: number;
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
  /** Same as the game's, for a site that only has the trial. */
  onError?: (err: unknown) => void;
  heartbeatMs?: number;
}

export const TRIAL_TICKET = "/api/jeu-essai/ticket";
/** Asked by the proxy before it lets anyone connect to the trial's server (docker/Caddyfile). */
export const TRIAL_DOOR = "/api/jeu-essai/door";
/** Past this without an answer, the trial counts as off. */
export const TRIAL_TIMEOUT_MS = 5_000;

/** The site's own pages for those who have a choice. Their names say nothing: the site's code goes to everyone. */
const WAYS_PAGE = "/portes";
const SETTINGS_PAGE = "/portes/reglages";

/** How far someone of the server may go in the trial, asked again at every request. The owner always goes all the way. */
export async function trialLevel(db: Database, member: { id: string; isOwner: boolean }): Promise<TesterLevel | null> {
  return member.isOwner ? "settings" : ((await readTesters(db))[member.id] ?? null);
}

export interface Way {
  href: string;
  name: string;
  text: string;
  icon: "keep" | "wrench" | "sliders";
}

/** The hub's third door, and the ways behind it when there are several. Null for whoever it would lead nowhere. */
export async function gameDoor(db: Database, has: { game: boolean; trial: boolean }, viewer: { id: string; isOwner: boolean }): Promise<{ door: Way; ways: Way[] } | null> {
  const level = has.trial ? await trialLevel(db, viewer) : null;
  const ways: Way[] = [
    ...(has.game && viewer.isOwner ? [{ href: "/jeu", name: "Le jeu", text: "la version en ligne", icon: "keep" as const }] : []),
    ...(level ? [{ href: "/jeu-essai", name: "L'essai", text: "la version en préparation", icon: "wrench" as const }] : []),
    ...(level === "settings" ? [{ href: SETTINGS_PAGE, name: "Régler l'essai", text: viewer.isOwner ? "ce qui est allumé, qui peut entrer" : "ce qui est allumé", icon: "sliders" as const }] : []),
  ];
  const [first] = ways;
  if (!first) return null;
  return { door: { href: ways.length > 1 ? WAYS_PAGE : first.href, name: "Le jeu", text: "le Royaume en 3D", icon: "keep" }, ways };
}

/** The page that asks, as the browser says it (Referrer-Policy: same-origin gives the whole address). */
export function fromTrial(referer: string | undefined): boolean {
  return /^https?:\/\/[^/]+\/jeu-essai(?:[/?#]|$)/.test(referer ?? "");
}

const OFF = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Essai · ARCHIVE-9</title><p>Aucun essai en cours.</p><p><a href="/">Revenir au hub</a></p></html>`;

/** One request to the trial's server. Null when it doesn't answer in time. */
async function askTrial(trial: TrialDeps, path: string, init: { method?: string; headers?: Record<string, string>; signal?: AbortSignal } = {}): Promise<Response | null> {
  const waiting = new AbortController();
  const timer = setTimeout(() => {
    waiting.abort();
  }, TRIAL_TIMEOUT_MS);
  const answer = await (trial.fetch ?? fetch)(trial.url + path, {
    ...(init.method && { method: init.method }),
    headers: init.headers ?? {},
    redirect: "manual",
    signal: init.signal ? AbortSignal.any([waiting.signal, init.signal]) : waiting.signal,
  }).catch(() => null);
  clearTimeout(timer);
  return answer;
}

/** What the site reads whole from a trial: its page (9 KB) and the list of its settings (some 200 trials with five variants each). */
export const TRIAL_TEXT_MAX = 64 * 1024;

/**
 * An answer's text, or null past the limit. Counted as it comes and once unpacked: the trial's code isn't the one
 * of `main`, and what it says of its length, or never ending, must not cost the site its memory.
 */
async function readText(answer: Response): Promise<string | null> {
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    // Leaving the loop cancels the rest.
    for await (const part of (answer.body ?? []) as AsyncIterable<Uint8Array>) {
      size += part.byteLength;
      if (size > TRIAL_TEXT_MAX) return null;
      parts.push(part);
    }
  } catch {
    return null;
  }
  return Buffer.concat(parts).toString("utf8");
}

/** What is chosen, in a tag the page reads (apps/game/src/client/trial), and where to choose for those who may. */
function withChoices(html: string, choices: Record<string, string>, level: TesterLevel): string {
  const content = JSON.stringify(choices).replace(/[&"<>]/g, (char) => `&#${String(char.charCodeAt(0))};`);
  return html.replace(/<head[^>]*>/i, (head) => `${head}<meta name="trial-choices" content="${content}"${level === "settings" ? ` data-settings="${SETTINGS_PAGE}"` : ""}>`);
}

/**
 * The trial's page and files, handed over from its server for those `mayTry` lets in. Only what is named
 * here crosses: the trial sees no cookie, and sets none.
 */
export function trialPages<E extends Env>(app: Hono<E>, db: Database, trial: TrialDeps, mayTry: (c: Context) => Promise<TesterLevel | null>): void {
  app.on("GET", ["/jeu-essai", "/jeu-essai/", "/jeu-essai/assets/*"], async (c, next) => {
    const level = await mayTry(c);
    if (!level) {
      await next();
      return;
    }
    const isFile = c.req.path.startsWith("/jeu-essai/assets/");
    const range = c.req.header("range");
    const answer = await askTrial(trial, isFile ? c.req.path : "/jeu-essai/", { headers: range && isFile ? { range } : {}, signal: isFile ? c.req.raw.signal : AbortSignal.timeout(TRIAL_TIMEOUT_MS) });

    c.header("Cache-Control", "no-store");
    // A packed file would no longer have the length it announces. Our server never packs.
    if (!answer || (answer.status !== 200 && answer.status !== 206) || (isFile && answer.headers.has("content-encoding"))) {
      await answer?.body?.cancel();
      return isFile ? c.notFound() : c.html(OFF, 404);
    }
    if (!isFile) {
      const html = await readText(answer);
      return html === null ? c.html(OFF, 404) : c.html(withChoices(html, await readTrialChoices(db), level));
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

const trialList = z.object({
  version: z.string(),
  trials: z.array(z.object({ id: z.string(), name: z.string(), variants: z.array(z.object({ id: z.string(), name: z.string() })), default: z.string() })),
});
type TrialList = z.infer<typeof trialList>;

/** What the running version lets one choose. "off": nothing runs. "unreadable": it runs, and its list makes no sense. */
async function runningTrials(trial: TrialDeps): Promise<TrialList | "off" | "unreadable"> {
  const answer = await askTrial(trial, "/jeu-essai/trials.json", { signal: AbortSignal.timeout(TRIAL_TIMEOUT_MS) });
  if (!answer) return "off";
  if (answer.status !== 200) {
    await answer.body?.cancel();
    return "unreadable";
  }
  try {
    return trialList.parse(JSON.parse((await readText(answer)) ?? ""));
  } catch {
    return "unreadable";
  }
}

/** Every trial can be off; without variants, it is only on or off. */
const choicesOf = (it: TrialList["trials"][number]) => [{ id: "off", name: "éteint" }, ...(it.variants.length ? it.variants : [{ id: "on", name: "allumé" }])];

const SAYS = { off: "Aucun essai ne tourne.", unreadable: "Cet essai ne dit pas ce qu'on peut y régler.", empty: "Cette version n'a rien à régler." };

/**
 * The trial's controls, exactly those the running version declares, and who may enter, which is the owner's alone.
 * The words come from here too: the site's own code goes to everyone, and nobody else knows that there is a trial.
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
    if ((await trialLevel(db, c.var.viewer)) !== "settings") {
      await next();
      return;
    }
    return c.json(await show(await runningTrials(trial)));
  });
  app.post("/api/settings/trials", async (c, next) => {
    if ((await trialLevel(db, c.var.viewer)) !== "settings") {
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

  const people = async (ownerId: string) => {
    const [testers, members] = await Promise.all([readTesters(db), accessList(db)]);
    const gone = Object.keys(testers).filter((id) => !members.some((it) => it.id === id));
    const names = await namesFor(db, gone);
    const known = members.filter((it) => it.id !== ownerId).map(({ id, name, username, avatar }) => ({ id, name, username, avatar, level: testers[id] ?? null, here: true }));
    return {
      title: "Qui peut entrer dans l'essai",
      levels: TESTER_LEVELS.map((id) => ({ id, name: { play: "l'essai", settings: "l'essai et ses réglages" }[id] })),
      // Someone who left the server is refused, and would come back with what they had: shown, so they can be taken out.
      people: [...known, ...gone.map((id) => ({ id, name: names.get(id) ?? id, username: null, avatar: null, level: testers[id] ?? null, here: false }))],
    };
  };
  app.get("/api/settings/trials/people", async (c, next) => {
    if (!c.var.viewer.isOwner) {
      await next();
      return;
    }
    return c.json(await people(c.var.viewer.id));
  });
  app.post("/api/settings/trials/people", async (c, next) => {
    if (!c.var.viewer.isOwner) {
      await next();
      return;
    }
    const owner = c.var.viewer.id;
    const body = z.object({ id: z.string().regex(/^\d{17,20}$/), level: z.enum(TESTER_LEVELS).nullable() }).safeParse(await c.req.json().catch(() => null));
    if (!body.success || body.data.id === owner) return c.json({ error: "invalid" }, 400);
    const { id, level } = body.data;
    if (level && !(await accessList(db)).some((it) => it.id === id)) return c.json({ error: "not_found" }, 404);
    await saveTester(db, id, level, owner);
    // Someone playing is put out at once. Not waited for: without an answer, their next ticket is refused all the same.
    if (!level) void askTrial(trial, "/jeu-essai/out", { method: "POST", headers: { authorization: signTicket(trial.secret, { id, name: id, manyWindows: false }) } }).then((answer) => answer?.body?.cancel());
    return c.json(await people(owner));
  });
}
