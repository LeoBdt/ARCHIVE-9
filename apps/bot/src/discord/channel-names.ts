import { normaliseName } from "@archive-9/core";

export interface ChannelMatch<C> {
  channel: C;
  /** Not its exact name: the journal says what was looked for and what was kept. */
  approximate: boolean;
  /** Other channels that came close, so it can say which one it picked. */
  others: C[];
}

/** Accents, case, emojis, dashes and spaces left out: « 🦆・coin-coin » is « coincoin ». */
const squash = (text: string) => normaliseName(text).replace(/\s+/g, "");
// Words that say « a channel », not which one.
const FILLER = new Set(["salon", "salons", "channel", "chan", "canal", "dans", "sur", "pour", "avec", "the"]);
const words = (text: string) => normaliseName(text).split(" ").filter((w) => w.length > 2 && !FILLER.has(w));

/** Letters to add, remove, change or swap: « musqiue » is one slip from « musique ». */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  const at = (i: number, j: number) => d[i]?.[j] ?? 0;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      let best = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, at(i - 2, j - 2) + 1);
      const row = d[i];
      if (row) row[j] = best;
    }
  }
  return at(a.length, b.length);
}

/** One slip per five letters, at least one: « comandes » is « commandes », « jeu » isn't « bleu ». */
const close = (a: string, b: string) => distance(a, b) <= Math.max(1, Math.floor(Math.max(a.length, b.length) / 5));

/** How well a channel name answers what was asked, 0 when it doesn't. */
export function nameScore(name: string, query: string): number {
  const n = squash(name);
  const q = squash(query);
  if (!n || !q) return 0;
  if (n === q) return 100;
  if (q.length >= 3 && n.includes(q)) return 80 + (10 * q.length) / n.length;
  if (close(n, q)) return 70;
  if (n.length >= 3 && q.includes(n)) return 60 + (10 * n.length) / q.length;
  // Word by word, with slips: « coin coin max » finds « commandes-coin-coin ».
  const asked = words(query);
  const have = words(name);
  const found = asked.filter((w) => have.some((h) => h === w || (w.length >= 4 && (h.startsWith(w) || close(h, w)))));
  return found.length && found.length === asked.length ? 40 + (10 * found.length) / have.length : found.length >= 2 ? 20 + found.length : 0;
}

/** A channel from an ID, a `<#ID>` tag, `#name` or a name close enough. */
export function matchChannel<C extends { id: string; name: string }>(channels: Iterable<C>, query: string): ChannelMatch<C> | null {
  const raw = query.trim();
  const id = /^<#(\d+)>$/.exec(raw)?.[1] ?? (/^\d{17,20}$/.test(raw) ? raw : null);
  const list = [...channels];
  if (id) {
    const channel = list.find((c) => c.id === id);
    return channel ? { channel, approximate: false, others: [] } : null;
  }
  const name = raw.replace(/^#/, "");
  const exact = list.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (exact) return { channel: exact, approximate: false, others: [] };
  const ranked = list
    .map((channel) => ({ channel, score: nameScore(channel.name, name) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best) return null;
  return { channel: best.channel, approximate: true, others: ranked.slice(1).filter((r) => r.score >= best.score - 10).map((r) => r.channel) };
}
