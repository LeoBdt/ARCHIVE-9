import { seeImage, type AiRuntime, type ImageFrame } from "@archive-9/ai";
import { budgetSpent, recordAiUsage, saveImageDescription, type Database, type PendingImage } from "@archive-9/db";
import { GifReader } from "omggif";
import { during, type AtWork } from "./at-work.ts";
import { png } from "./discord/avatar.ts";
import { describeFile, lookedAt, type LoadedFile } from "./files.ts";
import type { Logger } from "./logger.ts";

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_GIF_PIXELS = 1_200_000;

export interface VisionDeps {
  db: Database;
  ai: AiRuntime;
  log: Logger;
  /** The cap over 24 h for images and files, as it stands now. */
  budget: () => number;
  /** Tells the site who works right now. */
  atWork?: AtWork;
}

/** Three moments of a GIF (start, middle, end), drawn over black, as PNGs. */
export function gifFrames(bytes: Uint8Array): ImageFrame[] {
  const gif = new GifReader(bytes);
  const { width, height } = gif;
  const count = gif.numFrames();
  if (count <= 1 || width * height > MAX_GIF_PIXELS) return [];
  const wanted = [...new Set([0, Math.floor(count / 2), count - 1])];
  const canvas = new Uint8Array(width * height * 4);
  const frames: ImageFrame[] = [];
  for (let i = 0; i <= (wanted.at(-1) ?? 0); i++) {
    // Frames only redraw part of the picture: they are drawn one over the other.
    gif.decodeAndBlitFrameRGBA(i, canvas);
    if (!wanted.includes(i)) continue;
    const data = png(width, height, (x, y) => {
      const o = (y * width + x) * 4;
      const a = (canvas[o + 3] ?? 0) / 255;
      return [Math.round((canvas[o] ?? 0) * a), Math.round((canvas[o + 1] ?? 0) * a), Math.round((canvas[o + 2] ?? 0) * a)];
    });
    frames.push({ data, mediaType: "image/png" });
  }
  return frames;
}

/** Downloads an image and turns it into what the model can read. Throws with a short reason. */
export async function loadFrames(url: string): Promise<{ frames: ImageFrame[]; gif: boolean }> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`téléchargement impossible (${String(response.status)})`);
  const type = (response.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
  if (!/^image\/(png|jpeg|webp|gif)$/.test(type)) throw new Error(`format non pris en charge (${type || "inconnu"})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error("image trop lourde");
  if (type === "image/gif") {
    const frames = gifFrames(bytes);
    if (frames.length > 0) return { frames, gif: true };
  }
  return { frames: [{ data: bytes, mediaType: type }], gif: false };
}

/** Today's vision spending (images and files) is under the budget. */
export async function visionAllowed(deps: VisionDeps): Promise<boolean> {
  return !(await budgetSpent(deps.db, "vision", deps.budget()));
}

/**
 * Looks at one image once, stores what it understood (or why it couldn't), and returns it.
 * `privateRun` is the run of an answer in a private DM: nothing is stored.
 */
export async function describeImage(deps: VisionDeps, image: PendingImage, privateRun?: string): Promise<string | null> {
  const store = privateRun === undefined;
  try {
    const { frames, gif } = await loadFrames(image.url);
    const outcome = await seeImage(deps.ai, { frames, kind: gif ? "gif" : image.kind === "embed" ? "embed" : "image", caption: image.content, name: image.name });
    const filed = lookedAt(`image ${image.kind}`, privateRun);
    await recordAiUsage(deps.db, outcome.usage.map((u) => ({ ...u, ...filed })));
    if (store) await saveImageDescription(deps.db, image.id, { description: outcome.description, model: outcome.ref?.model ?? null, error: outcome.description ? null : "aucun modèle n'a pu la lire" });
    return outcome.description;
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 200) : "erreur inconnue";
    deps.log.debug({ imageId: image.id, reason }, "image not seen");
    if (store) await saveImageDescription(deps.db, image.id, { description: null, model: null, error: reason });
    return null;
  }
}

/**
 * Looks at pending images and reads pending files, a few at a time, while the budget allows.
 * `loaded` holds files already fetched. Returns how many it understood.
 */
export async function describePending(deps: VisionDeps, images: PendingImage[], loaded?: ReadonlyMap<string, LoadedFile>): Promise<number> {
  let seen = 0;
  for (let i = 0; i < images.length; i += 3) {
    if (!(await visionAllowed(deps))) {
      deps.log.info({ left: images.length - i }, "vision budget spent for today");
      break;
    }
    const three = images.slice(i, i + 3);
    const batch = await during(deps.atWork, { unit: 6, kind: "look", count: three.length }, () =>
      Promise.all(three.map((image) => (image.kind === "file" ? describeFile(deps, image, { loaded: loaded?.get(image.id) }) : describeImage(deps, image)))),
    );
    seen += batch.filter(Boolean).length;
  }
  return seen;
}
