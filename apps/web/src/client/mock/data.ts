// Fake server for the mock build: made-up members, fragments and logs, so every page can be browsed without a database.
import type {
  AccessRow,
  ActionEntry,
  Category,
  DirectView,
  Dossier,
  DossierSummary,
  ErrorGroup,
  Esprit,
  Fact,
  FactNature,
  Home,
  LearnedEntry,
  MessageContext,
  Relations,
  ReplyEntry,
  RequestView,
  SearchView,
  SettingsView,
  SkillRevision,
  SkillView,
  SystemView,
  TechniqueView,
  TriageView,
  Viewer,
} from "../api.ts";
import { CATEGORIES } from "../archive.ts";

const NOW = Date.now();
const min = (n: number) => new Date(NOW - n * 60_000).toISOString();
const hours = (n: number) => min(n * 60);
const days = (n: number) => min(n * 1440);

export const VIEWER: Viewer = { id: "100", name: "Alex", avatar: null, isAdmin: true, isOwner: true, optedOut: false };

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
  { id: "110", name: "Nico", username: "nico.exe", aliases: ["Nicolas", "nicodu13"], tagline: "Défend l'ananas sur la pizza avec une énergie suspecte.", affinity: 31, trust: 36, feeling: "amusé", messages: 8455, seen: 205 },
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
  identity: ["Vit à Lyon depuis 2022.", "Étudie l'informatique en alternance."],
  games: ["Joue à Baldur's Gate 3 en mode honneur.", "A plus de 900 heures sur Factorio.", "Déteste les jeux de survie avec une barre de faim."],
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
  const count = p.isBot ? 3 : Math.max(4, Math.min(FACT_POOL.length, Math.round(p.messages / 500)));
  const used = new Map<string, number>();
  return FACT_POOL.slice(0, count).map(([category, nature, confidence, reporter], i) => {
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
      ref: `K${id.slice(-2)}Q${String(i).padStart(2, "0")}`,
      number: i + 1,
      createdAt: days(i * 4 + 1),
      corrected: i === 3 ? { at: days(2), by: p.name, reason: "Ce n'est plus vrai depuis cet été." } : null,
    };
  });
}

