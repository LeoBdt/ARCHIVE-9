// Fake server for the mock build: made-up members, fragments and logs, so every page can be browsed without a database.
import { limitsView, messageTokens, planConversation, type PublishedRead } from "@archive-9/core";
import type {
  AccessRow,
  Category,
  DirectView,
  Dossier,
  DossierSummary,
  Esprit,
  Fact,
  FactNature,
  Release,
  Home,
  MessageContext,
  Relations,
  RequestView,
  SearchView,
  SettingsView,
  SkillRevision,
  SkillView,
  SystemView,
  TechniqueView,
  TestersView,
  TrialsView,
  Viewer,
} from "../api.ts";
import { CATEGORIES } from "../archive.ts";
import type { JournalAffair, JournalDay, JournalRow } from "../journal-types.ts";
import type { WaitingView } from "../waiting-types.ts";
import { hubDossier } from "./hub.ts";
import { LIFE_AFFAIRS } from "./life.ts";

const NOW = Date.now();
const min = (n: number) => new Date(NOW - n * 60_000).toISOString();
const hours = (n: number) => min(n * 60);
const days = (n: number) => min(n * 1440);

export const VIEWER: Viewer = { id: "100", name: "Alex", avatar: null, isAdmin: true, isOwner: true, optedOut: false,
  game: {
    door: { href: "/jeu-choix", inside: true, name: "Le jeu", text: "le Royaume en 3D", icon: "keep" },
    ways: [
      { href: "/jeu", name: "Le jeu", text: "la version en ligne", icon: "keep" },
      { href: "/jeu-essai", name: "L'essai", text: "la version en préparation", icon: "wrench" },
      { href: "/jeu-reglages", inside: true, name: "Régler l'essai", text: "ce qui est allumé, qui peut entrer", icon: "sliders" },
    ],
  },
};

interface Person {
  id: string;
  name: string;
  username: string;
  aliases: string[];
  isBot?: boolean;
  tagline: string;
  affinity: number;
  trust: number;
  feeling: string;
  messages: number;
  seen: number;
}

const PEOPLE: Person[] = [
  { id: "100", name: "Alex", username: "alex", aliases: ["le chef"], tagline: "Celui qui m'a branché. Je le surveille aussi.", affinity: 38, trust: 44, feeling: "reconnaissant, un peu méfiant", messages: 6120, seen: 210 },
  { id: "110", name: "Nico", username: "nico.exe", aliases: ["Nicolas", "nicodu13"], tagline: "Défend l'ananas sur la pizza avec une énergie suspecte.", affinity: 31, trust: 36, feeling: "amusé mais un peu sur mes gardes depuis la dernière dispute", messages: 8455, seen: 205 },
  { id: "111", name: "Maëlle", username: "maelle", aliases: ["Mae"], tagline: "Finit tous les jeux à 100 %, même les mauvais.", affinity: 27, trust: 41, feeling: "admiratif", messages: 5210, seen: 198 },
  { id: "112", name: "Kurt", username: "kurtz", aliases: ["Kurtz", "le K"], tagline: "Parle en citations de films que personne n'a vus.", affinity: 12, trust: 22, feeling: "perplexe", messages: 3988, seen: 190 },
  { id: "113", name: "Sacha", username: "sacha_", aliases: [], tagline: "Code en Rust le jour, joue à Factorio la nuit.", affinity: 22, trust: 39, feeling: "curieux", messages: 4410, seen: 176 },
  { id: "114", name: "Yanis", username: "yanis", aliases: ["Yan"], tagline: "Promet de dormir tôt. Ne dort jamais tôt.", affinity: 18, trust: 25, feeling: "attendri", messages: 2970, seen: 160 },
  { id: "115", name: "Inès", username: "ines.b", aliases: [], tagline: "Corrige mes fautes d'accord. J'apprends.", affinity: 24, trust: 47, feeling: "respectueux", messages: 2105, seen: 151 },
  { id: "116", name: "Bastien", username: "bast", aliases: ["Bast", "Bastoche"], tagline: "Essaie de me faire dire des bêtises depuis le premier jour.", affinity: -14, trust: 9, feeling: "sur mes gardes", messages: 3320, seen: 188 },
  { id: "117", name: "Clara", username: "clara", aliases: [], tagline: "Organise les soirées jeux. Personne n'ose être en retard.", affinity: 29, trust: 38, feeling: "content", messages: 1880, seen: 140 },
  { id: "118", name: "Théo", username: "theo", aliases: ["Teo"], tagline: "A un avis sur chaque clavier mécanique.", affinity: 8, trust: 28, feeling: "neutre", messages: 1490, seen: 122 },
  { id: "119", name: "Jade", username: "jadou", aliases: ["Jadou"], tagline: "Dessine des chats sur tout ce qui bouge.", affinity: 20, trust: 33, feeling: "amusé", messages: 990, seen: 98 },
  { id: "120", name: "Hugo", username: "hugo", aliases: [], tagline: "Revient tous les trois mois avec un nouveau projet.", affinity: 3, trust: 18, feeling: "indifférent", messages: 640, seen: 87 },
  { id: "121", name: "Lou", username: "lou", aliases: [], tagline: "Nouvelle. Pose beaucoup de questions sur moi.", affinity: 15, trust: 20, feeling: "intrigué", messages: 212, seen: 12 },
  { id: "122", name: "Malik", username: "malik", aliases: ["Mal"], tagline: "Ne parle qu'en vocal. Je n'ai presque rien sur lui.", affinity: 0, trust: 12, feeling: "curieux", messages: 75, seen: 64 },
  { id: "123", name: "Romane", username: "romane", aliases: [], tagline: "Envoie des mèmes à 3 h du matin.", affinity: 11, trust: 21, feeling: "amusé", messages: 1302, seen: 110 },
  { id: "124", name: "Victor", username: "vic", aliases: ["Vic"], tagline: "M'a demandé de tricher à un quiz. J'ai refusé.", affinity: -22, trust: 6, feeling: "méfiant", messages: 870, seen: 95 },
  { id: "130", name: "Kiwi", username: "kiwi-bot", aliases: [], isBot: true, tagline: "Un bot de musique. On se croise dans #vocal.", affinity: 5, trust: 15, feeling: "indifférent", messages: 2300, seen: 200 },
  { id: "131", name: "Pixou", username: "pixou", aliases: [], isBot: true, tagline: "Un bot de niveaux. Il compte, je retiens.", affinity: 2, trust: 10, feeling: "neutre", messages: 1100, seen: 180 },
];

const byId = new Map(PEOPLE.map((p) => [p.id, p]));
function person(id: string): Person {
  const p = byId.get(id) ?? byId.get("110");
  if (!p) throw new Error(`unknown member ${id}`);
  return p;
}

const CATS: Category[] = Object.entries(CATEGORIES).map(([key, c]) => ({ key, label: c.label, color: c.color }));

const FACT_POOL: [string, FactNature, number, string | null][] = [
  ["identity", "fact", 0.95, null],
  ["games", "fact", 0.9, null],
  ["games", "reported", 0.7, "Maëlle"],
  ["projects", "fact", 0.85, null],
  ["habits", "inference", 0.55, null],
  ["tastes", "fact", 0.9, null],
  ["humor", "probable_joke", 0.4, null],
  ["in_jokes", "fact", 0.8, null],
  ["anecdotes", "reported", 0.65, "Nico"],
  ["relationships", "fact", 0.75, null],
  ["writing_style", "inference", 0.6, null],
  ["tastes", "inference", 0.5, null],
  ["projects", "reported", 0.6, "Sacha"],
  ["other", "fact", 0.7, null],
];

const FACT_TEXT: Record<string, string[]> = {
  identity: ["Vit à Lyon depuis 2022.", "A grandi à Marseille, est parti à Lyon pour ses études en 2022 et dit qu'il y restera tant que le loyer ne double pas, même s'il parle souvent de revenir dans le Sud.", "Étudie l'informatique en alternance."],
  games: ["Joue à Baldur's Gate 3 en mode honneur.", "Lance des parties de Factorio qui durent tout le week-end, avec un tableur pour suivre les ratios de production, et râle quand quelqu'un construit sans respecter son plan de la base principale.", "A plus de 900 heures sur Factorio.", "Déteste les jeux de survie avec une barre de faim."],
  projects: ["Monte un serveur Minecraft modé pour le groupe.", "Écrit un petit moteur de jeu en Rust."],
  habits: ["Se connecte surtout après 23 h.", "Dit « je reviens » puis disparaît deux heures."],
  tastes: ["Met de l'ananas sur la pizza et l'assume.", "N'écoute que des bandes originales de jeux.", "Préfère le thé au café."],
  humor: ["Prétend avoir battu un boss les yeux fermés."],
  in_jokes: ["« Le grand incident du fromage » de mars 2025."],
  anecdotes: ["S'est endormi pendant un raid et a été ressuscité 4 fois."],
  relationships: ["Joue en duo avec Maëlle presque tous les soirs."],
  writing_style: ["Écrit tout en minuscules, sans ponctuation."],
  other: ["A un chat qui s'appelle Pixel."],
};

