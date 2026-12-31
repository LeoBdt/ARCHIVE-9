import { CHOICES, OFF, askedVariant, idOf, readChoices, variantOf, view, type Trial, type TrialView } from "./declare.ts";

const trials = Object.entries(import.meta.glob<Trial>("./trials/*.ts", { eager: true, import: "default" }))
  .map(([file, trial]) => ({ trial, view: view(idOf(file), trial) }))
  .sort((a, b) => (a.trial.order ?? 0) - (b.trial.order ?? 0));

const tag = document.querySelector<HTMLMetaElement>(`meta[name="${CHOICES}"]`);
const choices = readChoices(tag?.content);
/** Where they are made, for those who may. */
export const SETTINGS = tag?.dataset.settings;

/** What this page tries: the owner's choices on the site, or the address on the development server. */
export const TRIED: { view: TrialView; trial: Trial; variant: string; asked: string }[] = trials.map((it) => {
  const asked = import.meta.env.DEV ? new URLSearchParams(location.search).get(it.view.id) : null;
  const variant = import.meta.env.DEV ? askedVariant(it.view, asked) : variantOf(it.view, choices[it.view.id]);
  return { ...it, variant, asked: asked ?? variant };
});

/** Loads what is on, one after the other. Gives back what main.js runs once the world stands. */
export async function startTrials(): Promise<() => Promise<void>> {
  const ready: (() => unknown)[] = [];
  const attempt = async (name: string, step: () => unknown) => {
    try {
      return await step();
    } catch (error) {
      // One that breaks leaves the others, and the game, to be tried.
      console.error(name, error);
      dispatchEvent(new CustomEvent("trial-broken", { detail: name }));
      return undefined;
    }
  };
  for (const { view: { name }, trial, variant, asked } of TRIED) {
    if (variant === OFF) continue;
    const then = await attempt(name, () => trial.load(variant, asked));
    if (typeof then === "function") ready.push(() => attempt(name, then as () => unknown));
  }
  document.documentElement.dataset.tried = "";
  return async () => {
    for (const run of ready) await run();
  };
}
