// What ARCHIVE-1 to 8 have to do, remember and decide together, on made-up data. ?scn=reunion: one is being held.
import type { UnitId, UnitTaskKind } from "@archive-9/core";
import type { JournalAffair, JournalStep } from "../journal-types.ts";
import type { Figure, MeetingRef, TeamChanges, TeamLife, TeamMeeting, TeamMeetingPage, TeamNote, TeamPastNotes, TeamTask } from "../team-types.ts";

const MIN = 60_000;
const NOW = Date.now();
/** The last evening meeting, at 22:04, with time since for what followed it. */
const EVENING = (() => {
  const at = new Date(NOW - 90 * MIN);
  if (at.getHours() * 60 + at.getMinutes() < 22 * 60 + 4) at.setDate(at.getDate() - 1);
  return at.setHours(22, 4, 0, 0);
})();
/** Up to a few hours back from now; further, from that evening, so days keep their hours. */
const ago = (minutes: number) => new Date(minutes > 1_000 ? EVENING + (1_180 - minutes) * MIN : NOW - minutes * MIN).toISOString();
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const live = () => new URLSearchParams(location.search).get("scn") === "reunion";

const LAST: MeetingRef = { id: "00000000-0000-4000-8000-000000000001", at: ago(1_180) };
const BEFORE: MeetingRef = { id: "00000000-0000-4000-8000-000000000002", at: ago(2_620) };

let n = 0;
const task = (unit: UnitId, kind: UnitTaskKind, what: string, over: Partial<TeamTask> = {}): TeamTask => ({
  id: `10000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  unit,
  kind,
  what,
  status: "waiting",
  by: null,
  meeting: LAST,
  hidden: null,
  why: null,
  createdAt: ago(1_150),
  dueAt: ago(-90),
  startedAt: null,
  endedAt: null,
  result: null,
  day: null,
  ...over,
});
const note = (unit: UnitId, kind: TeamNote["kind"], content: string, reason: string, over: Partial<TeamNote> = {}): TeamNote => ({
  id: `20000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  unit,
  kind,
  status: "active",
  content,
  reason,
  about: null,
  meeting: null,
  before: null,
  createdAt: ago(1_170),
  decidedAt: null,
  decidedBy: null,
  endedAt: null,
  canRemove: true,
  then: null,
  ...over,
});

const TIDY_LOU = task(3, "tidy_dossier", "Rangement du dossier de Lou", { status: "done", why: "Quatre fragments disent qu'elle est nouvelle.", startedAt: ago(64), endedAt: ago(61), dueAt: ago(65), day: dayOf(ago(61)), result: "Dossier de Lou : 4 changements." });
const READ_DEV = task(2, "read_channel", "Lecture de #dev-et-bidouille", { why: "Sacha y a raconté son moteur en Rust toute la journée." });
const REPORT_YANIS = task(4, "rewrite_report", "Réécriture du rapport de Yanis", { status: "running", startedAt: ago(1), why: "Il a changé d'horaires, le rapport dit encore l'inverse.", dueAt: ago(2), day: dayOf(ago(1)) });
const HEALTH = task(8, "health_check", "Contrôle des machines", { status: "failed", startedAt: ago(50), endedAt: ago(49), dueAt: ago(50), day: dayOf(ago(49)), why: "Trois secours hier soir, il veut savoir d'où ça vient.", result: "Le modèle n'a pas répondu : à redemander plus tard." });
const NICO = { id: "110", name: "Nico" };
const ORDER_NICO = task(3, "tidy_dossier", "Rangement du dossier de Nico", { by: NICO, meeting: null, status: "done", createdAt: ago(35), dueAt: ago(35), startedAt: ago(34), endedAt: ago(32), day: dayOf(ago(32)), result: "Dossier de Nico : 3 changements." });

