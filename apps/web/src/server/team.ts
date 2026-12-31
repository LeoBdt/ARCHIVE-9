import { BUDGET_TASKS, type Budgets, routeLabel, tallyTidy, TIDY_BUDGET_USD, UNIT_CAPS, UNIT_IDS, unitOfCall, WITHHELD_MARK, type PublishedRead, type UnitId, type UnitJob } from "@archive-9/core";
import { aiCostSince, blockedBots, journalRows, memberCards, namesFor, readBotState, readBotStateKey, settingBefore, summaryCounts, type Database, type JournalRows } from "@archive-9/db";
import type { TeamNow, TeamUnit, TeamView, TeamWork } from "../client/team-types.ts";
import { buildJournal, canRead, lookedWhat, modelOf, namedInRows, unitIn, type JournalContext } from "./journal.ts";
import type { ModelsState } from "./pass.ts";
import { heldMeeting, journalLife, namedInLife } from "./unit-life.ts";

const DAY_MS = 24 * 60 * 60_000;
const HALF_HOUR = 30 * 60_000;
/** Same as « En attente »: the jobs publish at every pass, one each 5 minutes. */
const OFFLINE_MS = 30 * 60_000;

type Usage = JournalRows["usage"][number];
type Decision = JournalRows["decisions"][number];
type Works = Omit<TeamWork, "day">[];

const s = (n: number) => (n > 1 ? "s" : "");
const count = (n: number, one: string, many = `${one}s`) => `${String(n)} ${n > 1 ? many : one}`;
const field = (value: unknown, key: string): string => {
  const v = typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
  return typeof v === "string" ? v : "";
};
const host = (url: string) => URL.parse(url)?.hostname.replace(/^www\./, "") ?? url;
const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? null;

/** Whose chain says the model when nothing ran. */
const CHAIN: Partial<Record<UnitId, string>> = { 1: "triage", 2: "analysis", 3: "analysis", 4: "analysis", 6: "vision", 9: "reply" };

const HEALTH: Record<string, string> = { myHealth: "Santé regardée", whyDidI: "Raisons d'une réponse relues", queryMyDatabase: "Base interrogée" };

/** When enough of the last 24 h's spending gets old for the total to go back under the cap. */
export function freeAt(calls: { createdAt: Date; costUsd: number | null }[], capUsd: number): Date | null {
  let left = calls.reduce((sum, c) => sum + (c.costUsd ?? 0), 0);
  if (left < capUsd) return null;
  for (const c of [...calls].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    left -= c.costUsd ?? 0;
    if (left < capUsd) return new Date(c.createdAt.getTime() + DAY_MS);
  }
  return null;
}

