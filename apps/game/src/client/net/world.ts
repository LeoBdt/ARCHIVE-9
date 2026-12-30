import "./no-eval.ts";
import { SNAPSHOT_VERSION, worldSnapshot, type WorldSnapshot } from "@archive-9/game-protocol/snapshot";

export type { WorldSnapshot };

/** Why there is no world to build. */
export type WorldFailure =
  /** The site gives nothing to this account. */
  | "refused"
  /** This page is older than the site, or newer. */
  | "outdated"
  /** No answer, or one that can't be read. */
  | "unreachable";

/** The site works it out in seconds at worst. */
const WAIT_MS = 30_000;

/** The server as the site sees it, checked. Never throws: without it, the page says why. */
export async function loadWorld(url = "/api/jeu/monde"): Promise<WorldSnapshot | WorldFailure> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(WAIT_MS) });
    if (response.status === 401 || response.status === 403 || response.status === 404) return "refused";
    if (!response.ok) return "unreachable";
    const body: unknown = await response.json();
    const read = worldSnapshot.safeParse(body);
    if (read.success) return read.data;
    if (typeof body === "object" && body !== null && "version" in body && body.version !== SNAPSHOT_VERSION) return "outdated";
    console.error("world snapshot:", read.error.message);
    return "unreachable";
  } catch (error) {
    console.error("world snapshot:", error);
    return "unreachable";
  }
}
