import { DEVTOOLS } from "../game/engine/boot.js";
import { loadPicture, pictureUrl } from "./portrait.ts";

// The Discord picture of whoever you meet: a bot's, on the screen of its head, and anyone's in their sheet. Read at Discord by this page, as the
// site does. Until it is there, and when it can't be, the drawn portrait stays.

/** Sharp in a sheet, 48 pixels wide, on a screen that has two or three points for each; and on a head seen up close. */
export const PHOTO_PX = 128;
/** One that didn't come is asked for again after this, then twice as long each time. */
const AGAIN_MS = 60_000;
/** Under a picture with holes in it: the ground of its frame in the sheet. */
const GROUND = "#16161c";

export interface Photo {
  canvas: HTMLCanvasElement;
  /** For the page. */
  readonly url: string;
}
interface Asked {
  avatar: string;
  photo: Photo | null;
  missed: number;
  /** When it may be asked for: never while it is on its way. */
  next: number;
}
interface Someone {
  id: string;
  /** The name Discord gives their picture: the site's snapshot has it. */
  avatar?: string | null;
}

const asked = new Map<string, Asked>();

/** Where it is. The made-up servers have a few pictures of their own (game/dev/design-extras.js). */
export function photoUrl({ id, avatar }: Someone, side: number): string {
  const made = DEVTOOLS.photo as ((avatar: string) => string) | null;
  return made && avatar ? made(avatar) : pictureUrl(id, avatar ?? null, side);
}

async function read(someone: Someone, it: Asked): Promise<void> {
  const canvas = await loadPicture(photoUrl(someone, PHOTO_PX), PHOTO_PX);
  if (!canvas) {
    it.next = Date.now() + AGAIN_MS * 2 ** it.missed++;
    return;
  }
  const g = canvas.getContext("2d");
  if (g) {
    g.globalCompositeOperation = "destination-over";
    g.fillStyle = GROUND;
    g.fillRect(0, 0, canvas.width, canvas.height);
  }
  let url = "";
  it.photo = { canvas, get url() { return (url ||= canvas.toDataURL()); } };
}

/** Their picture once it is there. undefined: on its way; null: they have none, or it can't be read. The first call asks for it. */
export function photoOf(someone: Someone): Photo | null | undefined {
  const { id, avatar } = someone;
  if (!avatar) {
    asked.delete(id);
    return null;
  }
  let it = asked.get(id);
  if (it?.avatar !== avatar) asked.set(id, (it = { avatar, photo: null, missed: 0, next: 0 }));
  if (!it.photo && Date.now() >= it.next) {
    it.next = Infinity;
    void read({ id, avatar }, it);
  }
  return it.photo ?? (it.missed ? null : undefined);
}

/** Nobody shows it any more. */
export const photoDone = (id: string): void => void asked.delete(id);
