import { lookup as dnsLookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import type { UsageRecord } from "@archive-9/ai";
import { normaliseName, truncate } from "@archive-9/core";

export const WEB_LIMITS = { perReply: 2, results: 5, snippetChars: 400, pageBytes: 2_000_000, pageMs: 8_000, pageChars: 6_000, redirects: 4, searchMs: 10_000 } as const;

/** A request it won't make, said in French to the model. */
export class WebRefusal extends Error {
  /** The site turned it away (403, 429…): the engine may still read it. */
  readonly engineMayRead: boolean;
  constructor(message: string, engineMayRead = false) {
    super(message);
    this.engineMayRead = engineMayRead;
  }
}

/** Statuses of a site that blocks robots or is busy, not of a missing page. */
const TURNED_AWAY = new Set([401, 403, 429, 503]);

// ---------------------------------------------------------------- the internal network

/** Private, local, link-local and reserved ranges: never fetched, whatever name points there. */
const BLOCKED = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const)
  BLOCKED.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  BLOCKED.addSubnet(net, bits, "ipv6");

export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return BLOCKED.check(address, "ipv4");
  if (family !== 6) return true;
  // ::ffff:10.0.0.1 is 10.0.0.1.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  return mapped ? BLOCKED.check(mapped, "ipv4") : BLOCKED.check(address, "ipv6");
}

/** Names that only mean something inside: compose services (postgres, web), localhost, .local… */
function isInternalName(host: string): boolean {
  return !host.includes(".") || /(^|\.)(localhost|local|internal|lan|home\.arpa|localdomain)$/.test(host);
}

/** The URL it may open, or a refusal. Names are checked again once resolved. */
export function checkUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new WebRefusal("adresse invalide");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new WebRefusal("seulement http et https");
  if (url.username || url.password) throw new WebRefusal("pas d'identifiants dans l'adresse");
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (isIP(host)) {
    if (isBlockedAddress(host)) throw new WebRefusal("adresse privée ou locale : refusée");
  } else if (isInternalName(host)) {
    throw new WebRefusal("nom interne au réseau : refusé");
  }
  return url;
}

export type Resolver = (host: string) => Promise<{ address: string; family: number }[]>;

const systemResolver: Resolver = (host) => dnsLookup(host, { all: true, order: "verbatim" });

/**
 * The connection's own DNS lookup: every address is checked, so a public name that resolves
 * to 192.168.x, or changes between two lookups, never reaches the inside.
 */
function guardedLookup(resolve: Resolver, blocked: (address: string) => boolean): LookupFunction {
  return (host, options, callback) => {
    resolve(host).then(
      (addresses) => {
        const usable = options.family ? addresses.filter((a) => a.family === options.family) : addresses;
        const first = usable[0] ?? addresses[0];
        if (!first) {
          callback(new WebRefusal("nom introuvable"), "", 4);
        } else if (addresses.some((a) => blocked(a.address))) {
          callback(new WebRefusal("ce nom mène à une adresse privée ou locale : refusé"), "", 4);
        } else if (options.all) {
          (callback as unknown as (e: null, a: typeof addresses) => void)(null, usable);
        } else {
          callback(null, first.address, first.family);
        }
      },
      (error: unknown) => {
        callback(error as NodeJS.ErrnoException, "", 4);
      },
    );
  };
}

// ---------------------------------------------------------------- reading a page

export interface Page {
  url: string;
  title: string;
  text: string;
  /** The HTML went past 2 MB and was cut. */
  truncated: boolean;
  /** Almost no text without running its JavaScript. */
  needsJavaScript: boolean;
}

const READABLE_TYPE = /^(text\/html|application\/xhtml\+xml|text\/plain)\b/i;
const USER_AGENT = "Mozilla/5.0 (compatible; ARCHIVE-9/1.0; +https://github.com/LeoBdt/ARCHIVE-9)";

function decompress(response: IncomingMessage): NodeJS.ReadableStream {
  const encoding = (response.headers["content-encoding"] ?? "").toLowerCase();
  if (encoding === "gzip" || encoding === "x-gzip") return response.pipe(createGunzip());
  if (encoding === "br") return response.pipe(createBrotliDecompress());
  if (encoding === "deflate") return response.pipe(createInflate());
  return response;
}

