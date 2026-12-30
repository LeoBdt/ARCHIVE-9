/** `?monde=vide|gros|ordinaire`: another made-up server (dev/worlds.ts, served by Vite). Any other name, like `?monde=site`, asks the site. */
export function devWorldUrl(): string {
  const name = new URLSearchParams(location.search).get("monde");
  return name === null ? "/api/jeu/monde" : `/api/jeu/monde?monde=${encodeURIComponent(name)}`;
}
