/** How the analysis and the tidy tell the journal about new tries and failures, in each call's detail. */
export const LEARNING_NOTES = {
  /** No usable answer: the packet or the part is tried again in two halves. */
  cutInTwo: "sortie inutilisable, coupé en deux",
  /** The run stopped: its messages wait, and come back at this time. */
  pendingUntil: "messages remis en attente, prochain essai à",
  pendingNextPass: "messages remis en attente pour le prochain passage",
  /** A tidy part that failed waits for the next evening. */
  tidyNextEvening: "repris au prochain rangement",
} as const;
