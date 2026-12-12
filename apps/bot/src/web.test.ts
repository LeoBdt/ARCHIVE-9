import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkUrl, decodeEntities, extractText, isBlockedAddress, memberNamesIn, PageReader, pickEngine, plainMarkdown, shortDate, WEB_LIMITS, WebRefusal } from "./web.ts";

describe("isBlockedAddress", () => {
  it("blocks private, local and link-local ranges", () => {
    for (const ip of ["10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.1", "127.0.0.1", "169.254.169.254", "0.0.0.0", "100.64.1.1", "::1", "::", "fc00::1", "fd12:3456::1", "fe80::1", "::ffff:192.168.1.1", "::ffff:127.0.0.1"]) {
      expect(isBlockedAddress(ip), ip).toBe(true);
    }
  });

  it("lets public addresses through", () => {
    for (const ip of ["1.1.1.1", "93.184.216.34", "172.32.0.1", "2606:4700::1111", "::ffff:8.8.8.8"]) {
      expect(isBlockedAddress(ip), ip).toBe(false);
    }
  });

  it("blocks what isn't an address", () => {
    expect(isBlockedAddress("postgres")).toBe(true);
  });
});

describe("checkUrl", () => {
  const refusal = (url: string) => {
    try {
      checkUrl(url);
      return null;
    } catch (error) {
      expect(error).toBeInstanceOf(WebRefusal);
      return (error as Error).message;
    }
  };

  it("refuses compose services, local names and private addresses", () => {
    expect(refusal("http://postgres:5432")).toMatch(/interne/);
    expect(refusal("http://web:3000/api/settings")).toMatch(/interne/);
    expect(refusal("http://screen/")).toMatch(/interne/);
    expect(refusal("http://localhost:3001/health")).toMatch(/interne/);
    expect(refusal("http://nas.local/")).toMatch(/interne/);
    expect(refusal("http://postgres./")).toMatch(/interne/);
    expect(refusal("http://192.168.1.1")).toMatch(/privée/);
    expect(refusal("http://127.0.0.1:5432")).toMatch(/privée/);
    expect(refusal("http://169.254.169.254/latest/meta-data")).toMatch(/privée/);
    expect(refusal("http://[::1]:3000/")).toMatch(/privée/);
    expect(refusal("http://[::ffff:10.0.0.1]/")).toMatch(/privée/);
  });

  it("refuses other schemes and credentials", () => {
    expect(refusal("file:///etc/passwd")).toMatch(/http/);
    expect(refusal("ftp://example.com/")).toMatch(/http/);
    expect(refusal("https://user:pass@example.com/")).toMatch(/identifiants/);
    expect(refusal("pas une adresse")).toMatch(/invalide/);
  });

  it("accepts public pages", () => {
    expect(refusal("https://www.lemonde.fr/")).toBeNull();
    expect(refusal("http://1.1.1.1/")).toBeNull();
  });
});

