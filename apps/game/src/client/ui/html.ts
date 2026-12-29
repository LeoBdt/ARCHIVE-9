/** Markup that is safe to put in the page. Only `html` makes some. */
export class Html {
  readonly #text: string;

  constructor(text: string) {
    this.#text = text;
  }

  toString(): string {
    return this.#text;
  }
}

type Part = string | number | Html | readonly Html[] | null | undefined | false;

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };
const escaped = (text: string) => text.replace(/[&<>"'`]/g, (char) => ENTITIES[char] ?? "");

function write(part: Part): string {
  if (part === null || part === undefined || part === false) return "";
  if (part instanceof Html) return String(part);
  return typeof part === "object" ? part.join("") : escaped(String(part));
}

/**
 * html`<b>${name}</b>`: whatever is inserted is text, except what `html` made itself.
 * An attribute needs its quotes: html`<i title="${name}">`.
 */
export function html(strings: TemplateStringsArray, ...parts: Part[]): Html {
  return new Html(strings.reduce((text, string, i) => text + write(parts[i - 1]) + string));
}

/** The one place that writes HTML: the lint refuses innerHTML and the like everywhere else. */
export function put(element: Element, content: Html): void {
  element.innerHTML = String(content);
}
