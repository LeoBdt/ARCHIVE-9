import on from "./on.json";

/** What this version tries, by name: `{ "ui": { "value": "2", "name": "interface" } }`. The banner says the names. */
export const ON: Record<string, { value: string; name: string } | undefined> = on;

/**
 * The value of something being tried, or null when it is off. A trial has what on.json says, and its address changes nothing.
 * On the development server it is the address that says: `?ui=2`.
 */
export function tried(name: string): string | null {
  return import.meta.env.DEV ? new URLSearchParams(location.search).get(name) : (ON[name]?.value ?? null);
}
