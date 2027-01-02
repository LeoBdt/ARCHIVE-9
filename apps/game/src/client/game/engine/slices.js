/* ---------- the world is built in slices ----------
   Its build takes the page's thread for seconds. In one piece, nothing else of the page gets its turn: the loading screen's texts and notes wait, and in a browser
   that hands a worker's pictures over by the page, its drawing stops too. So whatever is long is a generator: it says `yield` wherever it may be interrupted,
   and the thread is given back once a slice has lasted long enough. The order of the work, and of what it draws at random, is the same.
   While you play, the same work is done at once (atOnce). */
const SLICE_MS = 12; // under one picture of a 60 Hz display, so that a page slowed four times still gives back its thread twenty times a second
const real = Math.random;
let since = 0;
const waiting = []; let bell = null; // (made at the first slice: the build of the page reads this file too, and an open port would keep it from ending)
function ring() { if (!bell) { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => waiting.shift()(); bell = port2; } bell.postMessage(0); }
/** The rest of the page gets its turn. (A message, not a timer: a hidden tab would stretch a timer to a second.) Whoever runs meanwhile draws its own random numbers, not the build's. */
export const breathe = () => aside(new Promise((r) => { waiting.push(r); ring(); }));
async function aside(until) { const own = Math.random; Math.random = real; try { await until; } finally { Math.random = own; since = performance.now(); } }
const late = () => performance.now() - since > SLICE_MS;
/** Runs a generator to its end, a slice at a time. Gives what it returns. It may also yield a promise (the graphics card's answer): it goes on once it is kept. */
export async function sliced(work) {
  for (;;) { const { done, value } = work.next(); if (done) return value; if (value?.then) await aside(value); else if (late()) await breathe(); }
}
/** The same in one go. */
export function atOnce(work) { for (;;) { const { done, value } = work.next(); if (done) return value; } }
/** A work that draws its random numbers from `random`. */
export function* drawing(random, work) { const own = Math.random; Math.random = random; try { return yield* work; } finally { Math.random = own; } }
/** One part of the build: a plain function, a generator or a promise. */
export async function step(part, ...a) {
  const made = part(...a); if (typeof made?.next === "function") await sliced(made); else if (typeof made?.then === "function") { await made; since = performance.now(); } if (late()) await breathe();
}

// what reads the finished world and has to be there before its first picture
const before = [];
export const beforePicture = (part) => void before.push(part);
export async function lastParts() { for (const part of before.splice(0)) await step(part); }

// What the parts put off (a timer, a font that arrives) reads the whole world: it waits until it stands.
let up; const standing = new Promise((r) => (up = r));
/** Runs `fn` once the world stands, `ms` later, and once `also` is there. */
export const whenBuilt = (fn, { ms = 0, also = null } = {}) => void Promise.all([standing, also]).then(() => setTimeout(fn, ms));
export const worldStands = () => up();
