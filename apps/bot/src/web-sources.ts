/** What a reply took from the web, for the line under it. */
export interface WebUses {
  count: number;
  /** Pages read whole with readPage. */
  pages: { url: string; title: string }[];
  /** Results of searchWeb, and the queries. */
  results: { url: string; title: string }[];
  queries: string[];
}

export const newWebUses = (): WebUses => ({ count: 0, pages: [], results: [], queries: [] });

/** At most this many links under a reply; past that, the line says how many more. */
export const MAX_SOURCES = 3;

const host = (url: string): string | null => {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
};

/**
 * The `-# sources` line: the pages it read, and the search results whose site the reply
 * names. A site it already links to isn't said twice. A search it doesn't cite gives the query
 * instead. Links don't unfold into previews.
 */
export function webSourcesLine(uses: WebUses, text: string): string | null {
  const lower = text.toLowerCase();
  const picked = new Map<string, string>();
  for (const p of uses.pages) if (!picked.has(p.url)) picked.set(p.url, host(p.url) ?? p.url);
  for (const r of uses.results) {
    const h = host(r.url);
    if (h && !picked.has(r.url) && (lower.includes(h) || lower.includes(r.url.toLowerCase()))) picked.set(r.url, h);
  }
  const linked = new Set((text.match(/https?:\/\/[^\s<>()[\]]+/gi) ?? []).map(host));
  const said = [...picked].filter(([url]) => linked.has(host(url)));
  for (const [url] of said) picked.delete(url);
  if (picked.size === 0 && said.length > 0) return null;
  if (picked.size === 0) return uses.queries.length ? `-# recherche web : ${uses.queries.map((q) => `« ${q} »`).join(", ")}` : null;
  const links = [...picked].slice(0, MAX_SOURCES).map(([url, label]) => `[${label}](<${url}>)`);
  const more = picked.size - links.length;
  return `-# ${picked.size > 1 ? "sources" : "source"} : ${links.join(" · ")}${more > 0 ? ` et ${String(more)} autre${more > 1 ? "s" : ""}` : ""}`;
}