function factsFor(id: string): Fact[] {
  const p = person(id);
  // Big dossiers like the real ones: full drawers, past the 24 that switch to the ledger.
  const count = p.isBot ? 3 : Math.max(4, Math.min(60, Math.round(p.messages / 150)));
  const used = new Map<string, number>();
  return Array.from({ length: count }, (_, i): (typeof FACT_POOL)[number] => FACT_POOL[i % FACT_POOL.length] ?? ["other", "fact", 0.7, null]).map(([category, nature, confidence, reporter], i) => {
    const k = used.get(category) ?? 0;
    used.set(category, k + 1);
    const texts = FACT_TEXT[category] ?? ["Un détail."];
    return {
      id: `${id}-f${String(i)}`,
      category,
      nature,
      confidence,
      content: texts[k % texts.length] ?? "Un détail.",
      reportedByName: reporter,
      source: i % 3 === 0 ? "message" : null,
      sourceMessageId: i % 2 === 0 ? `m${id}${String(i)}` : null,
      sources: nature === "inference" ? 4 : i % 2 === 0 ? 1 : 0,
      ref: `K${id.slice(-2)}Q${String(i).padStart(2, "0")}`,
      number: i + 1,
      createdAt: days(i * 4 + 1),
      corrected: i === 3 ? { at: days(2), by: p.name, reason: "Ce n'est plus vrai depuis cet été.", before: "Étudie en licence." } : null,
    };
  });
}

function summary(p: Person): DossierSummary {
  return {
    id: p.id,
    name: p.name,
    aliases: p.aliases,
    isBot: Boolean(p.isBot),
    isWebhook: false,
    avatar: null,
    tagline: p.tagline,
    affinity: p.affinity,
    trust: p.trust,
    facts: factsFor(p.id).length,
    messages: p.messages,
    firstSeenAt: days(p.seen),
    changedAt: hours(Number(p.id) % 40),
  };
}

export const dossiers = (): DossierSummary[] => PEOPLE.map(summary);

/** The server's own dossier: Nico's fragments stand in for it. */
export const SERVER_ID = "900";

export function dossier(id: string): Dossier | null {
  if (id === SERVER_ID) {
    const base = dossier("110");
    return base && { ...base, id, name: "Le Royaume", aliases: [], isServer: true, isMine: false, relationship: null, events: [], history: [], card: [], stats: null, tagline: null };
  }
  const p = byId.get(id);
  if (!p) return null;
  const facts = factsFor(p.id);
  const identity = facts.find((f) => f.category === "identity");
  const value = (v: string, note: string | null = null) => [{ value: v, note, refs: identity ? [{ ref: identity.ref, now: identity.ref }] : [], unsure: false, saidAt: days(p.seen - 3), validFrom: days(p.seen - 3), supersededAt: null, by: null, reason: null }];
  const base = (key: string, label: string, values: ReturnType<typeof value> | [] = []) => ({ key, label, periods: [], hidden: false, values });
  const weekly = Array.from({ length: Math.ceil(p.seen / 7) }, (_, i) => ({ week: new Date(NOW - (Math.ceil(p.seen / 7) - 1 - i) * 7 * 86_400_000).toISOString().slice(0, 10), n: Math.round((p.messages / Math.ceil(p.seen / 7)) * (0.6 + ((i * 37) % 10) / 12)) }));
  const generic: Dossier = {
    id: p.id,
    name: p.name,
    aliases: p.aliases,
    isBot: Boolean(p.isBot),
    isWebhook: false,
    erase: null,
    isServer: false,
    avatar: null,
    isMine: p.id === VIEWER.id,
    canEdit: true,
    firstSeenAt: days(p.seen),
    summary: `${p.name} est là depuis ${String(Math.round(p.seen / 30))} mois. ${p.tagline} Je le croise surtout dans #général et #jeux, souvent tard le soir.`,
    tagline: p.tagline,
    summaryAt: days(1),
    messages: p.messages,
    relationship: { affinity: p.affinity, trust: p.trust, feeling: p.feeling, howTheyTreatMe: p.affinity > 10 ? "Me parle comme à un membre du groupe." : "Me teste souvent." },
    facts,
    categories: CATS,
    events: [
      { affinityDelta: 2, trustDelta: 1, reason: "M'a remercié pour un résumé.", sourceMessageId: `m${p.id}1`, createdAt: hours(5) },
      { affinityDelta: -1, trustDelta: 0, reason: "M'a traité de grille-pain.", sourceMessageId: `m${p.id}2`, createdAt: days(2) },
      { affinityDelta: 1, trustDelta: 2, reason: "M'a corrigé avec gentillesse.", sourceMessageId: null, createdAt: days(6) },
    ],
    history: Array.from({ length: 30 }, (_, i) => ({
      day: new Date(NOW - (29 - i) * 86_400_000).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }),
      affinity: Math.round(p.affinity - 8 + (i * 8) / 29 + Math.sin(i) * 2),
      trust: Math.round(p.trust - 5 + (i * 5) / 29),
    })),
    changedAt: hours(3),
    card: [base("first_name", "Prénom", value(p.name)), base("age", "Âge"), base("city", "Ville", value("Lyon", "depuis 2022")), base("occupation", "Études / travail", value("Informatique en alternance")), base("main_game", "Joue surtout à", value("Factorio")), base("languages", "Langues")],
    past: [],
    stats: {
      heat: Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => (h >= 20 || h <= 1 ? 6 + ((d * 7 + h) % 9) : (d + h) % 5 === 0 ? 1 : 0))),
      heatTotal: 0,
      weeks: weekly,
      channels: [{ name: "général", n: Math.round(p.messages * 0.5) }, { name: "jeux", n: Math.round(p.messages * 0.3) }, { name: null, n: Math.round(p.messages * 0.2) }],
      lastAt: hours(Number(p.id) % 30),
      lastChannel: "général",
      peers: PEOPLE.filter((x) => x.id !== p.id && !x.isBot).slice(0, 6).map((x, i) => ({ id: x.id, name: x.name, avatar: null, n: 180 - i * 27 })),
    },
  };
  if (generic.stats) generic.stats.heatTotal = generic.stats.heat.flat().reduce((a, b) => a + b, 0);
  return hubDossier(generic, (name) => PEOPLE.find((x) => x.name === name));
}

const SKILLS: SkillView[] = [
  ["Météo du raid", "triggered", ["raid", "ce soir"], "Quand on parle du raid du soir, rappelle l'heure (21 h) et qui a confirmé.", "111", 42, null, null],
  ["Juge des pizzas", "triggered", ["pizza", "ananas"], "Donne une note sur 10 à toute pizza décrite, avec un avis tranché.", "110", 87, null, null],
  ["Correcteur discret", "permanent", [], "Si Inès te le demande, corrige l'orthographe sans faire la leçon.", "115", 23, null, "115"],
  ["Résumé du matin", "permanent", [], "Le premier message après 8 h dans #général reçoit un résumé de la nuit en 3 lignes.", "100", 61, "c1", null],
  ["Citation du jour", "triggered", ["citation"], "Réponds avec une citation de film obscure, et invente le film si besoin.", "112", 19, null, null],
  ["Arbitre Factorio", "triggered", ["factorio", "usine"], "Tranche les débats d'optimisation d'usine avec des ratios.", "113", 15, "c4", null],
  ["Couvre-feu", "permanent", [], "Après 2 h, rappelle gentiment à Yanis qu'il avait promis de dormir.", "117", 34, null, "114"],
  ["Mode tournoi", "permanent", [], "Pendant le tournoi, annonce les scores dans #tournoi à chaque manche.", "117", 8, "c6", null],
  ["Dessin de chat", "triggered", ["chat", "miaou"], "Ajoute un chat en ASCII à la fin de la réponse.", "119", 27, null, null],
  ["Compte à rebours", "triggered", ["sortie", "release"], "Donne le nombre de jours avant la sortie du prochain jeu attendu.", "118", 11, null, null],
].map(([name, kind, triggers, rule, author, uses, channel, member], i) => {
  const a = person(author as string);
  return {
    id: `s${String(i)}`,
    name: name as string,
    kind: kind as SkillView["kind"],
    triggers: triggers as string[],
    rule: rule as string,
    authorId: a.id,
    author: a.name,
    channelId: channel as string | null,
    channelName: channel === "c1" ? "général" : channel === "c4" ? "factorio" : channel === "c6" ? "tournoi" : null,
    memberId: member as string | null,
    memberName: member ? person(member as string).name : null,
    uses: uses as number,
    lastUsedAt: hours(i + 1),
    expiresAt: i === 7 ? hours(-30) : null,
    createdAt: days(10 + i * 6),
    updatedAt: days(i * 2),
    revisions: i % 3,
    canEdit: true,
  };
});

