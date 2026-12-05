import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeText, fileFormat, loadFile, pdfText, unreadable } from "./files.ts";

/** A one-page PDF with a line of text, built by hand. */
function tinyPdf(line: string): Uint8Array {
  const stream = `BT /F1 18 Tf 20 100 Td (${line}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(out.length);
    out += `${String(i + 1)} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF`;
  return new TextEncoder().encode(out);
}

describe("file formats", () => {
  it("trusts the name first: Discord calls a .ts file a video", () => {
    expect(fileFormat("bot.ts", "video/mp2t")).toBe("text");
    expect(fileFormat("notes.MD", null)).toBe("text");
    expect(fileFormat("message.txt", "text/plain; charset=utf-8")).toBe("text");
    expect(fileFormat("Dockerfile", "application/octet-stream")).toBe("text");
    expect(fileFormat("cours.pdf", "application/pdf")).toBe("pdf");
    expect(fileFormat("voice-message.ogg", "audio/ogg")).toBe("audio");
    expect(fileFormat("clip.mp4", "video/mp4")).toBe("video");
    expect(fileFormat("export", "text/csv")).toBe("text");
    expect(fileFormat("setup.zip", "application/zip")).toBe("other");
    expect(fileFormat(null, null)).toBe("other");
  });

  it("says on arrival why a file won't be read", () => {
    expect(unreadable("text", 12_000)).toBeNull();
    expect(unreadable("pdf", 4 * 1024 * 1024)).toBeNull();
    expect(unreadable("text", 300 * 1024)).toBe("trop lourd (300 Ko, 200 Ko au plus)");
    expect(unreadable("pdf", 6 * 1024 * 1024)).toBe("trop lourd (6,0 Mo, 5,0 Mo au plus)");
    expect(unreadable("audio", 10)).toBe("audio");
    expect(unreadable("video", 10)).toBe("vidéo");
    expect(unreadable("other", 10)).toBe("format non lu");
  });
});

describe("text decoding", () => {
  it("reads UTF-8, UTF-16 with its mark and old Windows exports", () => {
    expect(decodeText(new TextEncoder().encode("café ☕"))).toBe("café ☕");
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x63, 0x00, 0xe9, 0x00]))).toBe("cé");
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x3b, 0x31]))).toBe("café;1");
  });

  it("refuses binary files", () => {
    expect(() => decodeText(new Uint8Array([0x50, 0x4b, 0x00, 0x03]))).toThrow("fichier binaire");
  });
});

describe("PDF", () => {
  it("gets the text of each page in a worker", async () => {
    const pdf = await pdfText(tinyPdf("Bonjour ARCHIVE-9, voici le planning"));
    expect(pdf).toMatchObject({ pages: 1, pagesRead: 1 });
    expect(pdf.text).toContain("Bonjour ARCHIVE-9, voici le planning");
  });

  it("gives a short reason for a broken file", async () => {
    await expect(pdfText(new TextEncoder().encode("%PDF-1.4 rien du tout"))).rejects.toThrow("PDF illisible");
  });
});

describe("downloads", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const serve = (body: string | Uint8Array, headers: Record<string, string> = {}, status = 200) => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response(body, { status, headers })));
  };

  it("reads a text file and keeps its full length", async () => {
    serve("  ligne 1\nligne 2  ", { "content-type": "text/plain" });
    expect(await loadFile("https://cdn.test/a.txt", "a.txt")).toEqual({ format: "text", text: "ligne 1\nligne 2", totalChars: 15 });
  });

  it("reads a PDF", async () => {
    serve(tinyPdf("Ordre du jour"), { "content-type": "application/pdf" });
    expect(await loadFile("https://cdn.test/b.pdf", "b.pdf")).toMatchObject({ format: "pdf", pages: 1, text: "Ordre du jour" });
  });

  it("stops before downloading what it can't read", async () => {
    serve("x", { "content-type": "text/plain", "content-length": String(500 * 1024) });
    await expect(loadFile("https://cdn.test/big.log", "big.log")).rejects.toThrow("trop lourd");
    serve("x", { "content-type": "application/zip" });
    await expect(loadFile("https://cdn.test/a.zip", "a.zip")).rejects.toThrow("format non lu");
    serve("", {}, 404);
    await expect(loadFile("https://cdn.test/gone.txt", "gone.txt")).rejects.toThrow("téléchargement impossible (404)");
    serve("   ", { "content-type": "text/plain" });
    await expect(loadFile("https://cdn.test/empty.txt", "empty.txt")).rejects.toThrow("fichier vide");
  });
});