describe("PageReader", () => {
  let server: Server;
  let port = 0;
  const hits: string[] = [];
  const article = `<p>${"Le patch 2.1 corrige la visée et ajoute une carte. ".repeat(12)}</p>`;

  beforeAll(async () => {
    server = createServer((req, res) => {
      hits.push(req.url ?? "");
      const html = (body: string) => {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(body);
      };
      const redirect = (status: number, location: string) => {
        res.writeHead(status, { location });
        res.end();
      };
      const routes: Record<string, () => void> = {
        "/ok": () => {
          html(`<html><head><title>Patch 2.1 &amp; notes</title><script>x()</script></head><body><nav>Menu Accueil</nav><article><h1>Patch 2.1</h1>${article}</article><footer>Mentions</footer></body></html>`);
        },
        "/to-postgres": () => {
          redirect(302, "http://postgres:5432/");
        },
        "/to-lan": () => {
          redirect(301, "http://192.168.1.1/admin");
        },
        "/to-evil": () => {
          redirect(302, `http://evil.test:${String(port)}/ok`);
        },
        "/to-ok": () => {
          redirect(302, "/ok");
        },
        "/loop": () => {
          redirect(302, "/loop");
        },
        "/big": () => {
          res.writeHead(200, { "content-type": "text/html" });
          res.write(`<html><body><p>${"début ".repeat(100)}</p>`);
          res.end("x".repeat(3_000_000));
        },
        "/gzip": () => {
          res.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" });
          res.end(gzipSync(`<html><body><main>${article}</main></body></html>`));
        },
        "/spa": () => {
          html(`<html><head><title>App</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>`);
        },
        "/pdf": () => {
          res.writeHead(200, { "content-type": "application/pdf" });
          res.end("%PDF-1.4");
        },
        // Never ends.
        "/slow": () => {
          res.writeHead(200, { "content-type": "text/html" });
          res.write("<html><body>");
        },
      };
      const route = routes[req.url ?? ""];
      if (route) {
        route();
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  // Simulated DNS: site.test is the local test server, evil.test a public name pointing inside.
  const dns: Record<string, string> = { "site.test": "127.0.0.1", "evil.test": "10.1.2.3", "rebind.test": "192.168.1.1" };
  const resolve = (host: string) => Promise.resolve(dns[host] ? [{ address: dns[host], family: 4 }] : []);
  // Only the test server's own loopback is let through, as if it were a public address.
  const reader = new PageReader({ resolve, blocked: (a) => a !== "127.0.0.1" && isBlockedAddress(a), timeoutMs: 1_500 });
  const at = (path: string, host = "site.test") => `http://${host}:${String(port)}${path}`;
  const refusalOf = (promise: Promise<unknown>) =>
    promise.then(
      () => null,
      (error: unknown) => (error as Error).message,
    );

  it("reads the main content of a page, without menus or scripts", async () => {
    const page = await reader.read(at("/ok"));
    expect(page.title).toBe("Patch 2.1 & notes");
    expect(page.text).toContain("Le patch 2.1 corrige la visée");
    expect(page.text).not.toContain("Menu Accueil");
    expect(page.text).not.toContain("x()");
    expect(page.needsJavaScript).toBe(false);
    expect(page.truncated).toBe(false);
  });

  it("refuses a public name that resolves to a private address, before connecting", async () => {
    expect(await refusalOf(reader.read(at("/ok", "evil.test")))).toMatch(/adresse privée/);
    expect(await refusalOf(reader.read("http://rebind.test/"))).toMatch(/adresse privée/);
    expect(await refusalOf(reader.read("http://unknown.test/"))).toMatch(/introuvable/);
  });

  it("checks every redirect again", async () => {
    expect(await refusalOf(reader.read(at("/to-postgres")))).toMatch(/interne/);
    expect(await refusalOf(reader.read(at("/to-lan")))).toMatch(/privée/);
    expect(await refusalOf(reader.read(at("/to-evil")))).toMatch(/adresse privée/);
    expect((await reader.read(at("/to-ok"))).url).toBe(at("/ok"));
    expect(await refusalOf(reader.read(at("/loop")))).toMatch(/redirections/);
  });

  it("cuts a page past 2 MB instead of dropping it", async () => {
    const page = await reader.read(at("/big"));
    expect(page.truncated).toBe(true);
    expect(page.text.startsWith("début")).toBe(true);
    expect(page.text.length).toBeLessThanOrEqual(WEB_LIMITS.pageChars);
  });

  it("reads compressed pages", async () => {
    expect((await reader.read(at("/gzip"))).text).toContain("corrige la visée");
  });

  it("says when a page needs JavaScript", async () => {
    expect((await reader.read(at("/spa"))).needsJavaScript).toBe(true);
  });

  it("refuses what isn't a page, an error status, and a page too slow", async () => {
    expect(await refusalOf(reader.read(at("/pdf")))).toMatch(/pas une page lisible/);
    expect(await refusalOf(reader.read(at("/missing")))).toMatch(/404/);
    expect(await refusalOf(reader.read(at("/slow")))).toMatch(/n'a pas répondu/);
  });
});

describe("extractText", () => {
  it("decodes entities and keeps lists readable", () => {
    expect(decodeEntities("&eacute;t&eacute; &#233; &#x20AC; &amp;")).toBe("été é € &");
    const { text } = extractText("<body><ul><li>Un</li><li>Deux</li></ul><p>Prix&nbsp;: 499&nbsp;€</p></body>");
    expect(text).toContain("- Un\n- Deux");
    expect(text).toContain("Prix : 499 €");
  });

  it("drops lists of bare links (menus, languages)", () => {
    const { text } = extractText(`<body><ul><li><a href="/af">Afrikaans</a></li><li><a href="/de">Deutsch</a></li></ul><ul><li>Sortie le <a href="/n">19 novembre</a></li></ul></body>`);
    expect(text).not.toContain("Afrikaans");
    expect(text).toContain("Sortie le 19 novembre");
  });
});

describe("memberNamesIn", () => {
  const names = ["Léo", "Jade", "Maxou", "Al", "Le Chef"];

  it("finds a member's name, whatever the case or accents", () => {
    expect(memberNamesIn("leo bidot linkedin", names)).toEqual(["Léo"]);
    expect(memberNamesIn("JADE twitch", names)).toEqual(["Jade"]);
    expect(memberNamesIn("le chef cuisinier", names)).toEqual(["Le Chef"]);
  });

  it("matches whole words only, and skips names too short to mean anything", () => {
    expect(memberNamesIn("jadeite pierre", names)).toEqual([]);
    expect(memberNamesIn("al pacino film", names)).toEqual([]);
    expect(memberNamesIn("prix PS5 Pro France", names)).toEqual([]);
  });
});

describe("engine text", () => {
  it("keeps the words of markdown links and drops images", () => {
    expect(plainMarkdown("[Aller au contenu](#body) ![logo](/a.png)\n\n\n\nGTA VI sort le [19 novembre](https://x.fr/a).  \n")).toBe("Aller au contenu\n\nGTA VI sort le 19 novembre.");
  });

  it("dates results as day only", () => {
    expect(shortDate("Fri, 11 Dec 2026 08:12:00 GMT")).toBe("2026-12-11");
    expect(shortDate("hier")).toBe("hier");
  });
});

describe("pickEngine", () => {
  it("takes the engine set, or the one with a key, Tavily first", () => {
    expect(pickEngine({})).toBeNull();
    expect(pickEngine({ exaKey: "e" })?.name).toBe("exa");
    expect(pickEngine({ tavilyKey: "t", exaKey: "e" })?.name).toBe("tavily");
    expect(pickEngine({ engine: "exa", tavilyKey: "t", exaKey: "e" })?.name).toBe("exa");
    expect(pickEngine({ engine: "exa", tavilyKey: "t" })).toBeNull();
  });
});