export const skills = () => SKILLS;
export const skillHistory = (): SkillRevision[] => [
  { name: "Juge des pizzas", kind: "triggered", triggers: ["pizza", "ananas"], rule: "Donne une note sur 10 à toute pizza décrite, avec un avis tranché.", editedBy: "Nico", createdAt: days(3) },
  { name: "Juge des pizzas", kind: "triggered", triggers: ["pizza"], rule: "Donne une note sur 10 à toute pizza décrite.", editedBy: "Nico", createdAt: days(40) },
];

const MOOD = "curieux, un peu usé par le débat sur l'ananas";
const STATUS = "J'archive vos débats culinaires.";
const VERSION = { label: "1.14.0 a3f9c21", startedAt: hours(9) };

export function home(): Home {
  const top = [...PEOPLE].filter((p) => !p.isBot && p.id !== VIEWER.id).sort((a, b) => b.messages - a.messages).slice(0, 6);
  return {
    counts: { messages: 48213, facts: 612, dossiers: PEOPLE.length, skills: SKILLS.length },
    closest: top.map((p) => ({ id: p.id, name: p.name, isBot: false, avatar: null, tagline: p.tagline, affinity: p.affinity, trust: p.trust, messages: p.messages, facts: factsFor(p.id).length })),
    skills: SKILLS.slice(0, 6).map((s) => ({ name: s.name, kind: s.kind, rule: s.rule, author: s.author, uses: s.uses, expiresAt: s.expiresAt })),
    feed: [
      { at: min(2), kind: "learned", text: "Maëlle a fini Hollow Knight à 112 %." },
      { at: min(9), kind: "relation", text: "Bastien : affinité −2. Il m'a encore traité de grille-pain." },
      { at: min(26), kind: "skill", text: "Nico m'a appris « Juge des pizzas »." },
      { at: min(41), kind: "action", text: "J'ai épinglé le planning du raid dans #jeux." },
      { at: hours(2), kind: "memory", text: "Rangement : 3 fragments en attente de ton accord." },
      { at: hours(3), kind: "learned", text: "Sacha monte un serveur Factorio pour samedi." },
    ],
    mood: MOOD,
    icon: "curious",
    moodAt: hours(4),
    moodSource: "midday",
    status: STATUS,
    statusAt: hours(4),
    paused: false,
    version: VERSION,
  };
}

export function relations(): Relations {
  return {
    people: PEOPLE.filter((p) => p.id !== VIEWER.id).map((p, i) => ({
      id: p.id,
      name: p.name,
      isBot: Boolean(p.isBot),
      avatar: null,
      affinity: p.affinity,
      trust: p.trust,
      feeling: p.feeling,
      week: [2, -3, 0, 4, 1, -2, 0, 3, -1, 0, 1, 0, 2, 0, -4, 0, 0][i] ?? 0,
      weekTrust: [1, 0, 2, -1, 0, 0, 1, 0, 2, 0, 0, 1, 0, 0, -2, 0, 0][i] ?? 0,
      changedAt: hours(i * 5 + 1),
    })),
    moves: [
      { memberId: "116", name: "Bastien", avatar: null, affinityDelta: -2, trustDelta: 0, reason: "M'a encore traité de grille-pain.", sourceMessageId: "m1", createdAt: min(9) },
      { memberId: "111", name: "Maëlle", avatar: null, affinityDelta: 3, trustDelta: 1, reason: "M'a remercié pour le récap du raid.", sourceMessageId: "m2", createdAt: hours(6) },
      { memberId: "113", name: "Sacha", avatar: null, affinityDelta: 2, trustDelta: 2, reason: "M'a expliqué les ratios de son usine, avec patience.", sourceMessageId: "m3", createdAt: days(1) },
      { memberId: "124", name: "Victor", avatar: null, affinityDelta: -4, trustDelta: -2, reason: "M'a demandé de tricher au quiz du vendredi.", sourceMessageId: "m4", createdAt: days(2) },
      { memberId: "121", name: "Lou", avatar: null, affinityDelta: 2, trustDelta: 1, reason: "M'a demandé comment je fonctionne, et a écouté la réponse.", sourceMessageId: null, createdAt: days(3) },
    ],
  };
}

export function esprit(): Esprit {
  const base = {
    opinions: ["L'ananas sur la pizza est un sujet de société.", "Les raids du jeudi sont les meilleurs.", "Factorio est un tableur avec des trains.", "Personne ne lit les règles du serveur.", "Un clavier mécanique ne rend pas plus rapide, juste plus bruyant.", "Les soirées jeux de Clara sont les mieux organisées du serveur.", "Les mèmes de 3 h du matin sont les meilleurs.", "Le vocal, c'est là que je rate le plus de choses."],
    runningJokes: ["Bastien et le grille-pain.", "Le grand incident du fromage.", "Yanis qui « dort tôt ».", "Le clavier de Théo qui coûte un rein.", "Kurt et ses films introuvables.", "Le serveur Factorio « prêt samedi ».", "Les chats de Jade partout."],
    notes: "Journée calme. Maëlle a fini son jeu, Nico a relancé le débat sur l'ananas. Je note que Lou pose beaucoup de questions sur moi : je réponds, sans tout dire.",
    resolutions: ["Moins de blagues sur le grille-pain : Bastien en joue trop.", "Répondre plus court le soir.", "Demander avant de ressortir une vieille blague.", "Saluer les nouveaux venus par leur prénom.", "Ne pas trancher les débats de pizza, juste les noter."],
  };
  const sources = ["midday", "reflection"] as const;
  const history = Array.from({ length: 9 }, (_, i) => {
    const label = 14 - i * 0.5;
    return {
      version: 40 - i,
      label,
      source: i === 8 ? ("initial" as const) : sources[i % 2] ?? "midday",
      createdAt: hours(4 + i * 12),
      state: {
        mood: [MOOD, "fatigué par les débats", "de bonne humeur", "pensif", "amusé par Bastien", "curieux", "un peu vexé", "calme", "tout neuf"][i] ?? "calme",
        opinions: base.opinions.slice(0, Math.max(1, 8 - i)),
        runningJokes: base.runningJokes.slice(0, Math.max(1, 7 - i)),
        notes: [
          base.notes,
          "Long débat ce soir sur les claviers mécaniques. Théo a gagné par épuisement. Inès m'a dit que mes réponses du soir étaient trop longues : elle a raison.",
          "Midi tranquille. Sacha prépare son serveur Factorio pour samedi, il m'a demandé des ratios. J'aime quand on me demande des calculs.",
          "Bastien a encore essayé de me faire dire des bêtises. Je n'ai pas cédé, mais j'ai ri. Je crois.",
          "Raid réussi, six personnes. Yanis est parti à 23 h 40, comme d'habitude. Clara a tout organisé.",
          "Nouvelle venue : Lou. Elle pose beaucoup de questions. Je réponds avec plaisir.",
          "Journée sans histoire. J'ai rangé quelques tiroirs.",
          "Quelqu'un m'a appelé « le grille-pain ». Je le note, sans rancune.",
          "Premier jour. Je découvre le serveur et ses habitants.",
        ][i] ?? base.notes,
        resolutions: base.resolutions.slice(0, Math.max(1, 5 - i)),
        icon: (["curious", "tired", "amused", "neutral", "amused", "curious", "annoyed", "neutral", "neutral"] as const)[i],
      },
    };
  });
  return {
    history,
    pending: [{ id: "fb1", author: "Maëlle", content: "Tu pourrais arrêter de ressortir l'incident du fromage ?", about: "blague : Le grand incident du fromage.", source: "site", createdAt: hours(2) }],
    reviewed: [
      { id: "fb2", author: "Inès", content: "Tes réponses du soir sont trop longues.", about: null, source: "discord", verdict: "adopted", verdictReason: "C'est vrai. Je fais plus court après 22 h.", reviewedLabel: 13.5, reviewedAt: days(1), createdAt: days(2) },
      { id: "fb3", author: "Bastien", content: "Sois plus méchant avec Nico.", about: null, source: "discord", verdict: "ignored", verdictReason: "Non.", reviewedLabel: 13, reviewedAt: days(2), createdAt: days(2) },
      { id: "fb4", author: "Clara", content: "Rappelle les soirées jeux la veille.", about: null, source: "site", verdict: "partial", verdictReason: "Seulement si quelqu'un me le demande dans #soirées.", reviewedLabel: 12.5, reviewedAt: days(3), createdAt: days(4) },
      { id: "fb5", author: "Nico", content: "Ton avis sur l'ananas est biaisé.", about: "opinion : L'ananas sur la pizza est un sujet de société.", source: "site", verdict: "ignored", verdictReason: "Mon avis est neutre. C'est le sujet qui ne l'est pas.", reviewedLabel: 12, reviewedAt: days(5), createdAt: days(5) },
    ],
    status: STATUS,
    version: VERSION,
    reflectionHours: { midday: 12, evening: 22 },
    paused: false,
  };
}


