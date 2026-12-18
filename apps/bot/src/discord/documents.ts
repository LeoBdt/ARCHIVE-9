import { normaliseName } from "@archive-9/core";

export type Cell = string | number;

/** A safe file name from what the model wrote: « Commandes du 12/12 » → commandes-du-12-12.csv. */
export function fileName(name: string, extension: "csv" | "pdf"): string {
  const base = normaliseName(name.replace(/\.(csv|pdf)$/i, "")).replace(/\s+/g, "-");
  return `${base || "fichier"}.${extension}`;
}

// A cell starting with one of these runs as a formula in a spreadsheet: it gets a ' in front.
const FORMULA = /^[=+\-@\t\r]/;

function csvCell(value: Cell): string {
  const text = typeof value === "number" ? String(value) : FORMULA.test(value) && !/^[-+]?\d+([.,]\d+)?$/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** RFC 4180, with a BOM so spreadsheets read the accents right. */
export function toCsv(columns: string[], rows: Cell[][]): Buffer {
  const lines = [columns, ...rows].map((row) => row.map(csvCell).join(","));
  return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
}

// The PDF: Courier, so every letter has the same width and lines wrap without measuring.
const PAGE = { width: 595, height: 842, margin: 50 };
const SIZE = 10;
const LEADING = 13;
const TITLE_SIZE = 14;
const PER_LINE = Math.floor((PAGE.width - 2 * PAGE.margin) / (SIZE * 0.6));
const PER_PAGE = Math.floor((PAGE.height - 2 * PAGE.margin) / LEADING);

// Windows-1252 above Latin-1's range: what the standard PDF fonts can draw besides it.
const CP1252: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c,
  "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b,
  "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

/** What the font can't draw (emojis, other scripts) is left out rather than shown as boxes. */
export function pdfText(text: string): string {
  // Code point by code point on purpose: an emoji's parts all go.
  return Array.from(text.normalize("NFC"), (ch) => {
      const code = ch.codePointAt(0) ?? 0;
      if (ch === "\t") return "  ";
      if (ch === "\n") return ch;
      if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || ch in CP1252) return ch;
      // An accent Latin-1 lacks (ő, ł…) keeps its letter.
      const base = ch.normalize("NFD").replace(/\p{M}/gu, "");
      return base !== ch && /^[\x20-\x7e]+$/.test(base) ? base : "";
  }).join("");
}

/** Lines of at most `width` letters, cut between words when it can. */
export function wrap(text: string, width = PER_LINE): string[] {
  const out: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      let rest = word;
      while (rest.length > width) {
        if (line) out.push(line);
        line = "";
        out.push(rest.slice(0, width));
        rest = rest.slice(width);
      }
      if (!line) line = rest;
      else if (line.length + 1 + rest.length <= width) line += ` ${rest}`;
      else {
        out.push(line);
        line = rest;
      }
    }
    out.push(line);
  }
  return out;
}

/** A table in fixed-width columns when it fits the page, otherwise one block per row. */
export function tableLines(columns: string[], rows: Cell[][], width = PER_LINE): string[] {
  const flat = (v: Cell) => pdfText(String(v)).replace(/\n/g, " ");
  const cells = rows.map((row) => columns.map((_, i) => flat(row[i] ?? "")));
  const heads = columns.map(flat);
  const widths = heads.map((h, i) => Math.max(h.length, ...cells.map((r) => (r[i] ?? "").length)));
  const total = widths.reduce((sum, w) => sum + w, 0) + 3 * (widths.length - 1);
  if (total <= width) {
    const line = (r: string[]) => r.map((c, i) => c.padEnd(widths[i] ?? 0)).join(" | ").trimEnd();
    return [line(heads), widths.map((w) => "-".repeat(w)).join("-+-"), ...cells.map(line)];
  }
  return cells.flatMap((r, n) => [...(n ? [""] : []), ...r.flatMap((c, i) => wrap(`${heads[i] ?? ""} : ${c}`, width))]);
}

function pdfString(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = CP1252[ch] ?? ch.codePointAt(0) ?? 0x3f;
    if (ch === "(" || ch === ")" || ch === "\\") out += `\\${ch}`;
    else if (code < 0x20 || code > 0x7e) out += `\\${code.toString(8).padStart(3, "0")}`;
    else out += ch;
  }
  return `(${out})`;
}

/** A plain A4 PDF: a title, text, then an optional table. No library: the standard fonts need none. */
export function toPdf(input: { title?: string | undefined; text?: string | undefined; columns?: string[] | undefined; rows?: Cell[][] | undefined }): Buffer {
  const title = input.title ? wrap(pdfText(input.title), Math.floor((PAGE.width - 2 * PAGE.margin) / (TITLE_SIZE * 0.6))) : [];
  const body = [
    ...(input.text ? wrap(pdfText(input.text)) : []),
    ...(input.text && input.columns?.length ? [""] : []),
    ...(input.columns?.length ? tableLines(input.columns, input.rows ?? []) : []),
  ];
  const titleRows = Math.ceil((title.length * (TITLE_SIZE + 4) + LEADING) / LEADING);
  const pages: string[][] = [];
  let page: string[] = [];
  let room = PER_PAGE - (title.length ? titleRows : 0);
  for (const line of body) {
    if (room === 0) {
      pages.push(page);
      page = [];
      room = PER_PAGE;
    }
    page.push(line);
    room--;
  }
  pages.push(page);

  const streams = pages.map((lines, n) => {
    const ops: string[] = [];
    let y = PAGE.height - PAGE.margin;
    if (n === 0 && title.length) {
      for (const t of title) {
        y -= TITLE_SIZE;
        ops.push(`BT /F2 ${String(TITLE_SIZE)} Tf ${String(PAGE.margin)} ${String(y)} Td ${pdfString(t)} Tj ET`);
        y -= 4;
      }
      y -= LEADING;
    }
    for (const line of lines) {
      y -= LEADING;
      if (line) ops.push(`BT /F1 ${String(SIZE)} Tf ${String(PAGE.margin)} ${String(y)} Td ${pdfString(line)} Tj ET`);
    }
    if (pages.length > 1) ops.push(`BT /F1 8 Tf ${String(PAGE.width / 2 - 10)} 25 Td ${pdfString(`${String(n + 1)}/${String(pages.length)}`)} Tj ET`);
    return ops.join("\n");
  });

  // 1 catalog, 2 pages, 3-4 fonts, then a page and its content for each page.
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${streams.map((_, i) => `${String(5 + 2 * i)} 0 R`).join(" ")}] /Count ${String(streams.length)} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>",
  ];
  for (const [i, stream] of streams.entries()) {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${String(PAGE.width)} ${String(PAGE.height)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${String(6 + 2 * i)} 0 R >>`,
      `<< /Length ${String(Buffer.byteLength(stream, "latin1"))} >>\nstream\n${stream}\nendstream`,
    );
  }
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const [i, body] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${String(i + 1)} 0 obj\n${body}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}
