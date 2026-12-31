import { rng } from "../engine/boot.js";

/* ---------- the maze's plan: ten cells by seven, four metres each, always the same (a trial: trial/trials/labyrinthe.ts) ----------
   One way and one only from any cell to any other, but for the hedge one walks through (GAP). The middle is a court of two cells by three. */
export const MX0 = -82, MZ0 = 194, CELL = 4, COLS = 10, ROWS = 7, COURT = [4, 2, 5, 4], ENTRY = [9, 1], GAP = [[6, 3], [5, 3]], FOX = [0, 6];
export const inCourt = (c, r) => c >= COURT[0] && c <= COURT[2] && r >= COURT[1] && r <= COURT[3];
export const middle = (c, r) => [MX0 + (c + 0.5) * CELL, MZ0 + (r + 0.5) * CELL];
const key = (c, r) => c + r * COLS, pair = (a, b) => (key(...a) < key(...b) ? `${key(...a)}-${key(...b)}` : `${key(...b)}-${key(...a)}`);
const open = new Set();
export const isOpen = (a, b) => (inCourt(...a) && inCourt(...b)) || open.has(pair(a, b));
export const isGap = (a, b) => pair(a, b) === pair(...GAP);
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]], within = (c, r) => c >= 0 && r >= 0 && c < COLS && r < ROWS;
{
  const seen = new Set(), join = (a, b) => { open.add(pair(a, b)); seen.add(key(...a)); seen.add(key(...b)); };
  for (let c = COURT[0]; c <= COURT[2]; c++) for (let r = COURT[1]; r <= COURT[3]; r++) seen.add(key(c, r));
  // the short way, which looks like a dead end, then the court's true door on its west side
  const short = [ENTRY, [8, 1], [8, 2], [7, 2], [7, 3], GAP[0]]; short.slice(1).forEach((b, i) => join(short[i], b)); join([3, 3], [4, 3]); seen.delete(key(3, 3));
  // the rest by a walk that never crosses itself, from the entrance; the way in is drawn twisting
  const r = rng(41), stack = [ENTRY];
  while (stack.length) { const a = stack[stack.length - 1], next = SIDES.map(([x, y]) => [a[0] + x, a[1] + y]).filter((b) => within(...b) && !seen.has(key(...b))); if (!next.length) { stack.pop(); continue; } const b = next[Math.floor(r() * next.length)]; join(a, b); stack.push(b); }
}
// the way from one cell to another, without the hidden gap
export function route(from, to) {
  const back = new Map([[key(...from), null]]), Q = [from];
  while (Q.length) { const a = Q.shift(); if (key(...a) === key(...to)) { const out = []; for (let c = a; c; c = back.get(key(...c))) out.unshift(c); return out; } for (const [x, y] of SIDES) { const b = [a[0] + x, a[1] + y]; if (within(...b) && isOpen(a, b) && !back.has(key(...b))) { back.set(key(...b), a); Q.push(b); } } }
  return null;
}
