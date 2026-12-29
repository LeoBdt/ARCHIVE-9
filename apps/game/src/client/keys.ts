import type { Wish } from "./walk.ts";

const down = new Set<string>();
addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLButtonElement) return;
  down.add(event.key.toLowerCase());
  if (event.key.startsWith("Arrow") || event.key === " ") event.preventDefault();
});
addEventListener("keyup", (event) => down.delete(event.key.toLowerCase()));
// A key released in another window is never heard here.
addEventListener("blur", () => {
  down.clear();
});

const held = (...keys: string[]) => Number(keys.some((key) => down.has(key)));

export const wish = (): Wish => ({
  ahead: held("z", "w", "arrowup") - held("s", "arrowdown"),
  side: held("d", "arrowright") - held("q", "a", "arrowleft"),
  run: down.has("shift"),
  jump: down.has(" "),
});