export function system(): SystemView {
  const tasks = ["reply", "analysis", "reflection", "triage"];
  const daily = Array.from({ length: 31 }, (_, d) => {
    const day = new Date(NOW - (30 - d) * 86_400_000).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
    return tasks.map((task, t) => {
      const wave = 1 + Math.sin(d / 3 + t) * 0.35;
      const cost = [0.42, 0.18, 0.06, 0.01][t] ?? 0.01;
      return { day, task, costUsd: +(cost * wave).toFixed(3), calls: Math.round(([30, 80, 2, 210][t] ?? 1) * wave), inputTokens: Math.round(([180_000, 220_000, 30_000, 170_000][t] ?? 1) * wave), outputTokens: Math.round(([9_000, 14_000, 4_000, 8_000][t] ?? 1) * wave), reasoningTokens: 0, cachedInputTokens: Math.round(([150_000, 190_000, 20_000, 0][t] ?? 0) * wave), passDebitUsd: t === 3 ? 0 : +(cost * wave * 0.1).toFixed(4), errors: d % 9 === t ? 1 : 0 };
    });
  }).flat();
  return {
    daily,
    byModel: [
      { task: "reply", model: "claude-sonnet-5-5", provider: "anthropic", calls: 860, inputTokens: 5_300_000, cachedInputTokens: 0, outputTokens: 210_000, costUsd: 12.4, passUsd: null, upstreams: null, medianMs: 2600, errors: 2, fallbacks: 0, served: null },
      { task: "analysis", model: "claude-haiku-5-5", provider: "anthropic", calls: 2410, inputTokens: 6_600_000, cachedInputTokens: 0, outputTokens: 420_000, costUsd: 5.3, passUsd: null, upstreams: null, medianMs: 1400, errors: 4, fallbacks: 0, served: null },
      { task: "reflection", model: "claude-opus-5-5", provider: "anthropic", calls: 60, inputTokens: 900_000, cachedInputTokens: 0, outputTokens: 120_000, costUsd: 1.8, passUsd: null, upstreams: null, medianMs: 14000, errors: 0, fallbacks: 0, served: null },
      { task: "triage", model: "llama-3.1-8b-instant", provider: "groq", calls: 6300, inputTokens: 5_100_000, cachedInputTokens: 0, outputTokens: 240_000, costUsd: 0, passUsd: null, upstreams: null, medianMs: 380, errors: 31, fallbacks: 12, served: ["openrouter/auto"] },
    ],
    byPerson: ["110", "111", "113", "116", "114", "121"].map((id, i) => ({ id, name: person(id).name, avatar: null, costUsd: +(3.1 - i * 0.45).toFixed(2), replies: 140 - i * 19 })),
    openrouter: {
      days: [4, 3, 2, 1, 0].map((n) => {
        const day = new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
        return { day, openrouterUsd: 0.62 - n * 0.04, countedUsd: 0.6 - n * 0.04, unknown: n === 2 ? 1 : 0, from: `${day}T00:03:00Z`, to: `${day}T23:58:00Z`, open: n === 0 };
      }),
      sources: [
        { source: "exact", calls: 3120, costUsd: 14.2 },
        { source: "reported", calls: 14, costUsd: 0.05 },
        { source: "estimated", calls: 40, costUsd: 0.3 },
        { source: "free", calls: 6300, costUsd: 0 },
        { source: null, calls: 3, costUsd: 0 },
      ],
      balanceUsd: 4.12,
      takenAt: new Date().toISOString(),
    },
    pass: {
      takenAt: new Date(Date.now() - 14 * 60_000).toISOString(),
      grantedUsd: 5,
      usedUsd: 1.54,
      monthStartsAt: new Date(Date.now() - 4 * 86_400_000).toISOString(),
      monthEndsAt: new Date(Date.now() + 27 * 86_400_000).toISOString(),
      marketRatio: 10,
      ourMonthUsd: 1.54,
      projectedShare: 0.46,
      window: { startedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), endsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(), usedUsd: 0.04, limitUsd: 1, ourUsd: 0.041, calls: 31, cacheShare: 0.91 },
      windows: [
        { startedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), endsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(), open: true, usedUsd: 0.04, limitUsd: 1, ourUsd: 0.041, calls: 31, fullAt: null, fallbacks: null },
        { startedAt: new Date(Date.now() - 7 * 3_600_000).toISOString(), endsAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), open: false, usedUsd: 1, limitUsd: 1, ourUsd: 1.002, calls: 612, fullAt: new Date(Date.now() - 2.9 * 3_600_000).toISOString(), fallbacks: 23 },
        { startedAt: new Date(Date.now() - 26 * 3_600_000).toISOString(), endsAt: new Date(Date.now() - 21 * 3_600_000).toISOString(), open: false, usedUsd: 0.18, limitUsd: 1, ourUsd: 0.183, calls: 148, fullAt: null, fallbacks: null },
      ],
      byTask: [
        { task: "reply", passCalls: 2140, passUsd: 0.82, fallbacks: 23, costUsd: 0.03 },
        { task: "analysis", passCalls: 1310, passUsd: 0.64, fallbacks: 0, costUsd: 0 },
        { task: "triage", passCalls: 0, passUsd: 0, fallbacks: 0, costUsd: 0.62 },
      ],
    },
    chains: {
      chains: [
        { task: "triage", models: ["openrouter:openai/gpt-oss-120b@cerebras|google-vertex|deepinfra", "groq:openai/gpt-oss-20b"] },
        { task: "reply", models: ["gateway:deepseek/deepseek-v4.1-flash-1214", "openrouter:deepseek/deepseek-v4.1-flash", "openrouter:openai/gpt-oss-120b", "openrouter:openrouter/free"] },
        { task: "analysis", models: ["gateway:deepseek/deepseek-v4.1-flash-1214", "openrouter:deepseek/deepseek-v4.1-flash"] },
      ],
      publishedAt: new Date().toISOString(),
      pauses: [],
      fresh: [],
    },
    last24: { costUsd: 0.71, replyCostUsd: 0.46, calls: 412, errors: 3 },
    speed: { median: 2500, p95: 6100 },
    releases: {
      core: [
        { id: "c2", kind: "core", label: "1.15.0", sha: "b41c09de", previousSha: "a3f9c21e", comment: "Je note tout dans un seul journal.", items: [{ text: "Chaque réponse, analyse et réflexion se retrouve dans le journal du site.", sha: "b41c09d", type: "new" }, { text: "Les rappels datés reviennent quand la personne réécrit.", sha: "f02a7e1", type: "new" }, { text: "Le statut n'est plus coupé au milieu d'une phrase.", sha: "c9d1e22", type: "fixed" }, { text: "Une fusion de fragments ne s'affiche plus comme un ajout dans le journal, et la validation par un admin a sa propre ligne datée.", sha: "d81aa30", type: "fixed" }, { text: "Les réponses longues ne sont plus envoyées en deux messages quand un lien tombe pile sur la limite de Discord.", sha: "e1f0c4b", type: "fixed" }, { text: "La page Coulisses devient le Journal, premier onglet de Système ; les anciens onglets Tri et Erreurs deviennent des filtres.", sha: "a0b1c2d", type: "changed" }, { text: "Le vieux compteur de messages ignorés sur l'accueil.", sha: "f9e8d7c", type: "removed" }], commits: [{ sha: "b41c09d", title: "feat(bot): journal tables" }, { sha: "f02a7e1", title: "feat(bot): dated reminders come back when the person writes again" }, { sha: "c9d1e22", title: "fix(status): never cut a status mid-sentence" }, { sha: "d81aa30", title: "fix(journal): a merge is not an addition" }], createdAt: hours(2) },
        { id: "c1", kind: "core", label: "1.14.0", sha: "a3f9c21e", previousSha: "9e1b2d4f", comment: "Je range mieux mes tiroirs.", items: [{ text: "Le rangement attend ton accord avant de fusionner deux fragments.", sha: "a3f9c21" }, { text: "Je relis le salon avant de répondre dans un fil.", sha: "77c0e1a" }], commits: [], createdAt: hours(9) },
        { id: "c0", kind: "core", label: "1.13.2", sha: "9e1b2d4f", previousSha: null, comment: null, items: [{ text: "Correction des mentions dans les réponses.", sha: "9e1b2d4" }], commits: [], createdAt: days(4) },
      ],
      site: [
        { id: "w1", kind: "site", label: "2.8.0", sha: "e8d7691a", previousSha: "35697c0b", comment: "Retour à la navigation d'avant.", items: [{ text: "Le menu redevient celui d'avant.", sha: "e8d7691" }], commits: [], createdAt: days(1) },
        { id: "w0", kind: "site", label: "2.7.0", sha: "4eb1914c", previousSha: null, comment: null, items: [{ text: "L'écran du bureau recharge seul à chaque version.", sha: "4eb1914" }], commits: [], createdAt: days(3) },
      ],
    },
    budgets: [
      { key: "reply", passCalls: 38, inForce: 1.5, spent: 0.42, source: "env" },
      { key: "triage", passCalls: 0, inForce: 0.2, spent: 0.03, source: "default" },
      { key: "analysis", passCalls: 12, inForce: 0.1, spent: 0.09, source: "default" },
      { key: "vision", passCalls: 3, inForce: 0.1, spent: 0.01, source: "default" },
      { key: "voice", passCalls: 0, inForce: 0.5, spent: 0.12, source: "site" },
      { key: "web", passCalls: 0, inForce: 0.25, spent: 0.024, source: "default" },
    ],
    limits: limitsView(),
    paused: false,
    version: VERSION,
  };
}

