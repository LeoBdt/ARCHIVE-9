import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import { matchChannel, nameScore } from "./channel-names.ts";
import { fileName, pdfText, tableLines, toCsv, toPdf, wrap } from "./documents.ts";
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
  });

  it("lays out a table in columns, or row by row when too wide", () => {
    expect(tableLines(["a", "bb"], [["1", "22"]])).toEqual(["a | bb", "--+---", "1 | 22"]);
    expect(tableLines(["nom", "texte"], [["Léa", "y".repeat(100)]], 40)[0]).toBe("nom : Léa");
  });

  it("makes a PDF a reader opens, over several pages", async () => {
    const pdf = toPdf({ title: "Commandes", text: Array.from({ length: 150 }, (_, i) => `Ligne ${String(i)} : café crème (évident)`).join("\n"), columns: ["qui", "quoi"], rows: [["Max", "coin coin"]] });
    const doc = await getDocumentProxy(new Uint8Array(pdf));
    expect(doc.numPages).toBe(3);
    const { text } = await extractText(doc, { mergePages: true });
    expect(text).toContain("Commandes");
    expect(text).toContain("Ligne 149 : café crème (évident)");
    expect(text).toContain("coin coin");
  });
});
