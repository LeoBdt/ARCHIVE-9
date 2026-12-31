import { checkPortrait } from "@archive-9/ai";
import { answerPortrait, budgetSpent, dropOldPortraits, portraitsCost, portraitStands, recordAiUsage, takePortrait, type Portrait, type SqlClient } from "@archive-9/db";
import { lookSchema } from "@archive-9/game-protocol/account";
import { PORTRAIT_PX, PORTRAIT_SHARE, PORTRAIT_WAIT_MS } from "@archive-9/game-protocol/portrait";
import { lookedAt } from "./files.ts";
import { loadFrames, type VisionDeps } from "./vision.ts";

/** The database says when someone asks; this catches a notice that got lost while the page still waits. */
const POLL_MS = 10_000;
const TIDY_MS = 3_600_000;
/** A model that hangs doesn't hold the next player. */
const AT_ONCE = 3;

export interface PortraitDeps extends Pick<VisionDeps, "db" | "ai" | "log" | "budget"> {
  client: SqlClient;
  /** Tests put theirs. */
  load?: typeof loadFrames;
}

/** Why it failed, for the log alone: a warning would show in the journal, open to all, and a query's own message holds what it wrote. */
const reason = (err: unknown): string => {
  if (!(err instanceof Error)) return "unknown";
  const { code } = (err.cause ?? err) as { code?: unknown };
  return typeof code === "string" ? code : err.name;
};

/** The day's pictures: the cap they share with everything the bot looks at, then their own part of it. */
async function capReached({ db, budget }: PortraitDeps): Promise<boolean> {
  const cap = budget();
  return (await portraitsCost(db)) >= cap * PORTRAIT_SHARE || (await budgetSpent(db, "vision", cap));
}

async function answer(deps: PortraitDeps, portrait: Portrait): Promise<void> {
  const { db, ai, log } = deps;
  if (await capReached(deps)) {
    await answerPortrait(db, portrait.id, { status: "cap" });
    return;
  }
  const loaded = await (deps.load ?? loadFrames)(`https://cdn.discordapp.com/avatars/${portrait.memberId}/${portrait.avatar}.png?size=${String(PORTRAIT_PX)}`).catch((err: unknown) => {
    log.info({ reason: reason(err) }, "game portrait not loaded");
    return null;
  });
  const picture = loaded?.frames[0];
  if (!picture) {
    await answerPortrait(db, portrait.id, { status: "unsent" });
    return;
  }
  // Erased while it loaded, or too long to load: it goes no further.
  if (!(await portraitStands(db, portrait.id, PORTRAIT_WAIT_MS))) return;
  const outcome = await checkPortrait(ai, picture, lookSchema.parse(portrait.code), portrait.askedAt.getTime() + PORTRAIT_WAIT_MS);
  // Counted with the other pictures, as one posted on the server.
  const filed = lookedAt("image image");
  await recordAiUsage(db, outcome.usage.map((u) => ({ ...u, ...filed })));
  const costUsd = outcome.usage.reduce((sum, u) => sum + (u.costUsd ?? 0), 0);
  const { state, ...said } = outcome.answer ?? { state: outcome.usage.length ? ("down" as const) : ("unsent" as const) };
  await answerPortrait(db, portrait.id, { status: state, ...said, costUsd });
  log.info({ state }, "game portrait answered");
}

/** Answers those who show their profile picture in the game. Returns how to stop. */
export function startPortraits(deps: PortraitDeps): () => void {
  const { db, log } = deps;
  let busy = 0;
  let stopped = false;
  const work = async (): Promise<void> => {
    if (stopped || busy >= AT_ONCE) return;
    busy++;
    try {
      for (let next = await takePortrait(db, PORTRAIT_WAIT_MS); next; next = await takePortrait(db, PORTRAIT_WAIT_MS)) {
        const { id } = next;
        void work();
        await answer(deps, next).catch(async (err: unknown) => {
          log.info({ reason: reason(err) }, "game portrait failed");
          await answerPortrait(db, id, { status: "down" });
        });
      }
    } catch (err) {
      log.info({ reason: reason(err) }, "game portraits: database");
    } finally {
      busy--;
    }
  };
  void deps.client.listen("archive9", (payload) => {
    if (payload.includes('"game_portraits"')) void work();
  });
  const poll = setInterval(() => {
    void work();
  }, POLL_MS);
  const tidy = setInterval(() => {
    void dropOldPortraits(db).catch((err: unknown) => {
      log.info({ reason: reason(err) }, "game portraits: database");
    });
  }, TIDY_MS);
  void work();
  return () => {
    stopped = true;
    clearInterval(poll);
    clearInterval(tidy);
  };
}