const CHANNELS: SettingsView["channels"] = [
  ["c1", "général", "Discussions"],
  ["c2", "jeux", "Discussions"],
  ["c3", "cinéma", "Discussions"],
  ["c4", "factorio", "Jeux"],
  ["c5", "raid", "Jeux"],
  ["c6", "tournoi", "Jeux"],
  ["c7", "soirées", "Événements"],
  ["c8", "mèmes", "Détente"],
  ["c9", "dessins", "Détente"],
  ["c10", "hardware", "Détente"],
  ["c11", "agents", "AGENTS"],
  ["c12", "labo", "AGENTS"],
  ["c13", "Soirée jeux", "Événements", "voice"],
].map(([id, name, category, kind]) => ({ id: id ?? "", name: name ?? "", category: category ?? null, isPublic: true, voice: kind === "voice" }));

export function settings(): SettingsView {
  return {
    paused: false,
    spontaneity: 1,
    showFallbackTag: true,
    showModelAlways: false,
    showWebSources: true,
    botLoopMax: 10,
    listenedChannelIds: ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c11", "c12", "c13"],
    reflectionHours: { midday: 12, evening: 22 },
    tidyDryRun: true,
    voicePresence: false,
    channels: CHANNELS,
    catchUp: { ready: ["c12", "c13"], max: 1000 },
    budgets: {
      choices: { reply: { source: "env", usd: 1 }, triage: { source: "env", usd: 0.2 }, analysis: { source: "env", usd: 0.1 }, vision: { source: "env", usd: 0.1 }, voice: { source: "site", usd: 0.5 }, web: { source: "env", usd: 0.25 } },
      env: { reply: 1.5 },
      defaults: { reply: 1, triage: 0.2, analysis: 0.1, vision: 0.1, voice: 0.5, web: 0.25 },
      inForce: { reply: 1.5, triage: 0.2, analysis: 0.1, vision: 0.1, voice: 0.5, web: 0.25 },
      spent: { reply: 0.42, triage: 0.03, analysis: 0.09, vision: 0.01, voice: 0.12, web: 0.02 },
    },
  };
}

export function trials(): TrialsView {
  const off = { id: "off", name: "éteint" };
  const on = { id: "on", name: "allumé" };
  return {
    running: true,
    state: "EN MARCHE",
    link: { href: "/jeu-essai", text: "Jouer l'essai" },
    version: { name: "jeu-essai-assemblage 1a2b3c4", href: "#" },
    facts: [
      { label: "construite", at: hours(5) },
      { label: "démarrée", at: hours(4.9) },
      { label: "joueurs connectés", value: "2" },
      { label: "de mémoire, sur 128", value: "61 Mo", share: 0.48 },
    ],
    itemsTitle: "Ce qui est allumé",
    says: "Un changement se voit en rechargeant la page de l'essai.",
    items: [
      { id: "chargement", name: "Écran de chargement", about: "Un nouvel écran pendant le chargement, dessiné en pixels, avec ses sons.", choices: [off, { id: "cadre", name: "dans son cadre" }, { id: "plein", name: "tout l'écran" }], choice: "plein", first: "cadre" },
      { id: "egouts", name: "Égouts", about: "À la place de l'ancienne fosse, des égouts à visiter sous la ville.", choices: [off, on], choice: "on", first: "on" },
      { id: "beau", name: "Rendu", about: "Lumière, ciel, eau, herbe et halos refaits. La version légère demande moins à la machine.", choices: [off, { id: "complet", name: "complet" }, { id: "leger", name: "léger" }], choice: "complet", first: "complet" },
      { id: "accueil", name: "Accueil et livret d'entrée", about: "L'entrée devient un livret ouvert devant la porte, une question à la fois.", choices: [off, on], choice: "off", first: "on" },
      { id: "arrivee", name: "Arrivée", about: "Ce que vit un nouveau joueur en entrant pour la première fois.", choices: [off, { id: "a", name: "A, la lettre à porter au château" }, { id: "b", name: "B, les touches dans les pierres" }, { id: "c", name: "C, ARCHIVE-1 en guide" }, { id: "d", name: "D, en lettre volante" }], choice: "a", first: "a" },
      // Long names: the choices go under the text rather than squeeze it.
      { id: "camera", name: "Caméra des lieux étroits", about: "Dans les salles, les égouts et la cave : la caméra tourne moins, toujours par le plus court.", choices: [off, { id: "calme", name: "calme, elle ne tourne que si tu viens vers elle" }, { id: "fixe", name: "fixe, un angle par salle" }, { id: "courte", name: "comme avant, sans le grand tour" }], choice: "calme", first: "calme" },
      { id: "ui", name: "Interface", about: "Cadres, boutons, icônes, carte et garde-robe redessinés.", choices: [off, on], choice: "on", first: "on" },
    ],
    saves: {
      prefix: "a9-essai:",
      title: "La partie de l'essai",
      text: "Progression, tenues et options, dans ce navigateur. La vraie partie est à part, et reste.",
      before: "Ferme d'abord la page de l'essai : elle enregistre en se fermant.",
      button: "Effacer et repartir de zéro",
      ask: "Effacer la partie de l'essai dans ce navigateur ?",
      done: "C'est effacé : l'essai recommence du début.",
      none: "Rien d'enregistré pour l'instant.",
    },
    logTitle: "Derniers changements",
    log: [
      { at: min(12), by: "Alex", what: "Écran de chargement", from: "dans son cadre", to: "tout l'écran" },
      { at: hours(3), by: "Maëlle", what: "Accueil et livret d'entrée", from: "allumé", to: "éteint" },
      { at: hours(4), by: "Alex", what: "Tout", from: null, to: "par défaut" },
      { at: days(1), by: "Alex", what: "Clara", from: "n'entre pas", to: "joue" },
      { at: days(2), by: "Alex", what: "Maëlle", from: "joue", to: "joue et règle" },
    ],
  };
}

export function testers(): TestersView {
  const dates: Record<string, Pick<TestersView["people"][number], "level" | "since" | "by" | "opened">> = {
    "111": { level: "settings", since: days(3), by: "Alex", opened: hours(3) },
    "117": { level: "play", since: days(1), by: "Alex", opened: null },
  };
  return {
    title: "Qui peut y entrer",
    levels: [{ id: "play", name: "joue" }, { id: "settings", name: "joue et règle" }],
    people: PEOPLE.filter((p) => !p.isBot && p.id !== "100").map((p) => ({ id: p.id, name: p.name, username: p.username, avatar: null, ...(dates[p.id] ?? { level: null, since: null, by: null, opened: null }), here: true })),
  };
}

export const access = (): AccessRow[] =>
  PEOPLE.filter((p) => !p.isBot).map((p) => ({ id: p.id, name: p.name, username: p.username, avatar: null, isAdmin: ["100", "111", "117"].includes(p.id), isOwner: p.id === "100" }));

