/** With this page's clock, so that both agree on what « today » is.
 * `?monde=vide|petit|gros|ordinaire`: another made-up server (dev/worlds.ts, served by Vite). Any other name, like `?monde=site`, asks the site.
 */
export function devWorldUrl(): string {
  const name = new URLSearchParams(location.search).get("monde");
  return `/api/jeu/monde?${new URLSearchParams({ ...(name !== null && { monde: name }), now: String(Date.now()) }).toString()}`;
}
