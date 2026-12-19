/** Crockford's alphabet: no I, L, O or U, so a reference reads and types without doubt. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const FRAGMENT_REF_LENGTH = 6;

/** A random fragment reference such as `K7QX3M`. */
export function newFragmentRef(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  return Array.from(random(FRAGMENT_REF_LENGTH), (b) => ALPHABET[b % 32] ?? "0").join("");
}

/** `#k7qx3m`, `K7QX3M` or `k7-qx3m` → `K7QX3M`; null when it isn't a reference. */
export function parseFragmentRef(value: string): string | null {
  const clean = value.trim().replace(/^#/, "").replace(/[\s-]/g, "").toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1");
  return clean.length === FRAGMENT_REF_LENGTH && /^[0-9A-HJKMNP-TV-Z]+$/.test(clean) ? clean : null;
}

/** Who removed a fragment, in words: its `deleted_by` read for people. */
export function deletedByLabel(by: string | null, memberId: string, memberName: string): string {
  if (by === "archive-9") return "mon rangement";
  if (by === "analysis") return "mon analyse";
  if (by === "mp-prives") return "/mp-prives";
  if (by === memberId) return memberName;
  return by ?? "inconnu";
}

/** What became of a fragment drawn from a message, as the db tells it. */
export interface FateOfSource {
  ref: string;
  memberId: string;
  memberName: string;
  how: "removed" | "merged" | "corrected";
  content: string;
  deletedBy: string | null;
  byName: string | null;
  reason: string | null;
  newContent: string | null;
  mergedInto: string | null;
  mergedContent: string | null;
}

/**
 * One line for the model next to an archived message: a removal says the message shouldn't be
 * told as true, a merge says nothing was wrong, a correction gives the person's version.
 */
export function sourceFateNote(f: FateOfSource): string {
  const was = `#${f.ref} (« ${f.content} »)`;
  const why = f.reason ? `, raison : « ${f.reason} »` : "";
  if (f.how === "merged") {
    return f.mergedInto
      ? `${was} fusionné dans #${f.mergedInto} (« ${f.mergedContent ?? ""} ») : rien de faux, l'info vit là.`
      : `${was} fusionné dans un fragment retiré depuis.`;
  }
  if (f.how === "corrected") return `${was} corrigé par ${f.byName ?? f.memberName} : « ${f.newContent ?? ""} »${why}. C'est sa version qui compte.`;
  // Its text stays out: /mp-prives took it back because it was private.
  if (f.deletedBy === "mp-prives") return `#${f.ref} retiré avec /mp-prives : c'est privé, pas faux. N'en parle pas ailleurs.`;
  const by = f.byName ? `${f.byName} (admin)` : deletedByLabel(f.deletedBy, f.memberId, f.memberName);
  const own = f.deletedBy === f.memberId && !f.byName;
  return `${was} retiré par ${by}${why}. ${own ? "Ne le redis pas comme vrai." : "Ne le présente pas comme sûr."}`;
}