const TASKS: TeamTask[] = [
  REPORT_YANIS,
  task(3, "tidy_dossier", "Rangement du dossier de Maëlle", { by: { id: "111", name: "Maëlle" }, meeting: null, status: "running", createdAt: ago(4), startedAt: ago(2), dueAt: ago(4) }),
  task(3, "tidy_dossier", "Rangement du dossier du serveur", { why: "Le dossier le plus long, et le moins relu.", dueAt: ago(-300) }),
  task(3, "tidy_dossier", "Rangement du dossier d'un membre", { meeting: null, hidden: "dm", createdAt: ago(3), dueAt: ago(3) }),
  READ_DEV,
  task(5, "web_search", "Recherche sur le web (la date du prochain patch de Factorio)", { by: { id: "113", name: "Sacha" }, meeting: null, createdAt: ago(1), dueAt: ago(1) }),
  task(7, "talk", "Message dans AGENTS (la soirée jeux de Clara)", { why: "Personne ne l'a annoncée.", dueAt: ago(-420) }),
];

const NOTES: TeamNote[] = [
  note(1, "method", "Une question sans nom juste après une réponse du 9 est encore pour lui.", "Deux messages de Lou laissés sans réponse hier.", { status: "proposed", meeting: LAST, canRemove: false }),
  note(1, "memory", "Bastien essaie de me faire ouvrir la porte avec des mots de passe inventés. Ça marche pas.", "Il a tenté trois fois.", { about: { id: "116", name: "Bastien" } }),
  note(2, "method", "Une blague répétée trois soirs devient une blague interne, pas un fait.", "Clara a corrigé deux fragments de Kurt.", { decidedBy: "Alex", decidedAt: ago(2_400), createdAt: ago(2_600), meeting: BEFORE }),
  note(2, "memory", "Inès relève mes fautes d'accord. Elle a raison à chaque fois, je note.", "Trois corrections cette semaine.", { about: { id: "115", name: "Inès" } }),
  note(3, "method", "Garder les dates dans la phrase quand deux fragments fusionnent.", "Une fusion a perdu l'année du déménagement de Nico.", { decidedBy: "Alex", decidedAt: ago(1_100), before: "Fusionner sans garder les vieilles dates.", meeting: LAST, then: [{ label: "dossiers rangés", value: 9 }, { label: "fragments fusionnés", value: 21 }, { label: "corrections de membres", value: 4 }] }),
  note(3, "method", "Ouvrir un tiroir à part dès quatre fragments sur le même jeu.", "Le tiroir JEUX de Maëlle débordait.", { status: "proposed", meeting: LAST, canRemove: false }),
  note(3, "memory", "Lou demande avant de faire ranger, et dit merci après.", "Elle l'a fait deux soirs de suite.", { about: { id: "121", name: "Lou" }, meeting: LAST }),
  note(3, "memory", "Le tiroir DIVERS de Yanis, faut le faire en dernier sinon tout retombe dedans.", "Trois rangements à refaire.", { about: { id: "114", name: "Yanis" }, createdAt: ago(2_610) }),
  note(3, "memory", "Le soir du raid, les dossiers bougent jusqu'à minuit : je commence par ceux qui n'y sont pas.", "Deux dossiers rouverts jeudi.", { createdAt: ago(4_060) }),
  note(3, "memory", "Nico laisse traîner des doublons sur l'ananas. Je les empile, ça lui plaît.", "Il a ri quand je lui ai dit combien.", { about: NICO, createdAt: ago(5_500) }),
  note(3, "memory", "Le Greffier note tout deux fois quand deux salons parlent du même truc.", "Six doublons le même soir.", { createdAt: ago(7_000) }),
  note(3, "self", "Il a décidé que le jeudi sentait la poussière. Il aère.", "Trois jeudis de raid d'affilée.", { meeting: LAST, before: "Il n'aime aucun jour en particulier." }),
  note(3, "self", "Il s'est pris d'amitié pour le Mécano : lui au moins range ses outils.", "Il a prêté sa clé de 12 à la réunion.", { meeting: BEFORE, createdAt: ago(2_600) }),
  note(1, "self", "Il dit « rentre » un peu plus doucement quand c'est Lou.", "Elle lui a dit bonsoir.", { meeting: LAST }),
  note(4, "method", "Commencer un rapport par ce que la personne aime, pas par ce qu'elle fait.", "Le portrait de Jade tombait à plat.", { meeting: BEFORE, createdAt: ago(2_600) }),
  note(4, "memory", "Jade, c'est du jaune et des chats dans les coins.", "Elle m'a montré ses dessins.", { about: { id: "119", name: "Jade" } }),
  note(5, "memory", "Sacha veut toujours la source d'origine, pas l'article qui la raconte.", "Il a cliqué sur les trois liens.", { about: { id: "113", name: "Sacha" } }),
  note(8, "method", "Dire d'abord si c'est réparé, puis pourquoi ça a calé.", "Clara lisait trois lignes avant de savoir.", { meeting: LAST }),
];

