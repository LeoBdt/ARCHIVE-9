import { accessList, namesFor, noteTrialOpened, readGameAccount, readTesterDates, readTesters, readTrialChoices, readTrialLog, saveAllTrials, saveTester, saveTrialChoice, TESTER_LEVELS, type Database, type LoggedChange, type TesterLevel } from "@archive-9/db";
import { gameAccount, type GameAccount } from "@archive-9/game-protocol/account";
import type { FoundKind } from "@archive-9/game-protocol/places";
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
  /** The game's server keeps the players' accounts: the page reads its own here, and only who came once is met in the game. */
  saves?: boolean;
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

/** What the game holds of the person asking, for their page to start from. A field from another version counts as never chosen, as it does in the game's server. */
export async function accountOf(db: Database, memberId: string): Promise<GameAccount> {
  const saved = await readGameAccount(db, memberId);
  return {
    found: (saved?.found ?? []).map(({ kind, id, at }) => ({ kind: kind as FoundKind, id, at: at.toISOString() })),
    owned: saved?.owned ?? [],
    pets: saved?.pets ?? [],
    emotes: saved?.emotes ?? [],
    look: account.look.safeParse(saved?.look).data ?? null,
    pet: account.pet.safeParse(saved?.pet).data ?? null,
    options: account.options.safeParse(saved?.options).data ?? null,
    notes: account.notes.safeParse(saved?.notes).data ?? null,
  };
}
const account = gameAccount.shape;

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

/** The site's own pages: for those who have a choice, and for those who set the trial. Told to them alone: the site's code, which goes to everyone, doesn't know these addresses. */
export const WAYS_PAGE = "/jeu-choix";
export const SETTINGS_PAGE = "/jeu-reglages";

/** How far someone of the server may go in the trial, asked again at every request. The owner always goes all the way. */
export async function trialLevel(db: Database, member: { id: string; isOwner: boolean }): Promise<TesterLevel | null> {
  return member.isOwner ? "settings" : ((await readTesters(db))[member.id] ?? null);
}

export interface Way {
  href: string;
  name: string;
  text: string;
  icon: "keep" | "wrench" | "sliders";
  /** One of the site's own pages; the others are pages of their own. */
  inside?: true;
}

