import { describe, expect, it } from "vitest";
import { html, put } from "./html.ts";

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
    const element = { innerHTML: "" };
    put(element as Element, html`<p>${"<i>"}</p>`);
    expect(element.innerHTML).toBe("<p>&lt;i&gt;</p>");
  });
});
