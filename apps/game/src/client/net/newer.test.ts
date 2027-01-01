import { expect, it, vi } from "vitest";
import { filesOf, watchPage } from "./newer.ts";

const page = (js: string, css = "index-A.css", base = "/jeu/") =>
  `<link rel="icon" href="/favicon.svg"><script type="module" crossorigin src="${base}assets/${js}"></script><link rel="stylesheet" crossorigin href="${base}assets/${css}">`;
const mine = filesOf(page("index-A.js"), "/jeu/");

function watch(answers: (string | null)[]) {
  const tell = vi.fn<(newer: boolean) => void>();
  const served = vi.fn(() => Promise.resolve(answers.shift() ?? null));
  return { tell, served, check: watchPage({ served, tell, has: (file) => mine.includes(file), base: "/jeu/" }) };
}

it("finds the game's own files in a page, and no other", () => {
  expect(mine).toEqual(["/jeu/assets/index-A.js", "/jeu/assets/index-A.css"]);
  expect(filesOf(page("index-A.js", "index-A.css", "/jeu-essai/"), "/jeu/")).toEqual([]);
});

it("says nothing new while the same page is served", async () => {
  const { tell, check } = watch([page("index-A.js")]);
  await check();
  expect(tell.mock.calls).toEqual([[false]]);
});

it("tells of new code, or of new styles alone", async () => {
  const { tell, check } = watch([page("index-B.js"), page("index-A.js", "index-B.css")]);
  await check();
  await check();
  expect(tell.mock.calls).toEqual([[true], [true]]);
});

it("takes it back when the version before is served again", async () => {
  const { tell, check } = watch([page("index-B.js"), page("index-A.js")]);
  await check();
  await check();
  expect(tell.mock.calls).toEqual([[true], [false]]);
});

it("concludes nothing from a cut, or from a page that isn't the game's", async () => {
  const { tell, check } = watch([null, "<p>Aucun essai en cours.</p>", '<script src="/assets/index-Z.js"></script>']);
  await check();
  await check();
  await check();
  expect(tell).not.toHaveBeenCalled();
});

it("asks once more, and only once, for all that came during a question", async () => {
  const { tell, served, check } = watch([page("index-A.js"), page("index-B.js")]);
  await Promise.all([check(), check(), check()]);
  expect(served).toHaveBeenCalledTimes(2);
  expect(tell.mock.calls).toEqual([[false], [true]]);
});
