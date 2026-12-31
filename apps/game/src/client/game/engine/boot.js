import * as THREE from "three";

export let T;
// What the tools of dev/ give the game, in development only: the options of the address (#…), the last error, and a look at the world
// before its first frame. For players all of it stays empty, so every test hook in the code is asleep.
// strollers, wear, affinity, machine: what a made-up server adds to the world (dev/design-extras.js).
export const DEVTOOLS = { address: "", fault: "", pre: null, seed: null, arrival: "", strollers: [], wear: {}, affinity: null, machine: false };

/* ---------- helpers ---------- */
export const $ = (s) => document.querySelector(s);
export const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export const rng = (seed) => { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
export const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];
export const fr = (n) => Math.round(n).toLocaleString("fr-FR");
export const usd = (n) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: n < 0.001 ? 5 : n < 0.1 ? 3 : 2 }) + " $";
export const V = (x, y, z) => new T.Vector3(x, y, z);
export const short = (ch) => ch.replace("┃", " ");
export const REF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export let DBG;
export let REDUCED;

// A list in an order drawn with r. Never .sort(() => r() - 0.5): a browser asks its questions in an order of its own, and Chrome changes it
// once the code has run a while, so the same seed gave other trees now and then. This asks r as Chrome's sort first does: each item finds
// its place among the ones before it, by halves.
export const shuffled = (list, r) => {
  const a = [];
  for (const item of list) { let lo = 0, hi = a.length; while (lo < hi) { const mid = lo + ((hi - lo) >> 1); if (r() - 0.5 < 0) hi = mid; else lo = mid + 1; } a.splice(lo, 0, item); }
  return a;
};

export function init() {
T = THREE;
// the camera tests replay the same kingdom every run: same letters, same walkers, same stamp thumps (a run that differed by one frame of a walker gave 0 or 1 failure)
// (#seed=N: another kingdom, to look for the run that fails)
if (/camtest|roomtest|doortest|seed=/.test(DEVTOOLS.address)) Math.random = rng(+(DEVTOOLS.address.match(/seed=(\d+)/)?.[1] ?? 9));
DBG = DEVTOOLS.address.includes("dbg");
REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
}