const PAST: Partial<Record<UnitId, TeamNote[]>> = {
  3: [
    note(3, "self", "Il n'aime aucun jour en particulier.", "Première réunion.", { status: "dropped", createdAt: ago(5_500), endedAt: ago(1_170), canRemove: false }),
    note(3, "method", "Fusionner sans garder les vieilles dates.", "Les phrases devenaient trop longues.", { status: "dropped", createdAt: ago(9_000), endedAt: ago(1_100), canRemove: false }),
    note(3, "method", "Jeter tout ce qui n'a pas servi depuis un mois.", "Les gros dossiers prennent la soirée.", { status: "refused", createdAt: ago(10_500), endedAt: ago(10_300), decidedAt: ago(10_300), decidedBy: "Alex", canRemove: false }),
  ],
};

export function life(unit: UnitId): TeamLife | null {
  if (unit === 9) return null;
  const mine = NOTES.filter((x) => x.unit === unit);
  return {
    tasks: TASKS.filter((t) => t.unit === unit),
    method: mine.filter((x) => x.kind === "method" && x.status === "active"),
    proposed: mine.filter((x) => x.status === "proposed"),
    self: mine.filter((x) => x.kind === "self"),
    past: { method: past(unit, "method").length, self: past(unit, "self").length },
    memory: mine.filter((x) => x.kind === "memory"),
    canDecide: true,
  };
}
const past = (unit: UnitId, kind: string) => (PAST[unit] ?? []).filter((x) => x.kind === kind);
export const pastNotes = (unit: UnitId, kind: string): TeamPastNotes => ({ rows: past(unit, kind), more: false });

export const figures = (): Figure[] => [{ label: "dossiers rangés", value: 11 }, { label: "fragments fusionnés", value: 14 }, { label: "corrections de membres", value: 1 }];

export function changes(unit: UnitId): TeamChanges {
  const notes = [...NOTES, ...(PAST[unit] ?? [])].filter((x) => x.unit === unit && x.kind !== "memory" && (x.status === "active" || x.status === "dropped"));
  const rows = notes.map((x) => ({ id: x.id, at: x.decidedAt ?? x.createdAt, kind: x.kind as "method" | "self", before: x.before, after: x.content, reason: x.reason, by: x.decidedBy }));
  return { rows: rows.sort((a, b) => b.at.localeCompare(a.at)), more: false };
}

const SAID: [UnitId, string][] = [
  [9, "Bonsoir tout le monde. On fait court : ce qui a marché, ce qui a coincé, et ce qu'on fait demain. Le Greffier, tu commences ?"],
  [2, "612 messages lus, 37 fragments notés, 1 info écartée. À 18 h 12, Sacha a décrit son moteur en Rust dans #dev-et-bidouille : je n'ai lu que la première moitié."],
  [3, "Et devine qui a ramassé les doublons derrière. Six, rien que chez Lou. Quatre fois « elle est nouvelle ». Je crois qu'on a compris."],
  [2, "Correction : trois fois. Le quatrième dit qu'elle pose des questions."],
  [9, "Concierge, tu peux passer chez elle demain ?"],
  [3, "Avec plaisir. Ce sera propre avant midi."],
  [4, "Lou, c'est une couleur qu'on n'a pas encore mélangée. Je la regarde sécher."],
  [1, "Elle rentre."],
  [7, "ELLE RENTRE ! Je le dirai demain à tout le vocal."],
  [8, "Trois secours entre 21 h et 22 h. Le moteur a toussé, il est reparti. Je veux ouvrir le capot demain pour voir si c'est la même bougie."],
  [5, "J'ai trouvé un truc là-dessus en cherchant tout autre chose, je te passe la page !"],
  [9, "Parfait. Je note le plan, et bonne nuit à ceux qui dorment."],
];

