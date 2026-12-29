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

/**
 * The site refuses styles written in the markup. A style that changes with the data goes in `data-css` instead,
 * and is given to its element here, once it is in the page: html`<i data-css="left:${x}px">`.
 */
function dress(root: Element): void {
  for (const element of root.querySelectorAll<HTMLElement>("[data-css]")) {
    element.style.cssText = element.dataset.css ?? "";
    delete element.dataset.css;
  }
}

/** The one place that writes HTML: the lint refuses innerHTML and the like everywhere else. */
export function put(element: Element, content: Html): void {
  element.innerHTML = String(content);
  dress(element);
}

/** Adds to what an element holds (or next to it), without writing again what is there. */
export function add(element: Element, content: Html, where: InsertPosition = "beforeend"): void {
  element.insertAdjacentHTML(where, String(content));
  dress(where === "beforebegin" || where === "afterend" ? (element.parentElement ?? element) : element);
}
