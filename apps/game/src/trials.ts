import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { idOf, view, type Trial, type TrialView } from "./client/trial/declare.ts";

/** What the files of a folder declare, for the site's controls. */
export async function readTrials(dir: string): Promise<TrialView[]> {
  if (!existsSync(dir)) return [];
  const found: TrialView[] = [];
  for (const file of (await readdir(dir)).filter((name) => name.endsWith(".ts")).sort()) {
    const { default: trial } = (await import(pathToFileURL(join(dir, file)).href)) as { default?: Trial };
    if (typeof trial?.load !== "function") throw new Error(`${file} declares no trial`);
    found.push(view(idOf(file), trial));
  }
  return found;
}