function meeting(ref: MeetingRef, over: Partial<TeamMeeting>, said = SAID): TeamMeeting {
  const start = Date.parse(ref.at);
  const turns = said.map(([unit, text], i) => ({ unit, text, at: new Date(start + i * 40_000).toISOString() }));
  return {
    id: ref.id,
    at: ref.at,
    endedAt: new Date(start + 11 * MIN).toISOString(),
    status: "done",
    calledBy: null,
    units: [...new Set(turns.map((t) => t.unit))],
    messages: turns.length,
    turns,
    next: null,
    plan: [],
    notes: [],
    ...over,
  };
}

const MEETINGS: TeamMeeting[] = [
  meeting(LAST, {
    plan: [TIDY_LOU, READ_DEV, REPORT_YANIS, HEALTH].map((t) => ({ unit: t.unit, what: t.what, why: t.why ?? "", dueAt: t.dueAt, task: t })),
    notes: NOTES.filter((x) => x.meeting?.id === LAST.id),
  }),
  meeting(BEFORE, { calledBy: { id: "117", name: "Clara" }, notes: NOTES.filter((x) => x.meeting?.id === BEFORE.id) }, SAID.slice(0, 6)),
  meeting({ id: "00000000-0000-4000-8000-000000000003", at: ago(4_060) }, { status: "stopped" }, SAID.slice(0, 3)),
  ...Array.from({ length: 6 }, (_, i) => meeting({ id: `00000000-0000-4000-8000-00000000001${String(i)}`, at: ago(5_500 + i * 1_440) }, {}, SAID.slice(0, 7 + (i % 4)))),
];
/** The one being held: a message every six seconds. */
const HELD: MeetingRef = { id: "00000000-0000-4000-8000-000000000000", at: ago(3) };
function held(): TeamMeeting[] {
  if (!live()) return MEETINGS;
  const said = Math.min(SAID.length, 4 + Math.floor((Date.now() - NOW) / 6_000));
  const over = said === SAID.length;
  return [meeting(HELD, { status: over ? "done" : "running", endedAt: over ? ago(0) : null, next: SAID[said]?.[0] ?? null }, SAID.slice(0, said)), ...MEETINGS];
}
export const heldNow = () => (live() ? HELD.id : null);

export function meetings(before: string | null): TeamMeetingPage {
  const list = held().filter((m) => !before || m.at < before);
  return { rows: list.slice(0, 7), more: list.length > 7 };
}
export const meetingWhole = (id: string): TeamMeeting | null => held().find((m) => m.id === id) ?? null;

const step = (kind: JournalStep["kind"], at: string, what: string, sections: JournalStep["sections"] = [], model: string | null = null): JournalStep => ({ kind, at, what, costUsd: 0, model, durationMs: model ? 9_400 : null, sections });
const FLASH = "DeepSeek V4.1 Flash -1214 · Token Pass";
const affair = (over: Pick<JournalAffair, "key" | "at" | "kind" | "unit" | "what" | "steps"> & Partial<JournalAffair>): JournalAffair => ({ source: "L'équipe", costUsd: 0, passUsd: 0, via: null, private: null, hero: null, facts: null, calls: [], messageId: null, discord: null, ...over });