/** The body, cut at `max` bytes: a long page keeps its beginning instead of being dropped. */
async function readCapped(stream: NodeJS.ReadableStream, max: number): Promise<{ bytes: Buffer; truncated: boolean }> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    chunks.push(chunk);
    size += chunk.length;
    if (size >= max) return { bytes: Buffer.concat(chunks).subarray(0, max), truncated: true };
  }
  return { bytes: Buffer.concat(chunks), truncated: false };
}

function charsetOf(contentType: string, head: string): string {
  const declared = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  try {
    return new TextDecoder(declared ?? "utf-8").encoding;
  } catch {
    return "utf-8";
  }
}

export interface PageReaderOptions {
  resolve?: Resolver;
  /** Tests only: lets a local test server through. */
  blocked?: (address: string) => boolean;
  timeoutMs?: number;
}

/** Fetches one page from the public web: http(s), never the inside, 8 s and 2 MB at most. */
export class PageReader {
  private readonly lookup: LookupFunction;
  private readonly timeoutMs: number;

  constructor(options: PageReaderOptions = {}) {
    this.lookup = guardedLookup(options.resolve ?? systemResolver, options.blocked ?? isBlockedAddress);
    this.timeoutMs = options.timeoutMs ?? WEB_LIMITS.pageMs;
  }

  async read(raw: string): Promise<Page> {
    // One deadline for the whole download, redirects included.
    const signal = AbortSignal.timeout(this.timeoutMs);
    try {
      return await this.follow(checkUrl(raw), signal);
    } catch (error) {
      if (signal.aborted && !(error instanceof WebRefusal)) throw new WebRefusal(`la page n'a pas répondu en ${String(this.timeoutMs / 1000)} s`);
      throw error;
    }
  }

  private async follow(start: URL, signal: AbortSignal): Promise<Page> {
    let url = start;
    for (let hop = 0; ; hop++) {
      const response = await this.open(url, signal);
      const location = response.headers.location;
      if (response.statusCode && response.statusCode >= 300 && response.statusCode < 400 && location) {
        response.resume();
        if (hop >= WEB_LIMITS.redirects) throw new WebRefusal("trop de redirections");
        // Each hop is checked like the first.
        url = checkUrl(new URL(location, url).toString());
        continue;
      }
      if (!response.statusCode || response.statusCode >= 400) {
        response.resume();
        throw new WebRefusal(`la page répond ${String(response.statusCode ?? "?")}`, TURNED_AWAY.has(response.statusCode ?? 0));
      }
      const type = response.headers["content-type"] ?? "text/html";
      if (!READABLE_TYPE.test(type)) {
        response.resume();
        throw new WebRefusal(`pas une page lisible (${type.split(";")[0] ?? type})`);
      }
      const { bytes, truncated } = await readCapped(decompress(response), WEB_LIMITS.pageBytes);
      response.destroy();
      const html = new TextDecoder(charsetOf(type, bytes.subarray(0, 2_048).toString("latin1"))).decode(bytes);
      const page = /text\/plain/i.test(type) ? { title: "", text: html.replace(/\s+\n/g, "\n").trim(), needsJavaScript: false } : extractText(html);
      return { url: url.toString(), ...page, text: truncate(page.text, WEB_LIMITS.pageChars), truncated };
    }
  }

  private open(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
    const request = url.protocol === "https:" ? httpsRequest : httpRequest;
    return new Promise((resolve, reject) => {
      const req = request(
        url,
        {
          lookup: this.lookup,
          signal,
          headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5", "accept-encoding": "gzip, deflate, br", "accept-language": "fr,en;q=0.8" },
        },
        resolve,
      );
      req.on("error", reject);
      req.end();
    });
  }
}

