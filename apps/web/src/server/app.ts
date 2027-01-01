import { BUDGET_KEYS, BUDGET_TASKS, budgetsInForce, checkOwnFactText, DEFAULT_BUDGETS, FIELD_VALUE_MAX, forbiddenReason, isEmptySearch, limitsView, parseSearchQuery, type BudgetKey, type UnitId } from "@archive-9/core";
import {
  accessList,
  CATCHUP_MAX,
  catchUpRefusal,
  answerNote,
  applyPlannedOperation,
  dismissPlannedOperation,
  factOperationLog,
  notebook,
  searchArchives,
  storageStats,
  technicalDrawers,
  closeSkill,
  correctOwnFact,
  createSiteRequest,
  dossier,
  dossierPast,
  dossierStats,
  factOwner,
  setFieldHidden,
  setFieldValues,
  siteCard,
  forgetOwnFacts,
  getSiteRequest,
  getSkill,
  grantSiteAdmin,
  homeOverview,
  listDossiers,
  webhookDossierWeight,
  memoryOverview,
  messageContext,
  namesFor,
  readSettings,
  recordEvent,
  aiCostSince,
  passCallsSince,
  relationsOverview,
  revokeSiteAdmin,
  rollbackSelfState,
  saveSetting,
  siteViewer,
  skillHistory,
  skillsOverview,
  systemOverview,
  type Database,
  allReleases,
  dayBounds,
  journalCounts,
  journalRows,
  journalSpan,
  type RequestKind,
  type SiteViewer,
  createScreenKey,
  listScreenKeys,
  revokeScreenKey,
  screenKeyOwner,
  updateScreenKey,
  decideUnitNote,
  type BotSettings,
  type ScreenOverrides,
  royaumeRoom,
  royaumeStats,
  schema,
} from "@archive-9/db";
import { chainsState, passAlerts } from "./pass.ts";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type Context } from "hono";
import { setCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import { streamSSE } from "hono/streaming";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Live } from "./live.ts";
import { join } from "node:path";
import { hideNames, KIOSK_COOKIE, kioskKey, pageSettings, ScreenRegistry, screenSettings } from "./direct.ts";
import { closeWhenDraining, type Drain } from "./drain.ts";
import { portraitAsk } from "@archive-9/game-protocol/portrait";
import { askForPortrait, readPortraitState } from "./portrait.ts";
import { accountOf, fromTrial, gameDoor, gamePages, gameTicket, TRIAL_DOOR, TRIAL_TICKET, trialControls, trialLevel, trialPages, type GameDeps, type TrialDeps } from "./game.ts";
import { screenRelay, type ScreenRelayDeps } from "./screen.ts";
import { buildJournal, journalAffair, journalList, namedInRows } from "./journal.ts";
import { teamNow, teamView } from "./team.ts";
import { serverTiming, step, timedJson, trackQueries } from "./timing.ts";
import { canRemoveNote, journalLife, namedInLife, pastNotes, teamLife, teamMeeting, teamMeetings, unitChanges, unitFigures, unitNote } from "./unit-life.ts";
import { waitingView } from "./waiting.ts";
import { worldWaitingRoom, worldLive } from "./world-live.ts";
import { gravesThatDay, worldSnapshot } from "./world.ts";

/** What the app needs from Better Auth, so tests can stand in for it. */
export interface AuthPort {
  handler: (request: Request) => Promise<Response>;
  /** Discord ID of the signed-in person, or null. */
  discordId: (headers: Headers) => Promise<string | null>;
}

export interface AppDeps {
  db: Database;
  auth: AuthPort;
  ownerId: string;
  /** Built client (Vite output), or null to serve the API only. */
  clientDir: string | null;
  /** Public address, for the link preview. */
  siteUrl: string;
  /** Change notifications from the database; without it, pages just poll. */
  live?: Live;
  /** Where le direct comes from; without it, /api/screen answers 404. */
  screen?: ScreenRelayDeps;
  /** The game, open to the owner only; without it, nothing of it exists. */
  game?: GameDeps;
  /** A version of the game being tried, beside it, for the owner and those they let in; the same silence for the others. */
  trial?: TrialDeps;
  /** The server's timezone, for the journal's days. */
  timezone?: string;
  /** Set when the site shuts down: open streams close, the health check fails. */
  drain?: Drain;
}

const HEARTBEAT_MS = 25_000;
const DAY_MS = 24 * 60 * 60_000;

/** The caps the bot applies; until it has said so, the same rule worked out here. */
const inForce = (s: BotSettings) => s.budgetsInForce ?? budgetsInForce(s.envBudgets ?? {}, s.budgets);


const LIMITS_VIEW = limitsView();

/** `kiosk`: signed in with a screen key, which only opens le direct; `screenKey` is that key's id. */
export type Viewer = SiteViewer & { isOwner: boolean; kiosk: boolean; screenKey: string | null };

interface Env {
  Variables: { viewer: Viewer };
}

// Search engines stay out. Discord's link preview may read the home page and its image.
export const ROBOTS_TXT = "User-agent: Discordbot\nAllow: /$\nAllow: /og.png\nDisallow: /\n\nUser-agent: *\nDisallow: /\n";