/** The hub's third door, and the ways behind it when there are several. Null for whoever it would lead nowhere. */
export async function gameDoor(db: Database, has: { game: boolean; trial: boolean }, viewer: { id: string; isOwner: boolean }): Promise<{ door: Way; ways: Way[] } | null> {
  const level = has.trial ? await trialLevel(db, viewer) : null;
  const ways: Way[] = [
    ...(has.game && viewer.isOwner ? [{ href: "/jeu", name: "Le jeu", text: "la version en ligne", icon: "keep" as const }] : []),
    ...(level ? [{ href: "/jeu-essai", name: "L'essai", text: "la version en préparation", icon: "wrench" as const }] : []),
    ...(level === "settings" ? [{ href: SETTINGS_PAGE, name: "Régler l'essai", text: viewer.isOwner ? "ce qui est allumé, qui peut entrer" : "ce qui est allumé", icon: "sliders" as const, inside: true as const }] : []),
  ];
  const [first] = ways;
  if (!first) return null;
  return { door: { ...(ways.length > 1 ? { href: WAYS_PAGE, inside: true } : { href: first.href }), name: "Le jeu", text: "le Royaume en 3D", icon: "keep" }, ways };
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
export function trialPages<E extends Env>(app: Hono<E>, db: Database, trial: TrialDeps, mayTry: (c: Context) => Promise<{ id: string; isOwner: boolean; level: TesterLevel } | null>): void {
  app.on("GET", ["/jeu-essai", "/jeu-essai/", "/jeu-essai/assets/*"], async (c, next) => {
    const who = await mayTry(c);
    if (!who) {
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
      if (html === null) return c.html(OFF, 404);
      // A date the owner reads: missing it must not keep anyone out.
      if (!who.isOwner) await noteTrialOpened(db, who.id).catch(() => undefined);
      return c.html(withChoices(html, await readTrialChoices(db), who.level));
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
  builtAt: z.iso.datetime().optional().catch(undefined),
  trials: z.array(
    z
      .object({ id: z.string(), name: z.string(), about: z.string().optional(), variants: z.array(z.object({ id: z.string(), name: z.string() })), default: z.string() })
      .refine((it) => choicesOf(it).some((one) => one.id === it.default)),
  ),
});
type TrialList = z.infer<typeof trialList>;

/** How its server is doing, as it says itself (apps/game/src/pages.ts). A version from before it could say has nothing there. */
const trialStatus = z.object({ startedAt: z.iso.datetime(), players: z.number().int().nonnegative(), memory: z.number().positive(), memoryMax: z.number().positive().nullable() });

/** What the running version lets one choose. "off": nothing runs. "unreadable": it runs, and its list makes no sense. */
async function runningTrials(trial: TrialDeps): Promise<TrialList | "off" | "unreadable"> {
  const list = await askJson(trial, "/jeu-essai/trials.json");
  if (list === SILENT) return "off";
  return trialList.safeParse(list).data ?? "unreadable";
}

const SILENT = Symbol("no answer");

/** Undefined for an answer that is no JSON. */
async function askJson(trial: TrialDeps, path: string): Promise<unknown> {
  const answer = await askTrial(trial, path, { signal: AbortSignal.timeout(TRIAL_TIMEOUT_MS) });
  if (!answer) return SILENT;
  if (answer.status !== 200) {
    await answer.body?.cancel();
    return undefined;
  }
  try {
    return JSON.parse((await readText(answer)) ?? "");
  } catch {
    return undefined;
  }
}

/** Every trial can be off; without variants, it is only on or off. */
const choicesOf = (it: { variants: { id: string; name: string }[] }) => [{ id: "off", name: "éteint" }, ...(it.variants.length ? it.variants : [{ id: "on", name: "allumé" }])];
/** A choice this version doesn't have counts as none, as in the game (variantOf, apps/game/src/client/trial/declare.ts). */
const chosenOf = (it: TrialList["trials"][number], saved: Record<string, string>) => choicesOf(it).find((one) => one.id === saved[it.id])?.id ?? it.default;
const choiceName = (it: TrialList["trials"][number], id: string) => choicesOf(it).find((one) => one.id === id)?.name ?? id;

const SAYS = { off: "Aucun essai ne tourne.", unreadable: "Cet essai ne dit pas ce qu'on peut y régler.", empty: "Cette version n'a rien à régler." };
const LEVEL_NAMES: Record<TesterLevel, string> = { play: "joue", settings: "joue et règle" };
/** Where the trial's page keeps its saves in the browser (apps/game/src/client/trial/saves.ts). */
const SAVES = "a9-essai:";
const COMMIT = "https://github.com/LeoBdt/ARCHIVE-9/commit/";
const MB = 1024 * 1024;

/** What its server says of itself, each line reading « value, label »: a version that says nothing has none. */
async function factsOf(trial: TrialDeps, list: TrialList) {
  const status = trialStatus.safeParse(await askJson(trial, "/jeu-essai/status")).data;
  const mb = (bytes: number) => String(Math.round(bytes / MB));
  return [
    ...(list.builtAt ? [{ at: list.builtAt, label: "construite" }] : []),
    ...(status
      ? [
          { at: status.startedAt, label: "démarrée" },
          { value: String(status.players), label: status.players > 1 ? "joueurs connectés" : "joueur connecté" },
          { value: `${mb(status.memory)} Mo`, label: status.memoryMax ? `de mémoire, sur ${mb(status.memoryMax)}` : "de mémoire", ...(status.memoryMax && { share: Math.min(1, status.memory / status.memoryMax) }) },
        ]
      : []),
  ];
}

function versionOf(list: TrialList) {
  const commit = /(?:^| )([0-9a-f]{7})$/.exec(list.version)?.[1];
  return { name: list.version, href: commit ? COMMIT + commit : null };
}

/** A change as it reads: what, from what, to what. */
function changeText(it: LoggedChange, names: Map<string, string>) {
  const by = it.by && (names.get(it.by) ?? it.by);
  if ("trial" in it) return { at: it.at, by, what: it.trial, from: it.from, to: it.to };
  if ("all" in it) return { at: it.at, by, what: "Tout", from: null, to: it.all === "off" ? "éteint" : "par défaut" };
  const level = (one: TesterLevel | null) => (one ? LEVEL_NAMES[one] : "n'entre pas");
  return { at: it.at, by, what: names.get(it.member) ?? it.member, from: level(it.from), to: level(it.to) };
}

/**
 * The trial's controls, exactly those the running version declares, and who may enter, which is the owner's alone.
 * The words come from here too: the site's own code goes to everyone, and nobody else knows that there is a trial.
 */
export function trialControls(app: Hono<{ Variables: { viewer: Viewer } }>, db: Database, trial: TrialDeps): void {
  const show = async (list: Awaited<ReturnType<typeof runningTrials>>, viewer: Viewer) => {
    const running = list !== "off";
    const read = typeof list === "string" ? null : list;
    const [saved, log, facts] = await Promise.all([readTrialChoices(db), readTrialLog(db), read ? factsOf(trial, read) : []]);
    // Who enters is the owner's business: the others only read what was set.
    const told = log.filter((it) => viewer.isOwner || !("member" in it));
    const names = await namesFor(db, [...new Set(told.flatMap((it) => [...(it.by ? [it.by] : []), ...("member" in it ? [it.member] : [])]))]);
    return {
      running,
      state: running ? "EN MARCHE" : "ARRÊTÉ",
      link: running ? { href: "/jeu-essai", text: "Jouer l'essai" } : null,
      version: read && versionOf(read),
      facts,
      itemsTitle: "Ce qui est allumé",
      says: typeof list === "string" ? SAYS[list] : list.trials.length ? "Un changement se voit en rechargeant la page de l'essai." : SAYS.empty,
      items: (read?.trials ?? []).map((it) => ({ id: it.id, name: it.name, about: it.about ?? null, choices: choicesOf(it), choice: chosenOf(it, saved), first: it.default })),
      saves: {
        prefix: SAVES,
        title: "La partie de l'essai",
        text: "Progression, tenues et options, dans ce navigateur. La vraie partie est à part, et reste.",
        before: "Ferme d'abord la page de l'essai : elle enregistre en se fermant.",
        button: "Effacer et repartir de zéro",
        ask: "Effacer la partie de l'essai dans ce navigateur ?",
        done: "C'est effacé : l'essai recommence du début.",
        none: "Rien d'enregistré pour l'instant.",
      },
      logTitle: "Derniers changements",
      log: told.map((it) => changeText(it, names)),
    };
  };

  app.get("/api/settings/trials", async (c, next) => {
    if ((await trialLevel(db, c.var.viewer)) !== "settings") {
      await next();
      return;
    }
    return c.json(await show(await runningTrials(trial), c.var.viewer));
  });
  app.post("/api/settings/trials", async (c, next) => {
    if ((await trialLevel(db, c.var.viewer)) !== "settings") {
      await next();
      return;
    }
    const body = z.union([z.object({ id: z.string(), choice: z.string() }), z.object({ all: z.enum(["default", "off"]) })]).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const list = await runningTrials(trial);
    if (typeof list === "string") return c.json({ error: "gone" }, 409);
    const declared = list.trials.map((one) => one.id);
    if ("all" in body.data) await saveAllTrials(db, body.data.all, declared, c.var.viewer.id);
    else {
      const { id, choice } = body.data;
      // Another version may have come since the page was opened.
      const it = list.trials.find((one) => one.id === id);
      if (!it || !choicesOf(it).some((one) => one.id === choice)) return c.json({ error: "gone" }, 409);
      const before = chosenOf(it, await readTrialChoices(db));
      await saveTrialChoice(db, id, choice, declared, c.var.viewer.id, before === choice ? undefined : { trial: it.name, from: choiceName(it, before), to: choiceName(it, choice) });
    }
    return c.json(await show(list, c.var.viewer));
  });

  const people = async (ownerId: string) => {
    const [testers, dates, members] = await Promise.all([readTesters(db), readTesterDates(db), accessList(db)]);
    const gone = Object.keys(testers).filter((id) => !members.some((it) => it.id === id));
    const names = await namesFor(db, [...gone, ...Object.values(dates).flatMap((it) => it.by ?? [])]);
    const row = (id: string) => {
      const { since, by, opened } = dates[id] ?? {};
      return { level: testers[id] ?? null, since: since ?? null, by: by ? (names.get(by) ?? by) : null, opened: opened ?? null };
    };
    const known = members.filter((it) => it.id !== ownerId).map(({ id, name, username, avatar }) => ({ id, name, username, avatar, ...row(id), here: true }));
    return {
      title: "Qui peut y entrer",
      levels: TESTER_LEVELS.map((id) => ({ id, name: LEVEL_NAMES[id] })),
      // Someone who left the server is refused, and would come back with what they had: shown, so they can be taken out.
      people: [...known, ...gone.map((id) => ({ id, name: names.get(id) ?? id, username: null, avatar: null, ...row(id), here: false }))],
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
