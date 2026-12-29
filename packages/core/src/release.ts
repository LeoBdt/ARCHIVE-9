/** A commit as the changelog needs it. */
export interface ReleaseCommit {
  sha: string;
  /** First line of the message. */
  title: string;
  /** The rest of the message: a squash merge keeps the PR's details there. */
  body: string;
  files: string[];
}

export const RELEASE_KINDS = ["core", "site", "screen"] as const;
export type ReleaseKind = (typeof RELEASE_KINDS)[number];

/** How a line of the notes is filed. */
export const RELEASE_ITEM_TYPES = ["new", "changed", "fixed", "removed"] as const;
export type ReleaseItemType = (typeof RELEASE_ITEM_TYPES)[number];

/** What a commit changed: the bot (core), the site, le direct (screen), several, or none (docs, CI). */
export function commitTouches(files: readonly string[]): Set<ReleaseKind> {
  const kinds = new Set<ReleaseKind>();
  for (const file of files) {
    if (file.startsWith("apps/screen/")) kinds.add("screen");
    else if (file.startsWith("apps/web/")) kinds.add("site");
    else if (file.startsWith("apps/bot/") || file.startsWith("packages/ai/") || file.startsWith("packages/core/")) kinds.add("core");
    else if (file.startsWith("packages/db/")) {
      // The database serves both: a site page query only touches the site.
      kinds.add(file.includes("site") ? "site" : "core");
    }
  }
  return kinds;
}

/** The conventional prefix of a commit title (« feat », « fix », « revert »…), or null. */
export function commitPrefix(title: string): string | null {
  if (/^revert\b/i.test(title)) return "revert";
  return /^([a-z]+)(\([^)]*\))?!?:/i.exec(title)?.[1]?.toLowerCase() ?? null;
}

/** The game isn't open yet: what is written under its name stays out of the changelogs and of le direct. */
export function isHiddenCommit(title: string): boolean {
  return /^(?:revert:?\s+"?)?[a-z]+\(game\)!?:/i.test(title);
}

/**
 * The type the code accepts for a line, given the commit it comes from: a fix is never new,
 * a revert or a refactor never either. The model's choice stands otherwise.
 */
export function checkItemType(prefix: string | null, type: ReleaseItemType): ReleaseItemType {
  if (type !== "new") return type;
  if (prefix === "fix") return "fixed";
  if (prefix === "revert") return "removed";
  if (prefix && prefix !== "feat") return "changed";
  return type;
}

/** Site and screen version x.y.z from the previous one: a new feature bumps y, anything else z. */
export function nextSiteVersion(previous: string | null, titles: readonly string[]): string {
  const [major = 1, minor = 0, patch = 0] = (previous ?? "").split(".").map(Number);
  if (!previous) return "1.0.0";
  const feature = titles.some((t) => /^feat(\(|!|:)/.test(t));
  return feature ? `${String(major)}.${String(minor + 1)}.0` : `${String(major)}.${String(minor)}.${String(patch + 1)}`;
}

/** The lowest number each side may carry: raise it here to renumber a side on the next start. */
export const VERSION_FLOOR = { site: "2.0.0", screen: "1.0.1" } as const;

function parts(label: string): number[] {
  return label.split(".").map((n) => Number(n) || 0);
}

/** True when a x.y.z label is lower than another. */
export function versionBelow(label: string, than: string): boolean {
  const a = parts(label);
  const b = parts(than);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
}
