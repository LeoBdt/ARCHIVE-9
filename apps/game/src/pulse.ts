import type { ServerFigures } from "@archive-9/game-protocol/protocol";

/** The figures cover this long, and are worked out once for all: a page asks as often, and asking more brings nothing newer. */
export const PULSE_MS = 5_000;

/** How the server is doing, for the players who show it. Counted at each tick, whoever asks: an ask only reads what is there. */
export class Pulse {
  readonly #places: number;
  #since: number;
  #ticks = 0;
  #work = 0;
  #figures: ServerFigures | null = null;

  constructor(places: number, now: number) {
    this.#places = places;
    this.#since = now;
  }

  /** Null for its first few seconds. */
  get figures(): ServerFigures | null {
    return this.#figures;
  }

  /** A tick that took `work` milliseconds just ended. */
  beat(work: number, now: number): void {
    this.#ticks++;
    this.#work += work;
    const passed = now - this.#since;
    if (passed < PULSE_MS) return;
    this.#figures = {
      work: Math.round((this.#work / this.#ticks) * 100) / 100,
      rate: Math.round((this.#ticks * 1_000) / passed),
      memory: Math.round(process.memoryUsage.rss() / 2 ** 20),
      up: Math.floor(process.uptime() / 60),
      places: this.#places,
    };
    this.#since = now;
    this.#ticks = this.#work = 0;
  }
}
