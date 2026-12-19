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
} as const;

/** « essai 2 sur 3 », in a call's detail. */
export const tryNote = (n: number, of: number) => `essai ${String(n)} sur ${String(of)}`;
