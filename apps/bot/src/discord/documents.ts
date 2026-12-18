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
// Laid out like a dot-matrix printout: a header with the sprite, tables in + - | =, a stamp at the end.
const PAGE = { width: 595, height: 842, margin: 50 };
const SIZE = 10;
const LEADING = 13;
const CHAR = SIZE * 0.6;
const PER_LINE = Math.floor((PAGE.width - 2 * PAGE.margin) / CHAR);
const PER_PAGE = Math.floor((PAGE.height - 2 * PAGE.margin) / LEADING);
// Lines kept for the header on the first page and the next ones, for the footer, and for the signature.
const HEAD_FIRST = 7;
const HEAD_NEXT = 4;
const FOOT = 3;
const SIGN = 9;
const TOP = PAGE.height - PAGE.margin;
const RIGHT = PAGE.width - PAGE.margin;
// Letters per line for the 14 pt title, the 9 pt column on the right of the header, the « (suite) » line, the text left of the stamp.
const TITLE_LINE = Math.floor((PAGE.width - 2 * PAGE.margin) / (14 * 0.6));
const META_LINE = 36;
const SUITE_LINE = Math.floor((RIGHT - PAGE.margin - 90) / 5.4);
const STAMP_X = RIGHT - 34 * CHAR;
const SIGNED_LINE = Math.floor((STAMP_X - 10 - PAGE.margin) / 5.4);
const STAMP_LINE = 30;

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
      // The thin spaces French puts in « 1 335 » and before « : ».
      if (/[\u2000-\u200a\u202f\u205f]/.test(ch)) return " ";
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

const NUMBER = /^[-+]?[\d\s.,]+( ?[€%])?$/;

/**
 * A table in +---+ boxes when it fits the page: names in capitals under a +===+ rule, numbers
 * on the right, the total under a = rule. Too wide: one block per row.
 */
