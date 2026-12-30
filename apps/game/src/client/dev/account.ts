/**
 * In development, `?as=1` in the page's address plays with the game's server, without the site: Vite signs the ticket itself
 * (vite.config.ts). Account 1 may open several windows, like the owner; 2 to 99 are other people. Without `?as`, the page plays alone.
 */
export function devTicket(): (() => Promise<string | null>) | null {
  const account = new URLSearchParams(location.search).get("as");
  if (!account) return null;
  return async () => {
    const response = await fetch("/api/jeu/ticket", { method: "POST", headers: { "x-dev-account": account } });
    if (!response.ok) return null;
    return ((await response.json()) as { ticket: string }).ticket;
  };
}
