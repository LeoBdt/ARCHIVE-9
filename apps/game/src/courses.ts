import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import type { Course, ServerMessage, Winner } from "@archive-9/game-protocol/protocol";
import type { Player } from "./world.ts";

/** Where a course starts and ends, in metres, and how far from there its player may say so: the width of its first stones, and of the temple. */
const ENDS: Record<Course, Record<"start" | "end", { x: number; y: number; z: number; reach: number }>> = {
  ruines: { start: { x: -62.5, y: 1.5, z: -191, reach: 6 }, end: { x: -56, y: 19.4, z: -208, reach: 7 } },
};

type Said = Extract<ClientMessage, { t: "course" }>;
type News = Extract<ServerMessage, { t: "course" }>;

/** Who finished each course last, until someone starts it again. Held in memory: gone when the server stops. */
export class Courses {
  readonly #last = new Map<Course, Winner | null>();
  /** When each player started, by course. */
  readonly #started = new Map<string, number>();

  /** What someone who comes in is told. A course nobody touched since the server started is not in it. */
  known(): News[] {
    return [...this.#last].map(([id, by]) => ({ t: "course", id, by }));
  }

  /** What everyone is told of it, or null when it isn't so: they must stand there, and have started to be able to end. */
  hear(player: Pick<Player, "memberId" | "name" | "pose">, { id, at, falls }: Said, now: number): News | null {
    const { x, y, z, reach } = ENDS[id][at];
    const { pose } = player;
    if (Math.hypot(pose.x - x, pose.z - z) > reach || Math.abs(pose.y - y) > reach) return null;
    const run = `${id} ${player.memberId}`;
    let by: Winner | null = null;
    if (at === "start") this.#started.set(run, now);
    else {
      const from = this.#started.get(run);
      if (from === undefined) return null;
      this.#started.delete(run);
      by = { name: player.name, falls, seconds: Math.round((now - from) / 100) / 10 };
    }
    this.#last.set(id, by);
    return { t: "course", id, by };
  }
}
