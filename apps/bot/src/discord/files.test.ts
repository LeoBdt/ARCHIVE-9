import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import { matchChannel, nameScore } from "./channel-names.ts";
import { fileName, pdfDate, pdfRef, pdfText, tableLines, toCsv, toPdf, wrap, type PdfInput } from "./documents.ts";
import { hasLink, linkFlags } from "./links.ts";

const channels = [
  { id: "1", name: "général" },
  { id: "2", name: "🦆・commandes-coin-coin" },
  { id: "3", name: "jeux-vidéo" },
  { id: "4", name: "musique" },
  { id: "5", name: "mémes" },
];
const find = (q: string) => matchChannel(channels, q);

describe("channel by name", () => {
  it("keeps the exact name and the ID as they were", () => {
    expect(find("général")).toEqual({ channel: channels[0], approximate: false, others: [] });
    expect(find("<#3>")?.channel.name).toBe("jeux-vidéo");
    expect(find("<#9>")).toBeNull();
    expect(matchChannel([{ id: "123456789012345678", name: "x" }], "<#123456789012345678>")?.approximate).toBe(false);
  });

  it("finds a name without its emoji, dashes, accents or case", () => {
    expect(find("coin coin")?.channel.id).toBe("2");
    expect(find("#Commandes coin coin")?.channel.id).toBe("2");
    expect(find("jeux video")?.channel.id).toBe("3");
    expect(find("GENERAL")?.approximate).toBe(true);
  });

  it("forgives a slip", () => {
    expect(find("musqiue")?.channel.id).toBe("4");
    expect(find("comandes")?.channel.id).toBe("2");
    expect(find("memes")?.channel.id).toBe("5");
  });

  it("finds the channel inside a longer request", () => {
    expect(find("le coin coin de Max")?.channel.id).toBe("2");
    expect(find("salon jeux")?.channel.id).toBe("3");
  });

  it("finds nothing rather than anything", () => {
    expect(find("cuisine")).toBeNull();
    expect(find("jeu")?.channel.id).toBe("3");
    expect(nameScore("bleu", "jeu")).toBe(0);
  });

  it("says which others came close", () => {
    const m = matchChannel([{ id: "a", name: "annonces" }, { id: "b", name: "annonces-jeux" }], "annonce");
    expect(m?.channel.id).toBe("a");
    expect(m?.others.map((c) => c.id)).toEqual(["b"]);
  });
});

describe("links", () => {
  it("suppresses the preview card only when there is a link", () => {
    expect(hasLink("va voir https://archive9.fr/journal")).toBe(true);
    expect(hasLink("http://x.fr")).toBe(true);
    expect(hasLink("pas de lien, juste archive9.fr")).toBe(false);
    expect(linkFlags("salut")).toBeUndefined();
    expect(linkFlags("https://a.b")).toBe(4);
  });
});

describe("files", () => {
  it("names a file safely", () => {
    expect(fileName("Commandes du 12/12", "csv")).toBe("commandes-du-12-12.csv");
    expect(fileName("export.pdf", "pdf")).toBe("export.pdf");
    expect(fileName("🦆", "csv")).toBe("fichier.csv");
  });

  it("writes a CSV spreadsheets read right", () => {
    const text = toCsv(["qui", "quoi", "prix"], [["Léa", 'un "coin coin", grand', 12.5], ["=HYPERLINK(1)", "-3", -3]]).toString("utf8");
    expect(text.startsWith("\uFEFF")).toBe(true);
    expect(text.slice(1).split("\r\n")).toEqual(["qui,quoi,prix", 'Léa,"un ""coin coin"", grand",12.5', "'=HYPERLINK(1),-3,-3", ""]);
  });

  it("wraps text without losing a letter", () => {
    const long = Array.from({ length: 60 }, (_, i) => `mot${String(i)}`).join(" ");
    const lines = wrap(`${long}\n${"x".repeat(200)}`, 40);
    expect(lines.every((l) => l.length <= 40)).toBe(true);
    expect(lines.join("").replaceAll(" ", "")).toBe(`${long}${"x".repeat(200)}`.replaceAll(" ", ""));
  });

  it("keeps what the PDF font draws, drops what it can't", () => {
    expect(pdfText("Œuvre à 12 € — ok 🦆 ő\nfin")).toBe("Œuvre à 12 € — ok  o\nfin");
    expect(pdfText("1\u202f335 «\u202fbof\u202f»")).toBe("1 335 « bof »");
  });
});

// Text a reader gets back, page by page.
async function pages(pdf: Buffer): Promise<string[]> {
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(pdf)));
  // Spaces come back single.
  return text.map((t) => t.replace(/ +/g, " "));
}

const base: PdfInput = { title: "Commandes du coin coin", when: "18/12/2026 23:14", channel: "#bouffe", by: "Guy", sections: [] };
const sessions = (n: number) => Array.from({ length: n }, (_, i) => [`${String(1 + (i % 28)).padStart(2, "0")}/11`, `Membre ${String(i)}`, "Rocket League", `${String(1 + (i % 5))} h 0${String(i % 10)}`]);

describe("PDF tables", () => {
  it("boxes a table: names in capitals, numbers on the right, the total under a = rule", () => {
    expect(tableLines(["Qui", "Prix", "Messages"], [["Max", "12,50 €", 412], ["Léo", "9,90 €", 7]], ["TOTAL", "22,40 €", 419])).toEqual([
      "+-------+---------+----------+",
      "| QUI   |    PRIX | MESSAGES |",
      "+=======+=========+==========+",
      "| Max   | 12,50 € |      412 |",
      "| Léo   |  9,90 € |        7 |",
      "+-------+---------+----------+",
      "| TOTAL | 22,40 € |      419 |",
      "+=======+=========+==========+",
    ]);
    expect(tableLines(["a"], [["x"]])).toEqual(["+---+", "| A |", "+===+", "| x |", "+---+"]);
  });

  it("goes row by row when the table is too wide, total included", () => {
    const lines = tableLines(["nom", "texte"], [["Léa", "y".repeat(100)], ["Max", "court"]], ["TOTAL", ""], 40);
    expect(lines[0]).toBe("nom : Léa");
    expect(lines).toContain("texte : court");
    expect(lines.slice(-2)).toEqual(["===========", "nom : TOTAL"]);
    expect(lines.every((l) => l.length <= 40)).toBe(true);
  });
});

