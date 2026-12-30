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

export type Part = string | number | Html | readonly Part[] | null | undefined | false;

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };
const escaped = (text: string) => text.replace(/[&<>"'`]/g, (char) => ENTITIES[char] ?? "");

function write(part: Part): string {
  if (part === null || part === undefined || part === false) return "";
  if (part instanceof Html) return String(part);
  return typeof part === "object" ? part.map(write).join("") : escaped(String(part));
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
function dress(root: ParentNode): void {
  for (const element of root.querySelectorAll<HTMLElement>("[data-css]")) {
    element.style.cssText = element.dataset.css ?? "";
    delete element.dataset.css;
  }
}

/** The one place that writes HTML: the lint refuses innerHTML and the like everywhere else. A plain string is written as text. */
export function put(element: Element | ShadowRoot, content: Part): void {
  element.innerHTML = write(content);
  dress(element);
}

const LAST = new WeakMap<Element, string>();

/** `put` for what is drawn again and again: the page is only touched when the markup changed. Such an element is written by nothing else. */
export function update(element: Element, content: Part): void {
  const markup = write(content);
  if (LAST.get(element) === markup) return;
  LAST.set(element, markup);
  put(element, content);
}

/** Adds to what an element holds (or next to it), without writing again what is there. */
export function add(element: Element, content: Part, where: InsertPosition = "beforeend"): void {
  element.insertAdjacentHTML(where, write(content));
  dress(where === "beforebegin" || where === "afterend" ? (element.parentElement ?? element) : element);
}

/** The nodes of some markup, to read them or to move them. */
export function nodesOf(content: Part): DocumentFragment {
  const template = document.createElement("template");
  template.innerHTML = write(content);
  return template.content;
}

/** The way back: nodes that `html` made, as markup. */
export function markupOf(nodes: readonly Node[]): Html {
  return new Html(nodes.map((node) => (node instanceof Element ? node.outerHTML : escaped(node.textContent ?? ""))).join(""));
}

/** Rules that are only known once the game runs: the site refuses a `<style>` element. */
export function addRules(css: string, root: Document | ShadowRoot = document): void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  root.adoptedStyleSheets.push(sheet);
}
