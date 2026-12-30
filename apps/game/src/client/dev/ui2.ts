/** `?ui=2` in the page's address: the reworked interface. Nothing of it is loaded otherwise, nor sent to players. */
export async function ui2(): Promise<void> {
  if (new URLSearchParams(location.search).get("ui") === "2") await import("../game/ui2/index.js");
}
