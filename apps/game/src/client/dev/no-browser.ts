import type { WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import { vi } from "vitest";

// The game's own code, run where there is no browser: tests build the very world players get. Nothing is drawn.

const picture = (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(4 * w * h).fill(200) });

/** Whatever is read, called or made from it is itself: a page that says yes to everything. What is written on it goes to `written`. */
function anything(written: string[]): unknown {
  const answers: Record<PropertyKey, unknown> = {
    length: 0,
    width: 64,
    height: 64,
    fillStyle: "#000000",
    childElementCount: 0,
    get firstChild() {
      return page;
    },
    nextSibling: null,
    parentNode: null,
    parentElement: null,
    dataset: {},
    then: undefined,
    ready: Promise.resolve(),
    load: () => Promise.resolve(),
    getParameter: () => "WebGL 2.0",
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getContextAttributes: () => ({}),
    getImageData: (_x: number, _y: number, w: number, h: number) => picture(w, h),
    createImageData: picture,
    getBoundingClientRect: () => ({ x: 0, y: 0, left: 0, top: 0, right: 64, bottom: 64, width: 64, height: 64 }),
    measureText: () => ({ width: 8 }),
    fillText: (text: string) => void written.push(text),
    append: (...parts: unknown[]) => void written.push(...parts.filter((p) => typeof p === "string")),
    querySelector: () => page,
    querySelectorAll: () => [],
    [Symbol.toPrimitive]: () => 0,
    [Symbol.iterator]: () => [].values(),
  };
  const page: unknown = new Proxy(
    // Not an arrow: it is made with « new » too.
    function () {
      return page;
    },
    {
      get: (_, key) => (key in answers && Object.hasOwn(answers, key) ? answers[key] : page),
      set: (_, _key, value) => {
        if (typeof value === "string") written.push(value);
        return true;
      },
      has: () => true,
      apply: () => page,
      construct: () => page as object,
    },
  );
  return page;
}

/** Gives the code a page that agrees with everything, until `vi.unstubAllGlobals()`. */
function openPage(written: string[]) {
  const page = anything(written);
  const names = ["document", "window", "history", "screen", "CSS", "MutationObserver", "ResizeObserver", "IntersectionObserver", "Image", "Audio", "AudioContext", "HTMLElement", "Element", "Path2D", "CSSStyleSheet"];
  for (const name of names) vi.stubGlobal(name, page);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined }));
  vi.stubGlobal("location", { hash: "", search: "", pathname: "/jeu/", href: "http://localhost/jeu/", origin: "http://localhost" });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  for (const name of ["requestAnimationFrame", "addEventListener", "removeEventListener"]) vi.stubGlobal(name, () => 0);
  vi.stubGlobal("getComputedStyle", () => page);
  vi.stubGlobal("innerWidth", 1440);
  vi.stubGlobal("innerHeight", 900);
  vi.stubGlobal("devicePixelRatio", 1);
}

/** Builds the world as production does: none of the development tools, no made-up life. `trials` loads what is being tried, and gives what puts it up once the rest stands. `onPage` runs what needs the page once it stands. */
export async function buildWorld(snapshot: WorldSnapshot | null, trials?: () => Promise<() => Promise<void>>): Promise<{ written: string[]; onPage: <R>(run: () => R) => R }> {
  if (!snapshot) throw new Error("no such world");
  const written: string[] = [];
  openPage(written);
  // What the world puts off would run in the middle of the tests.
  const later: NodeJS.Timeout[] = [];
  for (const name of ["setTimeout", "setInterval"] as const) {
    const real = globalThis[name];
    vi.stubGlobal(name, (...args: Parameters<typeof setTimeout>) => {
      const id = real(...args);
      later.push(id);
      return id;
    });
  }
  const tried = await trials?.();
  const { DEVTOOLS } = await import("../game/engine/boot.js");
  const { start } = await import("../game/main.js");
  // Everything stands: what follows is the first picture.
  const built = new Error("built");
  Object.assign(DEVTOOLS, { pre: () => { throw built; } });
  await (start as (dev: undefined, snapshot: WorldSnapshot, live: object, tried?: () => Promise<void>) => Promise<void>)(undefined, snapshot, { source: null, waiting: null }, tried).catch((error: unknown) => {
    if (error !== built) throw error;
  });
  // The test tools would take a page that says yes to everything for a real one.
  vi.unstubAllGlobals();
  for (const id of later) clearTimeout(id);
  return {
    written,
    onPage: (run) => {
      openPage(written);
      try {
        return run();
      } finally {
        vi.unstubAllGlobals();
      }
    },
  };
}