describe("PDF layout", () => {
  it("dates the document and numbers it from the date", () => {
    expect(pdfDate(new Date("2026-12-18T22:14:00Z"), "Europe/Paris")).toBe("18/12/2026 23:14");
    expect(pdfRef("18/12/2026 23:14")).toBe("A9-1812262314");
  });

  it("puts the header, the footer and the signature on a one-page document", async () => {
    const pdf = toPdf({ ...base, sections: [{ text: "Max a bien commandé le coin coin." }, { title: "Les commandes", columns: ["Qui", "Prix"], rows: [["Max", "12,50 €"]], total: ["TOTAL", "12,50 €"] }, { title: "Ce qui reste flou", text: "Sam a dit « on verra » deux fois." }] });
    const [page, ...rest] = await pages(pdf);
    expect(rest).toEqual([]);
    for (const part of ["ARCHIVE-9", "UNITE D'ARCHIVAGE N° 9", "DOCUMENT A9-1812262314", "18/12/2026 23:14", "#bouffe", "demandé par Guy", "Commandes du coin coin", "LES COMMANDES", "| TOTAL |", "« on verra »", "Pour servir et valoir ce que de droit.", "Fait sur le serveur, à la demande de Guy.", "ARCHIVÉ ET CERTIFIÉ CONFORME", "ARCHIVE-9 / A9-1812262314", "page 1 / 1"]) expect(page).toContain(part);
    expect(pdf.length).toBeLessThan(30 * 1024);
  });

  it("repeats a table's header on the next page, and signs only at the end", async () => {
    const text = await pages(toPdf({ ...base, title: "Sessions de jeu", sections: [{ text: "Toutes les sessions." }, { title: "Les sessions", columns: ["Date", "Qui", "Jeu", "Durée"], rows: sessions(130) }] }));
    expect(text).toHaveLength(4);
    text.forEach((page, i) => {
      expect(page).toContain(`page ${String(i + 1)} / 4`);
      // The last page holds only the signature: the rows ran to the bottom of the 3rd.
      expect(page.includes("| DATE | QUI | JEU | DURÉE |")).toBe(i < 3);
      expect(page.includes("ARCHIVÉ ET CERTIFIÉ CONFORME")).toBe(i === 3);
      expect(page.includes("Pour servir et valoir")).toBe(i === 3);
      expect(page.includes("UNITE D'ARCHIVAGE")).toBe(i === 0);
      if (i) expect(page).toContain("Sessions de jeu (suite)");
    });
    // Every row once, in order.
    const rows = text.join("\n").match(/Membre \d+/g) ?? [];
    expect(rows).toEqual(sessions(130).map((r) => r[1]));
  });

  it("never leaves a section title or a table's header alone at the bottom of a page", async () => {
    // Filler that ends a few lines above the bottom of the first page.
    for (let filler = 38; filler <= 46; filler++) {
      const text = await pages(toPdf({ ...base, sections: [{ text: Array.from({ length: filler }, (_, i) => `ligne ${String(i)}`).join("\n") }, { title: "Les sessions", columns: ["Date", "Qui", "Jeu", "Durée"], rows: sessions(20) }] }));
      const where = text.findIndex((p) => p.includes("LES SESSIONS"));
      expect(text[where]).toContain("Membre 0");
      expect(text.filter((p) => p.includes("| DATE ")).length).toBe(text.filter((p) => p.includes("Membre")).length);
    }
  });

  it("closes a table with its total on the same page as its last row", async () => {
    for (let n = 40; n <= 50; n++) {
      const text = await pages(toPdf({ ...base, sections: [{ columns: ["Date", "Qui", "Jeu", "Durée"], rows: sessions(n), total: ["", "TOTAL", "", "9 h"] }] }));
      const last = text.findIndex((p) => p.includes(`Membre ${String(n - 1)} `));
      expect(text[last]).toContain("TOTAL");
    }
  });

  it("puts the signature on a page of its own when the last one is full", async () => {
    const text = await pages(toPdf({ ...base, sections: [{ text: Array.from({ length: 44 }, (_, i) => `ligne ${String(i)}`).join("\n") }] }));
    expect(text).toHaveLength(2);
    expect(text[0]).not.toContain("Pour servir");
    expect(text[1]).toContain("Pour servir et valoir ce que de droit.");
  });

  it("keeps a long title, channel and name whole", async () => {
    const long = { ...base, title: "Le grand récapitulatif de toutes les commandes passées pour la soirée de samedi soir chez Max", channel: "#commandes-du-coin-coin-et-des-pizzas-du-samedi-soir", by: "Jean-Christophe de la Fontaine-Dubois" };
    const text = (await pages(toPdf({ ...long, sections: [{ columns: ["a"], rows: sessions(80).map((r) => [r[1] ?? ""]) }] }))).join("\n").replace(/\s+/g, " ");
    for (const word of ["récapitulatif", "samedi soir chez Max", "#commandes-du-coin-coin-et-des-pizz", "demandé par", "Jean-Christophe de la Fontaine-Dubois", "Membre 79"]) expect(text).toContain(word);
  });
});
