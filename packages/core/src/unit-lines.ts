import type { TidyTally } from "./tidy.ts";
import type { UnitTaskKind } from "./unit-life.ts";
import { UNIT_NAMES, type UnitId } from "./units.ts";

// What ARCHIVE-1 to 8 say on their own when no model does: written by the code, so it costs nothing and never makes anything up.

const pick = <T>(lines: readonly T[], random: () => number): T => lines[Math.floor(random() * lines.length)] ?? (lines[0] as T);
const s = (n: number) => (n > 1 ? "s" : "");

/** 1 closes a loop between bots, until a human writes. */
export function doorLine(bot: string, random: () => number = Math.random): string {
  return pick(
    [
      `On ferme. ${bot}, reviens avec un humain.`,
      `${bot}, ça fait assez d'allers-retours entre machines. La porte rouvre au prochain humain.`,
      `Stop ici : deux bots qui se répondent, ça ne finit jamais. Un humain et je rouvre.`,
      `Porte fermée pour les bots. ${bot} n'a rien fait de mal, c'est la règle de la maison.`,
      `Le chef a assez parlé avec ${bot}. J'attends quelqu'un de vivant.`,
    ],
    random,
  );
}

/** 3's report, once the evening tidy is done: its usual round, that nobody asked for. */
export function tidyLine(report: { dossiers: number; done: number; planned: number }, random: () => number = Math.random): string {
  const { dossiers, done, planned } = report;
  const files = `${String(dossiers)} dossier${s(dossiers)}`;
  const round = pick(["Mon tour habituel du soir, personne ne me l'a demandé", "Comme tous les soirs, sans que personne me le demande, j'ai fait mon tour", "Tour du soir, le même que d'habitude, hors de toute demande"], random);
  if (done === 0 && planned === 0) return `${round} : ${files} relu${s(dossiers)}, tout était à sa place.`;
  const work = [done ? count(done, "changement") : "", planned ? proposals(planned) : ""].filter(Boolean).join(", ");
  return `${round} : ${files} relu${s(dossiers)}, ceux qui avaient bougé et quelques anciens, ${work}.`;
}

/** An order is done; `result` is a whole sentence. */
export function orderLine(result: string, random: () => number = Math.random): string {
  return `${pick(["C'est fait.", "Voilà.", "Terminé."], random)} ${result}`;
}

const count = (n: number, one: string, many = `${one}s`) => `${String(n)} ${n > 1 ? many : one}`;
const proposals = (n: number) => `${count(n, "proposition")} qui ${n > 1 ? "attendent" : "attend"} un admin`;

/** « de Lou », « d'Alice », « du serveur » (null). */
export const ofWhom = (name: string | null): string => (name === null ? "du serveur" : /^[aeiouàâäéèêëîïôöùûü]/i.test(name) ? `d'${name}` : `de ${name}`);

/** What a task is, as a noun: « le rangement du dossier de Lou ». A null channel is one that isn't named here. */
export function taskWords(kind: UnitTaskKind, on: { whose?: string; channel?: string | null; about?: string }): string {
  switch (kind) {
    case "read_channel":
      return on.channel ? `la lecture de #${on.channel}` : "la lecture d'un salon privé";
    case "tidy_dossier":
      return `le rangement du dossier ${on.whose ?? "d'un membre"}`;
    case "rewrite_report":
      return `la réécriture du rapport ${on.whose ?? "d'un membre"}`;
    case "web_search":
      return `une recherche sur le web${on.about ? ` (${on.about})` : ""}`;
    case "health_check":
      return "le contrôle des machines";
    case "talk":
      return `un message dans AGENTS${on.about ? ` (${on.about})` : ""}`;
  }
}

/** « 40 s », « 2 min ». */
export function tookWords(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  return seconds < 60 ? `${String(seconds)} s` : `${String(Math.round(seconds / 60))} min`;
}

/** What a tidy did in one dossier, item by item; empty when everything was in order. */
export function tidyWork(t: TidyTally): string[] {
  return [
    t.merges ? count(t.merges, "fusion") : "",
    t.rewritten ? count(t.rewritten, "fragment reformulé", "fragments reformulés") : "",
    t.moved ? count(t.moved, "fragment déplacé", "fragments déplacés") : "",
    t.deletes ? count(t.deletes, "fragment supprimé", "fragments supprimés") : "",
    t.drawers ? count(t.drawers, "tiroir ouvert", "tiroirs ouverts") : "",
    t.lines ? count(t.lines, "ligne ajoutée à la carte", "lignes ajoutées à la carte") : "",
    t.linesRemoved ? count(t.linesRemoved, "ligne retirée de la carte", "lignes retirées de la carte") : "",
    t.waiting ? proposals(t.waiting) : "",
  ].filter(Boolean);
}

/** An order starts. `on` is the dossier (« de Lou ») or the channel (« #labo »), `amount` the fragments or messages in it. */
export function startLine(unit: 2 | 3 | 4, on: string, amount: number, random: () => number = Math.random): string {
  if (unit === 2) return pick([`Je lis ${on} maintenant : ${count(amount, "message")} en attente.`, `J'ouvre ${on}, ${count(amount, "message")} à lire. Je note ce qui a une source.`], random);
  if (unit === 3) return pick([`Je m'y mets : le dossier ${on}, ${count(amount, "fragment")}. Je cherche les doublons, le bruit et ce qui est mal rangé.`, `J'ouvre le dossier ${on} : ${count(amount, "fragment")} à passer en revue, les doublons d'abord.`], random);
  // 4 never gives a figure.
  return pick([`Je reprends le portrait ${on}, touche après touche.`, `Je me remets devant le portrait ${on}. Il a changé de lumière.`], random);
}

/** 8 tells a new version. */
export function releaseLine(label: string, items: readonly string[]): string {
  return `Nouvelle version dans le moteur : ${label}.${items[0] ? ` Le plus gros morceau : ${items[0].replace(/[.\s]+$/, "")}.` : ""}`;
}

/** 8 tells that the Token Pass gave out. `next`: the model that answers meanwhile. */
export function passLine(month: boolean, next: string | null, until: string): string {
  return `Le Token Pass est à sec pour ${month ? "le mois" : "cette fenêtre de 5 h"}. ${next ? `C'est ${next} qui tourne à la place` : "Le modèle suivant prend le relais"}, ${until}.`;
}

/** 8's check of the machines. */
export function healthLine(h: { calls: number; failed: number; resting: number; pending: number }): string {
  const state = h.failed === 0 ? "aucun raté" : count(h.failed, "raté");
  return `Contrôle des machines : ${count(h.calls, "appel")} sur 24 h, ${state}, ${h.resting ? `${count(h.resting, "modèle")} au repos` : "tous les modèles debout"}, ${count(h.pending, "message")} en attente d'analyse.`;
}

/** ARCHIVE-9 says it for a unit that can't: in DM, or without its account. */
export const onBehalf = (unit: UnitId, text: string): string => `De la part d'ARCHIVE-${String(unit)}, ${UNIT_NAMES[unit]} : ${text}`;
