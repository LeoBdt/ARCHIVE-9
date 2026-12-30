/** The delay covers the worst of the last 3 s, kept by slices of 250 ms. */
const SLICE_MS = 250;
/**
 * Replaying recordings on a local network, at 30 ± 10 ms and at 60 ± 30 ms with hold-ups: remembering 2 s shows people 3 to 9 ms
 * sooner but stopped 1.1 to 1.3 times as long, and 5 s holds on to one bad moment without stopping them much less.
 */
const SLICES = 12;
/** A delay that is no longer the right one gets there this slowly: a hold-up of 150 ms is made up for 5 % faster, about the least change of speed people notice. */
const CATCH_UP_MS = 3_000;

/**
 * How late to show someone, so that their next position is there when it is needed. The network decides: each position says
 * how late it came, and the delay follows, by playing their life a little faster or slower.
 */
export class Playout {
  #slices: number[] = [];
  #worst = -Infinity;
  #sliceAt = -Infinity;
  #wanted: number | null = null;
  #delay = 0;
  #local = -Infinity;

  /** A position was heard at `local`, and the last picture had needed it since `from`. */
  heard(from: number, local: number): void {
    // A page that draws nothing, hidden or stuck, learns nothing.
    const drawing = local - this.#local <= SLICE_MS;
    if (!drawing && this.#wanted !== null) return;
    const late = (drawing ? this.#local : local) - from;
    if (local - this.#sliceAt >= SLICE_MS) {
      if (this.#worst > -Infinity) this.#slices = [...this.#slices, this.#worst].slice(1 - SLICES);
      this.#worst = -Infinity;
      this.#sliceAt = local;
    }
    this.#worst = Math.max(this.#worst, late);
    if (this.#wanted === null) this.#delay = late;
    this.#wanted = Math.max(this.#worst, ...this.#slices);
  }

  /**
   * The moment of their life to show now. `newest`: the last one known. `still`: they stand until then (Infinity: until
   * something new comes), and time may leap that far without anyone seeing it.
   */
  at(local: number, newest: number, still: number | null): number {
    const passed = Math.max(0, local - this.#local);
    this.#local = local;
    if (this.#wanted === null) return local;
    if (still !== null) this.#delay = Math.max(this.#wanted, local - still);
    else {
      this.#delay += (this.#wanted - this.#delay) * Math.min(1, passed / CATCH_UP_MS);
      // Nothing to show yet: they wait, and go on from there instead of leaping to where they should be.
      this.#delay = Math.max(this.#delay, local - newest);
    }
    return local - this.#delay;
  }
}