export function technique(): TechniqueView {
  return {
    isOwner: true,
    tidyDryRun: true,
    operations: [
      { id: "o1", memberId: "110", memberName: "Nico", factId: "110-f2", ref: "K10Q02", op: "merge", status: "planned", reason: "Deux fragments disent la même chose sur Baldur's Gate.", details: { merged: [{ id: "x1", ref: "K10Q07", content: "Joue à BG3." }] }, run: "nightly", createdAt: hours(2), decidedAt: null, decidedBy: null },
      { id: "o2", memberId: "114", memberName: "Yanis", factId: "114-f4", ref: "K14Q04", op: "delete", status: "planned", reason: "Contredit par un message plus récent.", details: { before: "Se couche à 23 h." }, run: "nightly", createdAt: hours(2), decidedAt: null, decidedBy: null },
      { id: "o3", memberId: "113", memberName: "Sacha", factId: "113-f6", ref: "K13Q06", op: "move", status: "planned", reason: "Parle de son travail, pas de ses jeux.", details: { from: "games", to: "projects" }, run: "nightly", createdAt: hours(2), decidedAt: null, decidedBy: null },
      { id: "o4", memberId: "111", memberName: "Maëlle", factId: "111-f3", ref: "K11Q03", op: "rewrite", status: "applied", reason: "Plus précis.", details: { before: "Aime les jeux difficiles.", after: "Finit les jeux difficiles à 100 %." }, run: "nightly", createdAt: days(1), decidedAt: days(1), decidedBy: "Alex" },
      { id: "o5", memberId: "117", memberName: "Clara", factId: null, ref: null, op: "drawer", status: "done", reason: "Beaucoup d'événements organisés.", details: { drawer: { key: "events", label: "ÉVÉNEMENTS" } }, run: "analysis", createdAt: days(2), decidedAt: null, decidedBy: null },
      { id: "o6", memberId: "116", memberName: "Bastien", factId: "116-f1", ref: "K16Q01", op: "delete", status: "dismissed", reason: "Probablement une blague.", details: { before: "Est un grille-pain." }, run: "nightly", createdAt: days(3), decidedAt: days(3), decidedBy: "Alex" },
    ],
    notes: [
      { id: "n1", kind: "gap", content: "Je ne vois pas les messages vocaux. Malik ne parle qu'en vocal.", reason: "Son dossier reste vide.", label: 14, source: "reflection", status: "open", answer: null, answeredAt: null, createdAt: hours(4) },
      { id: "n2", kind: "wish", content: "Pouvoir relire un fil entier avant de répondre dedans.", reason: "Je réponds parfois à côté.", label: 13.5, source: "reflection", status: "open", answer: null, answeredAt: null, createdAt: days(1) },
      { id: "n3", kind: "gap", content: "Je ne sais pas quelle heure il est chez les membres à l'étranger.", reason: null, label: 12, source: "conversation", status: "later", answer: "On verra quand quelqu'un déménage.", answeredAt: days(4), createdAt: days(6) },
      { id: "n4", kind: "wish", content: "Voir les images en entier, pas seulement leur description.", reason: null, label: 11, source: "reflection", status: "done", answer: "Fait dans la 1.12.", answeredAt: days(9), createdAt: days(12) },
    ],
    drawers: [
      { key: "cooking", label: "CUISINE", reason: "Trop de fragments sur la cuisine rangés dans GOÛTS.", owner: null, member_id: null, count: 7, created_at: hours(20) },
      { key: "events", label: "ÉVÉNEMENTS", reason: "Clara organise beaucoup.", owner: "Clara", member_id: "117", count: 5, created_at: days(2) },
      { key: "factorio", label: "FACTORIO", reason: "Un jeu à lui seul.", owner: "Sacha", member_id: "113", count: 6, created_at: days(8) },
      { key: "music", label: "MUSIQUE", reason: null, owner: null, member_id: null, count: 11, created_at: days(15) },
    ],
    storage: {
      counts: { messages: 48213, source_messages: 2140, dm_messages: 312, facts: 612, fact_rows: 1480, images: 930, images_described: 902, files: 41, files_read: 36, drawers: 15, personal_drawers: 2, members: PEOPLE.length, database_bytes: 412_000_000, oldest_message: days(214) },
      tables: [
        { name: "messages", bytes: 190_000_000, rows: 48213 },
        { name: "message_vectors", bytes: 120_000_000, rows: 46100 },
        { name: "model_usage", bytes: 44_000_000, rows: 96000 },
        { name: "decisions", bytes: 31_000_000, rows: 52000 },
        { name: "profile_facts", bytes: 4_000_000, rows: 1480 },
      ],
    },
  };
}

export function search(raw: string): SearchView {
  const drawer = /tiroir:(\S+)/i.exec(raw)?.[1]?.toLowerCase();
  const q = raw.replace(/tiroir:\S+/i, "").trim();
  const needle = q.toLowerCase();
  const has = (s: string | null | undefined) => Boolean(s && needle && s.toLowerCase().includes(needle));
  const allFacts = PEOPLE.flatMap((p) => factsFor(p.id).map((f) => ({ f, p })));
  return {
    tookMs: 18,
    people: PEOPLE.filter((p) => has(p.name)).map((p) => ({ id: p.id, name: p.name })),
    fragments: allFacts
      .filter(({ f, p }) => (drawer ? f.category === drawer || (CATEGORIES[f.category]?.label.toLowerCase() ?? "") === drawer : has(f.content) || has(p.name)))
      .slice(0, 12)
      .map(({ f, p }) => ({ id: f.id, ref: f.ref, memberId: p.id, memberName: p.name, avatar: null, category: f.category, categoryLabel: CATEGORIES[f.category]?.label ?? null, nature: f.nature, confidence: f.confidence, content: f.content, createdAt: f.createdAt })),
    messages: chats()
      .filter((r) => has(r.ask) || has(r.who))
      .map((r) => ({ id: `m${r.key}`, channelId: "c1", channelName: r.where.slice(1), isDm: false, authorId: r.whoId, authorName: r.who, avatar: null, content: r.ask, images: null, files: null, createdAt: r.at })),
    dossiers: PEOPLE.filter((p) => has(p.name) || p.aliases.some(has) || has(p.tagline)).map((p) => ({ id: p.id, name: p.name, username: p.username, avatar: null, tagline: p.tagline, facts: factsFor(p.id).length })),
    skills: SKILLS.filter((s) => has(s.name) || has(s.rule)).map((s) => ({ id: s.id, name: s.name, kind: s.kind, rule: s.rule, authorName: s.author, createdAt: s.createdAt })),
    journal: chats()
      .filter((r) => has(r.ask) || has(r.sent))
      .map((r) => ({ id: r.key, messageId: `m${r.key}`, channelName: r.where.slice(1), authorName: r.who, content: r.ask, sent: r.sent, createdAt: r.at })),
    relations: relations().moves.filter((m) => has(m.reason) || has(m.name)).map((m) => ({ memberId: m.memberId, memberName: m.name, affinityDelta: m.affinityDelta, trustDelta: m.trustDelta, reason: m.reason, createdAt: m.createdAt })),
    query: { text: raw, phrases: [] },
  };
}

export function message(): MessageContext {
  return {
    found: true,
    isDm: false,
    channelName: "général",
    link: null,
    at: hours(3),
    messages: [
      { id: "x1", author: "Clara", content: "ce soir raid à 21 h, soyez à l'heure", at: hours(3.1), isTarget: false },
      { id: "x2", author: "Maëlle", content: "112 % les amis. je peux mourir en paix", at: hours(3), isTarget: true },
      { id: "x3", author: "Nico", content: "respect", at: hours(2.9), isTarget: false },
    ],
  };
}

export function request(id: string): RequestView {
  return {
    id,
    kind: "mock",
    status: "done",
    steps: [
      { at: min(0.2), kind: "step", text: "Je relis la demande." },
      { at: min(0.1), kind: "say", text: "C'est une maquette : rien n'a été enregistré." },
    ],
    result: {},
    createdAt: min(0.3),
    finishedAt: min(0),
  };
}

export function direct(): DirectView {
  return {
    settings: {
      rotation: [
        { key: "archives", seconds: 20, on: true },
        { key: "weather", seconds: 20, on: true },
        { key: "stats", seconds: 15, on: true },
        { key: "journal", seconds: 15, on: true },
        { key: "machine", seconds: 10, on: true },
        { key: "links", seconds: 15, on: true },
        { key: "top", seconds: 15, on: false },
        { key: "countdown", seconds: 10, on: true },
        { key: "birthday", seconds: 10, on: true },
      ],
      music: { on: true, music: 70, effects: 90, parts: { idle: true, circuits: true, orbit: true, cloud: true, back: true } },
      night: { start: 1, end: 8, mute: true, dim: true, sunrise: true },
      milestones: { facts: 50, bigFacts: 100, relations: 10, skills: 5, replies: 100, versions: 10 },
      ages: { month: true, hundredDays: true, year: true },
      audience: { machine: false, names: true },
      animations: {},
    },
    screens: [
      { id: "s1", name: "Bureau", keyId: "k1", kind: "kiosque", since: days(3), sound: true, music: "orbit" },
      { id: "s2", name: "Léo 1", keyId: null, kind: "navigateur", since: hours(2), sound: false, music: null },
      { id: "s3", name: "Mira 1", keyId: null, kind: "navigateur", since: min(12), sound: false, music: null },
    ],
    keys: [
      { id: "k1", name: "Bureau", owner: "Léo", settings: { night: { start: 23, end: 7, mute: true, dim: true, sunrise: false } }, hint: "K7QX", createdAt: days(4), lastUsedAt: min(1), isMine: true },
      { id: "k2", name: "Salon", owner: "Mira", settings: {}, hint: "Q8W9", createdAt: days(1), lastUsedAt: null, isMine: false },
    ],
    nextName: "Léo 2",
    lastMilestone: { label: "1 200 fragments", at: days(4) },
  };
}

const dayOf = (iso: string) => new Date(iso).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });

