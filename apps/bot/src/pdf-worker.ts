import { parentPort, workerData } from "node:worker_threads";
import { getDocumentProxy } from "unpdf";

// Runs in its own thread, so a broken or huge PDF can't freeze or crash the bot.
const { bytes, maxPages, maxChars } = workerData as { bytes: Uint8Array; maxPages: number; maxChars: number };

// The thread is ended once it answers: that frees the document.
async function read() {
  // Its warnings would land in the bot logs.
  const pdf = await getDocumentProxy(bytes, { verbosity: 0 });
  const pages: string[] = [];
  let length = 0;
  while (pages.length < Math.min(pdf.numPages, maxPages) && length < maxChars) {
    const page = await pdf.getPage(pages.length + 1);
    const content = await page.getTextContent();
    const text = content.items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : "")).join("");
    pages.push(text);
    length += text.length;
  }
  const text = pages.join("\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { text: text.slice(0, maxChars), totalChars: text.length, pages: pdf.numPages, pagesRead: pages.length };
}

read().then(
  (result) => parentPort?.postMessage({ ok: true, ...result }),
  (error: unknown) => parentPort?.postMessage({ ok: false, name: error instanceof Error ? error.name : "Error" }),
);