// ---------------------------------------------------------------- HTML to text

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", acirc: "â", ccedil: "ç", ocirc: "ô", ucirc: "û", ugrave: "ù", icirc: "î", iuml: "ï", euml: "ë", laquo: "«", raquo: "»", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…", mdash: "—", ndash: "–", euro: "€", deg: "°", middot: "·", copy: "©" };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith("#")) {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

const dropElements = (html: string, tags: string[]) => html.replace(new RegExp(`<(${tags.join("|")})\\b[\\s\\S]*?<\\/\\1\\s*>`, "gi"), " ");

/** The readable text of a page: its main content when it says where that is, without menus or scripts. */
export function extractText(html: string): { title: string; text: string; needsJavaScript: boolean } {
  const title = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const description = /<meta[^>]+(?:name|property)=["'](?:og:)?description["'][^>]*content=["']([^"']*)["']/i.exec(html)?.[1];
  let body = html.replace(/<!--[\s\S]*?-->/g, " ");
  const hadScripts = /<script\b/i.test(body);
  // Lists of bare links are menus, language lists and footers, not content.
  body = body.replace(/<li\b[^>]*>\s*<a\b[^>]*>(?:(?!<\/a>)[\s\S]){0,300}<\/a>\s*<\/li>/gi, " ");
  body = dropElements(body, ["script", "style", "noscript", "svg", "template", "iframe", "head", "nav", "footer", "aside", "form", "button", "select"]);
  const main = /<(article|main)\b[^>]*>([\s\S]*)<\/\1>/i.exec(body)?.[2];
  if (main && main.replace(/<[^>]+>/g, "").trim().length > 300) body = main;
  const text = decodeEntities(
    body
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<(br|hr)\b[^>]*>/gi, "\n")
      .replace(/<\/?(p|div|section|h[1-6]|tr|ul|ol|table|blockquote|pre|dl|dt|dd|figure|figcaption|header)\b[^>]*>/gi, "\n")
      .replace(/<\/t[dh]>/gi, " | ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const withDescription = description && !text.includes(decodeEntities(description).slice(0, 60)) ? `${decodeEntities(description)}\n\n${text}` : text;
  return { title, text: withDescription, needsJavaScript: hadScripts && text.length < 500 };
}

// ---------------------------------------------------------------- privacy

/** The member names the query contains, compared without case or accents, as whole words. */
export function memberNamesIn(query: string, names: Iterable<string>): string[] {
  const text = ` ${normaliseName(query)} `;
  const found = new Set<string>();
  for (const name of names) {
    const clean = normaliseName(name);
    // Two letters would match half of French.
    if (clean.replace(/ /g, "").length < 3) continue;
    if (text.includes(` ${clean} `)) found.add(name);
  }
  return [...found];
}

// ---------------------------------------------------------------- search engines

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  published?: string;
}

export interface Search {
  results: SearchResult[];
  costUsd: number;
  /** The engine said what it cost, or we priced it ourselves. */
  costSource: "reported" | "estimated";
}

export interface Extract {
  title: string;
  text: string;
  costUsd: number;
  costSource: "reported" | "estimated";
}

/** How fresh results must be: news of the day, the week, the month. */
export type Recent = "day" | "week" | "month";
const RECENT_DAYS: Record<Recent, number> = { day: 1, week: 7, month: 31 };

/** "Fri, 11 Dec 2026 08:12:00 GMT" or an ISO date, as 2026-12-11. */
export function shortDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10);
}

/** The engine reads pages as markdown: links become their text, images go. */
export function plainMarkdown(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface SearchEngine {
  readonly name: "tavily" | "exa";
  search(query: string, recent?: Recent): Promise<Search>;
  /** Reads a page through the engine, which runs its JavaScript. */
  extract(url: string): Promise<Extract | null>;
}

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(WEB_LIMITS.searchMs) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} ${String(response.status)}: ${(await response.text()).slice(0, 200)}`);
  return response.json();
}

const snippet = (text: string | undefined) => truncate((text ?? "").replace(/\s+/g, " ").trim(), WEB_LIMITS.snippetChars);

/**
 * Tavily: 1 credit a basic search, 1 per 5 pages extracted; $0.008 a credit past the free 1 000 a month.
 * It says how many credits a call took; their price stays ours (the free ones are priced too).
 */
export class TavilyEngine implements SearchEngine {
  readonly name = "tavily";
  static readonly CREDIT_USD = 0.008;
  // A basic extract costs a credit per five pages read, nothing when it fails.
  static readonly EXTRACT_USD = 0.008 / 5;
  private readonly apiKey: string;
  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  /** The credits it says it took, at our price; the usual price when it doesn't say. */
  static price(credits: number | undefined, fallback: number): number {
    return typeof credits === "number" ? credits * TavilyEngine.CREDIT_USD : fallback;
  }

  async search(query: string, recent?: Recent): Promise<Search> {
    // Fresh results only come dated from the news index.
    const freshness = recent ? { topic: "news", time_range: recent } : {};
    const body = (await postJson("https://api.tavily.com/search", { authorization: `Bearer ${this.apiKey}` }, { query, max_results: WEB_LIMITS.results, search_depth: "basic", include_answer: false, include_usage: true, ...freshness })) as {
      results?: { title?: string; url?: string; content?: string; published_date?: string }[];
      usage?: { credits?: number };
    };
    const results = (body.results ?? []).filter((r) => r.url).map((r) => ({ title: r.title ?? "", url: r.url ?? "", snippet: snippet(r.content), ...(r.published_date ? { published: shortDate(r.published_date) } : {}) }));
    return { results, costUsd: TavilyEngine.price(body.usage?.credits, TavilyEngine.CREDIT_USD), costSource: "estimated" };
  }

  async extract(url: string): Promise<Extract | null> {
    const body = (await postJson("https://api.tavily.com/extract", { authorization: `Bearer ${this.apiKey}` }, { urls: [url], extract_depth: "basic", include_usage: true })) as {
      results?: { raw_content?: string; title?: string }[];
      usage?: { credits?: number };
    };
    const page = body.results?.[0];
    return page?.raw_content ? { title: page.title ?? "", text: plainMarkdown(page.raw_content), costUsd: TavilyEngine.price(body.usage?.credits, TavilyEngine.EXTRACT_USD), costSource: "estimated" } : null;
  }
}

/** Exa, called directly: it says what each call cost. */
export class ExaEngine implements SearchEngine {
  readonly name = "exa";
  private readonly apiKey: string;
  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async search(query: string, recent?: Recent): Promise<Search> {
    const since = recent ? { startPublishedDate: new Date(Date.now() - RECENT_DAYS[recent] * 86_400_000).toISOString() } : {};
    const body = (await postJson("https://api.exa.ai/search", { "x-api-key": this.apiKey }, { query, numResults: WEB_LIMITS.results, type: "auto", ...since, contents: { highlights: { numSentences: 3, highlightsPerUrl: 2 } } })) as {
      results?: { title?: string; url?: string; publishedDate?: string; highlights?: string[]; text?: string }[];
      costDollars?: { total?: number };
    };
    const results = (body.results ?? []).filter((r) => r.url).map((r) => ({ title: r.title ?? "", url: r.url ?? "", snippet: snippet(r.highlights?.join(" … ") ?? r.text), ...(r.publishedDate ? { published: r.publishedDate.slice(0, 10) } : {}) }));
    return { results, costUsd: body.costDollars?.total ?? 0.007, costSource: body.costDollars?.total === undefined ? "estimated" : "reported" };
  }

  async extract(url: string): Promise<Extract | null> {
    const body = (await postJson("https://api.exa.ai/contents", { "x-api-key": this.apiKey }, { urls: [url], text: { maxCharacters: WEB_LIMITS.pageChars } })) as { results?: { title?: string; text?: string }[]; costDollars?: { total?: number } };
    const page = body.results?.[0];
    return page?.text ? { title: page.title ?? "", text: page.text, costUsd: body.costDollars?.total ?? 0.001, costSource: body.costDollars?.total === undefined ? "estimated" : "reported" } : null;
  }
}

/** The engine set in .env, or the one whose key is there. None: it can still read pages, not search. */
export function pickEngine(config: { engine?: "tavily" | "exa" | undefined; tavilyKey?: string | undefined; exaKey?: string | undefined }): SearchEngine | null {
  const wanted = config.engine ?? (config.tavilyKey ? "tavily" : config.exaKey ? "exa" : null);
  if (wanted === "tavily" && config.tavilyKey) return new TavilyEngine(config.tavilyKey);
  if (wanted === "exa" && config.exaKey) return new ExaEngine(config.exaKey);
  return null;
}

/** One paid call, counted against the web budget like any AI call. */
export function webUsage(engine: SearchEngine, kind: "search" | "extract", costUsd: number, durationMs: number, error: string | null, costSource: "reported" | "estimated" = "estimated"): UsageRecord {
  return {
    task: "web",
    provider: engine.name,
    model: kind,
    upstreamProvider: null,
    fallbackReason: null,
    inputTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    costUsd: error ? 0 : costUsd,
    costSource,
    durationMs,
    status: error ? "error" : "ok",
    error: error?.slice(0, 1_000) ?? null,
  };
}

/** Everything the web tools need, made once at start-up. */
export interface WebAccess {
  engine: SearchEngine | null;
  reader: PageReader;
}
