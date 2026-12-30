/** The way on foot from anywhere to a door, by the roads: a list of [x, z]. */
export type Spot = readonly [number, number];

/** From the south gate to the foot of the keep: down the main road, over the drawbridge, around the well. */
export const MAIN: readonly Spot[] = [[0, 204], [0, 58], [0, 44], [0, 20], [3.6, 15], [3.6, 9], [1, 1], [0, -5]];

/** The i-th point of a way that has it. */
const nth = (way: readonly Spot[], i: number): Spot => way[i] ?? [0, 0];
const dist = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const length = (way: readonly Spot[]) => way.slice(1).reduce((sum, spot, i) => sum + dist(nth(way, i), spot), 0);

/** The nearest point of a way, and how far along it is. */
export function nearest(way: readonly Spot[], at: Spot): { spot: Spot; along: number; off: number } {
  let best = { spot: nth(way, 0), along: 0, off: dist(nth(way, 0), at) };
  let along = 0;
  for (let i = 1; i < way.length; i++) {
    const a = nth(way, i - 1), b = nth(way, i), len = dist(a, b);
    const u = len === 0 ? 0 : Math.min(1, Math.max(0, ((at[0] - a[0]) * (b[0] - a[0]) + (at[1] - a[1]) * (b[1] - a[1])) / len ** 2));
    const spot: Spot = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], off = dist(spot, at);
    if (off < best.off) best = { spot, along: along + len * u, off };
    along += len;
  }
  return best;
}

/** The piece of a way between two distances along it, in the order asked. */
export function between(way: readonly Spot[], from: number, to: number): Spot[] {
  if (from > to) return between(way, to, from).reverse();
  const out: Spot[] = [pointAt(way, from).spot];
  let along = 0;
  for (let i = 1; i < way.length; i++) {
    along += dist(nth(way, i - 1), nth(way, i));
    if (along > from + 0.01 && along < to - 0.01) out.push(nth(way, i));
  }
  out.push(pointAt(way, to).spot);
  return out;
}

/** Where you are after `d` metres of a way, and which way it goes there (radians, 0 towards +z). */
export function pointAt(way: readonly Spot[], d: number): { spot: Spot; heading: number } {
  let left = Math.max(0, d);
  for (let i = 1; i < way.length; i++) {
    const a = nth(way, i - 1), b = nth(way, i), len = dist(a, b);
    if (left <= len || i === way.length - 1) {
      const u = len === 0 ? 0 : Math.min(1, left / len);
      return { spot: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], heading: Math.atan2(b[0] - a[0], b[1] - a[1]) };
    }
    left -= len;
  }
  return { spot: nth(way, 0), heading: 0 };
}

/**
 * From `at` to the end of `last`: along the main road to where `last` leaves it, then `last`.
 * `last` starts on the main road (a street's corner); with none, the way ends where the main road does, at the keep.
 */
export function routeTo(at: Spot, last: readonly Spot[] = []): Spot[] {
  const me = nearest(MAIN, at);
  const branch = last[0];
  if (branch) {
    // Already on the last stretch: no need to go back to the main road.
    const near = nearest(last, at);
    if (near.off < me.off) return between(last, near.along, length(last));
  }
  const leave = branch ? nearest(MAIN, branch).along : length(MAIN);
  return [...between(MAIN, me.along, leave), ...last.slice(1)];
}
