import { hash, pick, rng } from "../game/engine/boot.js";
import { madeUpFragment } from "../game/dev/made-up-fragments.js";
import { fromSnapshot } from "../game/data/snapshot.js";
import { DESIGN_RELEASES } from "./releases.ts";
import { REFLECTION_HOURS } from "./mind.ts";
import { devBonds, devGraves, devMind, devWorld, idOf } from "./worlds.ts";

// What the site's own routes would answer for the made-up servers of worlds.ts: Vite serves them in the site's place (vite.config.ts).

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const iso = (at: number) => new Date(at).toISOString();
type World = NonNullable<ReturnType<typeof devWorld>>;

/** Skill by skill, what the design drew from its place on the shelf. */
const skills = (world: World, now: number) =>
  world.skills.list.map(({ id, name }, k) => {
    const r = rng(hash("skill" + String(k)));
    r();
    const author = pick(["Lou", "Nico", "Sacha", "Malik", "Jade"], r) as string;
    return { id, name, kind: k % 5 === 0 ? "permanent" : "triggered", authorId: idOf(author), author, uses: 1 + Math.floor(r() * 40), createdAt: iso(now - (2 + k * 3) * DAY) };
  });

/** Only the versions its snapshot tells of. */
const versions = (world: World) =>
  world.releases.map((r) => DESIGN_RELEASES.find((x) => x.kind === r.kind && x.label === r.label) ?? { id: r.label, kind: r.kind, label: r.label, sha: "0".repeat(16), comment: null, items: [], commits: [], createdAt: r.at });

