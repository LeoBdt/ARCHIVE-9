import { JOKE_TINTS, type WorldSnapshot } from "./snapshot.ts";

type Mind = WorldSnapshot["mind"];

/** The self state as the site keeps it, dates as they come from the database or from JSON. */
export interface MindHistory {
  history: readonly {
    version: number;
    label: number;
    source: Mind["versions"][number]["source"];
    createdAt: Date | string;
    state: { icon?: string | undefined; notes: string; opinions: readonly string[]; runningJokes: readonly string[]; resolutions?: readonly string[] | undefined };
  }[];
  pending: readonly unknown[];
  reviewed: readonly { verdict: string | null }[];
}

/** A joke keeps its colour as long as it is told the same way. */
export function jokeTint(joke: string): number {
  let h = 2166136261;
  for (const c of joke) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619);
  return (h >>> 0) % JOKE_TINTS;
}

const missing = (from: readonly string[], list: readonly string[]) => from.filter((x) => !list.includes(x)).length;

/** What the world shows of its mind: counts, dates and colours, none of its words. */
export function mindOf({ history, pending, reviewed }: MindHistory, hours: Mind["hours"]): Mind {
  const now = history[0]?.state;
  return {
    hours,
    versions: history.map(({ version, label, source, createdAt, state }, i) => {
      const before = history[i + 1]?.state;
      return {
        version,
        label,
        source,
        at: new Date(createdAt).toISOString(),
        icon: state.icon ?? null,
        page: state.notes !== "" && state.notes !== before?.notes,
        changes: before
          ? {
              resolutions: missing(state.resolutions ?? [], before.resolutions ?? []),
              added: missing(state.opinions, before.opinions) + missing(state.runningJokes, before.runningJokes),
              removed: missing(before.opinions, state.opinions) + missing(before.runningJokes, state.runningJokes),
            }
          : null,
      };
    }),
    lists: { resolutions: now?.resolutions?.length ?? 0, opinions: now?.opinions.length ?? 0, jokes: (now?.runningJokes ?? []).map(jokeTint) },
    feedback: { pending: pending.length, reviewed: reviewed.map(({ verdict }) => (verdict === "adopted" || verdict === "partial" || verdict === "ignored" ? verdict : null)) },
  };
}