export function tableLines(columns: string[], rows: Cell[][], total?: Cell[], width = PER_LINE): string[] {
  const flat = (v: Cell) => pdfText(String(v)).replace(/\n/g, " ");
  const cells = rows.map((row) => columns.map((_, i) => flat(row[i] ?? "")));
  const sum = total?.length ? columns.map((_, i) => flat(total[i] ?? "")) : null;
  const heads = columns.map(flat);
  const widths = heads.map((h, i) => Math.max(h.toUpperCase().length, ...[...cells, ...(sum ? [sum] : [])].map((r) => (r[i] ?? "").length)));
  if (widths.reduce((n, w) => n + w + 3, 1) <= width) {
    const right = columns.map((_, i) => rows.every((r) => typeof r[i] === "number" || NUMBER.test(flat(r[i] ?? ""))));
    const rule = (ch: string) => `+${widths.map((w) => ch.repeat(w + 2)).join("+")}+`;
    const line = (r: string[]) => `|${r.map((c, i) => ` ${right[i] ? c.padStart(widths[i] ?? 0) : c.padEnd(widths[i] ?? 0)} `).join("|")}|`;
    return [rule("-"), line(heads.map((h) => h.toUpperCase())), rule("="), ...cells.map(line), rule("-"), ...(sum ? [line(sum), rule("=")] : [])];
  }
  const card = (r: string[]) => r.flatMap((c, i) => (c ? wrap(`${heads[i] ?? ""} : ${c}`, width) : []));
  const lines = cells.flatMap((r, n) => [...(n ? [""] : []), ...card(r)]);
  if (!sum) return lines;
  const totalLines = card(sum);
  return [...lines, ...(lines.length ? [""] : []), "=".repeat(Math.min(width, Math.max(...totalLines.map((l) => l.length)))), ...totalLines];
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

const text = (font: "F1" | "F2", size: number, x: number, y: number, t: string) => `BT /${font} ${String(size)} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td ${pdfString(t)} Tj ET`;

// The 16×16 sprite from the site (apps/web Sprite.tsx), drawn in squares.
const MAP = [
  "................", ".......rr.......", ".......ww.......", "...wwwwwwwwww...", "..wkkkkkkkkkkw..", "..wkVVVVVVVVkw..",
  "..wkVEEEEEEVkw..", "..wkVVVVVVVVkw..", "..wkkkkkkkkkkw..", "..wkgkgkgkgkkw..", "..wkkkkkkkkkkw..", "...wwwwwwwwww...",
  "................", ".....dddddd.....", "......dddd......", "................",
];
// On paper the white parts become an ink outline; the rest keeps the site's colours.
const INK: Record<string, string> = { r: "1 0.28 0.34", w: "0.16 0.16 0.2", k: "0.17 0.17 0.21", V: "0.09 0.09 0.11", E: "1 0.28 0.34", g: "0.42 0.42 0.47", d: "0.36 0.08 0.13" };

function logo(x: number, y: number, px: number): string {
  const ops: string[] = [];
  MAP.forEach((row, j) => {
    // The map is plain ASCII.
    // eslint-disable-next-line @typescript-eslint/no-misused-spread
    [...row].forEach((c, i) => {
      if (c === ".") return;
      ops.push(`${INK[c] ?? "0 0 0"} rg ${(x + i * px).toFixed(1)} ${(y - (j + 1) * px).toFixed(1)} ${String(px)} ${String(px)} re f`);
    });
  });
  ops.push("0 0 0 rg");
  return ops.join("\n");
}

// The signature: a machine's pulse in pixels (flat, a big beat, flat, a small one). Always the same.
const PULSE = [[0, 4], [24, 4], [27, 0], [30, 16], [33, -6], [36, 6], [39, 4], [60, 4], [62, 1], [64, 10], [66, 4], [100, 4]] as const;

function pulse(x: number, y: number): string {
  const px = 1.6;
  const cells = new Set<string>();
  for (let k = 1; k < PULSE.length; k++) {
    // Bresenham between two points.
    let [x0, y0] = PULSE[k - 1] ?? [0, 0];
    const [x1, y1] = PULSE[k] ?? [0, 0];
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0);
    let err = dx + dy;
    for (;;) {
      cells.add(`${String(x0)},${String(y0)}`);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }
  const ops = ["0.12 0.12 0.45 rg"];
  for (const c of cells) {
    const [i = 0, j = 0] = c.split(",").map(Number);
    ops.push(`${(x + i * px).toFixed(1)} ${(y + j * px).toFixed(1)} ${String(px)} ${String(px)} re f`);
  }
  ops.push("0 0 0 rg");
  return ops.join("\n");
}

export interface PdfSection {
  title?: string | undefined;
  text?: string | undefined;
  columns?: string[] | undefined;
  rows?: Cell[][] | undefined;
  total?: Cell[] | undefined;
}

export interface PdfInput {
  title: string;
  sections: PdfSection[];
  /** « 18/12/2026 23:14 », in the server's time zone. */
  when: string;
  /** « #bouffe », or « MP ». */
  channel: string;
  /** Who asked for it. */
  by: string;
}

/** A body line; `head` is what a table repeats at the top of a new page, `keep` the lines that must stay with it. */
interface Line {
  t: string;
  bold?: boolean;
  head?: string[];
  keep?: number;
}

function bodyLines(sections: PdfSection[]): Line[] {
  const body: Line[] = [];
  for (const s of sections) {
    const title = s.title ? pdfText(s.title).trim() : "";
    const text = s.text?.trim() ? wrap(pdfText(s.text.trim())) : [];
    const table = s.columns?.length ? tableLines(s.columns, s.rows ?? [], s.total) : [];
    if (!title && !text.length && !table.length) continue;
    if (body.length) body.push({ t: "" });
    if (title) {
      const lines = wrap(title.toUpperCase());
      const next = text.length ? Math.min(2, text.length) : Math.min(4, table.length);
      body.push(...lines.map((t, i) => ({ t, bold: true, keep: i ? 0 : lines.length + 1 + next })));
      body.push({ t: "-".repeat(Math.max(...lines.map((l) => l.length))) });
    }
    body.push(...text.map((t) => ({ t })));
    if (text.length && table.length) body.push({ t: "" });
    if (table[0]?.startsWith("+")) {
      // Boxed: the header and the first row go together, and so do the last row and what closes the table.
      const head = table.slice(0, 3);
      const end = s.total?.length ? 5 : 2;
      body.push(...table.map((t, i) => ({ t, ...(i >= 3 ? { head } : {}), keep: i === 0 ? Math.min(4, table.length) : i === table.length - end ? end : 1 })));
    } else body.push(...table.map((t) => ({ t })));
  }
  return body;
}

const PDF_DATE = { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" } as const;

/** « 18/12/2026 23:14 », what the header and the stamp show. */
export const pdfDate = (at: Date, timeZone: string) => at.toLocaleString("fr-FR", { ...PDF_DATE, timeZone });

/** The document's number: A9- then the date and time, « 1812262314 ». */
export const pdfRef = (when: string) => {
  const d = when.replace(/\D/g, "");
  return `A9-${d.slice(0, 4)}${d.slice(6)}`;
};

/** An A4 PDF in Courier with ARCHIVE-9's header, footer and signature. No library: the standard fonts need none. */
export function toPdf(input: PdfInput): Buffer {
  const title = pdfText(input.title).replace(/\s+/g, " ").trim();
  const when = pdfText(input.when).trim();
  const channel = pdfText(input.channel).trim();
  const by = pdfText(input.by).trim();
  const ref = pdfRef(when);

  // What may push the first page's header down: a long title, a long channel name or requester.
  const titleLines = wrap(title, TITLE_LINE);
  const meta = [when, ...wrap(channel, META_LINE), ...wrap(`demandé par ${by}`, META_LINE)];
  const firstShift = Math.max(0, meta.length - 4) * 11 + (titleLines.length - 1) * 18;
  const suite = wrap(`${title}  (suite)`, SUITE_LINE);
  const nextShift = Math.max(0, suite.length - 1) * 11;
  const headFirst = HEAD_FIRST + Math.ceil(firstShift / LEADING);
  const headNext = HEAD_NEXT + Math.max(0, suite.length - 2);

  // The signature: a stamp with the date and channel, which grows when they don't fit on one line.
  const stamped = `${when}  ${channel}`;
  const stamp = ["ARCHIVÉ ET CERTIFIÉ CONFORME", ...(stamped.length <= STAMP_LINE ? [stamped] : [when, ...wrap(channel, STAMP_LINE)])];
  const signed = ["Pour servir et valoir ce que de droit.", ...wrap(`Fait sur le serveur, à la demande de ${by}.`, SIGNED_LINE)];
  const sign = SIGN + Math.ceil((Math.max(stamp.length + 2, signed.length) - 4) * 11 / LEADING);

  const capacity = (first: boolean) => PER_PAGE - (first ? headFirst : headNext) - FOOT;
  const pages: Line[][] = [[]];
  for (const l of bodyLines(input.sections)) {
    let page = pages[pages.length - 1] ?? [];
    const room = capacity(pages.length === 1) - page.length;
    if (page.length && (room < 1 || room < (l.keep ?? 1))) {
      page = [];
      pages.push(page);
      // A table that goes on repeats its column names.
      if (l.head) page.push(...l.head.map((t) => ({ t })));
    }
    if (!page.length && !l.t) continue;
    page.push(l);
  }
  if ((pages[pages.length - 1]?.length ?? 0) + sign > capacity(pages.length === 1)) pages.push([]);

  const streams = pages.map((lines, n) => {
    const ops: string[] = [];
    if (n === 0) {
      ops.push(logo(PAGE.margin, TOP + 6, 2.6));
      ops.push(text("F2", 18, PAGE.margin + 50, TOP - 18, "ARCHIVE-9"));
      ops.push(text("F1", 8, PAGE.margin + 50, TOP - 31, `UNITE D'ARCHIVAGE N° 9  -  DOCUMENT ${ref}`));
      meta.forEach((t, i) => ops.push(text("F1", 9, RIGHT - t.length * 5.4, TOP - 10 - i * 11, t)));
      const shift = Math.max(0, meta.length - 4) * 11;
      ops.push(text("F1", SIZE, PAGE.margin, TOP - 52 - shift, "=".repeat(PER_LINE)));
      titleLines.forEach((t, i) => ops.push(text("F2", 14, PAGE.margin, TOP - 76 - shift - i * 18, t)));
      ops.push(text("F1", SIZE, PAGE.margin, TOP - 90 - firstShift, "-".repeat(Math.min(PER_LINE, Math.max(...titleLines.map((t) => t.length)) + 4))));
    } else {
      ops.push(logo(PAGE.margin, TOP + 4, 1.3));
      ops.push(text("F2", 10, PAGE.margin + 26, TOP - 12, "ARCHIVE-9"));
      suite.forEach((t, i) => ops.push(text("F1", 9, PAGE.margin + 90, TOP - 12 - i * 11, t)));
      ops.push(text("F1", SIZE, PAGE.margin, TOP - 26 - nextShift, "=".repeat(PER_LINE)));
    }
    let y = TOP - (n === 0 ? headFirst : headNext) * LEADING - (n === 0 ? 8 : 0);
    for (const l of lines) {
      y -= LEADING;
      if (l.t) ops.push(text(l.bold ? "F2" : "F1", SIZE, PAGE.margin, y, l.t));
    }
    if (n === pages.length - 1) {
      y -= LEADING * 2;
      const box = `+${"-".repeat(STAMP_LINE + 2)}+`;
      [box, ...stamp.map((t) => `|  ${t.padEnd(STAMP_LINE)}|`), box].forEach((t, i) => ops.push(text("F1", 9, STAMP_X, y - i * 11, t)));
      signed.forEach((t, i) => ops.push(text("F1", 9, PAGE.margin, y - i * 11, t)));
      y -= Math.max(stamp.length + 2, signed.length) * 11 + 18;
      ops.push(logo(STAMP_X, y + 4, 1.6));
      const sx = STAMP_X + 34;
      const sy = y - 14;
      ops.push(pulse(sx, sy));
      ops.push(text("F2", 9, sx + 40, sy - 20, "ARCHIVE-9"));
    }
    ops.push(text("F1", 8, PAGE.margin, PAGE.margin - 16, "-".repeat(Math.floor((PAGE.width - 2 * PAGE.margin) / 4.8))));
    ops.push(text("F1", 8, PAGE.margin, PAGE.margin - 28, `ARCHIVE-9  /  ${ref}`));
    const pg = `page ${String(n + 1)} / ${String(pages.length)}`;
    ops.push(text("F1", 8, RIGHT - pg.length * 4.8, PAGE.margin - 28, pg));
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
