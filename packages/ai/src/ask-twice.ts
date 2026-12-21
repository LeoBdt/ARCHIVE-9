import type { UsageRecord } from "./usage.ts";

export type Checked<T> = { value: T } | { problem: string };

/**
 * Asks, has the code check, and asks once more with what was wrong. `last` tells the check there is
 * no other try: it keeps what it can. Null when no model answered or nothing could be kept.
 */
export async function askTwice<R, T>(
  prompt: string,
  ask: (prompt: string) => Promise<{ raw: R | null; usage: UsageRecord[] }>,
  check: (raw: R, last: boolean) => Checked<T>,
): Promise<{ value: T | null; usage: UsageRecord[] }> {
  const first = await ask(prompt);
  if (first.raw === null) return { value: null, usage: first.usage };
  const checked = check(first.raw, false);
  if ("value" in checked) return { value: checked.value, usage: first.usage };
  const shown = typeof first.raw === "string" ? first.raw : JSON.stringify(first.raw);
  const second = await ask(`${prompt}

## Ton premier essai, à refaire
<donnees>
${shown}
</donnees>
Ce qui ne va pas : ${checked.problem}. Réécris-le en entier, sans parler de cette correction.`);
  const again = check(second.raw ?? first.raw, true);
  return { value: "value" in again ? again.value : null, usage: [...first.usage, ...second.usage] };
}