const AREAS: [key: string, label: string][] = [["reply", "Réponse"], ["triage", "Tri"], ["analysis", "Analyse"], ["memory", "Mémoire"], ["dossiers", "Dossiers"], ["investigation", "Enquête"], ["web", "Web"], ["files", "Fichiers"], ["pace", "Cadence"], ["budgets", "Budgets"], ["skills", "Skills"], ["discord", "Discord"]];
const ORIGINS = { bench: "mesuré au banc", prod: "recalé sur la prod", eye: "à l'œil", imposed: "imposé", computed: "calculé" };
const LIMITS: Record<string, [name: string, value: string, origin: string][]> = {
  reply: [["Étapes par réponse","6","eye"], ["Tokens écrits par tour","2 000 tokens","eye"], ["Message auquel il répond","1 500 car.","prod"], ["Autres messages du fil","300 car.","eye"], ["Mémoire courte du fil","6 h","eye"], ["Résultats de searchArchives","12 résultats","eye"], ["Section de doc lue par howIWork","2 500 car.","eye"], ["Skills ajoutées au prompt","10","eye"], ["Notes de carnet par jour","3","eye"], ["Rappels datés","3 / 3","eye"], ["Portée d'un rappel","60 j / 7 j","eye"]],
  triage: [["Tokens écrits par le tri","2 000 tokens","eye"]],
  analysis: [["Tokens écrits par l'analyse","16 000 tokens","bench"], ["Messages lus d'un coup","8 000 tokens","prod"], ["Quand une conversation est lue","15 min / 1 h / 10 min","prod"], ["Conversation lue sans attendre sa fin","8 000 tokens","prod"], ["Messages déjà lus montrés avant une conversation","6 / 45 min","prod"], ["Analyse finie, gardée à l'écran","15 s","computed"], ["Corrections relues par l'analyse","15","prod"]],
  memory: [["Tokens écrits par le rangement","16 000 tokens","bench"], ["Opérations par passe de rangement","20 / 10 / 10 / 10 / 2","prod"], ["Fragments relus d'un coup","6 000 tokens","bench"], ["Tokens écrits par une réflexion","8 000 tokens","eye"], ["Essais d'une réflexion illisible","3 / 1 h","prod"], ["Tokens d'un résumé de dossier","2 000 tokens","bench"], ["Éléments par liste de son état","10","eye"], ["Changements par liste","2","eye"], ["Affinité gagnée ou perdue par jour","1","eye"]],
  dossiers: [["Encore là, sur la page du Royaume","45 min","prod"], ["Nom d'une ligne de la carte","32 car.","computed"], ["Valeur corrigée sur le site","100 car.","computed"], ["Tiroirs personnels","6","eye"]],
  investigation: [["Requêtes SQL du soir","4","eye"], ["Lectures de code du soir","4","eye"], ["Lignes lues en SQL","100 lignes / 200 lignes","eye"], ["Délai d'une requête SQL","10 s / 20 s","eye"], ["Cellule SQL","300 car.","eye"], ["Code lu d'un coup","200 lignes / 12 000 car.","eye"], ["Résultats d'une recherche de code","30 résultats","eye"], ["Fichiers listés d'un dossier","150","bench"], ["Code du site lu sur GitHub","20 / 256 Ko / 6 s","bench"]],
  web: [["Recherches ou lectures web","2","bench"], ["Liens de sources sous une réponse","3","eye"], ["Résultats d'une recherche","5 résultats / 400 car.","bench"], ["Délai d'une recherche","10 s","eye"], ["Page téléchargée","2 Mo / 8 s","eye"], ["Texte gardé d'une page","6 000 car.","eye"], ["Redirections suivies","4","eye"]],
  files: [["Fichier texte joint","200 Ko","eye"], ["PDF joint","5 Mo / 50 pages / 20 s","eye"], ["Texte lu d'un fichier","30 000 car.","eye"], ["Image regardée","8 Mo","eye"], ["Tokens d'une description","3 000 tokens","eye"]],
  pace: [["Messages relus par rattrapage","1 000","eye"], ["Salon rattrapable","7 j","eye"], ["Validité d'une estimation","15 min","eye"], ["Interventions spontanées par heure","2 / 5 / 12","eye"], ["Actions confirmées par heure","5","eye"], ["Délai pour confirmer une action","10 min","eye"], ["Réponses à un autre bot","10","eye"], ["Écart entre deux réponses à un bot","10 s","eye"], ["Demandes IA du site par jour","200","eye"], ["Délai d'une demande du site","90 s","eye"], ["Arrêt propre du site","30 s","computed"], ["Même problème dans le journal","5 min","eye"], ["Essais de la voix pour un accueil","2 / 1,5 s","prod"]],
  budgets: [["Budget des réponses","1 $","eye"], ["Budget du tri","0,2 $","eye"], ["Budget de l'analyse","0,1 $","eye"], ["Budget des images et fichiers","0,1 $","eye"], ["Budget de la voix","0,5 $","eye"], ["Coûts vérifiés auprès d'OpenRouter","60 / 5 min","computed"], ["Délai pour trouver un coût exact","24 h","computed"], ["Alerte du Token Pass","80 %","computed"], ["Budget du web","0,25 $","computed"]],
  skills: [["Skills par membre","10","eye"], ["Skills sur le serveur","200","eye"], ["Règle d'une skill","400 car.","eye"], ["Durée d'une skill temporaire","7 j","eye"]],
  discord: [["Message envoyé","2 000 car.","imposed"], ["Sondage","10 / 55 car. / 168 h","imposed"], ["Pseudo / nom de salon","32 car. / 100 car.","imposed"], ["Fichier qu'il dépose","10 Mo","imposed"]],
};
/** The pass's windows of the last 7 days: [opened, ended (hours ago), used, calls, full (hours ago), calls sent to OpenRouter meanwhile]. */
const WINDOWS: [number, number, number, number, number | null, number | null][] = [[2, -3, 0.62, 212, null, null], [9, 4, 1, 612, 5.1, 23], [27, 22, 0.18, 148, null, null], [33, 28, 0.41, 260, null, null], [51, 46, 1, 590, 47.3, 31], [57, 52, 0.22, 131, null, null], [75, 70, 0.35, 207, null, null], [99, 94, 0.29, 166, null, null], [104, 99, 0.12, 64, null, null], [123, 118, 0.57, 301, null, null], [128, 123, 0.08, 40, null, null], [147, 142, 0.44, 233, null, null]];
const pass = (now: number) => ({
  projectedShare: 0.46,
  windows: WINDOWS.map(([from, to, usedUsd, calls, full, fallbacks], i) => ({ startedAt: iso(now - from * 60 * MINUTE), endsAt: iso(now - to * 60 * MINUTE), open: i === 0, usedUsd, limitUsd: 1, calls, fullAt: full === null ? null : iso(now - full * 60 * MINUTE), fallbacks })),
  byTask: [["reply", 2140, 0.82, 23, 0.03], ["analysis", 1310, 0.64, 0, 0], ["reflection", 62, 0.08, 0, 0]].map(([task, passCalls, passUsd, fallbacks, costUsd]) => ({ task, passCalls, passUsd, fallbacks, costUsd })),
});
const system = (world: World, now: number) => ({
  pass: world.tokenPass && pass(now),
  openrouter: { balanceUsd: 4.12, takenAt: iso(now - 18 * MINUTE) },
  limits: { items: AREAS.flatMap(([area]) => (LIMITS[area] ?? []).map(([name, value, origin]) => ({ area, name, value, origin }))), areas: AREAS, origins: Object.entries(ORIGINS) },
});

