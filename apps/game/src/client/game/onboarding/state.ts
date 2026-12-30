/**
 * Where someone is in their first minutes: nothing here touches the page, the world or the storage.
 * Today it is saved in the browser (store.js). With the accounts it moves to the server: same object, same rules.
 */
export const STEPS = ["pass", "word", "reveal", "walk", "answer", "free", "done"] as const;
export type Step = (typeof STEPS)[number];

/** What is learned on the way, once each. The last two wait for their moment, long after the rest if need be. */
export const LESSONS = ["walk", "turn", "run", "follow", "back", "give", "map", "alt", "wave"] as const;
export type Lesson = (typeof LESSONS)[number];

export const WORDS = ["hello", "what", "passing"] as const;
export type Word = (typeof WORDS)[number];

export interface Onboarding {
  v: 1;
  step: Step;
  /** What they wrote on their first letter. Null: they came in without one. */
  word: Word | null;
  learned: Lesson[];
  /** The first letter was paid: once, whatever is replayed. */
  paid: boolean;
  /** How it ended. Null: it has not. */
  end: "played" | "skipped" | null;
  /** ISO date of the last change. */
  at: string;
}

export type Event =
  | { t: "mine" }
  | { t: "back" }
  | { t: "word"; word: Word }
  | { t: "landed" }
  | { t: "given" }
  | { t: "arrived" }
  | { t: "read" }
  | { t: "chosen" }
  | { t: "skip" }
  | { t: "learned"; lesson: Lesson };

export const fresh = (paid = false): Onboarding => ({ v: 1, step: "pass", word: null, learned: [], paid, end: null, at: "" });

/** The state after an event. An event that has no meaning at this step changes nothing: the same object comes back. */
export function next(state: Onboarding, event: Event, at = new Date().toISOString()): Onboarding {
  const to = (step: Step, more: Partial<Onboarding> = {}): Onboarding => ({ ...state, ...more, step, at });
  if (event.t === "learned") return state.learned.includes(event.lesson) ? state : { ...state, learned: [...state.learned, event.lesson], at };
  if (state.step === "done") return state;
  switch (event.t) {
    case "mine":
      return state.step === "pass" ? to("word") : state;
    case "back":
      return state.step === "word" ? to("pass") : state;
    case "word":
      return state.step === "word" ? to("reveal", { word: event.word }) : state;
    case "landed":
      return state.step === "reveal" ? to("walk") : state;
    case "given":
      return state.step === "walk" ? to("answer") : state;
    // the ways in without a letter to give (variants.js): there is no answer to wait for
    case "arrived":
      return state.step === "walk" ? to("free") : state;
    case "read":
      return state.step === "answer" ? to("free", { paid: true }) : state;
    case "chosen":
      return state.step === "free" ? to("done", { end: "played" }) : state;
    case "skip":
      return to("done", { end: "skipped" });
  }
}

/**
 * Who comes in. `known`: they played before all this existed (a character chosen, a land discovered).
 * new: everything. resume: it stopped halfway. back: straight into the game.
 */
export function arriving(saved: Onboarding | null, known: boolean): "new" | "resume" | "back" {
  if (!saved) return known ? "back" : "new";
  return saved.step === "done" ? "back" : "resume";
}

/** Where someone who left halfway starts again. The pass was not signed: the pass. The gate was open: the road. The answer was not read: the letter is still theirs to give. */
export function resumed(state: Onboarding): Onboarding {
  if (state.step === "word") return { ...state, step: "pass" };
  if (state.step === "reveal" || state.step === "answer") return { ...state, step: "walk" };
  return state;
}

const rank = (state: Onboarding) => STEPS.indexOf(state.step);

/** Two windows of one person: the further one wins, what is learned or paid in either stays so. */
export function merged(a: Onboarding, b: Onboarding | null): Onboarding {
  if (!b) return a;
  const far = rank(b) > rank(a) ? b : a;
  return { ...far, learned: LESSONS.filter((lesson) => a.learned.includes(lesson) || b.learned.includes(lesson)), paid: a.paid || b.paid };
}

const has = <T extends string>(list: readonly T[], value: unknown): value is T => list.includes(value as T);

/** What was saved, or null when it can't be read. */
export function parse(text: string | null): Onboarding | null {
  try {
    const raw = JSON.parse(text ?? "null") as Partial<Record<keyof Onboarding, unknown>> | null;
    if (raw?.v !== 1 || !has(STEPS, raw.step)) return null;
    return {
      v: 1,
      step: raw.step,
      word: has(WORDS, raw.word) ? raw.word : null,
      learned: Array.isArray(raw.learned) ? LESSONS.filter((lesson) => (raw.learned as unknown[]).includes(lesson)) : [],
      paid: raw.paid === true,
      end: raw.end === "played" || raw.end === "skipped" ? raw.end : null,
      at: typeof raw.at === "string" ? raw.at : "",
    };
  } catch {
    return null;
  }
}
