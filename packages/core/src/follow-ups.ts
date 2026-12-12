/** Follow-ups: something to ask someone about once a date has passed. */
export const FOLLOW_UP_LIMITS = {
  /** Noted by one analysis batch, at most. */
  perBatch: 3,
  /** Open at once for one person: the oldest goes when a new one comes. */
  openPerMember: 3,
  /** How far ahead a date can be. */
  aheadDays: 60,
  /** Left unasked this long after its date, it expires. */
  keptDays: 7,
} as const;

const STOP = new Set(["avec", "pour", "dans", "chez", "sans", "sous", "leur", "son", "sa", "ses", "une", "des", "les", "est", "été", "fait", "faire"]);

/** Whether a reply brought this follow-up up: one of its real words is in it, accents and case aside. */
export function mentionsFollowUp(about: string, said: string): boolean {
  const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words = plain(about).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w));
  const text = plain(said);
  return words.some((w) => text.includes(w.slice(0, Math.max(4, w.length - 2))));
}
