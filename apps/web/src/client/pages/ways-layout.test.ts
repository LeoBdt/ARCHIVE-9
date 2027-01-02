// @vitest-environment node
/// <reference types="node" />
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it } from "vitest";
import type { TrialsView, Viewer } from "../api.ts";
import { WaysSettings } from "./Ways.tsx";

// Widths are the browser's business: the page is laid out by a real Chrome, which GitHub's machines have. Without one on your own machine the test is skipped.
const CHROME = ["/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(existsSync);
const WIDTHS = [360, 720, 900, 1061, 1280, 1440, 1920];
/** A line one reads without effort: 40 letters of the page's 13 px type, or the whole row where the window is narrower. */
const READABLE = 320;

const off = { id: "off", name: "éteint" };
const about = "Quand ARCHIVE-9 se met à jour : visible de partout, avec ses sons et un panneau de suivi. Options, « Mise à jour » pour la rejouer.";
const trial = (id: string, name: string, variants: string[], text = about) => ({ id, name, about: text, choices: [off, ...variants.map((it, i) => ({ id: `v${String(i)}`, name: it }))], choice: "v0", first: "v0" });
const long = ["les couleurs partent et reviennent avec lui", "le Royaume redevient un plan, puis se reconstruit", "une grande vague traverse tout le pays depuis le château", "rien ne bouge, seul le panneau le dit"];
const items: TrialsView["items"] = [
  { ...trial("switch", "Un simple interrupteur", []), choices: [off, { id: "on", name: "allumé" }], choice: "on", first: "off" },
  trial("two", "Deux courts", ["complet", "léger"]),
  trial("two-long", "Deux longs", long.slice(0, 2)),
  trial("three", "Trois courts", ["calme", "fixe", "courte"]),
  trial("three-mid", "Trois moyens", ["elle suit de loin", "elle reste fixe", "comme avant"]),
  trial("three-long", "Un nom qui prend lui aussi beaucoup de place sur la ligne", long.slice(0, 3)),
  trial("four", "Quatre courts", ["nord", "sud", "est", "ouest"]),
  trial("four-long", "Quatre longs", long, `${about} ${about}`),
  { ...trial("four-letters", "Quatre lettres", ["A, la lettre à porter au château", "B, les touches dans les pierres", "C, ARCHIVE-1 en guide", "D, en lettre volante"]), choice: "v2" },
];
const view: TrialsView = {
  running: true, state: "EN MARCHE", version: { name: "essai 1a2b3c4", href: "#" }, link: { href: "#", text: "Jouer" }, facts: [], itemsTitle: "Ce qui est à l'essai", says: "S'applique au rechargement.", items,
  saves: { prefix: "", title: "Sauvegardes", text: "", before: "", button: "", ask: "", done: "", none: "" }, logTitle: "Derniers changements", log: [],
};

interface Row { width: number; name: string; text: number; row: number; height: number; control: number; spill: boolean }

async function laidOut(chrome: string): Promise<Row[]> {
  const client = new QueryClient();
  client.setQueryData(["trials"], view);
  const viewer = { id: "1", name: "Léa", avatar: null, isOwner: false } as unknown as Viewer;
  const page = renderToStaticMarkup(h(QueryClientProvider, { client }, h(MemoryRouter, null, h(WaysSettings, { viewer, title: "Régler l'essai", back: undefined }))));
  const read = (name: string) => readFile(new URL(name, import.meta.url), "utf8");
  const css = `${await read("../styles.css")}\n${await read("../ways.css")}`.replace(/@import[^;]+;/g, "");
  const dir = await mkdtemp(join(tmpdir(), "a9-ways-"));
  try {
    // One frame per width: a media query looks at its frame.
    await writeFile(join(dir, "page.html"), `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root">${page}</div></body></html>`);
    const measure = `const out=[];for(const f of document.querySelectorAll("iframe")){for(const r of f.contentDocument.querySelectorAll(".ws-row")){const b=(q)=>r.querySelector(q)?.getBoundingClientRect(),c=b(":scope>.ws-seg")??b(":scope>.ws-text~*"),o=r.getBoundingClientRect();out.push({width:f.width*1,name:r.querySelector("b").textContent,text:b(".ws-text").width,row:o.width,height:o.height,control:c.width,spill:c.right>o.right+1||c.left<o.left-1||r.scrollWidth>r.clientWidth+1})}}document.body.textContent="ROWS"+JSON.stringify(out)+"END";`;
    await writeFile(join(dir, "index.html"), `<!doctype html><meta charset="utf-8"><body>${WIDTHS.map((w) => `<iframe src="page.html" width="${String(w)}" height="900"></iframe>`).join("")}<script>addEventListener("load",()=>{${measure}})</script></body>`);
    const { stdout } = await promisify(execFile)(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--allow-file-access-from-files", `--user-data-dir=${join(dir, "profile")}`, "--virtual-time-budget=5000", "--dump-dom", `file://${join(dir, "index.html")}`], { maxBuffer: 1 << 26, timeout: 50_000 });
    return JSON.parse(/ROWS(.*)END/s.exec(stdout)?.[1] ?? "[]") as Row[];
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

it.skipIf(!CHROME && !process.env.CI)("leaves a trial's text a readable line, whatever its choices and the window", async () => {
  const rows = await laidOut(CHROME ?? "google-chrome");
  expect(rows).toHaveLength(WIDTHS.length * items.length);
  for (const row of rows) {
    const where = `${row.name}, ${String(row.width)} px`;
    expect(row.text, where).toBeGreaterThanOrEqual(Math.min(READABLE, row.row - 40));
    if (row.name !== "Un simple interrupteur") expect(row.text, where).toBeGreaterThanOrEqual(row.row - 40);
    expect(row.spill, where).toBe(false);
  }
}, 60_000);