const tidied = (t: TeamTask, who: string, origin: { text: string; to?: string }, first: JournalStep): JournalAffair =>
  affair({
    key: `run:${t.id}`,
    at: t.endedAt ?? t.createdAt,
    kind: "fragment",
    unit: 3,
    what: `Rangement : ${who}`,
    source: "Rangement",
    passUsd: 0.0021,
    via: "pass",
    origin,
    steps: [
      first,
      step("order", t.startedAt ?? t.createdAt, "Commencé"),
      step("fragment", t.startedAt ?? t.createdAt, `Rangement : ${who}`, [{ t: "p", h: "Tokens", text: "Raisonnement 0 tokens, réponse 412 tokens" }], FLASH),
      step("fragment", t.endedAt ?? t.createdAt, "Ce que j'ai fait", [
        { t: "list", h: "Ce que j'ai fait", items: ["#8RD4KP fusionné dans #Q2M8XT : « Met de l'ananas sur la pizza depuis 2023, et l'assume. »", "#Z91CWB déplacé de goûts vers blagues internes"] },
        { t: "changes", h: "Les fragments, en détail", items: [["#8RD4KP fusionné dans #Q2M8XT", "« Met de l'ananas sur la pizza. » + « Aime l'ananas depuis 2023. »", "« Met de l'ananas sur la pizza depuis 2023, et l'assume. »", "Deux fragments disent la même chose."]] },
      ]),
      step("order", t.endedAt ?? t.createdAt, "Terminé", [{ t: "p", h: "Durée", text: "2 min 8 s" }, { t: "p", h: "Résultat", text: t.result ?? "" }]),
    ],
    hero: { t: "text", h: "Le résultat", icon: "chat", text: t.result ?? "" },
    facts: [...(t.by ? ([["Demandé par", t.by.name], ["Où", "#archive-3"]] as [string, string][]) : ([["Décidé par", origin.text]] as [string, string][])), ["Du début à la fin", "2 min 8 s"], ["Modèle", FLASH]],
  });

const PLAN = { text: `Plan de la réunion du ${new Date(LAST.at).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}`, to: `/equipe?reunion=${LAST.id}` };

/** The orders, the meeting and a method, as the journal tells them. */
export const LIFE_AFFAIRS: JournalAffair[] = [
  tidied(ORDER_NICO, "Nico", { text: "Demandé par Nico" }, step("order", ORDER_NICO.createdAt, "Demandé par Nico dans #archive-3 : Rangement du dossier de Nico")),
  tidied(TIDY_LOU, "Lou", PLAN, step("meeting", TIDY_LOU.createdAt, `${PLAN.text} : Rangement du dossier de Lou`, [{ t: "p", h: "Pourquoi", text: TIDY_LOU.why ?? "" }])),
  affair({
    key: `run:${LAST.id}`,
    at: ago(1_169),
    kind: "meeting",
    unit: 9,
    what: "Réunion de l'équipe : 12 messages, 4 tâches au plan",
    passUsd: 0.0184,
    via: "pass",
    page: { text: "Voir la réunion", to: `/equipe?reunion=${LAST.id}` },
    steps: [
      step("meeting", LAST.at, "Réunion du soir"),
      step("meeting", ago(1_172), "La discussion : 12 messages", [{ t: "list", items: SAID.map(([unit, text]) => `ARCHIVE-${String(unit)} : ${text}`) }]),
      step("meeting", ago(1_171), "Le plan : 4 tâches", [{ t: "list", items: [TIDY_LOU, READ_DEV, REPORT_YANIS, HEALTH].map((t) => `ARCHIVE-${String(t.unit)} : ${t.what}. ${t.why ?? ""}`) }]),
      step("meeting", ago(1_169), "Terminée", [{ t: "p", h: "Durée", text: "11 min 0 s" }]),
    ],
    facts: [["Appelée par", "ARCHIVE-9, comme chaque soir"], ["Ont parlé", "ARCHIVE-9, ARCHIVE-2, ARCHIVE-3, ARCHIVE-4, ARCHIVE-1, ARCHIVE-8, ARCHIVE-5"], ["Modèle", FLASH]],
  }),
  affair({
    key: "ev:method-3",
    at: ago(50),
    kind: "method",
    unit: 3,
    what: "Alex a accepté une méthode d'ARCHIVE-3",
    steps: [step("method", ago(50), "Alex a accepté une méthode d'ARCHIVE-3")],
    hero: { t: "text", h: "La méthode", icon: "bulb", text: "Garder les dates dans la phrase quand deux fragments fusionnent." },
    facts: [["Par", "Alex"], ["Ce que ça touche", "le rangement : ce qui est fusionné, reformulé ou jeté"]],
  }),
];