function summary(p: Person): DossierSummary {
  return {
    id: p.id,
    name: p.name,
    aliases: p.aliases,
    isBot: Boolean(p.isBot),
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

export function dossier(id: string): Dossier | null {
  const p = byId.get(id);
  if (!p) return null;
  return {
    id: p.id,
    name: p.name,
    aliases: p.aliases,
    isBot: Boolean(p.isBot),
    avatar: null,
    isMine: p.id === VIEWER.id,
    canEdit: true,
    firstSeenAt: days(p.seen),
    summary: `${p.name} est là depuis ${String(Math.round(p.seen / 30))} mois. ${p.tagline} Je le croise surtout dans #général et #jeux, souvent tard le soir.`,
    tagline: p.tagline,
    summaryAt: days(1),
    messages: p.messages,
    relationship: { affinity: p.affinity, trust: p.trust, feeling: p.feeling, howTheyTreatMe: p.affinity > 10 ? "Me parle comme à un membre du groupe." : "Me teste souvent." },
    facts: factsFor(p.id),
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
  };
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

const TRIAGE = (interest: number, reason: string, model = "llama-3.1-8b-instant") => ({
  transcript: "[22:41] Nico: quelqu'un a vu le patch ?\n[22:42] Maëlle: oui ils ont nerf le boss",
  reasoning: null,
  addressed: false,
  interest,
  reason,
  model,
  fallbackReason: null,
  durationMs: 420,
  inputTokens: 820,
  outputTokens: 40,
});

export function replies(): ReplyEntry[] {
  const rows: [string, string, string, string, string][] = [
    ["111", "jeux", "@ARCHIVE-9 on était combien au raid jeudi ?", "Six. Yanis est parti à 23 h 40, comme d'habitude.", "replied"],
    ["110", "général", "@ARCHIVE-9 note ma pizza : ananas, jambon, piment", "7/10. Le piment sauve l'ensemble. L'ananas reste une décision.", "replied"],
    ["116", "général", "@ARCHIVE-9 t'es qu'un grille-pain", "", "reacted"],
    ["113", "factorio", "@ARCHIVE-9 combien de fours pour 45 plaques/s ?", "Avec des fours en pierre : 144. Avec des fours électriques : 72. Passe à l'électrique.", "replied"],
    ["121", "agents", "tu te souviens de tout ce qu'on dit ?", "De ce qui compte, oui. Le reste, je le laisse filer.", "replied"],
    ["114", "général", "@ARCHIVE-9 je vais dormir tôt ce soir", "Je le note. Je le noterai aussi demain.", "replied"],
  ];
  return rows.map(([author, channel, content, sent, outcome], i) => {
    const p = person(author);
    return {
      id: `r${String(i)}`,
      outcome: outcome as ReplyEntry["outcome"],
      reason: outcome === "reacted" ? "Une réaction suffit." : null,
      channelName: channel,
      isDm: false,
      authorId: p.id,
      authorName: p.name,
      authorAvatar: null,
      content,
      link: null,
      details: {
        context: ["[22:40] Clara: ce soir raid à 21 h", `[22:41] ${p.name}: ${content}`],
        reasoning: "Question directe, je connais la réponse dans mes archives.",
        steps: [
          { tool: "readChannel", summary: `relu #${channel}` },
          { tool: "myFacts", summary: `relu le dossier de ${p.name}` },
          { tool: outcome === "reacted" ? "addReaction" : "sendReply", summary: outcome === "reacted" ? "🙄" : "réponse envoyée" },
        ],
        sent: sent || null,
        triage: null,
        people: [{ id: p.id, name: p.name, avatar: null, affinity: p.affinity, trust: p.trust, feeling: p.feeling }],
        skills: i === 1 ? ["Juge des pizzas"] : [],
        memory: { messages: 40, places: [`#${channel}`], mood: MOOD },
      },
      createdAt: min(4 + i * 37),
      usage: { model: "claude-sonnet-5-5", provider: "anthropic", version: "1.14.0", fallbackReason: null, inputTokens: 6200 + i * 300, outputTokens: 180, reasoningTokens: 0, costUsd: 0.021 + i * 0.002, durationMs: 2400 + i * 200, calls: 2 },
    };
  });
}

export function learned(): LearnedEntry[] {
  const cat = (key: string): Category => {
    const c = CATS.find((x) => x.key === key) ?? CATS.find((x) => x.key === "other");
    if (!c) throw new Error(`unknown drawer ${key}`);
    return c;
  };
  const quote = (who: string, channel: string, text: string, at: string) => ({ messageId: `q${who}`, author: who, channelName: channel, at, content: text, link: null });
  return [
    { kind: "fact", at: min(2), memberId: "111", name: "Maëlle", avatar: null, factId: "111-f1", number: 2, current: true, category: cat("games"), nature: "fact", confidence: 0.9, content: "A fini Hollow Knight à 112 %.", reporter: null, source: quote("Maëlle", "jeux", "112 % les amis. je peux mourir en paix", min(3)), correction: null },
    { kind: "fact", at: hours(3), memberId: "113", name: "Sacha", avatar: null, factId: "113-f3", number: 4, current: true, category: cat("projects"), nature: "fact", confidence: 0.85, content: "Monte un serveur Factorio pour samedi.", reporter: null, source: quote("Sacha", "factorio", "serveur prêt samedi, ramenez vos trains", hours(3)), correction: null },
    { kind: "correction", at: hours(7), memberId: "110", name: "Nico", avatar: null, factId: "110-f5", number: 6, current: true, category: cat("tastes"), nature: "fact", confidence: 0.9, content: "Met de l'ananas sur la pizza, mais plus de jambon.", reporter: null, source: null, correction: { reason: "Il est devenu végétarien.", source: "site", by: "Nico", before: "Met de l'ananas et du jambon sur la pizza." } },
    { kind: "drawer", at: hours(20), category: { key: "cooking", label: "CUISINE", color: "#ff9f5a", personal: false, reason: "Trop de fragments sur la cuisine rangés dans GOÛTS." }, reason: "Trop de fragments sur la cuisine rangés dans GOÛTS.", count: 7 },
    { kind: "fact", at: days(1), memberId: "114", name: "Yanis", avatar: null, factId: "114-f4", number: 5, current: true, category: cat("habits"), nature: "inference", confidence: 0.55, content: "Se couche rarement avant 3 h.", reporter: null, source: quote("Yanis", "général", "bon cette fois je dors tôt", days(1)), correction: null },
    { kind: "removal", at: days(1), memberId: "124", name: "Victor", avatar: null, content: "Habite près de Lille.", reason: "Il ne voulait pas que ce soit archivé.", via: "site", by: "Victor" },
    { kind: "fact", at: days(2), memberId: "117", name: "Clara", avatar: null, factId: "117-f2", number: 3, current: true, category: cat("anecdotes"), nature: "reported", confidence: 0.65, content: "A organisé un tournoi de Mario Kart avec 14 personnes.", reporter: "Jade", source: quote("Jade", "soirées", "clara a géré le tournoi comme une pro", days(2)), correction: null },
  ];
}

export function actions(): ActionEntry[] {
  const rows: [string, ActionEntry["status"], Record<string, unknown>, string | null, string | null][] = [
    ["pinMessage", "done", { channel: "jeux" }, "Clara", null],
    ["createPoll", "done", { question: "Raid jeudi ou vendredi ?" }, "Maëlle", null],
    ["renameMember", "refused", { member: "Bastien", name: "Grille-pain" }, "Bastien", "Je ne renomme pas quelqu'un contre son gré."],
    ["createThread", "done", { name: "Factorio samedi" }, "Sacha", null],
    ["setRole", "refused", { role: "Admin" }, "Victor", "Seuls les admins peuvent donner ce rôle."],
    ["createChannel", "done", { name: "tournoi" }, "Clara", null],
    ["pinMessage", "failed", { channel: "général" }, null, "Discord a refusé : trop de messages épinglés."],
    ["renameChannel", "undone", { from: "vocal-2", to: "chill" }, "Alex", null],
  ];
  return rows.map(([tool, status, params, by, why], i) => ({ id: `a${String(i)}`, tool, tier: "controlled", params, status, refusalReason: why, requestedBy: by, createdAt: hours(i * 5 + 1), undoneAt: status === "undone" ? hours(i * 5) : null }));
}

export function triage(): TriageView {
  const rows: [string, string, string, number | null, string | null, string | null][] = [
    ["Nico", "général", "replied", 8, "Débat sur la pizza, il m'a cité.", null],
    ["Maëlle", "jeux", "silent", 4, "Discussion entre deux personnes, rien à ajouter.", null],
    ["Kurt", "cinéma", "silent", 3, "Citation, pas une question.", null],
    ["Sacha", "factorio", "replied", 7, "Question de calcul, je peux aider.", null],
    ["Yanis", "général", "silent", 2, "Il dit bonne nuit.", null],
    ["Romane", "mèmes", "ignored", null, null, "not_listened"],
    ["Bastien", "général", "silent", 5, "Provocation, je laisse passer.", null],
    ["Clara", "soirées", "replied", 9, "Elle organise, je connais le planning.", null],
    ["Kiwi", "vocal", "ignored", null, null, "foreign_bot"],
    ["Théo", "hardware", "silent", 4, "Avis sur un clavier, rien à ajouter.", null],
    ["Lou", "agents", "replied", 8, "Question sur moi dans AGENTS.", null],
    ["Jade", "dessins", "silent", 3, "Partage d'un dessin, je regarde.", null],
  ];
  return {
    counts: { total: 214, replied: 31, silent: 152, ignored: 31 },
    ignored: [{ reason: "not_listened", n: 18 }, { reason: "foreign_bot", n: 9 }, { reason: "outside_agents", n: 4 }],
    rows: rows.map(([author, channel, outcome, interest, reason, ignoredWhy], i) => ({
      id: `t${String(i)}`,
      outcome,
      reason: ignoredWhy,
      interest,
      addressed: false,
      channelName: channel,
      isDm: false,
      authorName: author,
      details: interest === null ? null : { triage: { ...TRIAGE(interest, reason ?? "", i === 6 ? "openrouter/auto" : undefined), fallbackReason: i === 6 ? "groq rate limited" : null } },
      createdAt: min(3 + i * 11),
    })),
  };
}

export function errors(): ErrorGroup[] {
  const attempt = (task: string, model: string, status: string, error: string | null, at: string) => ({ task, model, servedModel: null, provider: model.startsWith("claude") ? "anthropic" : "groq", status, error, fallbackReason: null, detail: null, durationMs: 1200, inputTokens: 900, outputTokens: 0, reasoningTokens: 0, createdAt: at });
  return [
    { task: "triage", model: "llama-3.1-8b-instant", error: "rate_limited", from: min(14), to: min(6), attempts: [attempt("triage", "llama-3.1-8b-instant", "rate_limited", null, min(14)), attempt("triage", "llama-3.1-8b-instant", "rate_limited", null, min(6))], next: null },
    { task: "analysis", model: "claude-haiku-5-5", error: "timeout", from: hours(5), to: hours(5), attempts: [attempt("analysis", "claude-haiku-5-5", "error", "Délai dépassé après 30 s.", hours(5))], next: attempt("analysis", "claude-haiku-5-5", "ok", null, hours(4.9)) },
    { task: "reply", model: "claude-sonnet-5-5", error: "overloaded", from: hours(20), to: hours(20), attempts: [attempt("reply", "claude-sonnet-5-5", "error", "Le fournisseur est surchargé (529).", hours(20))], next: attempt("reply", "claude-sonnet-5-5", "ok", null, hours(19.9)) },
  ];
}

export function system(): SystemView {
  const tasks = ["reply", "analysis", "reflection", "triage"];
  const daily = Array.from({ length: 31 }, (_, d) => {
    const day = new Date(NOW - (30 - d) * 86_400_000).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
    return tasks.map((task, t) => {
      const wave = 1 + Math.sin(d / 3 + t) * 0.35;
      const cost = [0.42, 0.18, 0.06, 0.01][t] ?? 0.01;
      return { day, task, costUsd: +(cost * wave).toFixed(3), calls: Math.round(([30, 80, 2, 210][t] ?? 1) * wave), inputTokens: Math.round(([180_000, 220_000, 30_000, 170_000][t] ?? 1) * wave), outputTokens: Math.round(([9_000, 14_000, 4_000, 8_000][t] ?? 1) * wave), reasoningTokens: 0, errors: d % 9 === t ? 1 : 0 };
    });
  }).flat();
  return {
    daily,
    byModel: [
      { task: "reply", model: "claude-sonnet-5-5", provider: "anthropic", calls: 860, inputTokens: 5_300_000, outputTokens: 210_000, costUsd: 12.4, medianMs: 2600, errors: 2, fallbacks: 0, served: null },
      { task: "analysis", model: "claude-haiku-5-5", provider: "anthropic", calls: 2410, inputTokens: 6_600_000, outputTokens: 420_000, costUsd: 5.3, medianMs: 1400, errors: 4, fallbacks: 0, served: null },
      { task: "reflection", model: "claude-opus-5-5", provider: "anthropic", calls: 60, inputTokens: 900_000, outputTokens: 120_000, costUsd: 1.8, medianMs: 14000, errors: 0, fallbacks: 0, served: null },
      { task: "triage", model: "llama-3.1-8b-instant", provider: "groq", calls: 6300, inputTokens: 5_100_000, outputTokens: 240_000, costUsd: 0, medianMs: 380, errors: 31, fallbacks: 12, served: ["openrouter/auto"] },
    ],
    byPerson: ["110", "111", "113", "116", "114", "121"].map((id, i) => ({ id, name: person(id).name, avatar: null, costUsd: +(3.1 - i * 0.45).toFixed(2), replies: 140 - i * 19 })),
    last24: { costUsd: 0.71, replyCostUsd: 0.46, calls: 412, errors: 3 },
    speed: { median: 2500, p95: 6100 },
    releases: {
      core: [
        { id: "c1", kind: "core", label: "1.14.0", sha: "a3f9c21e", previousSha: "9e1b2d4f", comment: "Je range mieux mes tiroirs.", items: [{ text: "Le rangement attend ton accord avant de fusionner deux fragments.", sha: "a3f9c21" }, { text: "Je relis le salon avant de répondre dans un fil.", sha: "77c0e1a" }], commits: [], createdAt: hours(9) },
        { id: "c0", kind: "core", label: "1.13.2", sha: "9e1b2d4f", previousSha: null, comment: null, items: [{ text: "Correction des mentions dans les réponses.", sha: "9e1b2d4" }], commits: [], createdAt: days(4) },
      ],
      site: [
        { id: "w1", kind: "site", label: "2.8.0", sha: "e8d7691a", previousSha: "35697c0b", comment: "Retour à la navigation d'avant.", items: [{ text: "Le menu redevient celui d'avant.", sha: "e8d7691" }], commits: [], createdAt: days(1) },
        { id: "w0", kind: "site", label: "2.7.0", sha: "4eb1914c", previousSha: null, comment: null, items: [{ text: "L'écran du bureau recharge seul à chaque version.", sha: "4eb1914" }], commits: [], createdAt: days(3) },
      ],
    },
    replyBudgetUsd: 1,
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
].map(([id, name, category]) => ({ id: id ?? "", name: name ?? "", category: category ?? null, isPublic: true }));

export function settings(): SettingsView {
  return { paused: false, spontaneity: 1, showFallbackTag: true, listenedChannelIds: ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c11", "c12"], reflectionHours: { midday: 12, evening: 22 }, tidyDryRun: true, channels: CHANNELS };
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
      counts: { messages: 48213, source_messages: 2140, dm_messages: 312, facts: 612, fact_rows: 1480, images: 930, images_described: 902, drawers: 15, personal_drawers: 2, members: PEOPLE.length, database_bytes: 412_000_000, oldest_message: days(214) },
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
      .map(({ f, p }) => ({ id: f.id, ref: f.ref, rank: f.number, memberId: p.id, memberName: p.name, avatar: null, category: f.category, categoryLabel: CATEGORIES[f.category]?.label ?? null, nature: f.nature, confidence: f.confidence, content: f.content, createdAt: f.createdAt })),
    messages: replies()
      .filter((r) => has(r.content) || has(r.authorName))
      .map((r) => ({ id: `m${r.id}`, channelId: "c1", channelName: r.channelName, isDm: false, authorId: r.authorId, authorName: r.authorName, avatar: null, content: r.content ?? "", images: null, createdAt: r.createdAt })),
    dossiers: PEOPLE.filter((p) => has(p.name) || p.aliases.some(has) || has(p.tagline)).map((p) => ({ id: p.id, name: p.name, username: p.username, avatar: null, tagline: p.tagline, facts: factsFor(p.id).length })),
    skills: SKILLS.filter((s) => has(s.name) || has(s.rule)).map((s) => ({ id: s.id, name: s.name, kind: s.kind, rule: s.rule, authorName: s.author, createdAt: s.createdAt })),
    journal: replies()
      .filter((r) => has(r.content) || has(r.details?.sent))
      .map((r) => ({ id: r.id, messageId: `m${r.id}`, channelName: r.channelName, authorName: r.authorName, content: r.content, sent: r.details?.sent ?? null, createdAt: r.createdAt })),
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
    screens: [
      { id: "e1", name: "Bureau", kind: "kiosque Debian", since: days(3), sound: true, music: "Orbite" },
      { id: "e2", name: "Télé du salon", kind: "navigateur", since: hours(2), sound: false, music: null },
      { id: "e3", name: "Sans nom", kind: "navigateur", since: min(12), sound: false, music: null },
    ],
    rotation: [
      ["archives", "La salle des archives", 20, true],
      ["chiffres", "Mes chiffres", 15, true],
      ["journal", "Ce que je fais", 15, true],
      ["machine", "La machine", 10, true],
      ["liens", "Carte des liens", 15, true],
      ["top", "Top du jour", 15, false],
      ["rebours", "Compte à rebours", 10, true],
      ["meteo", "Météo de l'humeur", 15, false],
    ].map(([key, label, seconds, on]) => ({ key: String(key), label: String(label), seconds: Number(seconds), on: Boolean(on) })),
    music: {
      on: true,
      music: 70,
      effects: 90,
      parts: [
        ["veille", "Veille", "#7cc4ff"],
        ["circuits", "Circuits", "#6ee7a8"],
        ["orbite", "Orbite", "#c4a0ff"],
        ["nuage", "Nuage", "#f5c04a"],
        ["retour", "Retour", "#ff8a95"],
      ].map(([key, label, color]) => ({ key: key ?? "", label: label ?? "", color: color ?? "", on: true })),
    },
    night: { start: 1, end: 8, mute: true, dim: true, sunrise: true },
    milestones: [
      { key: "facts", label: "Fragments, tous les", every: 100, step: 10 },
      { key: "bigFacts", label: "Gros palier, tous les", every: 1000, step: 100 },
      { key: "relations", label: "Relations, toutes les", every: 10, step: 1 },
      { key: "skills", label: "Skills, tous les", every: 5, step: 1 },
      { key: "replies", label: "Réponses en un jour", every: 100, step: 10 },
      { key: "versions", label: "Versions du noyau, toutes les", every: 10, step: 1 },
    ],
    ages: [
      { key: "month", label: "1 mois", on: true },
      { key: "hundred", label: "100 jours", on: true },
      { key: "year", label: "1 an", on: true },
    ],
    lastMilestone: { label: "1 200 fragments", at: days(4) },
    audience: { machine: false, names: true },
    animations: [
      ["Il retient une info", "Compteur géant"],
      ["Plusieurs infos d'un coup", "Mode rafale"],
      ["Premier fragment sur quelqu'un", "Le dossier qui s'ouvre"],
      ["Une relation monte", "Compteur géant"],
      ["Une relation baisse", "Compteur géant"],
      ["Nouveau skill", "Plein écran jaune"],
      ["Réflexion de midi", "Plein écran violet"],
      ["Réflexion du soir", "Mode cinéma"],
      ["Ménage du soir", "Scan et doublons"],
      ["Palier atteint", "Animation de palier"],
      ["Nouveau membre", "Sa scène"],
      ["Budget à 80 %", "Alerte budget"],
      ["Nouvelle version", "La télé qui s'allume"],
      ["Noyau de secours", "Glitch"],
      ["Réponses et actions", "Bandeau"],
      ["Lever", "Le lever"],
      ["Coucher", "Le coucher"],
    ].map(([event, animation], i) => ({ key: `a${String(i)}`, event: event ?? "", animation: animation ?? "", image: true, sound: event !== "Réponses et actions" })),
  };
}
