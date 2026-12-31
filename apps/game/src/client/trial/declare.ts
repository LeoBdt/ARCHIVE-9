/**
 * Something being tried. Each has its own file in trials/, named after it, and that file is all there is to write:
 * the page loads it, the owner's settings on the site list it, and both forget it once the file is gone.
 * The build reads it too, outside a browser: the game is imported inside `load`, never at the top.
 */
export interface Trial {
  /** What the owner reads, in French. */
  name: string;
  /** One sentence for them, in French: what it changes in the game. */
  about?: string;
  /** The ways to try, by id, with what the owner reads. None: it is on or off. */
  variants?: Record<string, string>;
  /** Until the owner chooses. Otherwise on, with the first variant. */
  default?: string;
  /** The lowest goes first; 0 if not said. */
  order?: number;
  /** What it replaces in the page's very first picture (one CSS selector): kept hidden until it is there, unless it is off. */
  covers?: string;
  /**
   * Loads it, before the world is built. What it gives back runs once the world stands, before its first frame.
   * `asked` is the variant, or on the development server exactly what the address says.
   */
  load: (variant: string, asked: string) => Promise<(() => unknown) | undefined>;
}

/** What the site shows of a trial (trials.json). */
export interface TrialView {
  id: string;
  name: string;
  about?: string;
  variants: { id: string; name: string }[];
  default: string;
}

export const OFF = "off";
/** The only variant of a trial that has none. */
export const ON = "on";
/** The tag the site puts in the page, with what the owner chose. */
export const CHOICES = "trial-choices";

const ID = /^[a-z0-9-]{1,40}$/;

export function idOf(file: string): string {
  return /([^/]+)\.ts$/.exec(file)?.[1] ?? file;
}

/** Checked when the page is built: a wrong declaration stops there, and never reaches the site. */
export function view(id: string, trial: Trial): TrialView {
  const variants = Object.entries(trial.variants ?? {}).map(([key, name]) => ({ id: key, name }));
  const first = trial.default ?? variants[0]?.id ?? ON;
  for (const key of [id, ...variants.map((it) => it.id)]) if (!ID.test(key)) throw new Error(`trial ${id}: "${key}" is not a usable id`);
  if (variants.some((it) => it.id === OFF || it.id === ON)) throw new Error(`trial ${id}: "${OFF}" and "${ON}" are taken`);
  if (![OFF, ...(variants.length ? variants.map((it) => it.id) : [ON])].includes(first)) throw new Error(`trial ${id}: no variant "${first}" to start with`);
  if (![trial.name, trial.about ?? trial.name, ...variants.map((it) => it.name)].every((name) => typeof name === "string" && name.trim())) throw new Error(`trial ${id}: a name is missing`);
  return { id, name: trial.name, ...(trial.about && { about: trial.about }), variants, default: first };
}

/**
 * The rule that hides what a trial covers. The first picture comes before any script, so the style sheet itself reads the owner's choice.
 * Once the trials are loaded (start.ts) it hides nothing any more, even if one of them broke.
 */
export function coverRule(trial: TrialView, covers: string): string {
  const says = (choice: string) => `:has(meta[name="${CHOICES}"][content*='"${trial.id}":"${choice}'])`;
  const on = trial.default === OFF ? `${says("")}:not(${says(`${OFF}"`)})` : `:not(${says(`${OFF}"`)})`;
  return `html:not([data-tried])${on} ${covers}{visibility:hidden}`;
}

/** The variant to load, or "off". A choice this version doesn't know counts as none. */
export function variantOf(trial: TrialView, choice: string | undefined): string {
  const known = choice === OFF || (trial.variants.length ? trial.variants.some((it) => it.id === choice) : choice === ON);
  return known && choice !== undefined ? choice : trial.default;
}

/** The same on the development server, where the address chooses: `?ui=1`, `?arrivee=b`. Not named, it is off. */
export function askedVariant(trial: TrialView, asked: string | null): string {
  if (asked === null) return OFF;
  const chosen = variantOf(trial, asked);
  return chosen === OFF && asked !== OFF ? (trial.variants[0]?.id ?? ON) : chosen;
}

/** What the site wrote in the page; anything else counts as nothing chosen. */
export function readChoices(text: string | null | undefined): Record<string, string> {
  try {
    const value: unknown = JSON.parse(text ?? "{}");
    return value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter((it): it is [string, string] => typeof it[1] === "string")) : {};
  } catch {
    return {};
  }
}
