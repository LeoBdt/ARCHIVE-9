const UNITS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100, cents: 100, mille: 1_000,
  dizaine: 10, dizaines: 10, douzaine: 12, douzaines: 12, quinzaine: 15, vingtaine: 20, trentaine: 30, quarantaine: 40, cinquantaine: 50, soixantaine: 60, centaine: 100, centaines: 100, millier: 1_000, milliers: 1_000,
};
const WORD = `(?:${Object.keys(UNITS).sort((a, b) => b.length - a.length).join("|")})`;
const WORDS = new RegExp(`(?<!\\p{L})${WORD}(?:(?:-|\\s+|\\s+et\\s+|-et-)${WORD})*(?!\\p{L})`, "giu");
const REF = /#(?=[0-9A-Z]*[A-Z])[0-9A-Z]{6}(?![0-9A-Z])/g;

const MONTHS = "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre";
/** What looks like a number and counts nothing: tags, « le 3 » for a colleague, turns of phrase. */
const NOT_COUNTS = [
  /<[@#][!&]?\d+>/g,
  /archive[-\s]?[1-9](?!\d)/gi,
  new RegExp(`(?<!\\p{L})(?:le|du|au)\\s[1-9](?!\\d|[,.:]\\d|h)(?!\\s*(?:%|heures?|${MONTHS}))`, "giu"),
  /(?<!\p{L})à\s(?:100|cent)\s?(?:%|pour\scent)/giu,
  /(?<!\p{L})pour\scent(?!\p{L})/giu,
  /(?<!\p{L})(?:(?:tous|toutes)\s(?:les\s)?|les\s|entre\s|à\s|nous\s|vous\s|eux\s|elles\s)deux(?!\p{L})/giu,
  /(?<!\p{L})(?:deux|trois|cinq)\s(?:mots|secondes|minutes)(?!\p{L})/giu,
];

/** « vingt-quatre » is 24, « deux trois » is 2 then 3. A lone « un » is an article. */
function inWords(words: string): number[] {
  const found: number[] = [];
  let current: number | null = null;
  const flush = () => {
    if (current !== null && current > 1) found.push(current);
    current = null;
  };
  for (const word of words.toLowerCase().split(/[\s-]+/)) {
    const value = UNITS[word];
    if (value === undefined) continue;
    const now: number = current ?? 0;
    if (now > 0 && (value === 100 || value === 1_000) && now < value) current = now * value;
    else if (value === 20 && now % 100 === 4) current = now + 76;
    else if (now > 0 && ((now % 100 === 0 && value < 100) || (now % 100 >= 20 && now % 10 === 0 && value < 20) || (now % 100 === 10 && value >= 7 && value <= 9))) current = now + value;
    else {
      flush();
      current = value;
    }
  }
  flush();
  return found;
}

/** Every number a text gives, in digits or in words, with how it wrote it. */
function numbersIn(text: string): Map<number, string> {
  const found = new Map<number, string>();
  let rest = text.replace(REF, " ");
  for (const pattern of NOT_COUNTS) rest = rest.replace(pattern, " ");
  // Glued to a letter it is a name (V4, c1), not a count.
  for (const [raw] of rest.matchAll(/(?<![\p{L}\d])(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)|\d+)(?:[.,]\d+)?/gu)) {
    found.set(Number(raw.replace(/[ \u00a0\u202f]/g, "").replace(",", ".")), raw);
  }
  for (const m of rest.matchAll(WORDS)) {
    // « neuf » is « new » too: a number only before something counted.
    if (/^neuf$/i.test(m[0]) && !/^\s+\p{L}{4,}[sx](?!\p{L})/u.test(rest.slice(m.index + m[0].length))) continue;
    for (const value of inWords(m[0])) found.set(value, m[0]);
  }
  return found;
}

/** Numbers and fragment references a text gives that none of its sources hold. */
export function strayNumbers(text: string, sources: readonly string[]): string[] {
  const known = new Set(sources.flatMap((s) => [...numbersIn(s).keys()]));
  const refs = new Set(sources.flatMap((s) => s.match(REF) ?? []));
  return [...[...numbersIn(text)].filter(([value]) => !known.has(value)).map(([, raw]) => raw), ...(text.match(REF) ?? []).filter((r) => !refs.has(r))];
}