const RULES = { tickMs: 5 * MINUTE, finishedAfterMs: 15 * MINUTE, maxWaitMs: 60 * MINUTE, settleMs: 10 * MINUTE, fullTokens: 8000, embedBatch: 64 };
/** The first pass at or after the next time it is `hour` o'clock in Paris. */
function passAt(now: number, hour: number): number {
  const wall = new Date(new Date(now).toLocaleString("en-US", { timeZone: "Europe/Paris" }));
  const ahead = [0, 1].map((d) => new Date(wall.getFullYear(), wall.getMonth(), wall.getDate() + d, hour).getTime() - wall.getTime()).find((ms) => ms > 0) ?? 0;
  return Math.ceil((now + ahead) / RULES.tickMs) * RULES.tickMs;
}
const NAMES = ["Nico", "Lou", "Sacha", "Malik", "Jade", "Inès", "Kurt", "Élise", "Thomas", "Mina", "Axel", "Noé", "Zoé", "Hugo"];
const REQUESTS = ["Relire un dossier après une correction", "Vérifier un nouveau skill", "Répondre à un commentaire sur ma caboche", "Grand ménage des dossiers"];
function waiting(world: string, now: number) {
  const r = rng(5150);
  const [tidy = 0, redo = 0, vectors = 0, requests = 0, cooling = 0] = world === "vide" ? [] : world === "gros" ? [14, 9, 1000, 8, 3] : [6, 2, 23, 2, 1];
  const nameAt = (i: number) => NAMES[i % NAMES.length] ?? "";
  const changed = Math.ceil(tidy * 0.65);
  const midday = passAt(now, 12);
  const evening = passAt(now, 22);
  const view = {
    rules: RULES,
    reflection: { at: iso(Math.min(midday, evening)), kind: midday < evening ? "midday" : "evening", hour: midday < evening ? 12 : 22, eveningAt: iso(evening) },
    tidy: { items: Array.from({ length: tidy }, (_, i) => ({ name: nameAt(i), facts: 12 + Math.floor(r() * 70), changed: i < changed, tidiedAt: i < changed || r() < 0.3 ? null : iso(now - (3 + Math.floor(r() * 12)) * DAY) })), changed, older: tidy - changed },
    redo: Array.from({ length: redo }, (_, i) => ({ name: nameAt(i + 5), corrected: 1 + Math.floor(r() * 3), removed: r() < 0.4 ? 1 : 0 })),
    vectors,
    requests: Array.from({ length: requests }, (_, i) => ({ id: `rq${i}`, label: pick(REQUESTS, r) as string, by: { name: nameAt(i + 2) }, at: iso(now - (2 + i * 3) * MINUTE), status: i === 0 ? "running" : "pending" })),
    cooling: Array.from({ length: cooling }, (_, i) => ({ id: ["deepseek-v3", "gemini-flash", "mistral-small"][i % 3], reason: ["trop de demandes (429)", "ne répond plus", "réponse illisible"][i % 3], until: iso(now + (9 + i * 7) * MINUTE) })),
  };
  return view;
}

