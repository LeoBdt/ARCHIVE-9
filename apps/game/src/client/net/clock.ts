const KEPT = 8;

/** The server's clock, worked out from round trips: the shortest one is the least wrong. */
export class ServerClock {
  #trips: { trip: number; offset: number }[] = [];

  /** A first guess, a trip late, until a round trip comes back. */
  start(server: number, local: number): void {
    this.#trips = [{ trip: Infinity, offset: server - local }];
  }

  /** One round trip: asked and answered on our clock, read in between on the server's. */
  add(sent: number, server: number, received: number): void {
    const trip = received - sent;
    this.#trips = [...this.#trips, { trip, offset: server + trip / 2 - received }].slice(-KEPT);
  }

  now(local: number): number {
    let best = this.#trips[0];
    for (const one of this.#trips) if (best && one.trip < best.trip) best = one;
    return local + (best?.offset ?? 0);
  }
}
