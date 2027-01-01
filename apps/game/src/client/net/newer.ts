import { WAIT_MS } from "./live.ts";

/** The built files a page asks for. Vite names them after what they hold, so they change when the game does, and only then. */
export function filesOf(page: string, base: string): string[] {
  return [...page.matchAll(/(?:src|href)="([^"]+)"/g)].flatMap(([, file]) => (file?.startsWith(`${base}assets/`) ? [file] : []));
}

export interface PageWatch {
  /** The page as served right now, or null when it can't be had. */
  served: () => Promise<string | null>;
  /** Is this file one of those this page runs on? */
  has: (file: string) => boolean;
  /** Told at every answer: a version that didn't hold may be taken back. */
  tell: (newer: boolean) => void;
  base: string;
}

/** Asks whether the game served today is still the one this page runs. One question at a time; asked meanwhile, it is asked once more. */
export function watchPage({ served, has, tell, base }: PageWatch): () => Promise<void> {
  let asking = false;
  let again = false;
  return async () => {
    again = true;
    if (asking) return;
    asking = true;
    while (again) {
      again = false;
      // Without a file of ours it isn't the game's page: session gone, no trial running. That says nothing of a new version.
      const files = filesOf((await served()) ?? "", base);
      if (files.length) tell(files.some((file) => !has(file)));
    }
    asking = false;
  };
}

export async function servedPage(): Promise<string | null> {
  try {
    const response = await fetch(import.meta.env.BASE_URL, { cache: "no-store", signal: AbortSignal.timeout(WAIT_MS) });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

/** The page's own files stay named in its head, and the browser adds there those loaded since. */
export const runsOn = (file: string) => [...document.head.querySelectorAll("script[src],link[href]")].some((it) => (it.getAttribute("src") ?? it.getAttribute("href")) === file);