const escapeAttr = (value: string) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** Open Graph tags: what Discord shows when someone posts a link to the site. */
export function linkPreview(siteUrl: string): string {
  const base = escapeAttr(siteUrl.replace(/\/$/, ""));
  return [
    `<meta name="description" content="J'observe, je retiens, je classe. Accès réservé aux membres du Royaume." />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="ARCHIVE-9" />`,
    `<meta property="og:title" content="ARCHIVE-9" />`,
    `<meta property="og:description" content="J'observe, je retiens, je classe. Accès réservé aux membres du Royaume." />`,
    `<meta property="og:url" content="${base}/" />`,
    `<meta property="og:image" content="${base}/og.png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="ARCHIVE-9, une unité d'archivage en pixel art à l'œil rouge" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join("\n    ");
}

/** A kiosk key stays known this long after a check, so a screen polling every few seconds doesn't hit the database. */
const KEY_CACHE_MS = 60_000;
const KIOSK_COOKIE_DAYS = 400;

export function createApp(deps: AppDeps) {
  const app = new Hono<Env>();
  const screens = new ScreenRegistry();
  const keyCache = new Map<string, { owner: { id: string; memberId: string } | null; until: number }>();
  const keyOwner = async (key: string) => {
    const hit = keyCache.get(key);
    if (hit && hit.until > Date.now()) return hit.owner;
    const owner = await screenKeyOwner(deps.db, key);
    if (keyCache.size > 200) keyCache.clear();
    keyCache.set(key, { owner, until: Date.now() + KEY_CACHE_MS });
    return owner;
  };
  // Each kiosk key's screen: its name and what it changes from the general settings.
  let screenKeysCache: Promise<Map<string, { name: string; settings: ScreenOverrides }>> | null = null;
  const ownScreens = () =>
    (screenKeysCache ??= listScreenKeys(deps.db).then(
      (keys) => new Map(keys.map((k) => [k.id, { name: k.name, settings: k.settings }])),
      (error: unknown) => {
        screenKeysCache = null;
        throw error;
      },
    ));
  // Le direct's settings, kept until they change; open screens get them right away.
  let liveCache: Promise<Pick<BotSettings, "liveScreen" | "reflectionHours">> | null = null;
  const directSettings = () =>
    (liveCache ??= readSettings(deps.db).then(
      (s) => ({ liveScreen: s.liveScreen, reflectionHours: s.reflectionHours }),
      (error: unknown) => {
        liveCache = null;
        throw error;
      },
    ));
  /** Le direct's settings as one screen follows them: the general ones, with its key's own. */
  const liveSettings = async (screenKey: string | null) => {
    const general = (await directSettings()).liveScreen;
    return screenKey ? screenSettings(general, (await ownScreens()).get(screenKey)?.settings) : general;
  };
  const forPage = async (screenKey: string | null) => {
    const s = await directSettings();
    return JSON.stringify(pageSettings(await liveSettings(screenKey), s.reflectionHours));
  };
  const settingsChanged = () => {
    liveCache = null;
    screenKeysCache = null;
    const keys = [...screens.keyIds()];
    void Promise.all(keys.map(async (k) => [k, await forPage(k)] as const)).then((pages) => {
      screens.sendByKey("settings", new Map(pages));
    });
  };
  deps.live?.subscribe((type) => {
    if (type === "settings") settingsChanged();
  });

  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        // Profile pictures come from Discord's CDN; the game draws its wardrobe thumbnails itself (blob:).
        imgSrc: ["'self'", "data:", "blob:", "https://cdn.discordapp.com"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
      strictTransportSecurity: "max-age=31536000; includeSubDomains",
      referrerPolicy: "same-origin",
      xFrameOptions: "DENY",
      permissionsPolicy: { camera: [], microphone: [], geolocation: [] },
    }),
  );
  // Nothing on this site is meant for a search engine.
  app.use(async (c, next) => {
    await next();
    c.header("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
  });

  app.get("/robots.txt", (c) => c.text(ROBOTS_TXT));
  if (deps.drain) app.use(closeWhenDraining(deps.drain));
  // Shutting down: the proxy stops sending here.
  app.get("/health", (c) => (deps.drain?.draining ? c.text("stopping", 503) : c.text("ok")));

  // How long each API answer took, and how much of it in SQL: the browser shows it (Network → Timing).
  trackQueries(deps.db.$client);
  app.use("/api/*", serverTiming());

  app.on(["GET", "POST"], "/api/auth/*", (c) => deps.auth.handler(c.req.raw));

  // Writes only from the site itself: a page elsewhere can't post in a member's name.
  app.use("/api/*", async (c, next) => {
    if (c.req.method !== "GET" && c.req.header("origin") !== new URL(deps.siteUrl).origin) return c.json({ error: "bad_origin" }, 403);
    await next();
  });

  // A kiosk comes with a key in its address: it becomes a cookie, and the address is cleaned.
  app.get("/direct", async (c, next) => {
    const key = c.req.query("cle");
    if (key === undefined) {
      await next();
      return;
    }
    const params = new URL(c.req.url).searchParams;
    params.delete("cle");
    if (await keyOwner(key)) {
      setCookie(c, KIOSK_COOKIE, key, {
        httpOnly: true,
        secure: deps.siteUrl.startsWith("https:"),
        sameSite: "Lax",
        path: "/",
        maxAge: KIOSK_COOKIE_DAYS * 86_400,
      });
    }
    c.header("Cache-Control", "no-store");
    return c.redirect(`/direct${params.size ? `?${params.toString()}` : ""}`, 302);
  });

  // Every other API call needs a session of someone who is on the server right now.
  // A kiosk's key only opens le direct, in the name of the member it belongs to.
  app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    let discordId = await deps.auth.discordId(c.req.raw.headers);
    let screenKey: string | null = null;
    const key = kioskKey(c.req.header("cookie"));
    if (!discordId && key && c.req.path.startsWith("/api/screen/")) {
      const owner = await keyOwner(key);
      discordId = owner?.memberId ?? null;
      screenKey = owner?.id ?? null;
    }
    const kiosk = screenKey !== null;
    if (!discordId) return c.json({ error: "unauthenticated" }, 401);
    const viewer = await siteViewer(deps.db, discordId);
    if (!viewer?.inGuild) return c.json({ error: "not_in_guild" }, 403);
    const isOwner = viewer.id === deps.ownerId && !kiosk;
    c.set("viewer", { ...viewer, isOwner, isAdmin: !kiosk && (isOwner || viewer.isAdmin), kiosk, screenKey });
    await next();
  });

  // A trial reads the real data and never changes it. Only those let in hear about it: for the others there is no trial.
  if (deps.trial) {
    app.use("/api/*", async (c, next) => {
      if (c.req.method !== "GET" && c.req.path !== TRIAL_TICKET && fromTrial(c.req.header("referer")) && (await trialLevel(deps.db, c.var.viewer))) return c.json({ error: "trial_read_only" }, 403);
      await next();
    });
  }

  app.get("/api/me", async (c) => {
    const door = await gameDoor(deps.db, { game: deps.game !== undefined, trial: deps.trial !== undefined }, c.var.viewer);
    return c.json({ ...c.var.viewer, ...(door && { game: door }) });
  });

  // Open pages learn right away that something changed. Only the kind of change is sent,
  // never content, so nobody learns more here than the API would show them.
  app.get("/api/live", (c) => {
    const live = deps.live;
    if (!live) return c.json({ error: "unavailable" }, 503);
    return streamSSE(c, async (stream) => {
      const unsubscribe = live.subscribe((type) => {
        void stream.writeSSE({ event: "change", data: type });
      });
      const untrack = deps.drain?.track(() => {
        stream.abort();
        void stream.close();
      });
      stream.onAbort(() => {
        unsubscribe();
        untrack?.();
      });
      await stream.writeSSE({ event: "ready", data: "" });
      // A quiet stream would be cut by the tunnel: say something every 25 s.
      for (;;) {
        await stream.sleep(HEARTBEAT_MS);
        if (stream.aborted) break;
        await stream.writeSSE({ event: "ping", data: "" });
      }
      unsubscribe();
    });
  });

  // Le direct, from the screen's server, for anyone signed in. Each open page is a screen,
  // named after its member in the order they plugged it in, that the admins can reach.
  if (deps.screen) {
    const relay = screenRelay<Env>({ ...deps.screen, drain: deps.drain }, {
      open: async (c, push) => {
        const viewer = c.var.viewer;
        push("settings", await forPage(viewer.screenKey));
        const keyName = viewer.screenKey ? ((await ownScreens()).get(viewer.screenKey)?.name ?? "") : "";
        const screen = screens.add({ memberId: viewer.id, member: viewer.name, kind: viewer.kiosk ? "kiosque" : "navigateur", sound: c.req.query("son") !== "0", keyId: viewer.screenKey, keyName }, push);
        // Its own id, so it can say what it plays.
        push("screen", screen.id);
        return screen.close;
      },
      adapt: async (c, what, body) => {
        const s = await liveSettings(c.var.viewer.screenKey);
        if (what === "machine") return s.audience.machine ? body : null;
        if (s.audience.names) return body;
        return hideNames(body);
      },
    });
    const playing = z.object({ id: z.string().max(32), sound: z.boolean(), music: z.enum(["idle", "circuits", "orbit", "cloud", "back"]).nullable() });
    app.post("/api/screen/now", async (c) => {
      const body = playing.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: "invalid" }, 400);
      const { id, ...now } = body.data;
      return screens.report(id, c.var.viewer.id, now) ? c.json({ ok: true }) : c.json({ error: "not found" }, 404);
    });
    app.route("/api/screen", relay);
  }

  /** Public channels and channel names, as the bot published them. */
  const channels = async () => {
    const list = (await readSettings(deps.db)).channelDirectory;
    return { names: new Map(list.map((ch) => [ch.id, ch.name])), open: new Set(list.filter((ch) => ch.isPublic === true).map((ch) => ch.id)) };
  };

  /** `<@123>` becomes `@Tom` and `<#456>` `#général`, in every text the journal shows. */
  const readable = async <T>(value: T): Promise<T> => {
    const raw = JSON.stringify(value);
    const ids = [...new Set([...raw.matchAll(/<@!?(\d{17,20})>/g)].map((m) => m[1] ?? ""))];
    const [names, { names: channelNames }] = await Promise.all([namesFor(deps.db, ids), channels()]);
    const swapped = raw
      .replace(/<@!?(\d{17,20})>/g, (tag, id: string) => (names.has(id) ? `@${(names.get(id) ?? "").replaceAll('"', "'")}` : tag))
      .replace(/<#(\d{17,20})>/g, (tag, id: string) => (channelNames.has(id) ? `#${channelNames.get(id) ?? ""}` : tag));
    return JSON.parse(swapped) as T;
  };

  app.get("/api/home", async (c) => {
    const [overview, settings, history] = await Promise.all([homeOverview(deps.db, c.var.viewer.id), readSettings(deps.db), memoryOverview(deps.db, 1)]);
    const last = history.history[0];
    return c.json({
      ...overview,
      feed: await readable(overview.feed),
      mood: last?.state.mood ?? null,
      icon: last?.state.icon ?? null,
      moodAt: last?.createdAt ?? null,
      moodSource: last?.source ?? null,
      status: settings.paused ? null : (settings.statusLines[0] ?? null),
      statusAt: settings.statusAt,
      paused: settings.paused,
      version: settings.botVersion,
    });
  });

  app.get("/api/dossiers", async (c) => c.json(await listDossiers(deps.db, (c.req.query("q") ?? "").slice(0, 80))));

  // The Royaume page: the whole server on its messages. ?bots=1 counts the bots too.
  app.get("/api/royaume", async (c) => {
    const s = await readSettings(deps.db);
    const stats = await royaumeStats(deps.db, {
      timezone: deps.timezone ?? "Europe/Paris",
      directory: s.channelDirectory,
      listened: new Set(s.listenedChannelIds),
      bots: c.req.query("bots") === "1",
    });
    return c.json({ ...stats, status: s.paused ? null : (s.statusLines[0] ?? null) });
  });
  app.get("/api/royaume/salons/:id", async (c) => {
    const room = (await readSettings(deps.db)).channelDirectory.find((ch) => ch.id === c.req.param("id") && ch.isPublic === true && ch.voice !== true);
    if (!room) return c.json({ error: "not_found" }, 404);
    return c.json(await royaumeRoom(deps.db, room.id, { bots: c.req.query("bots") === "1", name: room.name }));
  });

  app.get("/api/dossiers/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^\d{17,20}$/.test(id)) return c.json({ error: "not_found" }, 404);
    const profile = await dossier(deps.db, id, c.var.viewer.id);
    if (!profile) return c.json({ error: "not_found" }, 404);
    const canEdit = id === c.var.viewer.id || c.var.viewer.isAdmin;
    const { names, open } = await channels();
    // The card, the past states and the numbers are only for people, not the server's own dossier.
    const [card, past, stats] = profile.isServer
      ? [[], [], null]
      : await Promise.all([siteCard(deps.db, id, canEdit, c.var.viewer.id), dossierPast(deps.db, id, c.var.viewer.id), dossierStats(deps.db, id, { timezone: deps.timezone ?? "Europe/Paris", publicChannels: open, channelNames: names })]);
    // Only the owner sees what deleting a webhook's dossier would take away.
    const erase = profile.isWebhook && c.var.viewer.isOwner ? await webhookDossierWeight(deps.db, id) : null;
    return c.json({ ...profile, card, past, stats, isMine: id === c.var.viewer.id, canEdit, erase: erase && { messages: erase.messages, facts: erase.facts, elsewhere: erase.elsewhere } });
  });

  // The owner deletes a webhook's dossier: the bot runs it, after asking Discord again.
  app.post("/api/dossiers/:id/supprimer", async (c) => {
    if (!c.var.viewer.isOwner) return c.json({ error: "forbidden" }, 403);
    const id = c.req.param("id");
    if (!/^\d{17,20}$/.test(id)) return c.json({ error: "not_found" }, 404);
    const profile = await dossier(deps.db, id);
    if (!profile?.isWebhook) return c.json({ error: "not_a_webhook" }, 400);
    return queue(c, "webhook_delete", id, {}, "Suppression demandée.");
  });

  // A field of the card, corrected or hidden on the site by its person or an admin: no model, at once.
  const fieldChange = z.discriminatedUnion("action", [
    z.object({ action: z.literal("set"), value: z.string(), reason: z.string().max(300).default("") }),
    z.object({ action: z.enum(["hide", "show"]), reason: z.string().max(300).default("") }),
  ]);
  app.post("/api/dossiers/:id/fields/:key", async (c) => {
    const body = fieldChange.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const id = c.req.param("id");
    const key = c.req.param("key");
    const viewer = c.var.viewer;
    if (id !== viewer.id && !viewer.isAdmin) return c.json({ error: "not_yours" }, 404);
    const card = await siteCard(deps.db, id, true, viewer.id);
    const line = card.find((l) => l.key === key && (l.periods.length === 0 || l.periods.some((p) => p.removedAt === null)));
    if (!line) return c.json({ error: "not_found" }, 404);
    const reason = body.data.reason.trim();
    if (body.data.action !== "set") {
      await setFieldHidden(deps.db, id, key, body.data.action === "hide", viewer.id, reason);
      return c.json({ ok: true });
    }
    const value = body.data.value.trim().replace(/\s+/g, " ");
    if (value.length < 1 || value.length > FIELD_VALUE_MAX) return c.json({ error: `entre 1 et ${String(FIELD_VALUE_MAX)} caractères` }, 400);
    const problem = forbiddenReason(value);
    if (problem) return c.json({ error: problem }, 400);
    await setFieldValues(deps.db, [{ memberId: id, key, value, refs: [], setBy: viewer.id, reason }], { run: "site", why: reason || "corrigé sur le site" });
    return c.json({ ok: true });
  });

  // The archived message behind a fragment or an event, read on the site first.
  app.get("/api/messages/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^\d{17,20}$/.test(id)) return c.json({ error: "not_found" }, 404);
    const { names, open } = await channels();
    return c.json(await readable(await messageContext(deps.db, id, c.var.viewer.id, open, names)));
  });

  app.get("/api/relations", async (c) => c.json(await relationsOverview(deps.db, c.var.viewer.id)));

  // The search engine: words, people, fragment IDs and ranks, drawers, dates.
  app.get("/api/search", async (c) => {
    const q = parseSearchQuery(c.req.query("q") ?? "");
    if (isEmptySearch(q)) return c.json({ empty: true });
    const { names, open } = await channels();
    const started = Date.now();
    const results = await searchArchives(deps.db, q, c.var.viewer, { publicChannelIds: [...open], limit: 30 });
    return c.json(
      await readable({
        ...results,
        messages: results.messages.map((m) => ({ ...m, channelName: m.guildId === null ? null : (names.get(m.channelId) ?? null), isDm: m.guildId === null })),
        tookMs: Date.now() - started,
        query: { ...q, after: q.after?.toISOString() ?? null, before: q.before?.toISOString() ?? null },
      }),
    );
  });

  // Technique: admins only. What the tidy did, its notebook, drawers, storage.
  app.get("/api/technique", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const [operations, notes, storage, drawers, settings] = await Promise.all([
      factOperationLog(deps.db, { limit: 300, viewerId: c.var.viewer.id }),
      notebook(deps.db),
      storageStats(deps.db),
      technicalDrawers(deps.db),
      readSettings(deps.db),
    ]);
    return c.json(await readable({ operations, notes, storage, drawers, tidyDryRun: settings.tidyDryRun, isOwner: c.var.viewer.isOwner }));
  });
  // The menu's two badges, counted like the page counts them, without loading the whole page.
  app.get("/api/technique/badges", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const [operations, notes] = await Promise.all([factOperationLog(deps.db, { limit: 300 }), notebook(deps.db)]);
    return c.json({ notes: notes.filter((n) => n.status === "open").length, tidy: operations.filter((o) => o.status === "planned").length });
  });
  app.post("/api/technique/operations/:id", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const body = z.object({ action: z.enum(["apply", "dismiss"]) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const id = c.req.param("id");
    if (body.data.action === "dismiss") return (await dismissPlannedOperation(deps.db, id, c.var.viewer.id)) ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
    const status = await applyPlannedOperation(deps.db, id, c.var.viewer.id);
    return status === "not_found" ? c.json({ error: "not_found" }, 404) : c.json({ ok: true, status });
  });
  // Its notebook is addressed to its creator: the owner answers.
  app.post("/api/technique/notes/:id", async (c) => {
    if (!c.var.viewer.isOwner) return c.json({ error: "forbidden" }, 403);
    const body = z.object({ status: z.enum(["open", "done", "declined", "later"]), answer: z.string().max(500).default("") }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    if (!(await answerNote(deps.db, c.req.param("id"), body.data.status, body.data.answer, c.var.viewer.id))) return c.json({ error: "not_found" }, 404);
    await recordEvent(deps.db, { kind: "note_answer", memberId: c.var.viewer.id, summary: "Réponse à une note du carnet", data: { noteId: c.req.param("id"), status: body.data.status, answer: body.data.answer } });
    return c.json({ ok: true });
  });
  // The catch-up from Admin: the bot reads the channel and prices it, then a second request starts it.
  app.post("/api/admin/catchup", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const body = z.object({ channelId: z.string().regex(/^\d{17,20}$/), count: z.number().int().min(1).max(CATCHUP_MAX) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    return queue(c, "catchup_plan", null, body.data, "Demande de rattrapage reçue.");
  });
  app.post("/api/admin/catchup/start", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const body = z.object({ planId: z.string().min(1).max(64) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    return queue(c, "catchup_start", null, body.data, "Lancement demandé.");
  });
  app.post("/api/technique/cleanup", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    return queue(c, "cleanup", null, { by: c.var.viewer.name }, "Grand ménage demandé.");
  });

  app.get("/api/esprit", async (c) => {
    const [memory, settings] = await Promise.all([memoryOverview(deps.db), readSettings(deps.db)]);
    return c.json({
      ...(await readable(memory)),
      status: settings.paused ? null : (settings.statusLines[0] ?? null),
      version: settings.botVersion,
      reflectionHours: settings.reflectionHours,
      paused: settings.paused,
    });
  });

  app.post("/api/esprit/rollback", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const body = z.object({ version: z.number().int().positive() }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const version = await rollbackSelfState(deps.db, body.data.version, c.var.viewer.id);
    return version ? c.json({ ok: true, version }) : c.json({ error: "not_found" }, 404);
  });

  /** Queues something for ARCHIVE-9 and gives its ID, so the page follows each step. */
  const queue = async (c: Context<Env>, kind: RequestKind, targetId: string | null, payload: Record<string, unknown>, firstStep: string) => {
    const id = await createSiteRequest(deps.db, { kind, requesterId: c.var.viewer.id, targetId, payload, firstStep });
    return id ? c.json({ ok: true, requestId: id }) : c.json({ error: "too_many" }, 429);
  };

  // Comments on its mind: admins only. It answers, and weighs them in the evening.
  app.post("/api/esprit/comment", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const body = z.object({ about: z.string().trim().min(1).max(300), comment: z.string().trim().min(3).max(600) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    return queue(c, "mind_comment", null, { ...body.data, authorName: c.var.viewer.name }, `Commentaire de ${c.var.viewer.name} reçu.`);
  });

  app.get("/api/requests/:id", async (c) => {
    const request = await getSiteRequest(deps.db, c.req.param("id"));
    if (!request || (request.requesterId !== c.var.viewer.id && !c.var.viewer.isAdmin)) return c.json({ error: "not_found" }, 404);
    return c.json({ id: request.id, kind: request.kind, status: request.status, steps: request.steps, result: request.result, createdAt: request.createdAt, finishedAt: request.finishedAt });
  });

  app.get("/api/skills", async (c) => {
    const { names } = await channels();
    const viewer = c.var.viewer;
    const list = await skillsOverview(deps.db);
    return c.json(list.map((k) => ({ ...k, channelName: k.channelId ? (names.get(k.channelId) ?? null) : null, canEdit: viewer.isAdmin || k.authorId === viewer.id })));
  });

  app.get("/api/skills/:id/history", async (c) => c.json(await skillHistory(deps.db, c.req.param("id"))));

  const skillText = z.object({ text: z.string().trim().min(5).max(600) });
  app.post("/api/skills", async (c) => {
    const body = skillText.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    return queue(c, "skill_create", null, body.data, "Reçu.");
  });

  app.post("/api/skills/:id", async (c) => {
    const body = skillText.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const skill = await getSkill(deps.db, c.req.param("id"));
    if (!skill) return c.json({ error: "not_found" }, 404);
    if (skill.authorId !== c.var.viewer.id && !c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    return queue(c, "skill_edit", skill.id, { ...body.data, skillId: skill.id }, `Modification de « ${skill.name} » reçue.`);
  });

  app.post("/api/skills/:id/delete", async (c) => {
    const result = await closeSkill(deps.db, c.req.param("id"), c.var.viewer.id, c.var.viewer.isAdmin);
    return result === "ok" ? c.json({ ok: true }) : c.json({ error: result }, result === "forbidden" ? 403 : 404);
  });

  // The journal: one day at a time, every affair with its steps; the detail on demand.
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const timezone = deps.timezone ?? "Europe/Paris";
  // Steps for Server-Timing: `span` the first day, `base` the day's rows, `build` the affairs,
  // `names` the pseudos swapped in, `json` the answer written out.
  const journalDay = async (c: Context<Env>, day: string) => {
    const { rows, life, channelNames, open, names } = await step(c, "base", async () => {
      const [{ from, to }, { names: channelNames, open }] = await Promise.all([dayBounds(deps.db, day, timezone), channels()]);
      const rows = await journalRows(deps.db, from, to);
      const life = await journalLife(deps.db, rows, from, to);
      return { rows, life, channelNames, open, names: await namesFor(deps.db, [...namedInRows(rows), ...namedInLife(life)]) };
    });
    return step(c, "build", () => buildJournal(rows, { viewer: c.var.viewer, open, channelNames, names, timezone, life }));
  };
  app.get("/api/journal", async (c) => {
    const span = await step(c, "span", () => journalSpan(deps.db, timezone));
    const asked = c.req.query("day") ?? span.today;
    const day = DAY.test(asked) && asked <= span.today ? asked : span.today;
    const build = await journalDay(c, day);
    const rows = journalList(build.affairs);
    const body = await step(c, "names", () => readable({ day, today: span.today, first: span.first, rows }));
    return timedJson(c, body);
  });
  app.get("/api/journal/calendar", async (c) => {
    const month = c.req.query("month") ?? "";
    if (!/^\d{4}-\d{2}$/.test(month)) return c.json({ error: "invalid" }, 400);
    const [y, m] = month.split("-").map(Number) as [number, number];
    const next = m === 12 ? `${String(y + 1)}-01-01` : `${String(y)}-${String(m + 1).padStart(2, "0")}-01`;
    const [{ from }, { from: to }] = await Promise.all([dayBounds(deps.db, `${month}-01`, timezone), dayBounds(deps.db, next, timezone)]);
    return c.json(await journalCounts(deps.db, timezone, from, to));
  });
  app.get("/api/journal/affair", async (c) => {
    const day = c.req.query("day") ?? "";
    const key = c.req.query("key") ?? "";
    if (!DAY.test(day) || !key) return c.json({ error: "invalid" }, 400);
    const affair = await journalAffair(deps.db, await journalDay(c, day), key);
    return affair ? timedJson(c, await step(c, "names", () => readable(affair))) : c.json({ error: "not_found" }, 404);
  });

  const budgetSpent = async () => Object.fromEntries(await Promise.all(BUDGET_KEYS.map(async (k) => [k, await aiCostSince(deps.db, BUDGET_TASKS[k], new Date(Date.now() - DAY_MS))] as const))) as Record<BudgetKey, number>;

  const budgetPassCalls = async () => Object.fromEntries(await Promise.all(BUDGET_KEYS.map(async (k) => [k, await passCallsSince(deps.db, BUDGET_TASKS[k], new Date(Date.now() - DAY_MS))] as const))) as Record<BudgetKey, number>;

  app.get("/api/systeme", async (c) => {
    const { open } = await channels();
    const [data, settings, spent, passCalls, chains] = await Promise.all([systemOverview(deps.db, { ...c.var.viewer, open }), readSettings(deps.db), budgetSpent(), budgetPassCalls(), chainsState(deps.db)]);
    const caps = inForce(settings);
    const env = settings.envBudgets ?? {};
    const budgets = BUDGET_KEYS.map((key) => ({ key, inForce: caps[key], spent: spent[key], passCalls: passCalls[key], source: settings.budgets[key].source === "site" ? "site" : env[key] === undefined ? "default" : "env" }));
    return c.json({ ...data, budgets, limits: LIMITS_VIEW, paused: settings.paused, version: settings.botVersion, chains });
  });

  app.get("/api/pass-alerts", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    return c.json(await passAlerts(deps.db));
  });

  app.get("/api/waiting", async (c) => {
    const [settings, { names: channelNames, open }] = await Promise.all([readSettings(deps.db), channels()]);
    const view = await waitingView(deps.db, { viewer: c.var.viewer, open, channelNames, reflectionHours: settings.reflectionHours, timezone, analysisCapUsd: inForce(settings).analysis });
    return c.json(await readable(view));
  });

  // « L'équipe »: what each unit did, and who works right now, asked for more often.
  app.get("/api/equipe", async (c) => {
    const [settings, { names: channelNames, open }] = await Promise.all([readSettings(deps.db), channels()]);
    const ctx = { viewer: c.var.viewer, open, channelNames, timezone };
    const [view, life] = await Promise.all([teamView(deps.db, ctx, inForce(settings), settings.botVersion?.label ?? null), teamLife(deps.db, ctx)]);
    return c.json(await readable({ ...view, units: view.units.map((u) => ({ ...u, life: life(u.id) })) }));
  });
  app.get("/api/equipe/maintenant", async (c) => {
    const [settings, { names: channelNames, open }] = await Promise.all([readSettings(deps.db), channels()]);
    return c.json(await teamNow(deps.db, { viewer: c.var.viewer, open, channelNames, timezone }, settings.paused));
  });

  // Their meetings a week at a time, and one whole. A date in the address is where the next page starts.
  const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  const pageStart = z.iso.datetime().optional();
  const forViewer = async (c: Context<Env>) => {
    const { names: channelNames, open } = await channels();
    return { viewer: c.var.viewer, open, channelNames, timezone };
  };
  app.get("/api/equipe/reunions", async (c) => {
    const before = pageStart.safeParse(c.req.query("avant"));
    if (!before.success) return c.json({ error: "invalid" }, 400);
    return c.json(await teamMeetings(deps.db, before.data ? new Date(before.data) : undefined));
  });
  app.get("/api/equipe/reunions/:id", async (c) => {
    const id = c.req.param("id");
    const meeting = UUID.test(id) ? await teamMeeting(deps.db, await forViewer(c), id) : null;
    return meeting ? c.json(await readable(meeting)) : c.json({ error: "not_found" }, 404);
  });
  // An admin calls one, as often as they like: the day's requests don't count here. The bot holds it, or says why not.
  app.post("/api/equipe/reunions", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const [asked] = await deps.db
      .insert(schema.siteRequests)
      .values({ kind: "unit_meeting" satisfies RequestKind, requesterId: c.var.viewer.id, payload: {}, steps: [{ at: new Date().toISOString(), kind: "step", text: "Réunion demandée." }] })
      .returning({ id: schema.siteRequests.id });
    return c.json({ ok: true, requestId: asked?.id });
  });
  app.get("/api/equipe/:unit{[1-8]}/anciennes", async (c) => {
    const before = pageStart.safeParse(c.req.query("avant"));
    const kind = z.enum(["method", "self"]).safeParse(c.req.query("genre"));
    if (!before.success || !kind.success) return c.json({ error: "invalid" }, 400);
    return c.json(await readable(await pastNotes(deps.db, await forViewer(c), Number(c.req.param("unit")) as UnitId, kind.data, before.data ? new Date(before.data) : undefined)));
  });
  app.get("/api/equipe/:unit{[1-8]}/changements", async (c) => {
    const before = pageStart.safeParse(c.req.query("avant"));
    if (!before.success) return c.json({ error: "invalid" }, 400);
    return c.json(await readable(await unitChanges(deps.db, Number(c.req.param("unit")) as UnitId, before.data ? new Date(before.data) : undefined)));
  });
  app.get("/api/equipe/:unit{[1-8]}/chiffres", async (c) => c.json(await unitFigures(deps.db, Number(c.req.param("unit")) as UnitId)));
  // A method waits for an admin; a note about someone can also be taken away by that person.
  app.post("/api/equipe/notes/:id", async (c) => {
    const body = z.object({ verdict: z.enum(["accept", "refuse", "remove"]) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const id = c.req.param("id");
    const note = UUID.test(id) ? await unitNote(deps.db, id) : null;
    if (!note) return c.json({ error: "not_found" }, 404);
    const viewer = c.var.viewer;
    if (!(body.data.verdict === "remove" ? canRemoveNote(note, viewer) : viewer.isAdmin)) return c.json({ error: "forbidden" }, 403);
    return (await decideUnitNote(deps.db, id, body.data.verdict, viewer.id)) ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });

  app.get("/api/versions", async (c) => c.json(await allReleases(deps.db)));

  // Facts: a member edits their own; an admin may edit anyone's. The change is saved at
  // once, then ARCHIVE-9 reads the rest of the dossier and says what it understood.
  const factChange = z.discriminatedUnion("action", [
    z.object({ action: z.literal("correct"), content: z.string(), reason: z.string().max(300).default("") }),
    z.object({ action: z.literal("remove"), reason: z.string().trim().min(3).max(300) }),
  ]);
  app.post("/api/facts/:id", async (c) => {
    const body = factChange.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    const viewer = c.var.viewer;
    const id = c.req.param("id");
    const owner = await factOwner(deps.db, id);
    if (!owner || (owner !== viewer.id && !viewer.isAdmin)) return c.json({ error: "not_yours" }, 404);
    const byOwner = owner === viewer.id;
    const by = byOwner ? null : viewer.id;
    const reason = body.data.reason.trim();
    const payload = { memberId: owner, factId: id, reason, editorName: viewer.name, byOwner };
    if (body.data.action === "remove") {
      const removed = await forgetOwnFacts(deps.db, owner, [id], reason, "site", by);
      if (!removed.length) return c.json({ error: "not_found" }, 404);
      return queue(c, "fact_remove", owner, { ...payload, before: removed[0] }, "Fragment retiré, c'est enregistré.");
    }
    const problem = checkOwnFactText(body.data.content);
    if (problem) return c.json({ error: problem }, 400);
    const changed = await correctOwnFact(deps.db, owner, id, body.data.content.trim(), reason, "site", by);
    if (!changed) return c.json({ error: "not_found" }, 404);
    return queue(c, "fact_edit", owner, { ...payload, before: changed.before, after: changed.after, newFactId: changed.newId }, "Correction enregistrée.");
  });

  // Settings: admins only. The bot picks changes up within 30 seconds.
  app.get("/api/settings", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const s = await readSettings(deps.db);
    return c.json({
      paused: s.paused,
      spontaneity: s.spontaneity,
      showFallbackTag: s.showFallbackTag,
      showModelAlways: s.showModelAlways,
      showWebSources: s.showWebSources,
      botLoopMax: s.botLoopMax,
      listenedChannelIds: s.listenedChannelIds,
      reflectionHours: s.reflectionHours,
      tidyDryRun: s.tidyDryRun,
      voicePresence: s.voicePresence,
      channels: s.channelDirectory,
      // Listened channels opened recently enough to be read back once.
      catchUp: {
        ready: (await Promise.all(s.listenedChannelIds.map(async (id) => ((await catchUpRefusal(deps.db, id, s.listenedChannelIds)) ? [] : [id])))).flat(),
        max: CATCHUP_MAX,
      },
      budgets: {
        choices: s.budgets,
        env: s.envBudgets ?? {},
        defaults: DEFAULT_BUDGETS,
        inForce: inForce(s),
        spent: await budgetSpent(),
      },
    });
  });
  const budgetChoice = z.object({ source: z.enum(["env", "site"]), usd: z.number().min(0).max(100) });
  const settingsChange = z.object({
    paused: z.boolean().optional(),
    spontaneity: z.number().int().min(0).max(3).optional(),
    showFallbackTag: z.boolean().optional(),
    showModelAlways: z.boolean().optional(),
    showWebSources: z.boolean().optional(),
    botLoopMax: z.number().int().min(1).max(100).optional(),
    tidyDryRun: z.boolean().optional(),
    voicePresence: z.boolean().optional(),
    budgets: z.object(Object.fromEntries(BUDGET_KEYS.map((k) => [k, budgetChoice])) as Record<BudgetKey, typeof budgetChoice>).optional(),
    listenedChannelIds: z.array(z.string().regex(/^\d{17,20}$/)).max(300).optional(),
    reflectionHours: z
      .object({ midday: z.number().int().min(0).max(23), evening: z.number().int().min(0).max(23) })
      .refine((h) => h.midday < h.evening, "midday before evening")
      .optional(),
  });
  app.post("/api/settings", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const body = settingsChange.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    // Money: the owner alone decides.
    if (body.data.budgets && !c.var.viewer.isOwner) return c.json({ error: "forbidden" }, 403);
    const by = c.var.viewer.id;
    // Absent fields stay as they are: zod leaves them out of the parsed object.
    for (const [key, value] of Object.entries(body.data)) await saveSetting(deps.db, key as keyof typeof body.data, value as never, by);
    return c.json({ ok: true });
  });

  // Le direct: how the live screen behaves. Admins only; screens don't report themselves yet.
  app.get("/api/direct", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const [s, keys] = await Promise.all([readSettings(deps.db), listScreenKeys(deps.db)]);
    const next = screens.nextNumber(c.var.viewer.id);
    return c.json({
      settings: s.liveScreen,
      screens: screens.list(),
      keys: keys.map((k) => ({ id: k.id, name: k.name, owner: k.owner, settings: k.settings, hint: k.hint, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt, isMine: k.memberId === c.var.viewer.id })),
      nextName: `${c.var.viewer.name} ${String(next)}`,
      lastMilestone: null,
    });
  });
  app.get("/api/direct/screens", (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    return c.json(screens.list());
  });
  // Recharger, Tester: sent to the pages over their stream.
  app.post("/api/direct/screens/:id/:command", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const command = c.req.param("command");
    // test:skill tries one animation of Admin's table.
    if (command !== "reload" && command !== "test" && !/^test:[a-zA-Z]{1,24}$/.test(command)) return c.json({ error: "invalid" }, 400);
    const sent = screens.send(c.req.param("id"), "command", command);
    await recordEvent(deps.db, { kind: "screen_command", memberId: c.var.viewer.id, summary: `Commande envoyée au direct : ${command}`, data: { screen: c.req.param("id"), command, sent } });
    return c.json({ sent });
  });
  // A key is shown once, when it is made; afterwards only its first characters.
  // Every kiosk has a name, and no two the same: it is how a screen is told apart.
  const screenName = z.string().trim().min(1).max(40);
  const nameTaken = async (name: string, except?: string) =>
    (await listScreenKeys(deps.db)).some((k) => k.id !== except && k.name.toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr"));
  app.post("/api/direct/keys", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const body = z.object({ name: screenName }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    if (await nameTaken(body.data.name)) return c.json({ error: "name_taken" }, 409);
    screenKeysCache = null;
    const created = await createScreenKey(deps.db, c.var.viewer.id, body.data.name);
    await recordEvent(deps.db, { kind: "access", memberId: c.var.viewer.id, summary: `Clé d'écran créée : ${body.data.name}`, data: { screen: body.data.name } });
    return c.json(created);
  });
  app.post("/api/direct/keys/:id/revoke", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const id = c.req.param("id");
    const name = /^[0-9a-f-]{36}$/.test(id) ? await revokeScreenKey(deps.db, id) : null;
    if (name === null) return c.json({ error: "not_found" }, 404);
    keyCache.clear();
    screenKeysCache = null;
    await recordEvent(deps.db, { kind: "access", memberId: c.var.viewer.id, summary: `Clé d'écran retirée : ${name}`, data: { keyId: id, screen: name } });
    return c.json({ ok: true });
  });
  const key = z.string().min(1).max(40);
  const flag = z.boolean();
  const hour = z.number().int().min(0).max(23);
  const percent = z.number().int().min(0).max(100);
  const liveScreen = z.object({
    rotation: z.array(z.object({ key, seconds: z.number().int().min(5).max(300), on: flag })).max(30),
    music: z.object({ on: flag, music: percent, effects: percent, parts: z.record(key, flag) }),
    night: z.object({ start: hour, end: hour, mute: flag, dim: flag, sunrise: flag }),
    milestones: z.record(key, z.number().int().min(1).max(100_000)),
    ages: z.record(key, flag),
    audience: z.object({ machine: flag, names: flag }),
    animations: z.record(key, z.object({ image: flag, sound: flag })),
  });
  app.post("/api/direct", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const body = liveScreen.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid" }, 400);
    await saveSetting(deps.db, "liveScreen", body.data, c.var.viewer.id);
    settingsChanged();
    return c.json({ ok: true });
  });
  // One kiosk's screen: its name, and the sections it sets for itself (the others follow the general settings).
  const ownSettings = liveScreen.pick({ rotation: true, music: true, night: true, audience: true, animations: true }).partial().strict();
  app.post("/api/direct/keys/:id", async (c) => {
    if (!c.var.viewer.isAdmin) return c.json({ error: "forbidden" }, 403);
    const id = c.req.param("id");
    const body = z.object({ name: screenName.optional(), settings: ownSettings.optional() }).safeParse(await c.req.json().catch(() => null));
    if (!/^[0-9a-f-]{36}$/.test(id) || !body.success) return c.json({ error: "invalid" }, 400);
    if (body.data.name !== undefined && (await nameTaken(body.data.name, id))) return c.json({ error: "name_taken" }, 409);
    if (!(await updateScreenKey(deps.db, id, body.data))) return c.json({ error: "not_found" }, 404);
    settingsChanged();
    return c.json({ ok: true });
  });

  // Who is admin: the owner only.
  app.get("/api/access", async (c) => {
    if (!c.var.viewer.isOwner) return c.json({ error: "forbidden" }, 403);
    return c.json((await accessList(deps.db)).map((m) => ({ ...m, isOwner: m.id === deps.ownerId })));
  });
  app.post("/api/access", async (c) => {
    if (!c.var.viewer.isOwner) return c.json({ error: "forbidden" }, 403);
    const body = z.object({ memberId: z.string().regex(/^\d{17,20}$/), admin: z.boolean() }).safeParse(await c.req.json().catch(() => null));
    if (!body.success || body.data.memberId === deps.ownerId) return c.json({ error: "invalid" }, 400);
    await (body.data.admin ? grantSiteAdmin(deps.db, body.data.memberId, c.var.viewer.id) : revokeSiteAdmin(deps.db, body.data.memberId));
    await recordEvent(deps.db, { kind: "access", memberId: body.data.memberId, summary: body.data.admin ? "Devient admin du site" : "N'est plus admin du site", data: { by: c.var.viewer.id, admin: body.data.admin } });
    return c.json({ ok: true });
  });

  // What lets someone into the game's server. The refusal is the one of an unknown address.
  const { game, trial } = deps;
  const ticketFor = (path: string, secret: string, may: (viewer: Viewer) => boolean | Promise<boolean>) => {
    app.post(path, async (c, next) => {
      if (!(await may(c.var.viewer))) {
        await next();
        return;
      }
      return c.json(gameTicket({ secret }, c.var.viewer));
    });
  };
  if (game) ticketFor("/api/jeu/ticket", game.secret, (viewer) => viewer.isOwner);
  // Their own game and nobody else's. Without accounts, the address doesn't exist and the page keeps to its browser.
  if (game?.saves) {
    app.get("/api/jeu/compte", async (c, next) => {
      if (!c.var.viewer.isOwner) {
        await next();
        return;
      }
      return c.json(await accountOf(deps.db, c.var.viewer.id));
    });
  }
  // Their profile picture, shown to the model once they agree. For the others the address doesn't exist, whatever they send.
  if (game) {
    const portraits = { db: deps.db, caps: inForce };
    app.get("/api/jeu/portrait", async (c, next) => {
      if (!c.var.viewer.isOwner) {
        await next();
        return;
      }
      return c.json(await readPortraitState(portraits, c.var.viewer.id));
    });
    app.post("/api/jeu/portrait", async (c, next) => {
      if (!c.var.viewer.isOwner) {
        await next();
        return;
      }
      const body = portraitAsk.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: "invalid" }, 400);
      return c.json(await askForPortrait(portraits, c.var.viewer.id, body.data));
    });
  }
  if (trial) {
    const mayEnter = async (viewer: Viewer) => (await trialLevel(deps.db, viewer)) !== null;
    ticketFor(TRIAL_TICKET, trial.secret, mayEnter);
    app.get(TRIAL_DOOR, async (c, next) => {
      if (!(await mayEnter(c.var.viewer))) {
        await next();
        return;
      }
      return c.body(null, 204);
    });
  }

  // The world they find there: each reads what the site already shows them, nothing more. The trial reads the same one.
  const played = game ?? trial;
  if (played) {
    const mayRead = async (viewer: { id: string; isOwner: boolean }) => viewer.isOwner || (trial !== undefined && (await trialLevel(deps.db, viewer)) !== null);
    const world = worldSnapshot(deps.db, { timezone, caps: inForce, live: deps.live, secret: played.secret, accounts: game?.saves === true });
    app.get("/api/jeu/monde", async (c, next) => {
      if (!(await mayRead(c.var.viewer))) {
        await next();
        return;
      }
      return c.body(await world.read(c.var.viewer), 200, { "content-type": "application/json" });
    });
    app.get("/api/jeu/cimetiere/:day", async (c, next) => {
      const day = z.iso.date().safeParse(c.req.param("day"));
      // Nothing is older than Discord, and the database has no year 0.
      if (!day.success || day.data < "2015" || !(await mayRead(c.var.viewer))) {
        await next();
        return;
      }
      return c.json(await gravesThatDay(deps.db, day.data, timezone));
    });
    const waitingRoom = worldWaitingRoom(deps.db, { live: deps.live, secret: played.secret });
    app.get("/api/jeu/attente", async (c, next) => {
      if (!(await mayRead(c.var.viewer))) {
        await next();
        return;
      }
      return c.body(await waitingRoom.read(c.var.viewer), 200, { "content-type": "application/json" });
    });
    const happening = deps.live && worldLive(deps.db, { live: deps.live, secret: played.secret, onError: played.onError ?? (() => undefined) });
    app.get("/api/jeu/direct", async (c, next) => {
      if (!happening || !(await mayRead(c.var.viewer))) {
        await next();
        return;
      }
      // The page reads the snapshot again once connected: a kept one would miss what happened while it loaded.
      world.renew();
      const { viewer } = c.var;
      /** Whether they may still have this stream, with the same rights: else it closes, and the page's next one has theirs. */
      const stillTheirs = async () => {
        try {
          const now = (await deps.auth.discordId(c.req.raw.headers)) === viewer.id ? await siteViewer(deps.db, viewer.id) : undefined;
          return now?.inGuild === true && (now.id === deps.ownerId) === viewer.isOwner && (viewer.isOwner || now.isAdmin) === viewer.isAdmin && (await mayRead(viewer));
        } catch {
          return false;
        }
      };
      return streamSSE(c, async (stream) => {
        const unsubscribe = happening.subscribe(c.var.viewer, (events) => {
          void stream.writeSSE({ event: "events", data: JSON.stringify(events) });
        });
        const untrack = deps.drain?.track(() => {
          stream.abort();
          void stream.close();
        });
        const over = () => {
          unsubscribe();
          untrack?.();
        };
        stream.onAbort(over);
        // Same as /api/live: a quiet stream would be cut by the tunnel.
        while (!stream.aborted && (await stillTheirs())) {
          await stream.writeSSE({ event: "ping", data: "" });
          await stream.sleep(played.heartbeatMs ?? HEARTBEAT_MS);
        }
        over();
      });
    });
  }

  if (trial) trialControls(app, deps.db, trial);

  app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

  if (deps.clientDir) {
    const dir = deps.clientDir;
    let index: string | null = null;
    // The client handles its own routes; the page carries the link preview.
    const page = async (c: Context) => {
      index ??= (await readFile(join(dir, "index.html"), "utf8")).replace("<!--link-preview-->", linkPreview(deps.siteUrl));
      c.header("Cache-Control", "no-store");
      return c.html(index);
    };
    app.get("/", page);
    app.get("/index.html", page);
    // Le direct is its own light page, without React.
    let direct: string | null = null;
    app.get("/direct", async (c) => {
      direct ??= await readFile(join(dir, "direct.html"), "utf8");
      c.header("Cache-Control", "no-store");
      return c.html(direct);
    });
    /** Someone of the server, or null. When the database is away too: an address that doesn't exist never fails. */
    const visitor = async (c: Context) => {
      const id = await deps.auth.discordId(c.req.raw.headers);
      return id && (await siteViewer(deps.db, id))?.inGuild ? { id, isOwner: id === deps.ownerId } : null;
    };
    const mayPlay = async (c: Context) => (await visitor(c).catch(() => null))?.isOwner === true;
    const mayTry = async (c: Context) => {
      const who = await visitor(c).catch(() => null);
      const level = who && (await trialLevel(deps.db, who).catch(() => null));
      return level && { ...who, level };
    };
    if (game?.dir) gamePages(app, game.dir, mayPlay);
    if (trial) trialPages(app, deps.db, trial, mayTry);
    // Built files carry a hash in their name: they never change.
    app.use("/assets/*", async (c, next) => {
      await next();
      if (c.res.ok) c.header("Cache-Control", "public, max-age=31536000, immutable");
    });
    app.use("/*", serveStatic({ root: dir }));
    // A file from another build (a page opened before an update, or the other container while one runs): a 404, not the page.
    // Never kept: Cloudflare and the browser would go on answering it once the file is there.
    app.get("/assets/*", (c) => {
      c.header("Cache-Control", "no-store");
      return c.notFound();
    });
    app.get("*", page);
  }

  return app;
}
