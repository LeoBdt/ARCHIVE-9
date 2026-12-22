import type { UnitId } from "@archive-9/core";
import type { TeamNow, TeamUnit, TeamWork } from "../../team-types.ts";

/** Lit at work, dark at rest, shut by its cap, frozen when the bot is paused or offline. */
export type RoomState = "work" | "free" | "cap" | "off";

/** The chief first, then by number. */
export const ORDER: UnitId[] = [9, 1, 2, 3, 4, 5, 6, 7, 8];

interface About {
  role: string;
  does: string;
  not: string;
  /** Where its own account speaks. */
  discord: string;
  /** Its page of the journal. */
  journal: string;
  /** What the day counts, one and many. */
  word: [string, string];
  /** What comes back once the cap frees up. */
  next?: string;
}

export const ABOUT: Record<UnitId, About> = {
  9: {
    role: "Répond, réfléchit, change d'humeur, agit sur le serveur quand on le confirme. Le seul à avoir un « moi ».",
    does: "Parler partout où on l'appelle, agir avec confirmation, écrire dans son carnet.",
    not: "Bannir, expulser, supprimer, toucher aux permissions.",
    discord: "@ARCHIVE-9 partout, et ses surnoms dans AGENTS. Mène la réunion du soir.",
    journal: "reply",
    word: ["action", "actions"],
  },
  1: {
    role: "Décide à qui s'adresse chaque message, garde la porte entre bots, vérifie les skills proposées.",
    does: "Laisser passer un message, ou non. Couper une boucle entre bots.",
    not: "Répondre à la place d'ARCHIVE-9.",
    discord: "Trois mots, pas plus : répond quand on lui parle. Dans AGENTS, prévient quand il ferme la porte aux bots, et les autres peuvent l'appeler.",
    journal: "triage",
    word: ["tri", "tris"],
  },
  2: {
    role: "Lit les conversations finies et en tire les fragments, chacun avec sa source.",
    does: "Ajouter un fragment, corriger ou retirer un des siens.",
    not: "Noter un mot de passe, une clé ou une info bancaire.",
    discord: "Répond quand on lui parle, sources à l'appui : « d'où tu sais ça ? ». Un admin peut lui faire lire un salon. Dans AGENTS, les autres peuvent l'appeler.",
    journal: "analysis",
    word: ["analyse", "analyses"],
    next: "prochaine lecture",
  },
  3: {
    role: "Chaque soir, relit des dossiers en entier : fusionne les doublons, jette le bruit, reformule, déplace.",
    does: "Fusionner, supprimer, déplacer, réécrire, ouvrir un tiroir perso.",
    not: "Fusionner ou supprimer sans accord quand le mode d'essai est allumé.",
    discord: "Répond quand on lui parle, range un dossier sur demande. Dans AGENTS, un bilan par soir, et les autres peuvent l'appeler.",
    journal: "fragment",
    word: ["dossier", "dossiers"],
  },
  4: {
    role: "Écrit le rapport, la carte et l'accroche de chaque dossier.",
    does: "Réécrire un rapport, remplir une ligne de carte à partir des fragments.",
    not: "Écrire une valeur sans fragment derrière.",
    discord: "Répond quand on lui parle, réécrit un rapport sur demande. Dans AGENTS, les autres peuvent l'appeler.",
    journal: "analysis",
    word: ["rapport", "rapports"],
    next: "prochain rapport",
  },
  5: {
    role: "Le seul qui sort : il cherche sur le web et lit des pages quand une réponse en a besoin.",
    does: "Deux sorties au plus par réponse.",
    not: "Chercher un membre ou le serveur : la requête est refusée.",
    discord: "Répond quand on lui parle, part chercher sur demande. Dans AGENTS, les autres peuvent l'appeler.",
    journal: "web",
    word: ["sortie", "sorties"],
    next: "prochaine sortie",
  },
  6: {
    role: "Tire les PDF et les CSV, regarde les images et lit les pièces jointes.",
    does: "Décrire une image, résumer un fichier, tirer un document de 10 Mo au plus.",
    not: "Écouter un audio, regarder une vidéo.",
    discord: "Répond quand on lui parle. Dans AGENTS, les autres peuvent l'appeler.",
    journal: "analysis",
    word: ["pièce", "pièces"],
    next: "prochaine image",
  },
  7: {
    role: "Accueille à voix haute ceux qui arrivent en vocal, avec un fragment de leur dossier.",
    does: "Lire un fragment que tout le vocal a le droit de connaître.",
    not: "Entendre ce qui se dit : il est en sourdine.",
    discord: "En vocal, à la place d'ARCHIVE-9. À l'écrit, répond quand on lui parle, et les autres peuvent l'appeler dans AGENTS.",
    journal: "voice",
    word: ["accueil", "accueils"],
    next: "prochain accueil",
  },
  8: {
    role: "Suit les pannes, les secours et les versions, et explique pourquoi ARCHIVE-9 a fait quelque chose.",
    does: "Lire les journaux, écrire le texte d'une version.",
    not: "Redémarrer ou réparer quoi que ce soit.",
    discord: "Répond quand on lui parle : « t'as bugué ? », « pourquoi t'as dit ça ? ». Dans AGENTS, les autres peuvent l'appeler.",
    journal: "system",
    word: ["contrôle", "contrôles"],
  },
};

