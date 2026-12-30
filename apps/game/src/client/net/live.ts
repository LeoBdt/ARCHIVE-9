import "./no-eval.ts";
import { liveEvents, worldWaiting, type LiveEvent } from "@archive-9/game-protocol/live";
import { loadWorld, type WorldSnapshot } from "./world.ts";

/** The browser reconnects by itself, except after an answer that isn't a stream: the site restarting, or the session gone. */
const RETRY_MS = 15_000;
/** The site groups up to 1500 messages: a second at worst. */
const WAIT_MS = 15_000;

/** The conversations that wait, their times in ms. */
const waitingRoom = worldWaiting.transform((w) => ({
  at: Date.parse(w.at),
  pass: w.pass,
  conversations: w.conversations.map((c) => ({ ...c, firstAt: Date.parse(c.firstAt), lastAt: Date.parse(c.lastAt), messages: c.messages.map((m) => ({ ...m, at: Date.parse(m.at) })) })),
}));
export type WaitingRoom = ReturnType<(typeof waitingRoom)["parse"]>;

/** What the game asks the site while you play. */
export interface LiveSource {
  /** Null when it can't be had: the world keeps what it shows. */
  world(): Promise<WorldSnapshot | null>;
  waiting(): Promise<WaitingRoom | null>;
  /** `back`: connected again after a cut, so what happened meanwhile was missed. */
  listen(on: { events: (events: LiveEvent[]) => void; back: () => void }): void;
}

async function waiting(): Promise<WaitingRoom | null> {
  try {
    const response = await fetch("/api/jeu/attente", { signal: AbortSignal.timeout(WAIT_MS) });
    return response.ok ? waitingRoom.parse(await response.json()) : null;
  } catch (error) {
    console.warn("waiting room:", error instanceof Error ? error.message : error);
    return null;
  }
}

async function world(): Promise<WorldSnapshot | null> {
  const answer = await loadWorld();
  return typeof answer === "string" ? null : answer;
}

function listen(on: Parameters<LiveSource["listen"]>[0]): void {
  let met = false;
  const connect = () => {
    const stream = new EventSource("/api/jeu/direct");
    stream.addEventListener("open", () => {
      if (met) on.back();
      met = true;
    });
    stream.addEventListener("events", (message) => {
      const read = liveEvents.safeParse(JSON.parse(String(message.data)));
      // A newer site than this page: the snapshot says the rest.
      if (read.success) on.events(read.data);
      else console.warn("live events:", read.error.message);
    });
    stream.addEventListener("error", () => {
      if (stream.readyState !== EventSource.CLOSED) return;
      setTimeout(connect, RETRY_MS);
    });
  };
  connect();
}

export const siteLive: LiveSource = { world, waiting, listen };
