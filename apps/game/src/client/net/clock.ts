const KEPT = 8;
/** A better reading is reached this slowly, in ms per ms: moves are stamped with it. In the 5 s between two pings, 50 ms: more than readings differ by. */
const DRIFT = 0.01;

/** The server's clock, worked out from round trips: the shortest one is the least wrong. */
export class ServerClock {
  #trips: { trip: number; offset: number }[] = [];
  #offset: number | null = null;
  #at = -Infinity;

  /** A first guess, a trip late, until a round trip comes back. */
  start(server: number, local: number): void {
    this.#trips = [{ trip: Infinity, offset: server - local }];
    this.#offset = null;
  }

  /** One round trip: asked and answered on our clock, read in between on the server's. */
  add(sent: number, server: number, received: number): void {
    const trip = received - sent;
    if (this.#trips.every((one) => one.trip === Infinity)) this.#offset = null;
    this.#trips = [...this.#trips, { trip, offset: server + trip / 2 - received }].slice(-KEPT);
  }

  /** How long the last one took, null before the first. */
  get trip(): number | null {
    const last = this.#trips.at(-1)?.trip ?? Infinity;
    return last === Infinity ? null : last;
  }

  now(local: number): number {
    let best = this.#trips[0];
    for (const one of this.#trips) if (best && one.trip < best.trip) best = one;
    const right = best?.offset ?? 0;
    // Until a round trip came back it is only a guess, corrected at once.
    this.#offset ??= right;
    const most = Math.max(0, local - this.#at) * DRIFT;
    this.#offset += Math.max(-most, Math.min(most, right - this.#offset));
    this.#at = Math.max(this.#at, local);
    return local + this.#offset;
  }
}