/** What the pause stops, and how it reads. The others go on. */
const PAUSED: Partial<Record<UnitId, string>> = { 1: "Rien à trier pendant la pause", 5: "Aucune réponse, aucune sortie", 7: "Pas d'accueil pendant la pause" };

export interface Status {
  state: RoomState;
  chip: string;
  text: string;
}

/** A unit's state, from what the bot publishes and what its day cost. `hour` writes a time of day. */
export function statusOf(unit: TeamUnit, now: TeamNow, hour: (iso: string) => string, amount: (usd: number) => string): Status {
  if (now.offlineSince) return { state: "off", chip: "HORS LIGNE", text: `Plus de nouvelles depuis ${hour(now.offlineSince)}` };
  const jobs = now.jobs.filter((j) => j.unit === unit.id);
  if (jobs[0]) return { state: "work", chip: "AU TRAVAIL", text: jobs.length > 1 ? `${jobs[0].what}, et ${String(jobs.length - 1)} autre${jobs.length > 2 ? "s" : ""}` : jobs[0].what };
  if (now.pausedSince && unit.id === 9) return { state: "off", chip: "EN PAUSE", text: `En pause depuis ${hour(now.pausedSince)}` };
  const paused = now.pausedSince ? PAUSED[unit.id] : undefined;
  if (paused) return { state: "off", chip: "EN PAUSE", text: paused };
  const cap = unit.cap;
  if (cap?.stops && cap.spentUsd >= cap.capUsd) return { state: "cap", chip: "PLAFOND ATTEINT", text: `${amount(cap.spentUsd)} dépensés${cap.freeAt ? `, ${ABOUT[unit.id].next ?? "reprise"} vers ${hour(cap.freeAt)}` : ""}` };
  const last = unit.works[0];
  return { state: "free", chip: "LIBRE", text: last ? `Dernier travail à ${hour(last.at)}` : "Rien ces dernières 24 h" };
}

export const BINS = 48;
export const BIN_MS = 30 * 60_000;

/** How many works in each half hour since `from`. */
export function binsOf(works: Pick<TeamWork, "at">[], from: string): number[] {
  const start = Date.parse(from);
  const bins = Array.from({ length: BINS }, () => 0);
  for (const w of works) {
    const i = Math.floor((Date.parse(w.at) - start) / BIN_MS);
    if (i >= 0 && i < BINS) bins[i] = (bins[i] ?? 0) + 1;
  }
  return bins;
}
