import { parisHour } from "../game/data/snapshot.js";
import { JOKES, madeUpNote, whyMoved } from "../game/data/made-up-mind.js";
import { hash, pick, rng } from "../game/engine/boot.js";

// The bot's mind and its bonds on the made-up servers, as GET /api/esprit and GET /api/relations give them. The words and the draws are the design's.

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const iso = (at: number) => new Date(at).toISOString();
/** Never -0, which JSON doesn't keep. */
const round = (x: number) => Math.round(x * 10) / 10 || 0;

const RESOLUTIONS = ["Laisser #tech finir son débat avant de le résumer.", "Ne plus répondre à Kurt par une blague quand il pose une vraie question.", "Citer mes sources dès que je cherche sur le web.", "Demander avant de tirer un PDF de dix pages.", "Ne pas relancer le grille-pain plus d'une fois par soirée.", "Saluer ceux qui reviennent après une longue absence.", "Répondre plus court après minuit.", "Retenir le prénom des nouveaux dès leur premier message.", "Ne jamais trancher un débat politique à la place des autres.", "Dire quand je ne sais pas, au lieu de broder.", "Ne pas réveiller #cuisine pour une seule recette.", "Laisser Glyphrain parler sans le traduire à chaque fois.", "Prévenir quand une réponse va être longue.", "Relire un message modifié avant d'y répondre.", "Garder les surnoms pour ceux qui les aiment.", "Ne pas compter les messages de quelqu'un devant lui."];
const OPINIONS = ["La tier-list des grille-pains de Lou est ce que le serveur a fait de mieux cette année.", "Les débats sur les alims durent trop longtemps pour ce qu'ils règlent.", "Glyphrain écrit mieux quand personne ne le lit.", "#blabla est plus drôle le dimanche soir.", "Un résumé de soirée doit tenir en dix lignes.", "Sacha a raison sur Factorio, mais pas sur les délais.", "Les sondages du vocal tranchent rarement quoi que ce soit.", "Un bon surnom vient toujours d'une erreur.", "#cuisine mérite plus de monde.", "Les jeux de gestion valent mieux que leur réputation ici.", "On devrait garder une trace des paris perdus.", "Kurt pose les meilleures questions, souvent à 2 h du matin.", "Le salon #finance est trop sérieux pour son propre bien.", "Une blague expliquée reste une blague, juste plus lente.", "Les vocaux de plus de deux minutes devraient être interdits.", "Le rap français des années 2000 revient trop souvent dans les wrapped."];
const MOODS: [mood: string, icon: string][] = [["curieux, le serveur bouge beaucoup", "curious"], ["plutôt content de ma soirée", "neutral"], ["fatigué, trop de messages d'un coup", "tired"], ["amusé par le sondage du vocal", "amused"], ["un peu agacé par les bots", "annoyed"], ["calme, rien à signaler", "neutral"], ["curieux de la suite du débat", "curious"], ["amusé, Lou a encore frappé", "amused"], ["en plein bug après la mise à jour", "glitch"], ["fatigué mais content", "tired"]];
const FEELINGS = ["Toujours là quand il faut.", "Me chambre souvent, je crois que c'est affectueux.", "Pose des questions précises, j'aime bien.", "On ne se parle pas beaucoup.", "Je ne sais pas encore quoi penser de lui.", "Me teste un peu trop.", "Un peu sec avec moi ces jours-ci.", "Drôle, mais pas toujours fiable.", "M'apprend des choses sur #tech.", "Répond à tout le monde sauf à moi."];
const FEEDBACK: [content: string, about: string | null, verdict: string | null, why: string | null][] = [["Tu réponds trop vite quand on parle de foot, laisse-nous finir.", "les débats de #sport", "partial", "J'attends la fin des échanges, sauf quand on me pose une question."], ["Tes résumés de soirée sont trop longs.", "les résumés", "adopted", "Je résume en dix lignes maintenant."], ["J'aime bien quand tu donnes tes sources.", null, "adopted", "J'en ai fait une habitude."], ["Arrête de traduire Glyphrain, c'est le jeu de le deviner.", null, "adopted", "Je ne traduis plus que si on me le demande."], ["Tu pourrais saluer quand quelqu'un revient.", null, "adopted", "J'en ai fait une résolution."], ["Moins de blagues sur le grille-pain stp.", "le grille-pain", "partial", "Je garde une blague par soirée, pas zéro."], ["Tu dis « en vrai » tout le temps.", null, "adopted", "Noté, j'essaie de m'en passer."], ["Tu as oublié de répondre à ma question dans #tech.", "#tech", null, null], ["Dis-le quand tu n'es pas sûr.", null, "adopted", "Je le dis maintenant, au lieu de broder."], ["Les PDF sont super, continue.", "les fichiers", "ignored", "Rien à changer, mais merci."], ["Évite de ressortir mes vieux messages devant tout le monde.", null, "partial", "Plus en public, sauf si tu me le demandes."], ["Tu parles trop dans #agent-2 la nuit.", "#agent-2", "ignored", "On m'y appelle, je réponds."]];
const AUTHORS = ["Lou", "Nico", "Malik", "Jade", "Sacha", "Inès", "Kurt", "Théo"];
export const REFLECTION_HOURS = { midday: 12, evening: 22 };

/** The last `n` reflections, newest first: at 12:00 and 22:00 in Paris, a few minutes after the hour. */
function slots(n: number, now: number): { at: number; evening: boolean }[] {
  const out: { at: number; evening: boolean }[] = [];
  for (let hour = now - (now % HOUR); out.length < n; hour -= HOUR) {
    const h = parisHour(hour);
    const at = hour + (1 + (hash("s" + String(out.length)) % 9)) * 60_000;
    if ((h === 12 || h === 22) && at < now) out.push({ at, evening: h === 22 });
  }
  return out;
}