/** What each unit did, from the journal's rows. Same rule as the journal: a conversation the viewer can't read only shows its outcome. */
export function teamUnits(rows: JournalRows, blocked: Awaited<ReturnType<typeof blockedBots>>, ctx: JournalContext, extra: { summaries: { total: number; stale: number }; version: string | null }): Pick<TeamUnit, "id" | "works" | "figures" | "model" | "passUsd">[] {
  const { affairs, tidied, taskOf } = buildJournal(rows, ctx);
  const works = Object.fromEntries(UNIT_IDS.map((id) => [id, [] as Works])) as Record<UnitId, Works>;
  const add = (unit: UnitId, at: Date | string, what: string, key: string | null, bad = false) => works[unit].push({ at: typeof at === "string" ? at : at.toISOString(), what, key, ...(bad ? { bad } : {}) });
  const place = (d: Pick<Decision, "guildId" | "channelId"> & { channelName?: string | null }) => (d.guildId === null ? "en MP" : `dans ${d.channelName?.startsWith("🔊") ? d.channelName : `#${d.channelName ?? ctx.channelNames.get(d.channelId) ?? "salon"}`}`);
  const hidden = (d: Pick<Decision, "guildId">) => (d.guildId === null ? "en MP" : "dans un salon privé");

  const runs = Map.groupBy(rows.usage, (u) => u.runId);
  const decisionByRun = new Map(rows.decisions.flatMap((d) => (d.runId ? [[d.runId, d] as const] : [])));
  const answered = (d: Decision) => !d.runId || !runs.has(d.runId) || (runs.get(d.runId) ?? []).some((u) => u.task === "reply");

  // 1: every message sorted, with the reason it gave.
  const sorted = [...runs].flatMap(([runId, list]) => {
    const calls = list.filter((u) => u.task === "triage");
    const main = calls.find((u) => u.status === "ok") ?? calls.at(-1);
    return main ? [{ runId, main, calls, d: decisionByRun.get(runId) }] : [];
  });
  for (const { runId, main, d } of sorted) {
    const key = `run:${runId}`;
    if (main.status !== "ok") add(1, main.createdAt, "Tri en panne : aucun modèle n'a pu juger", key, true);
    else if (!d || !canRead(d, ctx)) add(1, main.createdAt, d ? `Message trié ${hidden(d)}` : "Message trié", key);
    else {
      const why = d.details?.triage?.reason ?? d.reason;
      add(1, main.createdAt, `${d.addressed ? "Pour" : "Pas pour"} ARCHIVE-9${why ? ` : ${why}` : ""}`, key);
    }
  }
  for (const b of blocked) add(1, b.createdAt, canRead(b, ctx) ? `${b.authorName ?? "Un bot"} laissé sans réponse ${place(b)} : trop de réponses d'affilée entre bots` : "Un bot laissé sans réponse : trop de réponses d'affilée entre bots", null);

  // What came with a conversation: replies, welcomes, lookups, files.
  let pages = 0;
  let searches = 0;
  let fruitless = 0;
  let made = 0;
  for (const d of rows.decisions) {
    const key = d.runId && runs.has(d.runId) ? `run:${d.runId}` : `dec:${d.id}`;
    const open = canRead(d, ctx);
    const who = d.authorName ?? "quelqu'un";
    const steps = d.details?.steps ?? [];
    if (d.messageId.startsWith("voice:")) {
      const ref = /^fragment (?:lu|repris) : (#\w+)/.exec(d.details?.context?.find((c) => c.startsWith("fragment ")) ?? "")?.[1];
      const room = (d.channelName ?? "un salon").replace(/^🔊 /, "");
      if (!open) add(7, d.createdAt, d.outcome === "replied" ? "Accueil en vocal" : "Accueil resté sans voix", key, d.outcome !== "replied");
      else if (d.outcome === "replied") add(7, d.createdAt, `${who} dans « ${room} »${ref ? `, avec ${ref}` : ", sans fragment"}`, key);
      else add(7, d.createdAt, `« ${room} » : ${d.reason ?? `${who} arrive, mais pas de voix`}`, key, true);
      continue;
    }
    const unit = unitIn(d);
    if (unit) {
      const said = Boolean(d.details?.sent);
      // Before 4 could talk, it only reacted: nothing sent, and nothing about it.
      const reacted = unit === 4 && d.details?.sent === undefined && d.reason !== "aucun modèle disponible";
      add(unit, d.createdAt, `${said ? "Réponse" : reacted ? "Réaction" : "Pas de réponse"} ${open ? `à ${who} ${place(d)}` : hidden(d)}`, key, !said && !reacted);
    } else if (d.outcome !== "ignored" && answered(d)) {
      const silence = steps.find((x) => x.tool === "staySilent")?.summary ?? d.reason;
      if (!open) add(9, d.createdAt, `${d.outcome === "silent" ? "Silence" : d.outcome === "reacted" ? "Réaction" : "Réponse"} ${hidden(d)}`, key);
      else if (d.outcome === "replied") add(9, d.createdAt, `Réponse à ${who} ${place(d)}`, key);
      else if (d.outcome === "reacted") add(9, d.createdAt, `Réaction ${steps.filter((x) => x.tool === "addReaction").map((x) => x.summary).join(" ")} au message de ${who} ${place(d)}`.replace("  ", " "), key);
      else if (d.outcome === "offline") add(9, d.createdAt, `Réponse toute faite à ${who} ${place(d)} : aucun modèle disponible`, key, true);
      else add(9, d.createdAt, `Silence ${place(d)}${silence ? ` : ${silence}` : ""}`, key);
    }
    // Only a private DM's come with their answer: the others are told on their own below.
    for (const u of (runs.get(d.runId ?? "") ?? []).filter((x) => x.task === "vision" && x.status === "ok")) add(6, u.createdAt, `${lookedWhat(u.detail)} pour une réponse ${hidden(d)}`, key);
    for (const step of steps) {
      const refusal = field(step.output, "refused");
      if (step.tool === "searchWeb") {
        const found = field(step.output, "results").match(/^\d+\. .*\nhttps?:/gm)?.length ?? 0;
        searches++;
        if (!found) fruitless++;
        const what = `« ${field(step.input, "query") || step.summary} »`;
        add(5, d.createdAt, !open ? `Recherche pour une réponse ${hidden(d)}` : refusal ? `${what} : ${refusal}` : `${what} : ${found ? count(found, "résultat") : "aucun résultat"}`, key, Boolean(refusal));
      } else if (step.tool === "readPage") {
        if (refusal) fruitless++;
        else pages++;
        const site = host(field(step.input, "url") || step.summary);
        add(5, d.createdAt, !open ? `Page lue pour une réponse ${hidden(d)}` : refusal ? `${site} : ${refusal}` : `Page lue : ${site}`, key, Boolean(refusal));
      } else if (step.tool === "makeFile" && field(step.output, "file")) {
        made++;
        add(6, d.createdAt, open ? `${field(step.output, "file")} tiré pour ${who} (${field(step.output, "size")})` : `Fichier tiré pour une réponse ${hidden(d)}`, key);
      } else if (HEALTH[step.tool]) add(8, d.createdAt, open ? `${HEALTH[step.tool] ?? ""} à la demande de ${who}` : `${HEALTH[step.tool] ?? ""} pour une réponse ${hidden(d)}`, key);
    }
  }

  // The rest has its own affair in the journal, already told there.
  for (const a of affairs) {
    const list = runs.get(a.key.slice(4));
    const bad = a.kind === "error";
    const task = taskOf.get(a.key);
    if (task && a.unit !== null) {
      // An order, or the plan's: told once it started, with where it comes from.
      if (!task.startedAt && task.status === "waiting") continue;
      const calls = list?.filter((u) => u.task === "web") ?? [];
      searches += calls.filter((u) => u.detail === "searchWeb").length;
      pages += calls.filter((u) => u.detail === "readPage" && u.status === "ok").length;
      fruitless += calls.filter((u) => u.status !== "ok").length;
      const words = a.private || bad ? undefined : tidied.get(a.key);
      const from = a.origin ? `, ${a.origin.text.charAt(0).toLowerCase()}${a.origin.text.slice(1)}` : "";
      add(a.unit, a.at, `${words ? `${a.what.replace("Rangement : ", "Dossier de ")} : ${words}` : a.what}${from}`, a.key, bad);
      continue;
    }
    // A meeting, a method, or a unit's own words outside a conversation.
    if (a.unit !== null && (a.kind === "meeting" || a.kind === "method" || (a.source === "L'équipe" && a.key.startsWith("run:")))) {
      add(a.unit, a.at, a.what, a.key, bad);
      continue;
    }
    if (a.unit === null || a.key.startsWith("dec:") || (list && decisionByRun.has(a.key.slice(4)))) continue;
    if (a.unit === 6) {
      const detail = list?.[0]?.detail ?? "";
      add(6, a.at, bad ? `${detail.startsWith("fichier") ? "Fichier" : "Image"} illisible, aucun modèle n'a répondu` : lookedWhat(detail), a.key, bad);
    } else if (a.unit === 3) {
      if (a.key.startsWith("tidy:")) continue;
      const words = tidied.get(a.key);
      add(3, a.at, words && !bad ? `${a.what.replace("Rangement : ", "Dossier de ")} : ${words}` : a.what, a.key, bad);
    } else if (a.unit === 4) {
      const card = a.steps.flatMap((x) => x.sections).find((x) => x.t === "list" && x.h === "Sa carte");
      const lines = card?.t === "list" ? card.items.length : 0;
      add(4, a.at, `${a.what}${lines ? `, ${count(lines, "ligne")} de carte` : ""}`, a.key, bad);
    } else if (a.unit === 1 || a.unit === 2 || a.unit === 7 || a.unit === 8 || a.kind === "reflection" || a.kind === "status" || bad) add(a.unit, a.at, a.what, a.key, bad);
  }

  const outcome = (o: string) => String(rows.decisions.filter((d) => d.outcome === o && !d.messageId.startsWith("voice:") && answered(d)).length);
  const welcomes = rows.decisions.filter((d) => d.messageId.startsWith("voice:"));
  const calls = (unit: UnitId) => rows.usage.filter((u) => unitOfCall(u.task, u.detail) === unit);
  const okCalls = (unit: UnitId) => calls(unit).filter((u) => u.status === "ok");
  const starts = (list: Usage[], prefix: string) => list.filter((u) => u.detail?.startsWith(prefix));
  const analysis = okCalls(2);
  const withheld = analysis.reduce((n, u) => n + (Number.parseInt(u.detail?.split(" · ").find((p) => p.includes(WITHHELD_MARK)) ?? "", 10) || 0), 0);
  const learned = affairs.filter((a) => a.unit === 2).flatMap((a) => a.steps).filter((x) => x.kind === "fragment" && x.what.includes(" ajouté au dossier")).length;
  const tally = tallyTidy(rows.operations.filter((o) => o.createdInSpan && (o.run === "nightly" || o.run === "cleanup")).map((o) => ({ op: o.op, status: o.status, merged: o.details.merged?.length ?? 0 })));
  const card = rows.operations.filter((o) => o.createdInSpan && o.op === "field_set" && typeof o.details.field?.by !== "string").length;
  const speed = median(sorted.filter((x) => x.main.status === "ok").map((x) => x.calls.reduce((n, u) => n + u.durationMs, 0)));
  const rescued = [...runs.values()].filter((l) => l.some((u) => u.status !== "ok") && l.at(-1)?.status === "ok").length;
  const errors = rows.events.filter((e) => e.kind === "error").length;
  const n = (value: number, one: string, many = `${one}s`): [string, string] => [String(value), value > 1 ? many : one];
  const forMe = sorted.filter((x) => x.d?.addressed).length;
  const refusedSkills = starts(okCalls(1), "vérification de skill").filter((u) => u.detail !== "vérification de skill : acceptée").length;
  const words = (o: string, one: string): [string, string] => n(Number(outcome(o)), one);
  const figures: Record<UnitId, [string, string][]> = {
    9: [words("replied", "réponse"), words("reacted", "réaction"), n(Number(outcome("silent")), "silence choisi", "silences choisis"), n(rows.versions.filter((v) => v.source === "reflection" || v.source === "midday").length, "réflexion")],
    1: [n(sorted.length, "tri"), [String(forMe), "pour ARCHIVE-9"], n(refusedSkills, "skill refusée", "skills refusées"), [speed === null ? "–" : `${(speed / 1000).toFixed(1).replace(".", ",")} s`, "par tri (médiane)"]],
    2: [n(affairs.filter((a) => a.unit === 2 && a.kind === "analysis").length, "analyse"), n(analysis.reduce((sum, u) => sum + (Number.parseInt(u.detail ?? "", 10) || 0), 0), "message lu", "messages lus"), n(learned, "fragment noté", "fragments notés"), n(withheld, "info écartée", "infos écartées")],
    3: [n(tidied.size, "dossier rangé", "dossiers rangés"), n(tally.removed, "fragment en moins", "fragments en moins"), n(tally.moved, "déplacé"), n(tally.rewritten, "réécrit")],
    4: [n(starts(okCalls(4), "dossier ").length, "rapport réécrit", "rapports réécrits"), n(card, "ligne de carte changée", "lignes de carte changées"), n(extra.summaries.total - extra.summaries.stale, "dossier à jour", "dossiers à jour"), [String(extra.summaries.stale), "en retard"]],
    5: [n(searches + pages, "sortie"), n(searches, "recherche"), n(pages, "page lue", "pages lues"), [String(fruitless), "sans résultat"]],
    6: [n(works[6].length, "pièce"), n(starts(okCalls(6), "image").length, "image ou GIF", "images et GIF"), n(starts(okCalls(6), "fichier").length, "fichier lu", "fichiers lus"), n(made, "fichier tiré", "fichiers tirés")],
    7: [n(welcomes.filter((d) => d.outcome === "replied").length, "accueil"), n(new Set(welcomes.map((d) => d.authorId)).size, "personne"), [String(welcomes.filter((d) => d.outcome !== "replied").length), "sans voix"], n(new Set(welcomes.map((d) => d.channelId)).size, "salon")],
    8: [n(works[8].length, "contrôle"), n(errors, "erreur"), n(rescued, "panne rattrapée", "pannes rattrapées"), [extra.version?.replace(/ \(.*$/, "") ?? "–", "version en route"]],
  };

  return UNIT_IDS.map((id) => {
    const last = okCalls(id).at(-1);
    return {
      id,
      works: works[id].sort((a, b) => b.at.localeCompare(a.at)).map((w) => ({ ...w, day: dayIn(w.at, ctx.timezone) })),
      figures: figures[id],
      model: last ? modelOf(last) : null,
      passUsd: calls(id).reduce((sum, u) => sum + (u.passDebitUsd ?? 0), 0),
    };
  });
}

const dayIn = (at: string, timezone = "Europe/Paris") => new Date(at).toLocaleDateString("sv-SE", { timeZone: timezone });

/** « L'équipe »: what each of the nine did in the last 48 half hours. */
export async function teamView(db: Database, ctx: Omit<JournalContext, "names">, caps: Budgets, version: string | null): Promise<Omit<TeamView, "units"> & { units: Omit<TeamUnit, "life">[] }> {
  const now = Date.now();
  // Whole half hours, the running one included.
  const from = new Date((Math.floor(now / HALF_HOUR) - 47) * HALF_HOUR);
  const keys = [...new Set(Object.values(UNIT_CAPS).map((c) => c.key))];
  const [rows, blocked, summaries, models, spent] = await Promise.all([
    journalRows(db, from, new Date(now + 60_000)),
    blockedBots(db, from),
    summaryCounts(db),
    readBotStateKey<ModelsState>(db, "models"),
    Promise.all(keys.map(async (k) => [k, await aiCostSince(db, BUDGET_TASKS[k], new Date(now - DAY_MS))] as const)).then((list) => new Map(list)),
  ]);
  const life = await journalLife(db, rows, from, new Date(now + 60_000));
  const names = await namesFor(db, [...namedInRows(rows), ...namedInLife(life)]);
  const units = teamUnits(rows, blocked, { ...ctx, names, life }, { summaries, version });
  const tidySpent = rows.usage.filter((u) => u.detail?.startsWith("rangement ")).reduce((sum, u) => sum + (u.costUsd ?? 0), 0);
  return {
    from: from.toISOString(),
    units: units.map((u) => {
      const cap = UNIT_CAPS[u.id];
      const spentUsd = cap ? (spent.get(cap.key) ?? 0) : 0;
      const chain = models?.chains.find((c) => c.task === CHAIN[u.id])?.models[0];
      return {
        ...u,
        model: u.model ?? (chain ? routeLabel(chain) : null),
        cap: cap
          ? { label: cap.label, spentUsd, capUsd: caps[cap.key], stops: cap.stops, freeAt: spentUsd >= caps[cap.key] ? (freeAt(rows.usage.filter((c) => BUDGET_TASKS[cap.key].includes(c.task)), caps[cap.key])?.toISOString() ?? null) : null }
          : u.id === 3
            ? { label: "Rangement, par soir", spentUsd: tidySpent, capUsd: TIDY_BUDGET_USD, stops: false, freeAt: null }
            : null,
      };
    }),
  };
}

interface Published {
  units?: { jobs?: UnitJob[]; accounts?: UnitId[] };
  jobs?: { step: string | null; stepSince: string | null; reading?: PublishedRead[] | null };
  voice?: { channelId: string | null; channel: string | null; people?: number };
  catchup?: { phase: string; channel: string; analysed: number; total: number; analysingSince?: string | null; startedAt: string };
}

/** Who works on what right now, in words. A place the viewer can't read stays unnamed, and so does whoever wrote there. */
export async function teamNow(db: Database, ctx: Omit<JournalContext, "names">, paused: boolean): Promise<TeamNow> {
  const now = new Date();
  const [state, pause, meeting] = await Promise.all([readBotState(db), paused ? settingBefore(db, "paused", now) : null, heldMeeting(db)]);
  const of = <K extends keyof Published>(key: K) => (state[key]?.value ?? undefined) as Published[K];
  const seen = state.jobs?.updatedAt ?? null;
  const base = { now: now.toISOString(), pausedSince: paused ? (pause?.createdAt ?? now).toISOString() : null };
  if (seen && seen.getTime() < now.getTime() - OFFLINE_MS) return { ...base, offlineSince: seen.toISOString(), jobs: [], accounts: [], meeting: null };

  const published = of("units")?.jobs ?? [];
  const cards = await memberCards(db, [...new Set(published.flatMap((j) => j.memberId ?? []))]);
  const jobs: TeamNow["jobs"] = published.map((j) => ({ unit: j.unit, since: j.since, what: wordsOf(j, ctx, (id) => cards.get(id)?.name ?? "quelqu'un") }));

  const passes = of("jobs");
  const since = passes?.stepSince ?? now.toISOString();
  if (passes?.step === "analyse") {
    const reads = passes.reading ?? [];
    const messages = reads.reduce((sum, r) => sum + r.count, 0);
    jobs.push({ unit: 2, since, what: reads.length ? `Lit ${count(reads.length, "conversation")}, ${count(messages, "message")}` : "Cherche ce qu'il y a à lire" });
  }
  if (passes?.step === "réflexion") jobs.push({ unit: 9, since, what: "Écrit sa réflexion" });
  const catchUp = of("catchup");
  if (catchUp?.phase === "analyse") jobs.push({ unit: 2, since: catchUp.analysingSince ?? catchUp.startedAt, what: `Rattrape #${catchUp.channel}, ${String(catchUp.analysed)} message${s(catchUp.analysed)} sur ${String(catchUp.total)}` });
  const voice = of("voice");
  if (voice?.channelId) {
    const open = ctx.open.has(voice.channelId) || ctx.viewer.isAdmin;
    jobs.push({ unit: 7, since: state.voice?.updatedAt.toISOString() ?? base.now, what: open && voice.channel ? `En vocal, « ${voice.channel} »${voice.people ? `, ${count(voice.people, "personne")}` : ""}` : "En vocal" });
  }
  // All nine sit at it; one that also works shows its work.
  if (meeting) {
    const busy = new Set(jobs.map((j) => j.unit));
    for (const unit of UNIT_IDS) if (!busy.has(unit)) jobs.push({ unit, since: meeting.startedAt.toISOString(), what: unit === 9 ? "Mène la réunion" : "En réunion" });
  }
  return { ...base, offlineSince: null, jobs: jobs.sort((a, b) => b.since.localeCompare(a.since)), accounts: [9, ...(of("units")?.accounts ?? [])], meeting: meeting?.id ?? null };
}

function wordsOf(j: UnitJob, ctx: Omit<JournalContext, "names">, name: (id: string) => string): string {
  const dm = j.guildId === null;
  const open = !dm && j.channelId !== undefined && (ctx.open.has(j.channelId) || ctx.viewer.isAdmin);
  const place = dm ? "en MP" : open ? `dans #${ctx.channelNames.get(j.channelId ?? "") ?? "salon"}` : "dans un salon privé";
  const who = j.memberId ? name(j.memberId) : "quelqu'un";
  switch (j.kind) {
    case "triage":
      return `Trie un message ${open ? `de ${who} ` : ""}${place}`;
    case "reply":
      return `Répond ${open ? `à ${who} ` : ""}${place}`;
    case "search":
      return `Cherche sur le web pour une réponse ${place}`;
    case "page":
      return `Lit une page pour une réponse ${place}`;
    case "look":
      return (j.count ?? 1) > 1 ? `Regarde ${String(j.count)} images ou fichiers` : "Regarde une image ou un fichier";
    case "tidy":
      return `Range le dossier de ${who}${j.of && j.of > 1 ? `, ${String(j.index ?? 1)} sur ${String(j.of)}` : ""}`;
    case "report":
      return `Relit le dossier de ${who}`;
    case "changelog":
      return "Écrit les notes de version";
  }
}