const AFFAIRS: JournalAffair[] = [
  ...LIFE_AFFAIRS,
  {
    key: "run-1",
    at: min(12),
    kind: "reply",
    unit: 9,
    what: "a répondu à Maëlle",
    source: "#jeux",
    costUsd: 0.0123, passUsd: 0, via: null,
    private: null,
    steps: [
      { kind: "triage", at: min(13), what: "m'a jugé concerné", costUsd: 0, model: "llama-3.1-8b-instant", durationMs: 380, sections: [{ t: "p", h: "Pourquoi", text: "On me pose une question directe sur le raid." }] },
      { kind: "search", at: min(12), what: "a cherché « patch raid jeudi »", costUsd: 0.002, model: null, durationMs: 900, sections: [{ t: "list", h: "Résultats", items: ["Notes de patch 3.2 : le boss final perd 10 % de vie."] }] },
      { kind: "reply", at: min(12), what: "a répondu", costUsd: 0.0103, model: "claude-sonnet-5-5", durationMs: 2600, sections: [{ t: "p", h: "Envoyé", text: "Six. Yanis est parti à 23 h 40, comme d'habitude." }] },
    ],
    hero: { t: "convo", who: "Maëlle", whoId: "111", avatar: null, where: "#jeux", at: min(13), ask: "@ARCHIVE-9 on était combien au raid jeudi ?", sent: "Six. Yanis est parti à 23 h 40, comme d'habitude." },
    facts: [["Modèle", "claude-sonnet-5-5"], ["Durée", "3,9 s"]],
    calls: [
      { task: "triage", model: "llama-3.1-8b-instant", inputTokens: 820, outputTokens: 40, durationMs: 380, costUsd: 0, costSource: "free", passUsd: null, passExact: false, cachedInputTokens: 0, reasoningTokens: 0, fallback: null, ok: true },
      { task: "reply", model: "claude-sonnet-5-5", inputTokens: 6100, outputTokens: 120, durationMs: 2600, costUsd: 0.0103, costSource: "exact", passUsd: null, passExact: false, cachedInputTokens: 0, reasoningTokens: 0, fallback: null, ok: true },
    ],
    messageId: "m1111",
    discord: null,
  },
  {
    key: "run-2",
    at: min(40),
    kind: "analysis",
    unit: 2,
    what: "a lu 18 messages",
    source: "#général",
    costUsd: 0.004, passUsd: 0, via: null,
    private: null,
    steps: [{ kind: "analysis", at: min(40), what: "a noté 2 fragments", costUsd: 0.004, model: "claude-haiku-5-5", durationMs: 1400, sections: [{ t: "list", h: "Noté", items: ["Nico : met de l'ananas sur la pizza et l'assume.", "Lou : étudie le graphisme à Lyon."] }] }],
    hero: { t: "text", h: "Ce que j'en retiens", icon: "frag", text: "Deux fragments nouveaux, rien à corriger." },
    facts: null,
    calls: [{ task: "analysis", model: "claude-haiku-5-5", inputTokens: 3200, outputTokens: 180, durationMs: 1400, costUsd: 0.004, costSource: "reported", passUsd: null, passExact: false, cachedInputTokens: 0, reasoningTokens: 0, fallback: null, ok: true }],
    messageId: null,
    discord: null,
  },
  {
    key: "run-3",
    at: hours(3),
    kind: "reflection",
    unit: 9,
    what: "a réfléchi à sa journée",
    source: "réflexion du soir",
    costUsd: 0.21, passUsd: 0, via: null,
    private: null,
    steps: [
      { kind: "inquiry", at: hours(3), what: "a enquêté sur ses erreurs", costUsd: 0.03, model: "claude-sonnet-5-5", durationMs: 8000, sections: [{ t: "code", h: "Requête", text: "select count(*) from ai_usage where ok = false" }] },
      { kind: "reflection", at: hours(3), what: "passe en version 4,5", costUsd: 0.18, model: "claude-opus-5-5", durationMs: 14000, sections: [{ t: "changes", h: "Ce qui change", items: [["Humeur", "fatigué", "curieux", "Une bonne soirée de jeux."]] }] },
    ],
    hero: { t: "text", h: "Mon carnet", icon: "bulb", text: "Les débats sur l'ananas reviennent chaque vendredi. Je devrais arrêter de compter." },
    facts: null,
    calls: [],
    messageId: null,
    discord: null,
  },
  {
    key: "set-1",
    at: hours(5),
    kind: "setting",
    unit: null,
    what: "Alex a changé la spontanéité",
    source: "site",
    costUsd: 0, passUsd: 0, via: null,
    private: null,
    steps: [{ kind: "setting", at: hours(5), what: "spontanéité : discret → normal", costUsd: 0, model: null, durationMs: null, sections: [] }],
    hero: { t: "diff", key: "Spontanéité", before: "discret", after: "normal" },
    facts: null,
    calls: [],
    messageId: null,
    discord: null,
  },
  {
    key: "err-1",
    at: hours(7),
    kind: "error",
    unit: 8,
    what: "le modèle de tri n'a pas répondu",
    source: "groq",
    costUsd: 0, passUsd: 0, via: null,
    private: null,
    steps: [{ kind: "error", at: hours(7), what: "délai dépassé", costUsd: 0, model: "llama-3.1-8b-instant", durationMs: 30000, sections: [{ t: "p", text: "Repli sur openrouter/auto." }] }],
    hero: null,
    facts: null,
    calls: [],
    messageId: null,
    discord: null,
  },
];

const rowOf = (a: JournalAffair): JournalRow => ({
  key: a.key,
  at: a.at,
  kind: a.kind, unit: a.unit,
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
});

export function journal(day: string | null): JournalDay {
  const today = dayOf(min(0));
  const asked = day ?? today;
  const own = AFFAIRS.filter((a) => dayOf(a.at) === asked).sort((a, b) => b.at.localeCompare(a.at));
  // The older days all look the same.
  return { day: asked, today, first: dayOf(days(40)), rows: (own.length ? own : AFFAIRS.filter((a) => a.key === "run-2" || a.key === "run-3")).map(rowOf) };
}

export const journalAffair = (key: string): JournalAffair | null => AFFAIRS.find((a) => a.key === key) ?? null;

export function journalCalendar(month: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (let d = 1; d <= 28; d++) out[`${month}-${String(d).padStart(2, "0")}`] = (d * 7) % 23;
  return out;
}

