import { describe, expect, it } from "vitest";
import { add, html, put } from "./html.ts";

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
});
