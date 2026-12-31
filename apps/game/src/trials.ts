import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { coverRule, idOf, view, type Trial, type TrialView } from "./client/trial/declare.ts";

async function declared(dir: string): Promise<{ trial: Trial; view: TrialView }[]> {
  if (!existsSync(dir)) return [];
  const found: { trial: Trial; view: TrialView }[] = [];
  for (const file of (await readdir(dir)).filter((name) => name.endsWith(".ts")).sort()) {
    const { default: trial } = (await import(pathToFileURL(join(dir, file)).href)) as { default?: Trial };
    if (typeof trial?.load !== "function") throw new Error(`${file} declares no trial`);
    found.push({ trial, view: view(idOf(file), trial) });
  }
  return found;
}

/** What the files of a folder declare, for the site's controls. */
export async function readTrials(dir: string): Promise<TrialView[]> {
  return (await declared(dir)).map((it) => it.view);
}

/** The style that keeps out of the first picture what these trials replace. */
export async function readCovers(dir: string): Promise<string> {
  return (await declared(dir)).flatMap(({ trial, view }) => (trial.covers ? [coverRule(view, trial.covers)] : [])).join("\n");
}
