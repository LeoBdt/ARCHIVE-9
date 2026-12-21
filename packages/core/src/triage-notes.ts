/** What the code knows for sure about one message the triage judges, so the model doesn't guess it. */
export interface TargetFacts {
  /** Set when it comes from the person just answered: seconds since that answer. */
  followUpSeconds: number | null;
  /** Who it replies to on Discord, when that isn't ARCHIVE-9. */
  repliesTo: string | null;
  /** Others it @mentions, when it doesn't mention ARCHIVE-9. */
  mentions: string[];
}

export function targetNotes(number: number, facts: TargetFacts): string[] {
  const target = `La cible ${String(number)}`;
  const notes: string[] = [];
  if (facts.followUpSeconds !== null) {
    notes.push(
      `${target} vient de la personne à qui ARCHIVE-9 a répondu ${String(facts.followUpSeconds)} s plus tôt, sans que personne d'autre n'ait écrit : peut-être la suite de leur échange, peut-être pas. Regarde à qui elle parle.`,
    );
  }
  if (facts.repliesTo) notes.push(`${target} est une réponse Discord à ${facts.repliesTo}.`);
  if (facts.mentions.length) notes.push(`${target} mentionne ${facts.mentions.join(", ")}.`);
  return notes;
}

/** The journal's reason when the person just answered turns out not to be talking to ARCHIVE-9. */
export function followUpDeclined(facts: Pick<TargetFacts, "repliesTo" | "mentions">, reason: string): string {
  const others = facts.repliesTo ? [facts.repliesTo] : facts.mentions;
  return `suite de notre échange, mais ${others.length ? `il parlait à ${others.join(", ")}` : "pas pour moi"} : ${reason}`;
}
