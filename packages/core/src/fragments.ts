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
