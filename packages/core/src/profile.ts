// The identity card of a dossier: six fields everyone has, and the lines ARCHIVE-9 adds itself.

/** The same six for everyone, in this order. « Inconnu » until a fragment says it. */
export const BASE_FIELDS = [
  { key: "first_name", label: "Prénom" },
  { key: "age", label: "Âge" },
  { key: "city", label: "Ville" },
  { key: "occupation", label: "Études / travail" },
  { key: "main_game", label: "Joue surtout à" },
  { key: "languages", label: "Langues" },
] as const;

export type BaseFieldKey = (typeof BASE_FIELDS)[number]["key"];

export const BASE_FIELD_KEYS: readonly string[] = BASE_FIELDS.map((f) => f.key);

export const isBaseField = (key: string): boolean => BASE_FIELD_KEYS.includes(key);

/**
 * Longest name of a line ARCHIVE-9 adds. The name sits in the 150 px first column of the
 * identity table, in the pixel font at 12 px (about 9 px a letter): two lines of 16.
 */
export const FIELD_LABEL_MAX = 32;

/**
 * Longest value a person or an admin types on the site. The VALEUR column is about 440 px
 * wide at 1280 px, in the 14.5 px mono font (about 9 px a letter): two lines of 50.
 */
export const FIELD_VALUE_MAX = 100;

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** The key of a line from its name: « Pseudo Steam » → pseudo_steam. */
export function fieldKey(label: string): string {
  return fold(label)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Two names of a line count as the same when they only differ by case, accents or spaces. */
export const sameFieldLabel = (a: string, b: string): boolean => fieldKey(a) === fieldKey(b);

export interface CardField {
  label: string;
  value: string;
  note: string | null;
}

/** The card the bot reads before replying: known values only, on one short line. */
export function cardLine(fields: readonly CardField[]): string {
  return fields.map((f) => `${f.label} : ${f.value}${f.note ? ` (${f.note})` : ""}`).join(" · ");
}
