import { LEARNING_NOTES, METHOD_SCOPE, modelLabel, PRIVATE_DM_MARK, READ_MARK, routeLabel, SPONTANEITY_LEVELS, tallyTidy, tidyWords, WITHHELD_MARK, type SelfState, UNIT_IDS, UNIT_NAMES, unitOfCall, type UnitId } from "@archive-9/core";
import { CLOSED_TEXT, closedFacts, closedMessages, exchangesFor, hideOperation, opens, type Database, type JournalRows, type UnitMeeting, type UnitTask } from "@archive-9/db";
import type { JournalAffair, JournalCall, JournalHero, JournalKind, JournalRow, JournalSection, JournalStep } from "../client/journal-types.ts";
import { bareTitle, dayMonth, hiddenPlan, hiddenTask, planTitle, taskTitle, type JournalLife, type Words } from "./unit-life.ts";

/** Who looks: members see public things, admins DMs too unless made private, everyone their own. */
export interface JournalViewer {
  id: string;
  isAdmin: boolean;
}

export interface JournalContext {
  viewer: JournalViewer;
  /** Channels everyone may read. */
  open: ReadonlySet<string>;
  channelNames: ReadonlyMap<string, string>;
  names: ReadonlyMap<string, string>;
  /** For the hours said in the Token Pass's facts. Paris when unset. */
  timezone?: string;
  /** The units' tasks and meetings behind the rows: without them, each run stands alone. */
  life?: JournalLife;
}

type Usage = JournalRows["usage"][number];
type Decision = JournalRows["decisions"][number];
type Event = JournalRows["events"][number];
type Version = JournalRows["versions"][number];
type PassReading = JournalRows["passReadings"][number];

const TOOL_KIND: Record<string, JournalKind> = { searchWeb: "search", readPage: "page", myCode: "code", queryMyDatabase: "inquiry" };
const TASK_LABEL: Record<string, string> = { triage: "tri", reply: "réponse", analysis: "analyse", reflection: "réflexion", vision: "vision", voice: "voix", web: "web", embedding: "vecteurs" };
const SETTING_LABEL: Record<string, string> = {
  paused: "Pause",
  spontaneity: "Spontanéité",
  showFallbackTag: "Montrer le secours",
  showModelAlways: "Montrer le modèle",
  showWebSources: "Sources web",
  botLoopMax: "Réponses d'affilée à un bot",
  listenedChannelIds: "Salons écoutés",
  debounceMs: "Attente avant de lire",
  reflectionHours: "Heures des réflexions",
  tidyDryRun: "Mode d'essai du rangement",
  liveScreen: "Le direct",
  voicePresence: "Présence en vocal",
  budgets: "Plafonds du jour",
};
const EVENT_KIND: Record<string, JournalKind> = {
  restart: "system",
  error: "error",
  budget: "system",
  status: "status",
  bio: "system",
  avatar: "system",
  fragment_source_deleted: "fragment",
  access: "access",
  screen_command: "system",
  voice: "voice",
  command: "system",
  site_login: "access",
  note_answer: "setting",
  catch_up: "system",
  tidy: "fragment",
  costs: "system",
  unit_order: "system",
  unit_meeting: "meeting",
  unit_note: "method",
};

/** Whose event it is, on top of what the model calls say. */
const EVENT_UNIT: Record<string, UnitId> = { restart: 8, error: 8, budget: 8, costs: 8, voice: 7, tidy: 3, catch_up: 2, status: 9, bio: 9, avatar: 9, unit_meeting: 9 };

const unitOf = (value: unknown): UnitId | null => UNIT_IDS.find((id) => id === value) ?? null;
/** The unit that answered in its own name, if one did. */
export const unitIn = (d: Pick<Decision, "outcome" | "details">): UnitId | null => (d.outcome === "unit" ? unitOf(d.details?.unit) : null);

const iso = (d: Date) => d.toISOString();
const text = (value: unknown): string => (typeof value === "string" ? value : JSON.stringify(value, null, 2));
const PROVIDER_NAME: Record<string, string> = { openrouter: "OpenRouter", groq: "Groq", gateway: "Token Pass" };
const capital = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
/** « DeepSeek V4.1 Flash -1214 · Token Pass », « DeepSeek V4.1 Flash · OpenRouter (Deepinfra) ». */
export function modelOf(u: Usage): string {
  const host = u.provider === "openrouter" && u.upstreamProvider ? ` (${capital(u.upstreamProvider)})` : "";
  return `${modelLabel(u.servedModel ?? u.model)} · ${PROVIDER_NAME[u.provider] ?? u.provider}${host}`;
}
/** The pass refused just before: this call is the fallback. */
const passFallback = (u: Usage) => / pass_(window|month)$/.exec(u.fallbackReason ?? "")?.[1] ?? null;
const FALLBACK_WHY: Record<string, string> = { window: "fenêtre du pass pleine", month: "pass épuisé pour le mois" };

/** Who served the affair's own model call: the Token Pass, OpenRouter, or OpenRouter because the pass was resting. */
function viaOf(main: Usage): JournalAffair["via"] {
  if (main.provider === "gateway") return main.status === "ok" ? "pass" : null;
  if (passFallback(main)) return "fallback";
  return main.provider === "openrouter" ? "openrouter" : null;
}

// One formatter per timezone: building it is what costs, and a busy day asks for an hour per pass call.
const clocks = new Map<string, Intl.DateTimeFormat>();
const hhmm = (d: Date, tz: string) => {
  let clock = clocks.get(tz);
  if (!clock) clocks.set(tz, (clock = new Intl.DateTimeFormat("fr-FR", { timeZone: tz, hour: "2-digit", minute: "2-digit" })));
  return clock.format(d);
};
const smallUsd = (n: number) => `${n.toFixed(n === 0 ? 0 : n < 0.01 ? 4 : 3).replace(".", ",")} $`;

/** The 5-hour window a call fell in, as the last reading before it (or just after) saw it. */
function windowAt(readings: PassReading[], at: Date): PassReading | null {
  const t = at.getTime();
  const inside = readings.filter((r) => r.startedAt && r.startedAt.getTime() <= t && (!r.endsAt || r.endsAt.getTime() > t));
  return inside.filter((r) => r.takenAt.getTime() <= t + 5 * 60_000).at(-1) ?? inside[0] ?? null;
}

