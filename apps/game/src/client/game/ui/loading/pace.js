import { STEPS } from "./layout.js";

export const BUILD_S = 0.55; // a step already over takes this long to show in full (the pieces have to be seen landing)
/* When a step will be seen standing: each one shows once the one before it stands, and never faster than BUILD_S. The picture (show.js) counts by its own pictures,
   on another thread; this is the same count by the clock, for the sounds. */
export class Pace {
  constructor(still) { this.still = still; this.real = Object.fromEntries(STEPS.map((s) => [s, 0])); this.shown = { ...this.real }; this.t = 0; }
  run(now) {
    let left = (now - this.t) / 1000 / BUILD_S; this.t = now;
    for (const s of STEPS) { if (s === "sounds") continue; const d = Math.min(left, this.real[s] - this.shown[s]); this.shown[s] += d; left -= d; if (this.shown[s] < 1) break; }
  }
  mark(step, v, now) { this.run(now); this.real[step] = Math.max(this.real[step], v); }
  // for a step whose code is over, and so are those before it
  shows(step, now) { if (this.still || step === "sounds") return now; this.run(now); let t = now; for (const s of STEPS) { t += (1 - this.shown[s]) * BUILD_S * 1000; if (s === step) break; } return t; }
}