const NATURES: Record<string, string> = { FAIT: "fact", SELON: "reported", "POUR RIRE": "probable_joke", "DÉDUIT ?": "inference" };
/** A made-up message's ID says its channel's place in the snapshot. */
const messageId = (channel: number) => "14" + String(channel).padStart(16, "0");
const TAGLINES = ["Casse tout en voulant l'améliorer, puis répare en direct.", "Toujours la première à lancer un sondage.", "Répond dans la minute, même à 3 h du matin.", "Le plus calme du serveur, jusqu'à ce qu'on parle de Factorio.", "Poste une recette par semaine dans #cuisine, personne ne la fait.", "Classe tout en tier-list, même les grille-pains.", "Vient surtout le soir et repart avec le dernier mot.", "Parle peu, mais toujours au bon moment.", "A un avis sur chaque alim et le donne.", "Revient après chaque absence comme s'il n'était jamais parti."];
/** What heads a dossier: steady for a name. */
function heading(world: World, id: string, name: string, fragments: number) {
  const r = rng(hash(name) + 11);
  const firstSeenAt = iso(Date.UTC(2026, 7, 14) + Math.floor(r() * 125) * DAY);
  const others = world.people.filter((p) => !p.isBot && p.id !== id).map((p) => ({ name: p.name, w: r() })).sort((a, b) => b.w - a.w).slice(0, 3);
  return { tagline: fragments ? (pick(TAGLINES, r) as string) : null, messages: Math.round((fragments + 3) * 37 + r() * 200), firstSeenAt, stats: id === world.server.id ? null : { peers: others.map((p, i) => ({ name: p.name, n: Math.round((fragments + 9) * (3 - i) * (0.6 + r() * 0.4)) })) } };
}
function dossier(world: World, id: string) {
  const { DOSSIERS } = fromSnapshot(world) as unknown as { DOSSIERS: { id: string | null; name: string; items: number[] }[] };
  const one = DOSSIERS.find((d) => d.id === id);
  const person = world.people.find((p) => p.id === id);
  if (!one) return person ? { ...heading(world, id, person.name, 0), facts: [] } : null;
  const rooms = world.channels.map((c, i) => ({ i, name: c.name, n: c.messages.people + c.messages.bots })).filter((c) => c.n > 30);
  return {
    ...heading(world, id, one.name, one.items.length),
    facts: one.items.map((drawer, k) => {
      const f = madeUpFragment(one.name, k, drawer, rooms.map((c) => c.name)) as { ref: string; text: string; nat: string[]; selon: string; conf: number; at: number; where: string };
      const source = messageId(rooms.find((c) => c.name === f.where)?.i ?? 0);
      return {
        ref: f.ref, number: k + 1, category: world.drawers[drawer]?.key ?? "", nature: NATURES[f.nat[0] ?? ""] ?? "fact", confidence: f.conf / 5, content: f.text,
        reportedByName: f.nat[0] === "SELON" ? f.selon : null, sourceMessageId: source, source: `https://discord.com/channels/${world.server.id ?? "@me"}/1/${source}`, createdAt: iso(f.at),
      };
    }),
  };
}
function message(world: World, id: string) {
  const channel = /^14\d{16}$/.test(id) ? world.channels[Number(id.slice(2))] : undefined;
  return channel ? { found: true, hidden: false, isDm: false, channelName: channel.name } : { found: false };
}

/** The answer to `/api` + path on that server. null: not found there. undefined: the site answers, not us. */
export function devSite(path: string, name: string, now = Date.now()): unknown {
  const world = devWorld(name, now);
  const [, day] = /^\/jeu\/cimetiere\/(\d{4}-\d\d-\d\d)$/.exec(path) ?? [];
  if (world && day !== undefined) return devGraves(name, day, now);
  const [, route, id] = /^\/(me|skills|versions|systeme|waiting|esprit|relations|dossiers|messages)(?:\/(\w+))?$/.exec(path) ?? [];
  if (!world || !route || (route === "dossiers" || route === "messages") !== (id !== undefined)) return undefined;
  switch (route) {
    case "me": return { id: idOf("Toi") };
    case "skills": return skills(world, now);
    case "versions": return versions(world);
    case "systeme": return system(world, now);
    case "esprit": return { ...devMind(name, now), reflectionHours: REFLECTION_HOURS };
    case "relations": return devBonds(name, world, now);
    case "waiting": return waiting(name, now);
    case "dossiers": return dossier(world, id ?? "");
    default: return message(world, id ?? "");
  }
}
