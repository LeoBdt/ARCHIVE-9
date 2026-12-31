import type { ReadRule } from "./schedule.ts";

/** How the analysis and the tidy tell the journal about new tries and failures, in each call's detail. */
export const LEARNING_NOTES = {
  /** No usable answer: the packet or the part is tried again in two halves. */
  cutInTwo: "sortie inutilisable, coupé en deux",
  /** The run stopped: its messages wait, and come back at this time. */
  pendingUntil: "messages remis en attente, prochain essai à",
  pendingNextPass: "messages remis en attente pour le prochain passage",
  /** A tidy part that failed waits for the next evening. */
  tidyNextEvening: "repris au prochain rangement",
  /** An unreadable reflection, tried again at once. */
  reflectionAgain: "sortie illisible, nouvel essai tout de suite",
  /** A reflection that failed all its tries waits, and comes back at this time. */
  reflectionUntil: "réflexion reportée, prochain essai à",
  /** The evening tidy ran although the reflection failed: the start of its journal line. */
  tidyWithoutReflection: "Rangement sans réflexion ce soir",
  /** Why a value of a card changed: the summary rewrote it from its fragments. */
  cardWithSummary: "réécrit avec le rapport, d'après ses fragments",
} as const;

/** « essai 2 sur 3 », in a call's detail. */
export const tryNote = (n: number, of: number) => `essai ${String(n)} sur ${String(of)}`;

/** What the analysis never notes, for safety: never told what it was, only its kind. */
export const WITHHELD_KINDS = ["password", "key", "bank"] as const;
export type WithheldKind = (typeof WITHHELD_KINDS)[number];
const WITHHELD_LABELS: Record<WithheldKind, string> = { password: "mot de passe", key: "clé", bank: "info bancaire" };
/** The words every withheld note carries, so the journal finds it in a call's detail. */
export const WITHHELD_MARK = "pour sécurité";

/** « 2 infos écartées pour sécurité : mot de passe, clé » */
export function withheldNote(kinds: readonly WithheldKind[]): string {
  const n = kinds.length;
  const labels = [...new Set(kinds)].map((k) => WITHHELD_LABELS[k]).join(", ");
  return `${String(n)} info${n > 1 ? "s" : ""} écartée${n > 1 ? "s" : ""} ${WITHHELD_MARK} : ${labels}`;
}

/** Ends the detail of a call that looked at an image or a file of a private DM: until its answer is recorded, nothing else says whose it is. */
export const PRIVATE_DM_MARK = "MP privé";

/** The words every note of why the analysis read now starts with, so the journal finds it in a call's detail. */
export const READ_MARK = "lu :";
const READ_ORDER: ReadRule[] = ["done", "long", "full", "reflection", "catchup", "order"];
const READ_WORDS: Record<ReadRule, [string, string]> = {
  done: ["finie", "finies"],
  long: ["en attente depuis 1 h", "en attente depuis 1 h"],
  full: ["qui remplit un paquet", "qui remplissent un paquet"],
  reflection: ["lue avant la réflexion", "lues avant la réflexion"],
  catchup: ["lue pendant un rattrapage", "lues pendant un rattrapage"],
  order: ["lue sur demande", "lues sur demande"],
};

/** « lu : 2 conversations finies, 1 qui remplit un paquet », one rule per conversation of a packet. */
export function readNote(rules: readonly ReadRule[]): string {
  const parts = READ_ORDER.flatMap((rule) => {
    const n = rules.filter((r) => r === rule).length;
    return n ? [`${String(n)} ${READ_WORDS[rule][n > 1 ? 1 : 0]}`] : [];
  });
  // The word « conversation » once, on the first.
  const first = parts[0]?.replace(/^(\d+) /, (_, n: string) => `${n} conversation${Number(n) > 1 ? "s" : ""} `);
  return `${READ_MARK} ${[first, ...parts.slice(1)].filter(Boolean).join(", ")}`;
}