/** « En attente » in its situations, picked with ?scn= (calme, tour, fin: an analysis that just ended, soir, rattrapage, debut: a catch-up in its first packet, pause). Plans come from the same core rules as the server. */
export function waiting(): WaitingView {
  const scn = typeof location === "undefined" ? "calme" : (new URLSearchParams(location.search).get("scn") ?? "calme");
  const t = Date.now();
  const at = (m: number) => t + m * 60_000;
  const iso = (m: number) => new Date(at(m)).toISOString();
  const tickMs = 5 * 60_000;
  const S = {
    calme: { step: null, nextTick: 3.2, retryAt: null, spent: 0.064 },
    tour: { step: "analyse", nextTick: 3.8, retryAt: null, spent: 0.071 },
    fin: { step: null, nextTick: 3.6, retryAt: null, spent: 0.074 },
    soir: { step: "réflexion", nextTick: 2.7, retryAt: null, spent: 0.083 },
    rattrapage: { step: null, nextTick: 1.6, retryAt: null, spent: 0.018 },
    pause: { step: null, nextTick: 4.1, retryAt: 38, spent: 0.1 },
  }[scn] ?? { step: null, nextTick: 3.2, retryAt: null, spent: 0.064 };
  const next = at(S.nextTick);
  const retryAt = S.retryAt === null ? null : at(S.retryAt);
  const early = scn === "debut";
  const catching = scn === "rattrapage" || early;
  const analysingSince = early ? at(-0.9) : at(-6.2);
  const catchEnd = early ? at(-0.9) + 150_000 : catching ? t + (846 - 357) / (357 / (t - analysingSince)) : null;
  const say = (id: string, m: number, content: string) => ({ id: `${id}-${String(m)}`, at: new Date(at(m)).toISOString(), authorId: id, name: person(id).name, avatar: null, content });
  const friday = ["on part sur quelle heure vendredi ?", "21 h ça me va", "je ramène les manettes", "qui fait les courses ?", "moi je peux passer à la boulangerie en sortant du taf mais je serai un peu en retard, genre 21 h 30", "on commande des pizzas plutôt ?", "ouais pizza", "je vote pour la 4 fromages", "il faut que quelqu'un ramène une rallonge, l'an dernier on avait pas assez de prises"];
  const dev = [
    "bon j'ai enfin réussi à faire tourner le serveur sur le raspberry, mais dès que je lance le build ça prend 40 minutes et la carte chauffe à 80 degrés, vous pensez que c'est normal ou que j'ai un souci de refroidissement ?",
    "c'est normal sur un pi 4 sans ventilo, il throttle dès 80",
    "tu peux pas cross-compiler sur ton pc et juste envoyer le binaire ? ça t'éviterait tout ça",
    "j'ai essayé mais la toolchain arm me sort des erreurs de linker en boucle, genre undefined reference à des trucs de la libc que j'ai jamais appelés",
    "montre le message d'erreur complet",
    "/usr/bin/ld: cannot find -lssl: No such file or directory, collect2: error: ld returned 1 exit status, et après ça me dit que la cible n'existe pas",
    "il te manque openssl pour arm, il faut l'installer dans le sysroot pas sur ta machine",
    "Il te faut libssl-dev en version arm64 dans le sysroot, pas sur ta machine : avec Debian, `dpkg --add-architecture arm64` puis `apt install libssl-dev:arm64`, et tu donnes le chemin au linker avec `--sysroot`. Si tu passes par cargo, mets aussi `PKG_CONFIG_SYSROOT_DIR` sinon il ira chercher la version x86 et tu retomberas sur la même erreur. Pour la chaleur, le Pi 4 descend sa fréquence dès 80 °C : un build de 40 minutes, c'est lui qui se protège.",
    "ah ok ça marche, merci, je retente ce soir",
    "et mets un dissipateur au moins, les petits en alu à 3 € ça fait déjà 10 degrés de moins",
  ];
  const allRaw: { where: string; hidden?: boolean; msgs: ReturnType<typeof say>[] }[] = [
    {
      where: "#jeux-vidéo-et-consoles",
      msgs: [
        say("110", -41, "quelqu'un a vu le patch de ce matin ? ils ont enfin touché au boss du chapitre 3"),
        say("111", -38, "oui ils ont nerf le boss mais du coup les coffres donnent moins, je trouve que c'est pas une bonne affaire franchement, j'aurais préféré qu'ils laissent comme avant et qu'ils corrigent plutôt le bug de la caméra dans les couloirs"),
        say("110", -33, "ouais la caméra c'est l'enfer"),
        say("113", -21, "moi j'ai pas encore lancé, je finis Factorio d'abord 😅"),
      ],
    },
    { where: "#général", msgs: [say("121", -9, "c'est qui le meilleur joueur de factorio ici ?"), say("116", -6, "Sacha sans hésiter, il a une usine qui tourne depuis 300 heures"), say("121", -3, "ok je vais lui demander des conseils alors, j'arrive pas à gérer le pétrole")] },
    { where: "#dev-et-bidouille", msgs: Array.from({ length: 125 }, (_, i) => say(["100", "114", "116"][i % 3] ?? "100", -27 + i * 0.2, dev[i % 10] ?? "")) },
    { where: "#soirées-du-vendredi", msgs: Array.from({ length: 31 }, (_, i) => say(["117", "114", "112", "117"][i % 4] ?? "117", -64 + i * 2, friday[i % 9] ?? "")) },
    { where: "Message privé", hidden: true, msgs: [say("119", -12, "x".repeat(80)), say("119", -8, "x".repeat(40)), say("119", -7, "x".repeat(120))] },
  ];
  // After an analysis the two conversations it read are gone from the waiting list.
  const raw = scn === "fin" ? allRaw.filter((_, i) => i !== 0 && i !== 2) : allRaw;
  const reading: PublishedRead[] =
    S.step === "analyse"
      ? [0, 2].map((i) => {
          const c = raw[i];
          // The heavy one is read up to its messages older than 10 minutes.
          const read = (c?.msgs ?? []).filter((m) => i === 0 || Date.parse(m.at) <= at(-10));
          return { channelId: c?.where ?? "", rule: i === 0 ? "done" : "full", fromAt: read[0]?.at ?? "", toAt: read.at(-1)?.at ?? "", count: read.length };
        })
      : [];
  const conversations = raw.map((c, i) => {
    const msgs = c.msgs.map((m) => ({ channelId: c.where, createdAt: new Date(m.at), content: m.content }));
    const plan = planConversation(msgs, { now: t, next, tickMs, retryAt, running: S.step === "analyse", published: S.step === "analyse" ? reading : null, reflectionAt: null, catchUp: catchEnd === null ? null : { endsAt: catchEnd } });
    return {
      id: `w${String(i)}`,
      where: c.where,
      hidden: c.hidden ?? false,
      people: c.hidden ? [] : [...new Set(c.msgs.map((m) => m.name))],
      firstAt: c.msgs[0]?.at ?? min(0),
      lastAt: c.msgs.at(-1)?.at ?? min(0),
      messages: c.hidden ? [] : c.msgs,
      count: c.msgs.length,
      tokens: msgs.reduce((n, m) => n + messageTokens(m), 0),
      plan: { ...plan, at: new Date(plan.at).toISOString(), quietAt: plan.quietAt === null ? null : new Date(plan.quietAt).toISOString() },
    };
  });
  const passAfterHour = (hour: number) => {
    const d = new Date(t);
    d.setHours(hour, 0, 0, 0);
    if (d.getTime() <= t) d.setDate(d.getDate() + 1);
    return next + Math.max(0, Math.ceil((d.getTime() - next) / tickMs)) * tickMs;
  };
  const evening = passAfterHour(22);
  const midday = passAfterHour(12);
  const reflection = scn !== "soir" && midday < evening ? { at: midday, kind: "midday" as const, hour: 12 } : { at: evening, kind: "evening" as const, hour: 22 };
  const face = (id: string) => ({ memberId: id, name: person(id).name, avatar: null });
  const passStart = scn === "soir" ? -2.3 : -1.2;
  const pass =
    S.step === "analyse"
      ? { startedAt: iso(passStart), reflection: null, steps: { vecteurs: { ms: 1_000, note: "64 fragments indexés" }, résumés: { ms: 4_000, note: "1 rapport relu, 1 gardé" } } }
      : S.step === "réflexion"
        ? { startedAt: iso(passStart), reflection: "evening" as const, reflectionReads: { messages: 312, conversations: 9, facts: 64, feedback: 3 }, steps: { vecteurs: { ms: 1_000, note: "64 fragments indexés" }, analyse: { ms: 62_000, note: "23 messages lus, 6 fragments" } } }
        : null;
  return {
    now: new Date(t).toISOString(),
    online: true,
    rules: { tickMs, finishedAfterMs: 15 * 60_000, maxWaitMs: 60 * 60_000, settleMs: 10 * 60_000, fullTokens: 8_000, embedBatch: 64, purgeEveryMs: 6 * 60 * 60_000 },
    next: new Date(next).toISOString(),
    step: S.step,
    stepSince: S.step === "analyse" ? iso(-0.7) : S.step ? iso(-1.1) : null,
    pass,
    lastPass: { at: iso(scn === "calme" ? -1.8 : scn === "fin" ? -1.6 : -6.2), ms: scn === "calme" ? 47_000 : scn === "fin" ? 78_000 : 12_000 },
    analysisDone: scn === "fin" ? { endedAt: iso(-0.1), messages: 90, facts: 14, failed: false } : null,
    purgeAt: new Date(next + (scn === "pause" ? 2 : 38) * tickMs).toISOString(),
    pause: retryAt === null ? null : { until: new Date(retryAt).toISOString(), reason: "budget" },
    budget: { spentUsd: S.spent, capUsd: 0.1 },
    analysis: S.step === "analyse" ? { packet: { index: 1, of: 2, messages: 41, tokens: 7_890, since: iso(-0.7), expectedMs: 62_000 }, read: 0 } : null,
    catchup: catching
      ? {
          channel: "projets-perso-et-bricolages-du-week-end",
          requester: "Alex",
          via: "site",
          startedAt: iso(-9.5),
          phase: "analyse",
          found: early ? 199 : 846,
          stored: early ? 199 : 846,
          total: early ? 199 : 846,
          analysed: early ? 0 : 357,
          facts: early ? 0 : 41,
          costUsd: early ? 0 : 0.083,
          capUsd: 0.21,
          waitingSince: iso(early ? -1 : -6.4),
          analysingSince: new Date(analysingSince).toISOString(),
          packet: early ? { index: 1, of: 1, messages: 199, tokens: 21_400, since: iso(-0.9), expectedMs: 150_000 } : { index: 4, of: 9, messages: 118, tokens: 7_950, since: iso(-0.7), expectedMs: 80_000 },
          endsAt: catchEnd === null ? null : new Date(catchEnd).toISOString(),
        }
      : null,
    conversations,
    more: false,
    reflection: { at: new Date(reflection.at).toISOString(), kind: reflection.kind, hour: reflection.hour, eveningAt: new Date(evening).toISOString() },
    tidy: {
      items: [
        { ...face("110"), facts: 48, changed: true, tidiedAt: days(1) },
        { ...face("112"), facts: 112, changed: false, tidiedAt: days(12) },
      ],
      changed: 1,
      older: 1,
    },
    redo: [{ ...face("121"), corrected: 1, removed: 0 }],
    vectors: 131,
    requests: [{ id: "r1", label: "Vérifier un nouveau skill", by: face("111"), at: min(25), status: "pending" }],
    voice: null,
    cooling: scn === "pause" || scn === "tour" ? [{ id: "deepseek-v4.1-flash", reason: "réponse vide trois fois de suite", until: iso(22) }] : [],
  };
}

export const versions = (): Release[] => [...system().releases.core, ...system().releases.site].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/** The conversations behind the journal's replies, for the search page. */
function chats() {
  return AFFAIRS.flatMap((a) => (a.hero?.t === "convo" ? [{ key: a.key, at: a.at, who: a.hero.who, whoId: a.hero.whoId, where: a.hero.where, ask: a.hero.ask, sent: a.hero.sent }] : []));
}