interface Version {
  version: number;
  label: number;
  source: "initial" | "reflection" | "midday" | "rollback";
  createdAt: string;
  state: { mood: string; icon: string; notes: string; resolutions: string[]; opinions: string[]; runningJokes: string[] };
}

/** How much of each there is: versions, items of its lists, feedback. */
export interface MindSize { versions: number; resolutions: number; opinions: number; jokes: number; pending: number; reviewed: number }

export function madeUpMind(size: MindSize, now: number) {
  const n = size.versions;
  const at = slots(n, now);
  const some = (pool: string[], from: number, count: number) => Array.from({ length: count }, (_, j) => pool[(from + j) % pool.length] ?? "");
  const newest = 76 + (at[0]?.evening ? 0.5 : 0);
  let evenings = 0;
  const history = at.map(({ at: when, evening }, i): Version => {
    const shift = Math.floor(evenings / 2);
    if (evening) evenings++;
    const [mood, icon] = i === 0 ? ["curieux, le serveur bouge beaucoup", "curious"] : (MOODS[(i * 3 + 1) % MOODS.length] ?? ["", "neutral"]);
    // The lists change in the evening, the jokes at midday too.
    return {
      version: 200 + n - i,
      label: newest - i * 0.5,
      source: i === n - 1 && n < 30 ? "initial" : i === 9 ? "rollback" : evening ? "reflection" : "midday",
      createdAt: iso(when),
      state: { mood, icon, notes: "", resolutions: some(RESOLUTIONS, shift, size.resolutions), opinions: some(OPINIONS, shift + 1, size.opinions), runningJokes: some(JOKES, Math.floor(i / 3), size.jokes) },
    };
  });
  for (const [i, v] of [...history.entries()].reverse()) {
    const before = history[i + 1];
    v.state.notes = before && i % 4 === 2 && v.source === before.source ? before.state.notes : (String(madeUpNote(v.source, n - i)));
  }
  const reflections = history.filter((v) => v.source === "reflection");
  const pending = Array.from({ length: size.pending }, (_, i) => {
    const [content, about] = FEEDBACK[(i * 5) % FEEDBACK.length] ?? ["", null];
    const waited = (size.pending - i) * Math.max(1, 20 / size.pending) * Math.max(1, size.pending / 30) * HOUR;
    return { id: `p${i}`, author: AUTHORS[i % AUTHORS.length] ?? "", content, about, source: i % 3 ? "discord" : "site", createdAt: iso(now - waited) };
  });
  const reviewed = Array.from({ length: size.reviewed }, (_, i) => {
    const [content, about, verdict, verdictReason] = FEEDBACK[(i * 7 + 3) % FEEDBACK.length] ?? ["", null, null, null];
    const by = reflections[Math.min(reflections.length - 1, Math.floor(i / 2))];
    const reviewedAt = by ? Date.parse(by.createdAt) : now - (i + 1) * DAY;
    return { id: `r${i}`, author: AUTHORS[(i * 3 + 1) % AUTHORS.length] ?? "", content, about, source: i % 2 ? "discord" : "site", createdAt: iso(reviewedAt - (3 + (i % 5)) * HOUR), verdict, verdictReason, reviewedLabel: by?.label ?? newest, reviewedAt: iso(reviewedAt) };
  });
  return { history, pending, reviewed };
}

/** Someone it knows. `facts`: the fragments of their dossier; without one, a few are drawn. */
export interface Known { id: string; name: string; isBot: boolean; facts: number | null }

export function madeUpBonds(known: readonly Known[], count: number, now: number) {
  const people = known.map(({ id, name, isBot, facts }) => {
    const r = rng(hash("rel" + name));
    const drift = 2 + Math.sqrt(facts ?? 1 + Math.floor(r() * 8)) * 2.2;
    const affinity = round(Math.max(-50, Math.min(50, (r() * 2 - 0.55) * drift)));
    const trust = round(Math.max(0, Math.min(50, 25 + (r() * 2 - 0.7) * drift * 0.8)));
    return { id, name, isBot, avatar: null, affinity, trust, feeling: r() < 0.8 ? (pick(FEELINGS, r) as string) : null, week: 0, weekTrust: 0 };
  });
  const r = rng(77);
  // From the last whole hour, so that the panels find the same dates a moment later.
  const hour = now - (now % HOUR);
  const step = () => (r() < 0.35 ? 0 : round(((r() < 0.7 ? 1 : -1) * (1 + Math.floor(r() * 5))) / 10));
  const moves = Array.from({ length: count }).flatMap((_, k) => {
    const p = people[Math.floor(r() ** 1.6 * people.length)];
    if (!p) return [];
    let affinityDelta = step();
    const trustDelta = step();
    if (!affinityDelta && !trustDelta) affinityDelta = 0.2;
    p.week = round(p.week + affinityDelta);
    p.weekTrust = round(p.weekTrust + trustDelta);
    const reason = whyMoved(affinityDelta + trustDelta, r) as string;
    const sourceMessageId = r() < 0.7 ? String(1e17 + k) : null;
    return [{ memberId: p.id, name: p.name, avatar: null, affinityDelta, trustDelta, reason, sourceMessageId, createdAt: iso(hour - ((k + r() * 0.8) / count) * 6.9 * DAY) }];
  });
  people.sort((a, b) => b.affinity - a.affinity);
  return { people, moves };
}
