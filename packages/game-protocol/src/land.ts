// The shape of the land, where a formula gives it: the page draws it and the server reads the same one.

/** A draw between 0 and 1 for a point, always the same. */
export const h2 = (x: number, z: number): number => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The same, smooth from one whole point to the next. */
export const vnoise = (x: number, z: number): number => {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const a = h2(ix, iz);
  const b = h2(ix + 1, iz);
  const c = h2(ix, iz + 1);
  const d = h2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
};

/** 0 meadows, 1 autumn woods (east), 2 dark pines (north-east), 3 birches and blossom (west), 4 orchards and farmland (south). */
export const biome = (x: number, z: number): 0 | 1 | 2 | 3 | 4 => {
  const n = (vnoise(x / 46 + 11, z / 46 + 4) - 0.5) * 60;
  const X = x + n;
  const Z = z - n;
  return Math.hypot(x, z) < 78 ? 0 : X > 70 && Z > -20 ? 1 : X > 20 && Z < -70 ? 2 : X < -78 && Z < 40 ? 3 : Z > 128 ? 4 : 0;
};
