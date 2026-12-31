import type { Look } from "@archive-9/game-protocol/look";
import { PORTRAIT_WAIT_MS, portraitState, type PortraitAnswer, type PortraitState } from "@archive-9/game-protocol/portrait";

// The player's own profile picture: read at Discord by this page for the character the code makes of it, and shown to the model by the
// site once they agree. The page never sends the picture itself, only its name and the character.

const URL_ = "/api/jeu/portrait";
/** The way in waits for these: past that, they come in without. */
const READ_MS = 10_000;
/** A model takes a few seconds: asked again as often as it can be noticed. */
const POLL_MS = 1_500;

/** Development and trials keep the made-up pictures the entry was designed on: they have nobody to ask. */
export const REAL_PICTURE = !import.meta.env.DEV && import.meta.env.MODE !== "trial";

async function call(init: RequestInit = {}): Promise<PortraitState> {
  const response = await fetch(URL_, { ...init, signal: AbortSignal.timeout(READ_MS) });
  if (!response.ok) throw new Error(String(response.status));
  return portraitState.parse(await response.json());
}

/** What the site knows of their picture. Null when it can't say: nothing can be sent either. */
export async function readPortrait(): Promise<PortraitState | null> {
  try {
    return await call();
  } catch (error) {
    console.warn(URL_, error instanceof Error ? error.message : error);
    return null;
  }
}

/** They agreed: ends with the answer, or « down » when none came in time. Never throws. */
export async function sendPortrait(avatar: string, look: Look): Promise<PortraitAnswer> {
  const until = Date.now() + PORTRAIT_WAIT_MS;
  const down: PortraitAnswer = { state: "down", subject: null, says: null, look: null };
  try {
    const asked = await call({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ avatar, look }) });
    let { answer } = asked;
    while (answer?.state === "waiting" && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      // One that got lost isn't the end of it.
      const next = await readPortrait();
      if (next) answer = next.avatar === avatar ? next.answer : { ...down, state: "gone" };
    }
    return answer && answer.state !== "waiting" ? answer : down;
  } catch (error) {
    console.warn(URL_, error instanceof Error ? error.message : error);
    return down;
  }
}

/** Where Discord keeps a picture; without one, the picture it shows in its place. */
export const pictureUrl = (id: string, avatar: string | null, size: number): string =>
  avatar ? `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=${String(size)}` : `https://cdn.discordapp.com/embed/avatars/${String(defaultPicture(id))}.png`;

/** Discord's six default pictures, by ID, and the colour of each. */
export const defaultPicture = (id: string): number => (/^\d+$/.test(id) ? Number((BigInt(id) >> 22n) % 6n) : 0);
export const DEFAULT_COLORS = ["#5865f2", "#757e8a", "#3ba55c", "#faa61a", "#ed4245", "#eb459f"] as const;

/** A picture drawn at that many pixels a side (its own size without), that the page may read. Null when it doesn't come. */
export function loadPicture(url: string, side?: number): Promise<HTMLCanvasElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    const timer = setTimeout(() => { resolve(null); }, READ_MS);
    const end = (canvas: HTMLCanvasElement | null) => {
      clearTimeout(timer);
      resolve(canvas);
    };
    image.crossOrigin = "anonymous";
    image.onload = () => {
      const canvas = Object.assign(document.createElement("canvas"), { width: side ?? image.naturalWidth, height: side ?? image.naturalHeight });
      canvas.getContext("2d", { willReadFrequently: true })?.drawImage(image, 0, 0, canvas.width, canvas.height);
      end(canvas);
    };
    image.onerror = () => { end(null); };
    image.src = url;
  });
}
