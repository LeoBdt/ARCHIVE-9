import { describe, expect, it, vi } from "vitest";
import { add, addRules, html, markupOf, nodesOf, put, update } from "./html.ts";

/** Names someone could give themselves on Discord. */
const TRAPS = [`<img src=x onerror=alert(1)>`, `"><script>alert(1)</script>`, `' onmouseover='alert(1)`, "` onfocus=alert(1) `", `</b></p><iframe src=//evil>`, `&lt;b&gt;`, `<!--`, `\${alert(1)}`];

describe("html", () => {
  it("writes a trapped name as text, in a tag and in an attribute", () => {
    for (const trap of TRAPS) {
      const text = String(html`<b title="${trap}">${trap}</b>`);
      expect(text.match(/[<>]/g), trap).toHaveLength(4);
      expect(text.match(/["'`]/g), trap).toHaveLength(2);
    }
    expect(String(html`${"&lt;b&gt;"}`)).toBe("&amp;lt;b&amp;gt;");
  });

  it("keeps its own markup, lists included, and writes nothing for nothing", () => {
    const rows = ["a", "<b>"].map((name) => html`<li>${name}</li>`);
    expect(String(html`<ul>${rows}</ul>${null}${undefined}${false}${0}`)).toBe("<ul><li>a</li><li>&lt;b&gt;</li></ul>0");
  });

  it("puts it in the page", () => {
    const element = { innerHTML: "", querySelectorAll: () => [] };
    put(element as unknown as Element, html`<p>${"<i>"}</p>`);
    expect(element.innerHTML).toBe("<p>&lt;i&gt;</p>");
  });

  it("gives a style kept in data-css to its element, the only way the site lets one through", () => {
    const styled = { dataset: { css: "left:4px" } as Record<string, string>, style: { cssText: "" } };
    const element = { innerHTML: "", querySelectorAll: () => [styled], insertAdjacentHTML: () => undefined };
    put(element as unknown as Element, html`<i data-css="left:${4}px"></i>`);
    expect(element.innerHTML).toBe('<i data-css="left:4px"></i>');
    expect(styled.style.cssText).toBe("left:4px");
    expect(styled.dataset.css).toBeUndefined();
    styled.dataset.css = "top:1px";
    add(element as unknown as Element, html`<i data-css="top:1px"></i>`);
    expect(styled.style.cssText).toBe("top:1px");
  });

  it("writes the plain text of a list or of `put` as text, and skips what is nothing", () => {
    expect(String(html`${["<b>", html`<i></i>`, null, false, ["&"]]}`)).toBe("&lt;b&gt;<i></i>&amp;");
    const element = { innerHTML: "x", querySelectorAll: () => [] };
    put(element as unknown as Element, "<b>");
    expect(element.innerHTML).toBe("&lt;b&gt;");
    put(element as unknown as Element, "");
    expect(element.innerHTML).toBe("");
  });

  it("only touches the page again when the markup changed", () => {
    const written: string[] = [];
    const element = { set innerHTML(text: string) { written.push(text); }, querySelectorAll: () => [] } as unknown as Element;
    for (const name of ["a", "a", "b", "b"]) update(element, html`<b>${name}</b>`);
    expect(written).toEqual(["<b>a</b>", "<b>b</b>"]);
  });

  it("makes nodes of some markup, and markup of nodes, their text still text", () => {
    class Tag { outerHTML = "<b>x</b>"; }
    const content = { childNodes: [] };
    const template = { innerHTML: "", content };
    vi.stubGlobal("Element", Tag);
    vi.stubGlobal("document", { createElement: () => template });
    expect(nodesOf(html`<b>${"<"}</b>`)).toBe(content);
    expect(template.innerHTML).toBe("<b>&lt;</b>");
    expect(String(markupOf([new Tag(), { textContent: "<i>" }] as unknown as Node[]))).toBe("<b>x</b>&lt;i&gt;");
    vi.unstubAllGlobals();
  });

  it("adds rules through a sheet, not a <style> element", () => {
    const replaceSync = vi.fn();
    vi.stubGlobal("CSSStyleSheet", class { replaceSync = replaceSync; });
    const root = { adoptedStyleSheets: [] as unknown[] };
    addRules("b{color:red}", root as unknown as Document);
    expect(replaceSync).toHaveBeenCalledWith("b{color:red}");
    expect(root.adoptedStyleSheets).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