/** The facts of a model call that went through the pass, or fell back because the pass was resting. */
function passFacts(main: Usage, list: Usage[], readings: PassReading[], tz: string): [string, string][] | null {
  const via = viaOf(main);
  if (via !== "pass" && via !== "fallback") return null;
  const real = cost(list);
  const facts: [string, string][] = [["Modèle", modelLabel(main.servedModel ?? main.model)]];
  if (via === "pass") {
    const pass = list.reduce((s, u) => s + (u.passDebitUsd ?? 0), 0);
    const market = list.reduce((s, u) => s + (u.passUsd ?? 0), 0);
    const w = windowAt(readings, main.createdAt);
    facts.push(["Fournisseur", "Token Pass (Vercel)"], ["Token Pass", `${smallUsd(pass)} du pass (${smallUsd(market)} au prix public)`]);
    if (real) facts.push(["Crédit OpenRouter", smallUsd(real)]);
    if (w?.limitUsd && w.usedUsd !== null) facts.push(["Fenêtre de 5 h", `${String(Math.floor((w.usedUsd / w.limitUsd) * 100))} % utilisés${w.endsAt ? `, jusqu'à ${hhmm(w.endsAt, tz)}` : ""}`]);
  } else {
    const why = passFallback(main) ?? "window";
    const w = why === "window" ? windowAt(readings, main.createdAt) : null;
    facts.push(
      ["Fournisseur", `${PROVIDER_NAME[main.provider] ?? main.provider}${main.upstreamProvider ? ` (${capital(main.upstreamProvider)})` : ""} · secours`],
      ["Pourquoi le secours", why === "window" ? `Fenêtre de 5 h du pass pleine${w?.endsAt ? `, retour à ${hhmm(w.endsAt, tz)}` : ""}` : "Token Pass épuisé pour le mois"],
      ["Crédit OpenRouter", smallUsd(real)],
    );
  }
  facts.push(["Durée", ms(duration(list.filter((u) => u.task !== "triage")))]);
  return facts;
}

const ms = (n: number) => (n < 1000 ? `${String(Math.round(n))} ms` : `${(n / 1000).toFixed(1).replace(".", ",")} s`);
const cost = (rows: Usage[]) => rows.reduce((s, u) => s + (u.costUsd ?? 0), 0);
const duration = (rows: Usage[]) => rows.reduce((s, u) => s + u.durationMs, 0);
const callOf = (u: Usage): JournalCall => ({
  task: u.detail && u.task !== "reply" && u.task !== "triage" ? `${TASK_LABEL[u.task] ?? u.task} : ${u.detail}` : (TASK_LABEL[u.task] ?? u.task),
  model: modelOf(u),
  inputTokens: u.inputTokens,
  outputTokens: u.outputTokens,
  durationMs: u.durationMs,
  costUsd: u.costUsd,
  costSource: u.costSource,
  passUsd: u.passDebitUsd,
  passExact: u.passExact,
  cachedInputTokens: u.cachedInputTokens,
  reasoningTokens: u.reasoningTokens,
  fallback: passFallback(u) ? `secours : ${FALLBACK_WHY[passFallback(u) ?? ""] ?? ""}` : null,
  ok: u.status === "ok",
});

function value(v: unknown): string {
  if (v === null || v === undefined) return "rien";
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (Array.isArray(v)) return v.length ? v.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(", ") : "rien";
  if (typeof v === "object") return JSON.stringify(v);
  return typeof v === "number" ? String(v) : typeof v === "string" ? v : JSON.stringify(v);
}

function settingValue(key: string, v: unknown): string {
  if (key === "spontaneity" && typeof v === "number") return SPONTANEITY_LEVELS.find((l) => l.level === v)?.name ?? String(v);
  if (key === "listenedChannelIds" && Array.isArray(v)) return `${String(v.length)} salons`;
  return value(v);
}

/** What changed inside an object setting (budgets, le direct): one line per key. */
function objectChanges(before: unknown, after: unknown): string[] {
  if (typeof before !== "object" || typeof after !== "object" || !before || !after) return [];
  const a = before as Record<string, unknown>;
  const b = after as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k} : ${value(a[k])} → ${value(b[k])}`);
}

/** May this viewer read this decision's conversation? */
export function canRead(d: Pick<Decision, "authorId" | "guildId" | "channelId" | "details">, ctx: Pick<JournalContext, "viewer" | "open">): boolean {
  if (d.authorId === ctx.viewer.id) return true;
  if (d.guildId === null) return ctx.viewer.isAdmin && d.details?.private !== true;
  return ctx.open.has(d.channelId) || ctx.viewer.isAdmin;
}

const where = (d: Decision, ctx: JournalContext) => (d.guildId === null ? "Message privé" : `#${d.channelName ?? ctx.channelNames.get(d.channelId) ?? "salon"}`);

/** The steps a reply took with its tools: web, code and database each get their own. */
function toolSteps(d: Decision, at: string): { steps: JournalStep[]; others: string[] } {
  const steps: JournalStep[] = [];
  const others: string[] = [];
  for (const s of d.details?.steps ?? []) {
    const kind = TOOL_KIND[s.tool];
    if (!kind) {
      others.push(`${s.tool} : ${s.summary}`);
      continue;
    }
    const sections: JournalSection[] = [];
    if (s.input !== undefined) sections.push({ t: "code", h: kind === "inquiry" ? "Requête" : kind === "code" ? "Ce que j'ai demandé" : "Demande", text: text(s.input) });
    if (s.output !== undefined) sections.push({ t: "code", h: "Résultat", text: text(s.output) });
    steps.push({ kind, at, what: s.summary, costUsd: 0, model: null, durationMs: null, sections });
  }
  return { steps, others };
}

/** What the model received and gave back, for the « raw » blocks. */
function rawRequest(request: unknown): string {
  if (typeof request !== "object" || request === null) return text(request);
  const r = request as { messages?: { role?: string; content?: unknown }[]; system?: unknown; tools?: { function?: { name?: string }; name?: string }[] };
  const parts: string[] = [];
  if (r.system !== undefined) parts.push(`system :\n${text(r.system)}`);
  for (const m of r.messages ?? []) {
    const content = Array.isArray(m.content) ? m.content.map((c: { text?: string }) => c.text ?? JSON.stringify(c)).join("\n") : text(m.content);
    parts.push(`${m.role ?? "?"} :\n${content}`);
  }
  if (r.tools?.length) parts.push(`outils : ${r.tools.map((t: { function?: { name?: string }; name?: string }) => t.function?.name ?? t.name ?? "?").join(", ")}`);
  return parts.length ? parts.join("\n\n") : text(request);
}

function rawSteps(steps: { text: string | null; reasoning: string | null; toolCalls: { tool: string; input: unknown }[] }[]): string {
  return steps
    .map((s, i) => {
      const lines = [steps.length > 1 ? `tour ${String(i + 1)}` : ""];
      for (const c of s.toolCalls) lines.push(`${c.tool}(${text(c.input)})`);
      if (s.text) lines.push(s.text);
      return lines.filter(Boolean).join("\n");
    })
    .join("\n\n");
}

/** Every reflection change, computed from the two versions, with the why the model gave. */
function reflectionChanges(v: Version): { changes: [string, string, string, string][]; whys: string[] } {
  const prev = (v.previous?.state ?? null) as SelfState | null;
  const next = v.state;
  const why = [...(v.details?.why ?? [])];
  const items: [string, string, string, string][] = [];
  const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const reason = (...keys: string[]) => {
    const i = why.findIndex((w) => keys.some((k) => k && (fold(w.what).includes(fold(k)) || fold(k).includes(fold(w.what)))));
    if (i < 0) return "";
    const [found] = why.splice(i, 1);
    return found?.why ?? "";
  };
  if (prev && prev.mood !== next.mood) items.push(["Humeur", prev.mood, next.mood, reason("humeur", next.mood)]);
  const lists: [keyof SelfState, string][] = [
    ["opinions", "Avis"],
    ["runningJokes", "Blague"],
    ["resolutions", "Résolution"],
  ];
  for (const [key, label] of lists) {
    const before = (prev?.[key] as string[] | undefined) ?? [];
    const after = (next[key] as string[] | undefined) ?? [];
    for (const added of after.filter((x) => !before.includes(x))) items.push([label, "rien", added, reason(added, label)]);
    for (const gone of before.filter((x) => !after.includes(x))) items.push([`${label} retirée`, "", gone, reason(gone, label)]);
  }
  if (prev && prev.notes !== next.notes && next.notes) items.push(["Carnet du jour", prev.notes ? "" : "rien", next.notes, reason("carnet", "journal")]);
  return { changes: items, whys: why.map((w) => `${w.what} : ${w.why}`) };
}

function outcomeWhat(d: Decision, author: string, voice: boolean, fallback: boolean): string {
  const unit = unitIn(d);
  if (unit) return `ARCHIVE-${String(unit)} a répondu à ${author}`;
  if (d.outcome === "replied") return `${voice ? "Accueil de" : "Répondu à"} ${author}${fallback ? ", par le secours" : ""}`;
  if (d.outcome === "reacted") return `Réagi au message de ${author}`;
  if (d.outcome === "offline") return `Réponse toute faite à ${author} : modèles indisponibles`;
  return `Resté silencieux avec ${author}`;
}

/** All that shows of a decision the viewer may not read: sorted, silent, or answered in any other way. */
export const hiddenOutcome = <T extends string>(outcome: T): T | "replied" => (outcome === "ignored" || outcome === "silent" ? outcome : "replied");

/** What shows of a conversation the viewer may not read. */
function privateStub(d: Decision, priv: "dm" | "channel") {
  const outcome = hiddenOutcome(d.outcome);
  return {
    kind: outcome === "ignored" ? ("triage" as const) : ("reply" as const),
    what: outcome === "ignored" ? "Message trié" : outcome === "silent" ? "Resté silencieux" : priv === "dm" ? "Réponse envoyée en MP" : "Réponse envoyée dans un salon privé",
    source: priv === "dm" ? "Message privé" : "Salon privé",
    private: priv,
  };
}

/** What a call of the analysis or the tidy was about, without the note after « · ». */
const pieceOf = (detail: string) => detail.split(" · ")[0] ?? detail;
/** The calls of an answer that aren't the answer itself. */
const BESIDE: ReadonlySet<string> = new Set(["triage", "web", "vision"]);
/** What a call of ARCHIVE-6 looked at, in words. */
export function lookedWhat(detail: string | null): string {
  const piece = pieceOf(detail ?? "");
  if (piece.startsWith("fichier")) return `Fichier lu : ${piece.slice(8).toUpperCase()}`;
  return piece === "image gif" ? "GIF regardé" : piece === "image embed" ? "Image d'un lien regardée" : "Image regardée";
}
/** The note the bot left on a failed call: cut in two, or when its messages come back. */
const noteOf = (detail: string | null) =>
  [LEARNING_NOTES.cutInTwo, LEARNING_NOTES.pendingUntil, LEARNING_NOTES.pendingNextPass, LEARNING_NOTES.tidyNextEvening, LEARNING_NOTES.reflectionAgain, LEARNING_NOTES.reflectionUntil].some((n) => detail?.includes(n))
    ? (detail?.split(" · ").at(-1) ?? null)
    : null;
const REFLECTION_MODES = ["evening", "midday", "awakening"];
/** A call of the reflection itself, not its investigation: its detail starts with its mode. */
const isReflectionCall = (u: Usage) => u.task === "reflection" && REFLECTION_MODES.includes(pieceOf(u.detail ?? ""));
/** « essai 2 sur 3 » in a reflection call's detail. */
const tryOf = (u: Usage) => u.detail?.split(" · ").find((p) => p.startsWith("essai ")) ?? null;
const tokens = (u: Usage) => `Raisonnement ${String(u.reasoningTokens)} tokens, réponse ${String(Math.max(0, u.outputTokens - u.reasoningTokens))} tokens`;

/** One step per call of a run of the analysis or the tidy: its piece, its tokens, its new try. */
function pieceSteps(list: Usage[], kind: JournalKind, name: (piece: string) => string): JournalStep[] {
  return list.map((u) => {
    const note = noteOf(u.detail);
    const sections: JournalSection[] = [{ t: "p", h: "Tokens", text: tokens(u) }];
    if (u.status !== "ok") sections.push({ t: "code", h: "Erreur", text: u.error ?? u.status });
    return {
      kind: u.status === "ok" ? kind : "error",
      at: iso(u.createdAt),
      what: `${name(pieceOf(u.detail ?? ""))}${note ? ` : ${note}` : u.status === "ok" ? "" : " : pas de réponse"}`,
      costUsd: u.costUsd ?? 0,
      model: modelOf(u),
      durationMs: u.durationMs,
      sections,
    };
  });
}

/** The members named by their ID in the rows: their names are read once, before the journal is built. */
export const namedInRows = (rows: JournalRows): string[] => [
  ...new Set([
    ...rows.usage.flatMap((u) => /^(?:dossier|relecture) (\d+)/.exec(u.detail ?? "")?.[1] ?? []),
    ...rows.events.flatMap((e) => ["by", "targetId"].flatMap((k) => (typeof e.data[k] === "string" ? [e.data[k]] : []))),
  ]),
];

/** The day as this viewer may read it, without what was said in DMs closed to them; and the words left out. */
function forViewer(rows: JournalRows, viewerId: string): { rows: JournalRows; hidden: string[] } {
  const hidden = new Set<string>();
  const shut = (id: string) => !opens(rows.closed.get(id), viewerId);
  const hide = <T extends { id: string; content: string }>(row: T): T => {
    if (!shut(row.id)) return row;
    hidden.add(row.content);
    return { ...row, content: CLOSED_TEXT };
  };
  const seen: JournalRows = {
    ...rows,
    facts: rows.facts.map(hide),
    removed: rows.removed.map(hide),
    corrections: rows.corrections.map((c) => {
      if (!shut(c.id)) return c;
      if (c.newContent) hidden.add(c.newContent);
      return { ...hide(c), newContent: c.newContent && CLOSED_TEXT, reason: c.reason && CLOSED_TEXT };
    }),
    operations: rows.operations.map((o) => {
      if (!shut(o.id)) return o;
      // Not a card's value: « 25 » or a town is in too many exchanges to tell anything.
      const { before, after, merged } = o.details;
      for (const t of [o.content, before, after, ...(merged ?? []).map((m) => m.content)]) if (t) hidden.add(t);
      return hideOperation(o);
    }),
    events: rows.events.map((e) => (e.kind === "fragment_source_deleted" && Array.isArray(e.data.fragments) ? { ...e, data: { ...e.data, fragments: (e.data.fragments as { id: string; content: string }[]).map(hide) } } : e)),
  };
  return { rows: seen, hidden: [...hidden] };
}

export interface Build {
  /** What was left out for this viewer: an exchange that quotes it stays closed too. */
  hidden: string[];
  viewerId: string;
  affairs: JournalAffair[];
  /** What each dossier's tidy did, in words, by affair. */
  tidied: Map<string, string>;
  /** Usage IDs behind each affair, to fetch what the models received. */
  usageIds: Map<string, string[]>;
  /** Affairs whose model exchanges this viewer may read. */
  rawAllowed: Set<string>;
  /** The step those exchanges go with, when it isn't the last one. */
  rawStep: Map<string, number>;
  /** The task behind an affair, for those a unit was given. */
  taskOf: Map<string, UnitTask>;
}

/** An affair before its unit is known. */
type Draft = Omit<JournalAffair, "unit">;

/** A unit's own call, marked by `unitDetail`. */
const OWN_CALL = /^unité ([1-9]) · /;
/** What a call of a task was about: a dossier, the messages of a channel, or the unit's own words and lookups. */
function subjectOf(u: Usage): string {
  const piece = pieceOf(u.detail ?? "");
  if (/^\d+ messages/.test(piece)) return "messages";
  if (piece.startsWith("rangement ")) return piece.replace(/, (partie|morceau|moitié) .*$/, "");
  return /^(?:dossier|relecture) /.test(piece) ? piece : "";
}

/** Puts a day of raw rows together into the journal's affairs, latest first. */
export function buildJournal(day: JournalRows, ctx: JournalContext): Build {
  const { rows, hidden } = forViewer(day, ctx.viewer.id);
  const affairs: Draft[] = [];
  const life = ctx.life;
  /** Who did each affair, where its key alone doesn't say. */
  const units = new Map<string, UnitId | null>();
  const usageIds = new Map<string, string[]>();
  const rawAllowed = new Set<string>();
  const runs = new Map<string, Usage[]>();
  const meetingCalls = new Map<string, Usage[]>();
  /** The affairs a task is made of, put together at the end. */
  const partOf = new Map<string, string>();
  for (const u of rows.usage) {
    if (u.task === "embedding") continue;
    // A task's run can hold several jobs (a channel read, then a report): each is told on its own first.
    const task = life?.tasks.has(u.runId) ? `${u.runId}#${subjectOf(u)}` : null;
    if (task) partOf.set(`run:${task}`, u.runId);
    const into = life?.meetings.has(u.runId) ? meetingCalls : runs;
    const list = into.get(task ?? u.runId);
    if (list) list.push(u);
    else into.set(task ?? u.runId, [u]);
  }
  /** The run a decision came with, under the name it has here. */
  const runOf = (d: Decision) => (d.runId && life?.tasks.has(d.runId) ? `${d.runId}#` : d.runId);
  const decisionByRun = new Map(rows.decisions.flatMap((d) => (runOf(d) ? [[runOf(d) ?? "", d] as const] : [])));
  const versionByRun = new Map(rows.versions.flatMap((v) => (v.details?.runId ? [[v.details.runId, v] as const] : [])));
  const statusByRun = new Map(rows.events.flatMap((e) => (e.kind === "status" && typeof e.data.runId === "string" ? [[e.data.runId, e] as const] : [])));
  const usedEvents = new Set<string>();
  const usedFacts = new Set<string>();
  const usedRemoved = new Set<string>();
  const usedOps = new Set<string>();

  const failedSteps = (list: Usage[]): JournalStep[] =>
    list
      .filter((u) => u.status !== "ok")
      .map((u) => ({
        kind: "error" as const,
        at: iso(u.createdAt),
        what: `${modelOf(u)} n'a pas répondu`,
        costUsd: u.costUsd ?? 0,
        model: modelOf(u),
        durationMs: u.durationMs,
        sections: [{ t: "code" as const, h: "Erreur", text: u.error ?? u.status }],
      }));

  // The dossiers of the day's tidy, for one summary of it.
  const tidied: { key: string; at: string; what: string; ok: boolean; costUsd: number; ops: JournalRows["operations"]; run: string }[] = [];
  for (const [runId, list] of runs) {
    const ok = list.filter((u) => u.status === "ok");
    const last = list.at(-1) ?? list[0];
    if (!last) continue;
    // A reflection's own call leads its run, not the investigation before it.
    const reflection = list.filter(isReflectionCall);
    const head = reflection.find((u) => u.status === "ok") ?? reflection.at(-1);
    const main = head ?? ok.find((u) => u.task === "reply") ?? ok.find((u) => u.task !== "web" && u.task !== "vision") ?? ok[0] ?? last;
    const at = iso(main.createdAt);
    const modelCall = list.find((u) => !BESIDE.has(u.task) && u.status === "ok") ?? main;
    const base = {
      key: `run:${runId}`,
      at,
      costUsd: cost(list),
      passUsd: list.reduce((s, u) => s + (u.passDebitUsd ?? 0), 0),
      via: viaOf(modelCall),
      calls: list.map(callOf),
      messageId: null,
      discord: null,
      private: null,
      facts: passFacts(modelCall, list, rows.passReadings, ctx.timezone ?? "Europe/Paris"),
      hero: null,
    } as const;
    const d = decisionByRun.get(runId);
    usageIds.set(base.key, list.map((u) => u.id));
    // A message sorted and left there is the triage's; past that, the answer is ARCHIVE-9's.
    units.set(base.key, d ? (unitIn(d) ?? (d.messageId.startsWith("voice:") ? 7 : list.some((u) => u.task === "reply") ? 9 : 1)) : unitOfCall(main.task, main.detail));

    if (d) {
      const readable = canRead(d, ctx);
      const author = d.authorName ?? "quelqu'un";
      const voice = d.messageId.startsWith("voice:");
      const triageUse = list.filter((u) => u.task === "triage");
      const steps: JournalStep[] = [];
      const fallback = list.some((u) => u.task === "reply" && u.status === "ok" && u.fallbackReason);
      if (!readable) {
        const priv = d.guildId === null ? "dm" : "channel";
        affairs.push({ ...base, ...privateStub(d, priv), steps: [{ kind: "reply", at, what: "", costUsd: base.costUsd, model: modelOf(main), durationMs: duration(list), sections: [] }] });
        continue;
      }
      rawAllowed.add(base.key);
      const triage = d.details?.triage;
      if (triageUse.length || triage) {
        const t = triageUse.find((u) => u.status === "ok") ?? triageUse[0];
        const sections: JournalSection[] = [];
        if (d.reason ?? triage?.reason) sections.push({ t: "p", h: "Raison", text: d.reason ?? triage?.reason ?? "" });
        if (triage?.reasoning) sections.push({ t: "long", h: "Mon raisonnement", text: triage.reasoning });
        if (triage?.failed) sections.push({ t: "code", h: "Erreur", text: triage.failed });
        steps.push({
          kind: "triage",
          at: iso(t?.createdAt ?? d.createdAt),
          what: `${d.addressed ? "Adressé" : "Pas adressé"}, intérêt ${String(d.interest ?? triage?.interest ?? "?")}/10`,
          costUsd: cost(triageUse),
          model: t ? modelOf(t) : null,
          durationMs: triageUse.length ? duration(triageUse) : null,
          sections,
        });
      }
      // What it looked at for this answer: in a private DM only, elsewhere those calls stand alone.
      for (const u of list.filter((x) => x.task === "vision" && x.status === "ok")) steps.push({ kind: "vision", at: iso(u.createdAt), what: lookedWhat(u.detail), costUsd: u.costUsd ?? 0, model: modelOf(u), durationMs: u.durationMs, sections: [] });
      const tools = toolSteps(d, at);
      steps.push(...tools.steps, ...failedSteps(list.filter((u) => u.task !== "triage")));
      const src = `${where(d, ctx)} · ${author}`;
      const link = { messageId: d.guildId && !voice ? d.messageId : null, discord: d.guildId ? `https://discord.com/channels/${d.guildId}/${d.channelId}${voice ? "" : `/${d.messageId}`}` : null };
      if (d.outcome === "ignored") {
        affairs.push({ ...base, ...link, kind: "triage", what: `${author} : pas pour moi, intérêt ${String(d.interest ?? "?")}/10`, source: src, steps: steps.length ? steps : [] });
        continue;
      }
      const replyUse = list.filter((u) => !BESIDE.has(u.task));
      const sections: JournalSection[] = [];
      if (d.details?.context?.length) sections.push({ t: "list", h: "Ce que j'avais en tête", items: d.details.context });
      if (d.details?.reasoning) sections.push({ t: "long", h: "Mon raisonnement", text: d.details.reasoning });
      if (tools.others.length) sections.push({ t: "list", h: "Outils", items: tools.others });
      if (d.reason && d.outcome !== "replied") sections.push({ t: "p", h: "Raison", text: d.reason });
      const what = outcomeWhat(d, author, voice, fallback);
      steps.push({ kind: voice ? "voice" : "reply", at, what: voice ? what : `${unitIn(d) && !d.details?.sent ? "Rien écrit" : "Envoyé"} dans ${where(d, ctx)}`, costUsd: cost(replyUse), model: replyUse[0] ? modelOf(replyUse.find((u) => u.status === "ok") ?? replyUse[0]) : null, durationMs: replyUse.length ? duration(replyUse) : null, sections });
      const hero: JournalHero | null = d.content
        ? { t: "convo", who: author, whoId: d.authorId, avatar: d.authorAvatar, where: where(d, ctx), at: d.askedAt ? iso(d.askedAt) : null, ask: d.content, sent: d.details?.sent ?? null }
        : null;
      affairs.push({ ...base, ...link, kind: voice ? "voice" : "reply", what, source: voice ? where(d, ctx) : src, steps, hero });
      continue;
    }

    // Looked at for an answer in a private DM that isn't recorded yet, or never was: nobody can tell here whose it is.
    if (list.some((u) => u.detail?.endsWith(PRIVATE_DM_MARK))) {
      affairs.push({ ...base, kind: "vision", what: "Image ou fichier regardé en MP", source: "Message privé", private: "dm", steps: [{ kind: "vision", at, what: "", costUsd: base.costUsd, model: modelOf(main), durationMs: duration(list), sections: [] }] });
      continue;
    }

    // Runs without a conversation: analysis, reflection, files, the site's requests…
    const detail = head ? pieceOf(main.detail ?? "") : (main.detail ?? "");
    const failed = ok.length === 0;
    const mainStep = (kind: JournalKind, what: string, sections: JournalSection[] = []): JournalStep => ({
      kind,
      at,
      what,
      costUsd: cost(list.filter((u) => u.status === "ok")),
      model: modelOf(main),
      durationMs: duration(ok.length ? ok : list),
      sections,
    });
    if (ctx.viewer.isAdmin) rawAllowed.add(base.key);

    if (head) {
      const v = versionByRun.get(runId);
      const name = detail === "evening" ? "du soir" : detail === "midday" ? "de midi" : "du réveil";
      const label = (n: number) => `v${String(n).replace(".", ",")}`;
      const lost = !reflection.some((u) => u.status === "ok");
      const tries = new Set(reflection.map(tryOf).filter(Boolean)).size;
      const later = lost ? noteOf(head.detail) : null;
      const what = v
        ? `Réflexion ${name} : ${v.previous ? `${label(v.previous.label)} → ` : ""}${label(v.label)}${tries > 0 ? `, au ${String(tries + 1)}e essai` : ""}`
        : `Réflexion ${name} ratée${later?.startsWith(LEARNING_NOTES.reflectionUntil) ? `, ${later.replace("réflexion reportée, ", "")}` : ""}`;
      const sections: JournalSection[] = [];
      let hero: JournalHero | null = null;
      if (v) {
        const { changes, whys } = reflectionChanges(v);
        if (changes.length) sections.push({ t: "changes", h: "Ce que j'ai changé, et pourquoi", items: changes });
        if (whys.length) sections.push({ t: "list", h: "Pourquoi", items: whys });
        const verdicts = rows.verdicts.filter((f) => f.label === v.label && f.verdict);
        if (verdicts.length) sections.push({ t: "feedback", h: "Retours", items: verdicts.map((f) => [f.who ?? "quelqu'un", `« ${f.content} »`, (f.verdict ?? "").toUpperCase(), f.why ?? ""]) });
        if (v.state.notes && v.state.notes !== (v.previous?.state as SelfState | undefined)?.notes) hero = { t: "text", h: "Carnet du jour", icon: "page", text: v.state.notes };
      } else if (lost) {
        sections.push({ t: "code", h: "Erreur", text: head.error ?? head.status });
        sections.push({ t: "p", h: "Ensuite", text: later?.startsWith(LEARNING_NOTES.reflectionUntil) ? `${later[0]?.toUpperCase() ?? ""}${later.slice(1)}.` : "Je réessaie au prochain passage." });
      }
      const inquiry = list.filter((u) => u.detail?.startsWith("enquête"));
      const steps: JournalStep[] = [];
      if (inquiry.length) {
        const i = inquiry[0];
        steps.push({ kind: "inquiry", at: iso(i?.createdAt ?? main.createdAt), what: i?.detail?.replace("enquête : ", "Enquête : ") ?? "Enquête", costUsd: cost(inquiry), model: i ? modelOf(i) : null, durationMs: duration(inquiry), sections: [] });
      }
      // Each failed try: its number, its tokens, its error, and what came next.
      for (const u of reflection.filter((r) => r.status !== "ok")) {
        const n = tryOf(u);
        const note = noteOf(u.detail);
        steps.push({
          kind: "error",
          at: iso(u.createdAt),
          what: `${n ? `Essai ${n.slice(6)}` : `${modelOf(u)} n'a pas répondu`}${note ? ` : ${note}` : ""}`,
          costUsd: u.costUsd ?? 0,
          model: modelOf(u),
          durationMs: u.durationMs,
          sections: [{ t: "p", h: "Tokens", text: tokens(u) }, { t: "code", h: "Erreur", text: u.error ?? u.status }],
        });
      }
      steps.push(...failedSteps(list.filter((u) => !isReflectionCall(u))), mainStep("reflection", what, sections));
      affairs.push({ ...base, kind: lost ? "error" : "reflection", what, source: detail === "evening" ? "Tâche du soir" : detail === "midday" ? "Tâche de midi" : "Réveil", steps, hero });
      continue;
    }
    if (main.task === "reflection" && detail === "statut") {
      const e = statusByRun.get(runId);
      if (e) usedEvents.add(e.id);
      const before = typeof e?.data.before === "string" ? e.data.before : null;
      const after = typeof e?.data.after === "string" ? e.data.after : null;
      const what = after ? `Statut Discord : ${before ? `« ${before} » → ` : ""}« ${after} »` : failed ? "Statut Discord : pas changé" : "Statut Discord écrit";
      const sections: JournalSection[] = typeof e?.data.why === "string" && e.data.why ? [{ t: "p", h: "Pourquoi", text: e.data.why }] : [];
      if (typeof e?.data.angle === "string") sections.push({ t: "p", h: "Angle", text: e.data.angle });
      const hero: JournalHero | null = after ? { t: "diff", key: "Statut Discord", before: before ?? "rien", after } : null;
      affairs.push({ ...base, kind: failed ? "error" : "status", what, source: "Mon statut", steps: [...failedSteps(list), mainStep("status", what, sections)], hero });
      continue;
    }

    let kind: JournalKind = "system";
    let what = detail.length ? detail : (TASK_LABEL[main.task] ?? main.task);
    let source = "Tâche de fond";
    const before: JournalStep[] = [];
    const extra: JournalStep[] = [];
    const sections: JournalSection[] = [];
    if (main.task === "analysis" && /^\d+ messages/.test(detail)) {
      // One pass of the analysis: its packets, the halves of a packet tried again, and how it ended.
      kind = "analysis";
      source = "Analyse";
      const start = list[0]?.createdAt.getTime() ?? 0;
      const facts = rows.facts.filter((f) => !usedFacts.has(f.id) && f.createdAt.getTime() >= start && f.createdAt.getTime() - (last.createdAt.getTime() || start) < 120_000);
      for (const f of facts) {
        usedFacts.add(f.id);
        extra.push({ kind: "fragment", at: iso(f.createdAt), what: `#${f.ref} ${f.replaces ? "mis à jour dans" : "ajouté au"} dossier de ${f.memberName ?? "quelqu'un"}`, costUsd: 0, model: null, durationMs: null, sections: [{ t: "p", h: "Le fragment", text: f.content }, { t: "list", h: "Tiroir", items: [`${f.drawer}, fiabilité ${String(Math.round(f.confidence * 100))} %`] }] });
      }
      // What the analysis took back in the same pass.
      for (const o of rows.operations.filter((o) => o.run === "analysis" && !usedOps.has(o.id) && o.createdAt.getTime() >= start && o.createdAt.getTime() - (last.createdAt.getTime() || start) < 120_000)) {
        usedOps.add(o.id);
        extra.push({ kind: "fragment", at: iso(o.createdAt), what: `${opLine(o)}, dans le dossier de ${o.memberName ?? "quelqu'un"}`, costUsd: 0, model: null, durationMs: null, sections: [{ t: "p", h: "Raison", text: o.reason }] });
      }
      // What it retracted: fragments its person said were no longer true, taken away in the same moments.
      const retracted = rows.removed.filter((r) => !usedRemoved.has(r.id) && r.deletedAt && r.deletedAt.getTime() >= start && r.deletedAt.getTime() - (last.createdAt.getTime() || start) < 120_000);
      for (const r of retracted) {
        usedRemoved.add(r.id);
        extra.push({ kind: "fragment", at: iso(r.deletedAt ?? last.createdAt), what: `${r.ref} retiré du dossier de ${r.memberName ?? "quelqu'un"}`, costUsd: 0, model: null, durationMs: null, sections: [{ t: "p", h: "Le fragment", text: r.content }] });
      }
      // Passwords, keys, bank details it didn't note: only their kind, never what they were.
      let withheld = 0;
      for (const u of ok) {
        const note = u.detail?.split(" · ").find((p) => p.includes(WITHHELD_MARK));
        if (!note) continue;
        withheld += Number.parseInt(note, 10) || 0;
        extra.push({ kind: "fragment", at: iso(u.createdAt), what: note.charAt(0).toUpperCase() + note.slice(1), costUsd: 0, model: null, durationMs: null, sections: [{ t: "p", h: "Pourquoi", text: "Je ne note jamais un mot de passe, une clé ou une info bancaire. Ce qu'elle disait n'est pas journalisé." }] });
      }
      const people = [...new Set([...facts, ...retracted].map((f) => f.memberName ?? ""))].filter(Boolean);
      const read = ok.reduce((n, u) => n + (Number.parseInt(u.detail ?? "", 10) || 0), 0);
      const end = list.map((u) => noteOf(u.detail)).find((n) => n?.startsWith("messages remis")) ?? null;
      const pieces = ok.length > 1 ? ` en ${String(ok.length)} morceaux` : "";
      const added = facts.filter((f) => !f.replaces).length;
      const updated = facts.length - added;
      const s = (n: number) => (n > 1 ? "s" : "");
      // « 12 fragments gardés, 3 mis à jour, 1 retiré »: the word « fragment » once, on the first.
      const counts = [added ? `${String(added)} gardé${s(added)}` : "", updated ? `${String(updated)} mis à jour` : "", retracted.length ? `${String(retracted.length)} retiré${s(retracted.length)}` : ""].filter(Boolean);
      if (withheld) counts.push(`${String(withheld)} info${s(withheld)} écartée${s(withheld)} ${WITHHELD_MARK}`);
      const kept = counts.length ? ` : ${counts.map((c, i) => (i === 0 && !c.includes(WITHHELD_MARK) ? c.replace(/^(\d+) /, (_, n: string) => `${n} fragment${s(Number(n))} `) : c)).join(", ")}` : "";
      what = ok.length ? `Analyse de ${String(read)} messages${pieces}${kept}${end ? `, puis ${end}` : ""}` : `Analyse : ${end ?? "aucun modèle n'a répondu"}`;
      if (people.length) source = `Analyse · ${people.slice(0, 3).join(", ")}${people.length > 3 ? ` et ${String(people.length - 3)} autres` : ""}`;
      const steps = list.length > 1 || !ok.length ? pieceSteps(list, "analysis", (piece) => `Analyse de ${piece}`) : [mainStep(kind, what, [{ t: "p", h: "Tokens", text: tokens(main) }])];
      // Why it read then: finished conversations, a full packet, the hour, a reflection, a catch-up.
      for (const [i, step] of steps.entries()) {
        const why = list[i]?.detail?.split(" · ").find((p) => p.startsWith(READ_MARK));
        if (why) step.sections.push({ t: "p", h: "Pourquoi maintenant", text: why.slice(READ_MARK.length).trim().replace(/^./, (c) => c.toUpperCase()) });
      }
      affairs.push({ ...base, kind: ok.length ? kind : "error", what, source, steps: [...steps, ...extra] });
      continue;
    } else if (main.task === "analysis" && detail.startsWith("dossier ")) {
      kind = "summary";
      const name = ctx.names.get(detail.slice(8)) ?? "quelqu'un";
      what = `Résumé du dossier de ${name} refait`;
      source = `Dossier de ${name}`;
      // The card is filled in the same call: its values go with it.
      const start = list[0]?.createdAt.getTime() ?? 0;
      const card = rows.operations.filter((o) => o.op === "field_set" && !byHand(o) && !usedOps.has(o.id) && o.memberId === detail.slice(8) && o.createdAt.getTime() >= start && o.createdAt.getTime() - (last.createdAt.getTime() || start) < 120_000);
      for (const o of card) usedOps.add(o.id);
      if (card.length) sections.push({ t: "list", h: "Sa carte", items: card.map((o) => opLine(o)) });
    } else if (main.task === "analysis" && detail.startsWith("relecture ")) {
      // « relecture <id> · gardé · why »: the model reread a summary after a correction.
      kind = "summary";
      const [head = "", verdict = "", ...rest] = detail.split(" · ");
      const why = rest.join(" · ");
      const name = ctx.names.get(head.slice(10)) ?? "quelqu'un";
      what = verdict === "gardé" ? `Résumé du dossier de ${name} relu : je le garde` : `Résumé du dossier de ${name} relu : à refaire`;
      source = `Dossier de ${name}`;
      if (why) sections.push({ t: "p", h: "Pourquoi", text: why });
    } else if (detail.startsWith("rangement ")) {
      // One dossier: its parts, the halves of a part tried again, what was done.
      const person = pieceOf(detail).slice(10).replace(/, (partie|morceau|moitié) .*$/, "");
      const start = list[0]?.createdAt.getTime() ?? 0;
      const ops = rows.operations.filter((o) => !usedOps.has(o.id) && o.memberName === person && o.createdAt.getTime() >= start && o.createdAt.getTime() - (last.createdAt.getTime() || start) < 600_000);
      for (const o of ops) usedOps.add(o.id);
      const parts = ok.length > 1 ? ` en ${String(ok.length)} morceaux` : "";
      const waits = list.some((u) => noteOf(u.detail) === LEARNING_NOTES.tidyNextEvening);
      const tidyWhat = ok.length ? `Rangement : ${person}${parts}${waits ? ", une partie attend le prochain rangement" : ""}` : `Rangement : ${person}, ${LEARNING_NOTES.tidyNextEvening}`;
      const done: JournalSection[] = ops.length ? [{ t: "list", h: "Ce que j'ai fait", items: ops.map((o) => opLine(o)) }, ...fragmentChanges(ops)] : [];
      const steps = list.length > 1 || !ok.length ? pieceSteps(list, "fragment", (piece) => (piece.includes(", ") ? `Rangement, ${piece.slice(piece.indexOf(", ") + 2)}` : "Rangement")) : [mainStep("fragment", tidyWhat, [{ t: "p", h: "Tokens", text: tokens(main) }])];
      if (done.length) steps.push({ ...mainStep("fragment", "Ce que j'ai fait"), sections: done });
      // The evening's round, a big clean asked on the site, or someone's order from before orders were tasks.
      const run = ops[0]?.run ?? tidied.at(-1)?.run ?? "nightly";
      const ordered = rows.events.some((e) => e.kind === "unit_order" && e.data.unit === 3 && ctx.names.get(String(e.data.targetId)) === person && e.createdAt.getTime() <= start);
      const origin = partOf.has(base.key) || ordered ? {} : { origin: { text: run === "cleanup" ? "Grand ménage" : "Tour du soir" } };
      affairs.push({ ...base, kind: ok.length ? "fragment" : "error", what: tidyWhat, source: "Rangement", steps, ...origin });
      tidied.push({ key: base.key, at: base.at, what: tidyWhat, ok: ok.length > 0, costUsd: base.costUsd, ops, run });
      continue;
    } else if (OWN_CALL.test(detail)) {
      // A unit's own words, outside a conversation: what it says when it's done, a search it was sent on.
      const own = pieceOf(detail.replace(OWN_CALL, ""));
      kind = list.some((u) => u.task === "web") ? "search" : "reply";
      what = capital(own);
      source = "L'équipe";
      for (const u of list.filter((x) => x.task === "web" && x.status === "ok"))
        before.push({ kind: u.detail === "readPage" ? "page" : "search", at: iso(u.createdAt), what: u.detail === "readPage" ? "Page lue" : "Recherche sur le web", costUsd: u.costUsd ?? 0, model: null, durationMs: u.durationMs, sections: [] });
    } else if (detail.startsWith("vérification de skill")) {
      kind = "reflection";
      what = `Skill vérifiée : ${detail.replace("vérification de skill : ", "")}`;
      source = "Skills";
    } else if (detail.startsWith("site : ")) {
      const request = detail.slice(7);
      kind = request.startsWith("fact_") || request === "cleanup" ? "fragment" : request.startsWith("skill_") || request === "mind_comment" ? "reflection" : "system";
      what = REQUEST_WHAT[request] ?? `Demande du site : ${request}`;
      source = "Site";
    } else if (main.task === "vision") {
      kind = "vision";
      what = detail.startsWith("fichier") ? `Fichier lu : ${detail.slice(8)}` : `Image regardée : ${detail.replace(/^image /, "")}`;
      source = "Fichiers et images";
    } else if (main.task === "voice") {
      kind = "voice";
      what = detail || "Voix d'un accueil";
      source = "Vocal";
    } else if (detail.startsWith("changelog") || detail.startsWith("screen lines")) {
      what = detail.startsWith("changelog") ? `Notes de version écrites : ${detail.slice(10)}` : `Lignes du direct pour ${detail.slice(13)}`;
      source = "Versions";
    } else if (main.task === "web") {
      kind = "search";
      source = "Web";
    }
    if (failed) {
      affairs.push({ ...base, kind: "error", what: `${what} : aucun modèle n'a répondu`, source, steps: failedSteps(list) });
      continue;
    }
    affairs.push({ ...base, kind, what, source, steps: [...failedSteps(list), ...before, mainStep(kind, what, sections), ...extra] });
  }

  // Decisions no model call came with: paused, offline, a reaction picked by a rule.
  for (const d of rows.decisions) {
    if (runs.has(runOf(d) ?? "")) continue;
    if (d.runId && life?.tasks.has(d.runId)) partOf.set(`dec:${d.id}`, d.runId);
    const at = iso(d.createdAt);
    units.set(`dec:${d.id}`, unitIn(d) ?? (d.messageId.startsWith("voice:") ? 7 : 9));
    const base = { key: `dec:${d.id}`, at, costUsd: 0, passUsd: 0, via: null, calls: [] as JournalCall[], facts: null, hero: null, messageId: null, discord: null, private: null };
    const step = (what: string): JournalStep => ({ kind: "reply", at, what, costUsd: 0, model: null, durationMs: null, sections: d.reason ? [{ t: "p", h: "Raison", text: d.reason }] : [] });
    if (!canRead(d, ctx)) {
      affairs.push({ ...base, ...privateStub(d, d.guildId === null ? "dm" : "channel"), steps: [{ ...step(""), sections: [] }] });
      continue;
    }
    const author = d.authorName ?? "quelqu'un";
    const voice = d.messageId.startsWith("voice:");
    const link = { messageId: d.guildId && !voice ? d.messageId : null, discord: d.guildId ? `https://discord.com/channels/${d.guildId}/${d.channelId}${voice ? "" : `/${d.messageId}`}` : null };
    const hero: JournalHero | null = d.content ? { t: "convo", who: author, whoId: d.authorId, avatar: d.authorAvatar, where: where(d, ctx), at: d.askedAt ? iso(d.askedAt) : null, ask: d.content, sent: d.details?.sent ?? null } : null;
    affairs.push({ ...base, ...link, kind: "reply", what: outcomeWhat(d, author, voice, false), source: `${where(d, ctx)} · ${author}`, steps: [step(d.outcome === "silent" ? `Rien envoyé dans ${where(d, ctx)}` : `Envoyé dans ${where(d, ctx)}`)], hero });
  }

  // Fragments that came from elsewhere: corrections on the site or Discord, a tidy without a model.
  for (const f of rows.facts) {
    // A new version outside the analysis comes from a merge, a rewrite or a correction: their own rows tell it.
    if (usedFacts.has(f.id) || f.replaces) continue;
    const who = f.memberName ?? "quelqu'un";
    affairs.push(single(`fact:${f.id}`, f.createdAt, "fragment", `#${f.ref} ajouté au dossier de ${who}`, `Dossier de ${who}`, [{ t: "p", h: "Le fragment", text: f.content }], { t: "text", h: "Le fragment", icon: "frag", text: f.content }, [
      ["Tiroir", f.drawer],
      ["Fiabilité", `${String(Math.round(f.confidence * 100))} %`],
    ]));
  }
  for (const c of rows.corrections) {
    const who = c.memberName ?? "quelqu'un";
    const by = c.byName ?? who;
    const via = c.source === "site" ? `Site · Dossier de ${who}` : "Discord";
    const facts: [string, string][] = [["Par", by], ["Depuis", via], ...(c.reason ? [["Raison", `« ${c.reason} »`] as [string, string]] : [])];
    if (c.newContent) affairs.push(single(`cor:${c.id}`, c.createdAt, "fragment", `${by} a corrigé ${c.ref ? `#${c.ref}` : "un fragment"} de ${who}`, via, [], { t: "diff", key: "Fragment", before: c.content, after: c.newContent }, facts));
    else {
      // Taken away by its person or an admin: who, from where, why, and the text that went.
      const admin = c.by !== null && c.by !== c.memberId;
      const sections: JournalSection[] = [{ t: "p", h: "Le fragment retiré", text: c.content }];
      if (c.reason) sections.push({ t: "p", h: "Pourquoi", text: c.reason });
      affairs.push(single(`cor:${c.id}`, c.createdAt, "fragment", `${c.ref ? `#${c.ref}` : "Fragment"} retiré du dossier de ${who}, ${admin ? `par ${by} (admin)` : `à la demande de ${by}`}`, via, sections, { t: "text", h: "Le fragment retiré", icon: "frag", text: c.content }, facts));
    }
  }
  for (const o of rows.operations) {
    const who = o.memberName ?? "quelqu'un";
    if (o.createdInSpan && !usedOps.has(o.id) && byHand(o)) {
      // Corrected or hidden on the site by its person or an admin.
      const f = o.details.field;
      const byId = f?.by ?? "";
      const by = ctx.names.get(byId) ?? "quelqu'un";
      const admin = byId !== o.memberId;
      const hide = o.op === "field_hide";
      const what = hide ? `${by} a ${f?.hidden ? "masqué" : "réaffiché"} ${f?.label ?? "un champ"} sur le dossier de ${who}${admin ? " (admin)" : ""}` : `${by} a corrigé ${f?.label ?? "un champ"} sur la carte de ${who}${admin ? " (admin)" : ""}`;
      const facts: [string, string][] = [["Par", by], ["Depuis", `Site · Dossier de ${who}`], ...(o.reason ? [["Raison", `« ${o.reason} »`] as [string, string]] : [])];
      const hero: JournalHero | null = hide ? null : { t: "diff", key: f?.label ?? "Champ", before: f?.before ?? "inconnu", after: f?.after ?? "inconnu" };
      affairs.push(single(`op:${o.id}`, o.createdAt, "fragment", what, `Site · Dossier de ${who}`, hide ? [{ t: "p", h: "Ce qui change", text: f?.hidden ? "Caché sur le site. ARCHIVE-9 le sait toujours." : "De nouveau affiché sur le site." }] : [], hero, facts));
      continue;
    }
    if (o.createdInSpan && !usedOps.has(o.id)) {
      units.set(`op:${o.id}`, o.run === "analysis" ? 2 : 3);
      const by = o.run === "analysis" ? "Analyse" : o.run === "site" ? "Après une correction" : "Rangement";
      affairs.push(single(`op:${o.id}`, o.createdAt, "fragment", `${by}, dossier de ${who} : ${opLine(o)}`, `Dossier de ${who}`, [{ t: "p", h: "Raison", text: o.reason }, ...fragmentChanges([o])], null, [["Statut", OP_STATUS[o.status] ?? o.status]]));
    }
    // A merge or a removal that waited for an admin: the day it was decided is its own row.
    if (o.decidedAt && (o.status === "applied" || o.status === "dismissed") && o.decidedBy !== "expired" && o.decidedInSpan) {
      const by = o.decidedByName ?? "un admin";
      const what = o.status === "applied" ? `${by} a validé le rangement du dossier de ${who} : ${opLine(o)}` : `${by} a écarté le rangement du dossier de ${who} : ${opLine(o)}`;
      affairs.push(single(`opd:${o.id}`, o.decidedAt, "fragment", what, `Dossier de ${who}`, [{ t: "p", h: "Raison", text: o.reason }, ...(o.status === "applied" ? fragmentChanges([o]) : [])], null, [["Par", by]]));
    }
  }

  for (const s of rows.settings) {
    const label = SETTING_LABEL[s.key];
    if (!label) continue;
    const by = s.byName ?? (s.changedBy ? "un admin" : "moi");
    const lines = objectChanges(s.before, s.after);
    const before = settingValue(s.key, s.before);
    const after = settingValue(s.key, s.after);
    const simple = !lines.length;
    affairs.push(
      single(
        `set:${s.id}`,
        s.createdAt,
        "setting",
        simple ? `${label} : ${before} → ${after}, par ${by}` : `${label} changés, par ${by}`,
        "Réglages",
        lines.length ? [{ t: "list", h: "Ce qui a changé", items: lines }] : [],
        simple ? { t: "diff", key: label, before, after } : null,
        [["Par", by]],
      ),
    );
  }

  // The evening tidy runs once a day: one summary of its dossiers, each one a step, counted like everywhere else.
  const round = tidied.filter((t) => !partOf.has(t.key));
  if (round.length > 1) {
    const ops = round.flatMap((t) => t.ops);
    const at = round.reduce((m, t) => (t.at > m ? t.at : m), "");
    units.set(`tidy:${round[0]?.key ?? at}`, 3);
    affairs.push({
      key: `tidy:${round[0]?.key ?? at}`,
      at,
      kind: "fragment",
      passUsd: 0,
      via: null,
      what: `Bilan du rangement : ${String(round.length)} dossiers, ${tidyWords(tallyTidy(ops.map(tallied)))}`,
      source: "Rangement",
      costUsd: round.reduce((n, t) => n + t.costUsd, 0),
      private: null,
      steps: [...round]
        .sort((x, y) => x.at.localeCompare(y.at))
        .map((t) => ({ kind: t.ok ? "fragment" : "error", at: t.at, what: t.what, costUsd: t.costUsd, model: null, durationMs: null, sections: [{ t: "p", h: "Bilan", text: tidyWords(tallyTidy(t.ops.map(tallied))) }, ...fragmentChanges(t.ops)] })),
      hero: null,
      facts: [["Dossiers", String(round.length)]],
      calls: [],
      messageId: null,
      discord: null,
      origin: { text: round.every((t) => t.run === "cleanup") ? "Grand ménage" : "Tour du soir" },
    });
  }

  for (const e of rows.events) {
    if (usedEvents.has(e.id)) continue;
    if (e.adminOnly && !ctx.viewer.isAdmin) continue;
    if (e.private && e.memberId !== ctx.viewer.id) continue;
    // Told by the affair of the task, or of the meeting.
    if ((e.kind === "unit_order" && life?.tasks.has(String(e.data.taskId))) || (e.kind === "unit_meeting" && life?.meetings.has(String(e.data.meetingId)))) continue;
    units.set(`ev:${e.id}`, e.kind === "unit_order" || e.kind === "unit_note" ? unitOf(e.data.unit) : (EVENT_UNIT[e.kind] ?? null));
    affairs.push(eventAffair(e, ctx));
  }

  const rawStep = new Map<string, number>();
  const taskOf = new Map<string, UnitTask>();
  let list = affairs;
  if (life) {
    const parts = Map.groupBy(affairs, (a) => partOf.get(a.key) ?? null);
    list = parts.get(null) ?? [];
    for (const task of life.tasks.values()) {
      const work = (parts.get(task.id) ?? []).sort((a, b) => a.at.localeCompare(b.at));
      const made = taskAffair(task, work, life, ctx);
      if (!made) continue;
      const key = made.affair.key;
      list.push(made.affair);
      units.set(key, task.unit);
      taskOf.set(key, task);
      usageIds.set(key, work.flatMap((a) => usageIds.get(a.key) ?? []));
      const readable = work.some((a) => rawAllowed.has(a.key));
      for (const a of work) rawAllowed.delete(a.key);
      if (made.raw !== null && readable) {
        rawAllowed.add(key);
        rawStep.set(key, made.raw);
      }
    }
    for (const meeting of life.meetings.values()) {
      const calls = meetingCalls.get(meeting.id) ?? [];
      const affair = meetingAffair(meeting, calls, life, ctx);
      if (!affair) continue;
      list.push(affair);
      units.set(affair.key, 9);
      usageIds.set(affair.key, calls.map((u) => u.id));
      if (ctx.viewer.isAdmin) rawAllowed.add(affair.key);
    }
  }
  list.sort((a, b) => b.at.localeCompare(a.at));
  return {
    hidden,
    viewerId: ctx.viewer.id,
    affairs: list.map((a) => ({ ...a, unit: units.get(a.key) ?? null })),
    tidied: new Map([...Map.groupBy(tidied, (t) => (partOf.has(t.key) ? `run:${partOf.get(t.key) ?? ""}` : t.key))].map(([key, done]) => [key, tidyWords(tallyTidy(done.flatMap((t) => t.ops).map(tallied)))])),
    usageIds,
    rawAllowed,
    rawStep,
    taskOf,
  };
}

const wordsIn = (life: JournalLife, ctx: JournalContext): Words => ({ ...ctx, serverId: life.serverId });
/** « le 21/12 » when it isn't the day shown. */
const otherDay = (at: Date, life: JournalLife, ctx: JournalContext) => (at >= life.from && at < life.to ? "" : ` le ${dayMonth(at, ctx.timezone)}`);
const plain = (kind: JournalKind, at: Date, what: string, sections: JournalSection[] = []): JournalStep => ({ kind, at: iso(at), what, costUsd: 0, model: null, durationMs: null, sections });
const meetingPage = (id: string) => `/equipe?reunion=${id}`;
const inWords = (n: number) => (n < 60_000 ? ms(n) : `${String(Math.floor(n / 60_000))} min ${String(Math.round((n % 60_000) / 1000))} s`);

/** What each kind of task is filed under, before any work of it shows. */
const TASK_KIND: Record<UnitTask["kind"], JournalKind> = { read_channel: "analysis", tidy_dossier: "fragment", rewrite_report: "summary", web_search: "search", health_check: "system", talk: "reply" };
/** What these say comes from the conversation that asked: hidden with it. The others work on what everyone reads. */
const OWN_WORDS = new Set<UnitTask["kind"]>(["web_search", "health_check", "talk"]);

/** One affair per task: who asked or which meeting, its start, the work with all its details, how it ended. */
function taskAffair(task: UnitTask, work: Draft[], life: JournalLife, ctx: JournalContext): { affair: Draft; raw: number | null } | null {
  const hidden = hiddenTask(task, ctx);
  const seen = (d: Date | null): d is Date => d !== null && d < life.to;
  const key = `run:${task.id}`;
  const lead = work.findLast((a) => a.kind === TASK_KIND[task.kind]) ?? work.at(-1);
  const sum = {
    costUsd: work.reduce((n, a) => n + a.costUsd, 0),
    passUsd: work.reduce((n, a) => n + a.passUsd, 0),
    via: lead?.via ?? null,
    calls: work.flatMap((a) => a.calls),
  };
  const times = [task.createdAt, task.startedAt, task.endedAt].flatMap((d) => (seen(d) && d >= life.from ? [iso(d)] : []));
  const at = [...times, ...work.map((a) => a.at)].sort().at(-1) ?? iso(life.from);
  const none = { messageId: null, discord: null, hero: null, facts: null };
  if (hidden && (OWN_WORDS.has(task.kind) || !lead)) {
    if (hidden === "dm" && !lead) return null;
    return { affair: { key, at, kind: TASK_KIND[task.kind], what: hidden === "dm" ? "Travail demandé en MP" : `${bareTitle(task.kind)}, demande d'un salon privé`, source: hidden === "dm" ? "Message privé" : "Salon privé", private: hidden, ...sum, ...none, steps: [plain(TASK_KIND[task.kind], new Date(at), "")] }, raw: null };
  }
  const workSteps = work.flatMap((a) => a.steps);
  // Asked in DM: the work shows as it always did, not that someone asked for it.
  if (hidden === "dm" && lead) return { affair: { ...lead, key, at, ...sum, steps: workSteps }, raw: workSteps.length - 1 };

  const words = wordsIn(life, ctx);
  const what = hidden ? bareTitle(task.kind) : taskTitle(task.kind, task.target, words);
  // Whoever can't see the channel only learns that the order came from one.
  const secret = hidden !== null && task.origin === "order";
  const by = task.askedBy && !hidden ? (ctx.names.get(task.askedBy) ?? "quelqu'un") : null;
  const place = task.private ? "en MP" : task.channelId && !hidden ? `dans #${ctx.channelNames.get(task.channelId) ?? "salon"}` : null;
  const held = task.meetingId ? life.meetings.get(task.meetingId) : undefined;
  const origin = task.origin === "meeting" ? { text: held ? `Plan de la réunion du ${dayMonth(held.startedAt, ctx.timezone)}` : "Plan de la réunion", ...(held ? { to: meetingPage(held.id) } : {}) } : { text: secret ? "Demande d'un salon privé" : `Demandé par ${by ?? "quelqu'un"}` };
  const why: JournalSection[] = task.why && !hidden ? [{ t: "p", h: "Pourquoi", text: task.why }] : [];
  const steps: JournalStep[] = [plain(task.origin === "meeting" ? "meeting" : "order", task.createdAt, `${origin.text}${task.origin === "order" && place ? ` ${place}` : ""}${otherDay(task.createdAt, life, ctx)} : ${what}`, why)];
  const ended = seen(task.endedAt) ? task.endedAt : null;
  if (seen(task.startedAt)) steps.push(plain("order", task.startedAt, `Commencé${otherDay(task.startedAt, life, ctx)}`));
  else if (!ended) steps.push(plain("order", task.dueAt, `Prévu${otherDay(task.dueAt, life, ctx)} à ${hhmm(task.dueAt, ctx.timezone ?? "Europe/Paris")}`));
  steps.push(...workSteps);
  const raw = workSteps.length ? steps.length - 1 : null;
  const lasted = ended && task.startedAt ? inWords(ended.getTime() - task.startedAt.getTime()) : null;
  const failed = ended !== null && task.status === "failed";
  const state = !ended ? (seen(task.startedAt) ? "en cours" : "en attente") : failed ? "raté" : task.status === "cancelled" ? "annulé" : null;
  if (ended) steps.push(plain(failed ? "error" : "order", ended, failed ? "Raté" : task.status === "cancelled" ? "Annulé" : "Terminé", [...(lasted ? [{ t: "p" as const, h: "Durée", text: lasted }] : []), ...(task.result && !hidden ? [{ t: "p" as const, h: "Résultat", text: task.result }] : [])]));

  const facts: [string, string][] = task.origin === "meeting" ? [["Décidé par", origin.text]] : secret ? [["Demandé dans", "un salon privé"]] : [["Demandé par", by ?? "quelqu'un"], ...(place ? [["Où", place.replace(/^dans /, "")] as [string, string]] : [])];
  if (lasted) facts.push(["Du début à la fin", lasted]);
  const model = workSteps.findLast((x) => x.model)?.model;
  facts.push(...(lead?.facts ?? [...(model ? [["Modèle", model] as [string, string]] : []), ...(sum.costUsd ? [["Coût", smallUsd(sum.costUsd)] as [string, string]] : [])]));
  // Its own words are no title: what it was sent for is.
  const title = lead && !OWN_WORDS.has(task.kind) ? lead.what : what;
  const asked = !task.private && task.messageId ? task.messageId : null;
  return {
    affair: {
      key,
      at,
      kind: failed ? "error" : (lead?.kind ?? TASK_KIND[task.kind]),
      what: state && !(state === "en cours" && lead) ? `${title}, ${state}` : title,
      source: lead?.source ?? "L'équipe",
      private: null,
      ...sum,
      steps,
      hero: lead?.hero ?? (task.result && ended && !hidden ? { t: "text", h: failed ? "Ce qui a coincé" : "Le résultat", icon: "chat", text: task.result } : null),
      facts,
      messageId: hidden ? null : asked,
      discord: asked && !hidden && task.channelId && life.serverId ? `https://discord.com/channels/${life.serverId}/${task.channelId}/${asked}` : null,
      origin,
    },
    raw,
  };
}

/** One affair per meeting: who called it, the discussion, the plan, what each took away, and what it cost. */
function meetingAffair(m: UnitMeeting, calls: Usage[], life: JournalLife, ctx: JournalContext): Draft | null {
  const inSpan = (d: Date | null) => d !== null && d >= life.from && d < life.to;
  // Read for a task of its plan: its own day tells it.
  if (!inSpan(m.startedAt) && !inSpan(m.endedAt) && calls.length === 0) return null;
  const ended = m.endedAt && m.endedAt < life.to ? m.endedAt : null;
  const at = [m.startedAt, ended].flatMap((d) => (d && inSpan(d) ? [iso(d)] : [])).concat(calls.map((u) => iso(u.createdAt))).sort().at(-1) ?? iso(m.startedAt);
  const main = calls.findLast((u) => u.status === "ok") ?? calls.at(-1);
  const base = { key: `run:${m.id}`, at, kind: "meeting" as const, costUsd: cost(calls), passUsd: calls.reduce((s, u) => s + (u.passDebitUsd ?? 0), 0), via: main ? viaOf(main) : null, calls: calls.map(callOf), messageId: null };
  const page = { text: "Voir la réunion", to: meetingPage(m.id) };
  const words = wordsIn(life, ctx);
  const tz = ctx.timezone ?? "Europe/Paris";
  const speaker = (t: UnitMeeting["turns"][number]) => `ARCHIVE-${String(t.unit)}`;
  const plural = (n: number, one: string) => `${String(n)} ${one}${n > 1 ? "s" : ""}`;
  const by = m.calledBy ? (ctx.names.get(m.calledBy) ?? "quelqu'un") : null;
  const said = m.turns.length ? [plural(m.turns.length, "message")] : [];
  const planned = m.plan.length ? [`${plural(m.plan.length, "tâche")} au plan`] : [];
  const notes = life.notes.filter((n) => n.meetingId === m.id && n.createdAt < life.to);
  const steps: JournalStep[] = [plain("meeting", m.startedAt, `${by ? `Appelée par ${by}` : "Réunion du soir"}${otherDay(m.startedAt, life, ctx)}`)];
  if (m.turns.length) steps.push(plain("meeting", new Date(m.turns.at(-1)?.at ?? m.startedAt), `La discussion : ${said.join("")}`, [{ t: "list", items: m.turns.map((t) => `${speaker(t)} : ${t.text}`) }]));
  if (m.plan.length)
    steps.push(plain("meeting", new Date(m.turns.at(-1)?.at ?? m.startedAt), `Le plan : ${plural(m.plan.length, "tâche")}`, [{ t: "list", items: m.plan.map((p) => `ARCHIVE-${String(p.unit)}, le ${dayMonth(new Date(p.dueAt), tz)} à ${hhmm(new Date(p.dueAt), tz)} : ${planTitle(p, words)}${hiddenPlan(p, words) ? "" : `. ${p.why}`}`) }]));
  if (notes.length)
    steps.push(plain("method", notes.at(-1)?.createdAt ?? m.startedAt, `Ce qu'ils en gardent : ${plural(notes.length, "note")}`, [{ t: "changes", items: notes.map((n) => [`ARCHIVE-${String(n.unit)}, ${n.kind === "memory" ? "mémoire" : n.kind === "self" ? "ce qu'il devient" : n.status === "proposed" ? "méthode proposée" : "méthode"}`, "", n.content, n.reason ?? ""]) }]));
  for (const u of calls.filter((x) => x.status !== "ok")) steps.push({ kind: "error", at: iso(u.createdAt), what: `${modelOf(u)} n'a pas répondu`, costUsd: u.costUsd ?? 0, model: modelOf(u), durationMs: u.durationMs, sections: [{ t: "code", h: "Erreur", text: u.error ?? u.status }] });
  if (ended) steps.push(plain("meeting", ended, m.status === "stopped" ? "Arrêtée avant la fin" : "Terminée", [{ t: "p", h: "Durée", text: inWords(ended.getTime() - m.startedAt.getTime()) }]));
  const state = m.status === "stopped" ? " interrompue" : ended ? "" : " en cours";
  const facts: [string, string][] = [["Appelée par", by ?? "ARCHIVE-9, comme chaque soir"], ["Ont parlé", [...new Set(m.turns.map(speaker))].join(", ") || "personne"]];
  if (main) facts.push(["Modèle", modelOf(main)]);
  if (base.costUsd) facts.push(["Coût", smallUsd(base.costUsd)]);
  return {
    ...base,
    what: `Réunion de l'équipe${state}${said.length ? ` : ${[...said, ...planned].join(", ")}` : ""}`,
    source: "L'équipe",
    private: null,
    steps,
    hero: null,
    facts,
    discord: null,
    page,
  };
}

const REQUEST_WHAT: Record<string, string> = {
  fact_edit: "Relu un dossier après une correction",
  fact_remove: "Relu un dossier après un retrait",
  skill_create: "Skill demandée depuis le site",
  skill_edit: "Skill modifiée depuis le site",
  mind_comment: "Commentaire sur ma caboche",
  cleanup: "Grand ménage des dossiers",
};
const OP_STATUS: Record<string, string> = { done: "fait", planned: "en attente d'un admin", applied: "appliqué par un admin", dismissed: "écarté", failed: "raté" };

const tallied = (o: JournalRows["operations"][number]) => ({ op: o.op, status: o.status, merged: o.details.merged?.length ?? 0 });

/** One operation in words, with the identifiers of the fragments it touched. */
function opLine(o: JournalRows["operations"][number]): string {
  const d = o.details;
  const id = o.ref ? `#${o.ref} ` : "";
  switch (o.op) {
    case "move":
      return `${id}déplacé de ${d.from ?? "?"} vers ${d.to ?? "?"}`;
    case "rewrite":
      return `${id}réécrit : « ${d.before ?? ""} » → « ${d.after ?? ""} »`;
    case "merge":
      return `${(d.merged ?? []).map((m) => `#${m.ref}`).join(", ") || "?"} fusionné${(d.merged?.length ?? 0) > 1 ? "s" : ""} dans ${id}: « ${d.after ?? ""} »`;
    case "delete":
      return `${id}retiré : « ${d.before ?? ""} »`;
    case "drawer":
      return `tiroir ouvert : ${d.drawer?.label ?? ""}`;
    case "field_add":
      return `ligne ajoutée à la carte : ${d.field?.label ?? "?"} = « ${d.field?.after ?? ""} »${refsOf(d.field?.refs)}`;
    case "field_set": {
      const f = d.field;
      if (!f) return o.op;
      if (f.after === null || f.after === undefined) return `${f.label} effacé de la carte, c'était « ${f.before ?? ""} »`;
      return `${f.label} : ${f.before ? `« ${f.before} » → ` : ""}« ${f.after} »${refsOf(f.refs)}`;
    }
    case "field_remove":
      return `ligne retirée de la carte : ${d.field?.label ?? "?"}`;
    case "field_hide":
      return d.field?.hidden ? `${d.field.label} masqué sur le site` : `${d.field?.label ?? "?"} de nouveau visible sur le site`;
    default:
      return o.op;
  }
}

/** « , d'après #K7QX3M, #P2LD9A »: the fragments a value comes from. */
function refsOf(refs: string[] | undefined): string {
  return refs?.length ? `, d'après ${refs.map((r) => `#${r}`).join(", ")}` : "";
}

/** A change of a card made by someone on the site, not by ARCHIVE-9. */
function byHand(o: JournalRows["operations"][number]): boolean {
  return (o.op === "field_set" || o.op === "field_hide") && typeof o.details.field?.by === "string";
}

/** Each fragment an operation touched, in detail: what it said before, what it says now, and why. */
function fragmentChanges(ops: JournalRows["operations"]): JournalSection[] {
  const items: [string, string, string, string][] = [];
  const quote = (t: string | undefined | null) => (t ? `« ${t} »` : "");
  for (const o of ops) {
    const d = o.details;
    const id = o.ref ? `#${o.ref}` : "un fragment";
    const wait = o.status === "planned" ? ", attend un admin" : "";
    switch (o.op) {
      case "rewrite":
        items.push([`${id} réécrit${wait}`, quote(d.before), quote(d.after), o.reason]);
        break;
      case "merge": {
        const gone = d.merged ?? [];
        const names = gone.map((m) => `#${m.ref}`).join(", ");
        items.push([`${names || "?"} fusionné${gone.length > 1 ? "s" : ""} dans ${id}${wait}`, [quote(d.before), ...gone.map((m) => quote(m.content))].filter(Boolean).join(" + "), quote(d.after), o.reason]);
        break;
      }
      case "delete":
        items.push([`${id} retiré${wait}`, quote(d.before), "retiré", o.reason]);
        break;
      case "move":
        items.push([`${id} déplacé`, `${quote(o.content)} ${d.from ?? "?"}`.trim(), d.to ?? "?", o.reason]);
        break;
      case "drawer":
        items.push([`tiroir ouvert : ${d.drawer?.label ?? ""}`, "rien", (d.merged ?? []).map((m) => `#${m.ref} ${quote(m.content)}`).join(" ; ") || "vide", o.reason]);
        break;
    }
  }
  return items.length ? [{ t: "changes", h: items.length > 1 ? "Les fragments, en détail" : "Le fragment, en détail", items }] : [];
}

function single(key: string, at: Date, kind: JournalKind, what: string, source: string, sections: JournalSection[], hero: JournalHero | null, facts: [string, string][] | null): Omit<JournalAffair, "unit"> {
  return {
    key,
    at: iso(at),
    kind,
    what,
    source,
    costUsd: 0,
    passUsd: 0,
    via: null,
    private: null,
    steps: [{ kind, at: iso(at), what, costUsd: 0, model: null, durationMs: null, sections }],
    hero,
    facts,
    calls: [],
    messageId: null,
    discord: null,
  };
}

function eventAffair(e: Event, ctx: JournalContext): Omit<JournalAffair, "unit"> {
  const kind = EVENT_KIND[e.kind] ?? "system";
  const who = e.memberName;
  const data = e.data;
  const str = (k: string) => (typeof data[k] === "string" ? data[k] : null);
  const facts: [string, string][] = [];
  const sections: JournalSection[] = [];
  let hero: JournalHero | null = null;
  let what = e.summary;
  let source = "Serveur";
  switch (e.kind) {
    case "restart":
      if (str("version")) facts.push(["Version", str("version") ?? ""]);
      if (str("previous")) facts.push(["Avant", str("previous") ?? ""]);
      break;
    case "error":
      sections.push({ t: "code", h: "Erreur", text: str("error") ?? e.summary });
      if (data.context !== undefined && data.context !== null) sections.push({ t: "code", h: "Contexte", text: text(data.context) });
      source = "Mes logs";
      break;
    case "budget":
      sections.push({ t: "p", h: "Suite", text: "Les appels suivants de cette tâche passent sur les modèles gratuits, ou attendent demain." });
      source = "Plafonds du jour";
      break;
    case "status":
    case "bio":
    case "avatar":
      hero = { t: "diff", key: e.kind === "bio" ? "Bio" : e.kind === "avatar" ? "Avatar" : "Statut Discord", before: value(data.before), after: value(data.after) };
      if (str("why")) sections.push({ t: "p", h: "Pourquoi", text: str("why") ?? "" });
      source = "Mon profil Discord";
      break;
    case "fragment_source_deleted": {
      const list = Array.isArray(data.fragments) ? (data.fragments as { ref: string; content: string }[]) : [];
      sections.push({ t: "list", h: "Fragments gardés sans leur source", items: list.map((f) => `#${f.ref} « ${f.content} »`) });
      source = e.private ? "Message privé" : `#${ctx.channelNames.get(str("channelId") ?? "") ?? "salon"}${who ? ` · ${who}` : ""}`;
      break;
    }
    case "unit_order": {
      const unit = unitOf(data.unit);
      if (unit) facts.push(["À", `ARCHIVE-${String(unit)}, ${UNIT_NAMES[unit]}`]);
      if (who) facts.push(["Par", who]);
      const about = str("targetId");
      if (about) facts.push(["Dossier de", ctx.names.get(about) ?? "quelqu'un"]);
      const room = str("channelId");
      if (room) facts.push(["Salon", ctx.open.has(room) || ctx.viewer.isAdmin ? `#${ctx.channelNames.get(room) ?? "salon"}` : "un salon privé"]);
      source = "L'équipe";
      break;
    }
    case "unit_note": {
      // A method proposed or changed by the unit itself, then settled by someone; a memory taken away.
      const unit = unitOf(data.unit);
      const name = unit ? `ARCHIVE-${String(unit)}` : "une unité";
      const kept = e.summary.startsWith("Souvenir") ? "un souvenir" : e.summary.startsWith("Trait") ? "un trait" : null;
      const status = str("status");
      what = kept
        ? `${who ?? "Quelqu'un"} a retiré ${kept} d'${name}`
        : e.memberId || who
          ? `${who ?? "Quelqu'un"} a ${status === "active" ? "accepté" : status === "refused" ? "refusé" : "retiré"} une méthode d'${name}`
          : status === "proposed"
            ? `${name} propose une méthode, un admin doit dire oui`
            : `${name} change de méthode`;
      const now = str("content") ?? "";
      const old = str("before");
      // What someone took away stays away, older rows that still hold it included.
      hero = kept || !now ? null : old ? { t: "diff", key: "Sa méthode", before: old, after: now } : { t: "text", h: "La méthode", icon: "bulb", text: now };
      if (who) facts.push(["Par", who]);
      if (!kept && unit && unit !== 9) facts.push(["Ce que ça touche", METHOD_SCOPE[unit].reaches]);
      if (str("reason")) sections.push({ t: "p", h: "Pourquoi", text: str("reason") ?? "" });
      source = "L'équipe";
      break;
    }
    case "unit_meeting":
      if (who) facts.push(["Appelée par", who]);
      source = "L'équipe";
      break;
    case "access":
    case "site_login":
      if (who) facts.push([e.kind === "access" && data.by ? "Pour" : "Par", who]);
      if (typeof data.by === "string") facts.push(["Par", ctx.names.get(data.by) ?? "un admin"]);
      source = e.kind === "site_login" ? "Site" : "Accès";
      if (who) what = `${e.summary} : ${who}`;
      break;
    case "screen_command":
    case "note_answer":
    case "command":
      if (who) {
        facts.push(["Par", who]);
        what = `${e.summary}, par ${who}`;
      }
      if (str("answer")) sections.push({ t: "p", h: "Réponse", text: str("answer") ?? "" });
      source = e.kind === "command" ? "Discord" : "Site";
      break;
    case "voice":
      source = str("channel") ?? "Vocal";
      if (str("reason")) sections.push({ t: "p", h: "Pourquoi", text: str("reason") ?? "" });
      break;
    case "tidy":
      // The evening tidy went on although the reflection failed.
      if (str("error")) sections.push({ t: "code", h: "Erreur de la réflexion", text: str("error") ?? "" });
      source = "Rangement";
      break;
    case "costs": {
      const num = (k: string) => (typeof data[k] === "number" ? data[k] : null);
      const money = (n: number | null) => (n === null ? "inconnu" : `${n.toFixed(Math.abs(n) < 1 ? 3 : 2).replace(".", ",")} $`);
      const sub = (n: number | null | undefined) => (n === null || n === undefined ? "?" : Number.isInteger(n) ? `${String(n)} $` : `${n.toFixed(2).replace(".", ",")} $`);
      const tz = ctx.timezone ?? "Europe/Paris";
      const at = (k: string, from: Record<string, unknown> = data) => (typeof from[k] === "string" ? new Date(from[k]) : null);
      const clockOf = (d: Date | null) => (d ? hhmm(d, tz) : "?");
      source = "Token Pass · Vercel";
      if (str("pass")) {
        // The pass refused: what answers instead, and until when.
        const month = str("pass") === "pass_month";
        const w = (typeof data.window === "object" && data.window ? data.window : {}) as Record<string, unknown>;
        const wNum = (k: string) => (typeof w[k] === "number" ? w[k] : null);
        facts.push(["Refusé par", month ? "Vercel : 403, mois épuisé" : "Vercel : 429, fenêtre de 5 h pleine"]);
        if (!month && at("startedAt", w)) facts.push(["Fenêtre", `${clockOf(at("startedAt", w))} → ${clockOf(at("endsAt", w))}, pleine à ${hhmm(e.createdAt, tz)}`]);
        if (!month && wNum("limitUsd")) facts.push(["Utilisé dans la fenêtre", `${sub(wNum("usedUsd"))} sur ${sub(wNum("limitUsd"))} (Vercel, dernier relevé)`]);
        if (str("fallback")) facts.push(["À la place", routeLabel(str("fallback") ?? "")]);
        if (Array.isArray(data.tasks)) facts.push(["Tâches touchées", (data.tasks as string[]).map((t) => TASK_LABEL[t] ?? t).join(", ")]);
        facts.push(["Retour prévu", month ? (at("until")?.toLocaleString("fr-FR", { timeZone: tz, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) ?? "?") : clockOf(at("until"))]);
        if (str("error")) hero = { t: "text", h: "Le message de Vercel", icon: "chat", text: str("error") ?? "" };
        break;
      }
      if (str("back")) {
        facts.push(["En pause depuis", clockOf(at("pausedAt"))], ["Appels en secours", String(num("fallbacks") ?? 0)], ["Secours, sur le crédit OpenRouter", money(num("fallbackCostUsd"))]);
        break;
      }
      if (str("alert")) {
        facts.push(["Utilisé", `${sub(num("usedUsd"))} sur ${sub(num("limitUsd"))} (Vercel)`]);
        if (at("endsAt")) facts.push([str("alert")?.startsWith("month") ? "Retour du mois" : "Fin de la fenêtre", at("endsAt")?.toLocaleString("fr-FR", { timeZone: tz, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) ?? ""]);
        sections.push({ t: "p", h: "Ensuite", text: "Quand le pass refuse, mes chaînes passent au maillon suivant (DeepSeek chez OpenRouter, payé sur le crédit OpenRouter) jusqu'à la fin de la fenêtre ou du mois." });
        break;
      }
      if (str("version")) {
        facts.push(["Nouvelle version", str("version") ?? ""], ["J'utilise", str("pinned") ?? ""]);
        sections.push({ t: "p", h: "Ensuite", text: "Rien ne change tout seul : elle passe au banc, puis une PR change mes chaînes." });
        source = "Vercel · liste des modèles";
        break;
      }
      facts.push(["OpenRouter", money(num("openrouterUsd"))], ["Comptés", money(num("countedUsd"))], ["Écart", money(num("gapUsd"))]);
      if (num("balanceUsd") !== null) facts.push(["Solde", money(num("balanceUsd"))]);
      const pass = (typeof data.pass === "object" && data.pass ? data.pass : null) as { vercelUsd?: number | null; countedUsd?: number; calls?: number } | null;
      if (pass) facts.push(["Token Pass (Vercel)", pass.vercelUsd === null || pass.vercelUsd === undefined ? "nouveau mois" : money(pass.vercelUsd)], ["Token Pass comptés", `${money(pass.countedUsd ?? 0)} · ${String(pass.calls ?? 0)} appels`]);
      sections.push({ t: "p", h: "Comment", text: "Ce que la clé OpenRouter a dépensé ce jour-là (jour UTC, comme OpenRouter), contre la somme de mes appels OpenRouter sur la même plage. Un écart vient d'appels coupés avant leur réponse, ou d'appels faits avec la même clé hors du bot." });
      if (pass) sections.push({ t: "p", h: "Le Token Pass", text: "Ce que le compte du pass a perdu ce jour-là chez Vercel, en dollars de l'abonnement, contre ce que chacun de mes appels par le pass a pris (vérifié auprès de Vercel)." });
      source = pass ? "OpenRouter · Vercel" : "Mes comptes";
      break;
    }
    case "catch_up":
      source = `#${str("channel") ?? "salon"}`;
      if (who) facts.push(["Par", who]);
      break;
  }
  return single(`ev:${e.id}`, e.createdAt, kind, what, source, sections, hero, facts.length ? facts : null);
}

/** The list: each affair without its detail. */
export function journalList(affairs: JournalAffair[]): JournalRow[] {
  return affairs.map((a) => ({
    key: a.key,
    at: a.at,
    kind: a.kind,
    unit: a.unit,
    what: a.what,
    source: a.source,
    costUsd: a.costUsd,
    passUsd: a.passUsd,
    via: a.via,
    private: a.private,
    messageId: a.messageId,
    discord: a.discord,
    ...(a.origin ? { origin: a.origin } : {}),
    steps: a.steps.map((s) => ({ kind: s.kind, what: s.what })),
  }));
}

/**
 * Which of these exchanges hold something said in a DM closed to this viewer: a message or a fragment by its identifier, or
 * words the day leaves out. A message that is gone without a trace only counts beside a private conversation.
 */
async function closedExchanges(db: Database, build: Build, texts: string[]): Promise<Set<number>> {
  const found = texts.map((t) => ({ messages: [...t.matchAll(/#(\d{17,20})\b/g)].map((m) => m[1] ?? ""), refs: [...t.matchAll(/#([0-9A-HJKMNP-TV-Z]{6})\b/g)].map((m) => m[1] ?? "") }));
  const [messages, facts] = await Promise.all([closedMessages(db, found.flatMap((f) => f.messages)), closedFacts(db, { refs: found.flatMap((f) => f.refs) })]);
  return new Set(texts.flatMap((t, i) => {
    const owners = (found[i]?.messages ?? []).flatMap((id) => messages.get(id) ?? []).filter((owner) => owner !== "" || t.includes("#message privé"));
    const shut = !opens(owners, build.viewerId) || (found[i]?.refs ?? []).some((ref) => !opens(facts.get(ref), build.viewerId)) || build.hidden.some((h) => t.includes(h));
    return shut ? [i] : [];
  }));
}

/** One affair whole: its steps, and what the models received and gave back when the viewer may read it. */
export async function journalAffair(db: Database, build: Build, key: string): Promise<JournalAffair | null> {
  const affair = build.affairs.find((a) => a.key === key);
  if (!affair) return null;
  if (!build.rawAllowed.has(key)) return affair;
  const ids = build.usageIds.get(key) ?? [];
  const exchanges = await exchangesFor(db, ids);
  if (!exchanges.length) return affair;
  const raw: JournalSection[] = [];
  const words = exchanges.map((x) => [x.request === null ? "" : rawRequest(x.request), rawSteps(x.steps), ...x.steps.map((s) => s.reasoning ?? ""), x.errorBody ?? ""].join("\n"));
  const closed = await closedExchanges(db, build, words);
  for (const [i, x] of exchanges.entries()) {
    if (closed.has(i)) {
      raw.push({ t: "p", h: "Ce que le modèle a reçu et renvoyé", text: "Il y a dedans des MP devenus privés : je ne le montre pas." });
      continue;
    }
    if (x.request !== null) raw.push({ t: "raw", h: "Ce que le modèle a reçu", text: rawRequest(x.request) });
    const out = rawSteps(x.steps);
    if (out) raw.push({ t: "raw", h: "Ce que le modèle a renvoyé", text: out });
    if (x.errorBody) raw.push({ t: "raw", h: "Ce que le fournisseur a répondu", text: x.errorBody });
    const reasoning = x.steps.map((s) => s.reasoning).filter(Boolean).join("\n\n");
    if (reasoning) raw.push({ t: "raw", h: "Ce que le modèle a pensé", text: reasoning });
  }
  // The raw blocks go with the main step, last but for a task, which ends after it.
  const main = build.rawStep.get(key) ?? affair.steps.length - 1;
  const steps = affair.steps.map((s, i) => (i === main ? { ...s, sections: [...s.sections, ...raw] } : s));
  return { ...affair, steps };
}
