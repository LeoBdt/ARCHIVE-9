import { BANNER_H, BANNER_W, paintUnitBanner, SPRITE_COLORS, spriteRows, UNIT_COLORS, UNIT_SPRITES, visorRows, type MoodIcon, type Pen, type UnitId } from "@archive-9/core";
import { crc32, deflateSync } from "node:zlib";

const BACKGROUND = "#0a0a0d";
const SIZE = 512;

/** Asked once per pixel, for a dozen colours: parsed once each. */
const colors = new Map<string, [number, number, number]>();
function rgb(hex: string): [number, number, number] {
  let color = colors.get(hex);
  if (!color) colors.set(hex, (color = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]));
  return color;
}

function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length);
  const typed = Buffer.concat([Buffer.from(type, "latin1"), body]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([head, typed, crc]);
}

/** The PNG of these RGB rows, each with its filter byte. */
function encode(width: number, height: number, raw: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

export function png(width: number, height: number, pixel: (x: number, y: number) => [number, number, number]): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const line = y * (width * 3 + 1);
    raw[line] = 0;
    for (let x = 0, at = line + 1; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      raw[at++] = r;
      raw[at++] = g;
      raw[at++] = b;
    }
  }
  return encode(width, height, raw);
}

const BANNER = { width: 960, height: 384, cell: 40 };

/**
 * The profile banner: its visor, blown up, so the mood reads at a glance, on the site's
 * background with a faint pixel grid.
 */
export function bannerPng(face: MoodIcon): Buffer {
  const visor = visorRows(face);
  const { width, height, cell } = BANNER;
  const left = width - 8 * cell - 80;
  const top = Math.round((height - 3 * cell) / 2);
  const grid = rgb("#141419");
  const bg = rgb(BACKGROUND);
  return png(width, height, (x, y) => {
    const i = Math.floor((x - left) / cell);
    const j = Math.floor((y - top) / cell);
    if (x >= left - cell && x < left + 9 * cell && y >= top - cell && y < top + 4 * cell) {
      const ch = i >= 0 && i < 8 && j >= 0 && j < 3 ? (visor[j]?.[i] ?? "V") : "k";
      return rgb(SPRITE_COLORS[ch] ?? BACKGROUND);
    }
    return x % 16 === 0 || y % 16 === 0 ? grid : bg;
  });
}

/** Its face as a 512 px PNG on the site's background, for the Discord avatar. */
export function avatarPng(face: MoodIcon): Buffer {
  const rows = spriteRows(face);
  const cell = SIZE / 16;
  return png(SIZE, SIZE, (x, y) => rgb(SPRITE_COLORS[rows[Math.floor(y / cell)]?.[Math.floor(x / cell)] ?? "."] ?? BACKGROUND));
}

/** Raise it when the pictures below change without the sprites: the accounts get the new ones at the next start. */
export const UNIT_LOOK = 2;

/** 24 px cells, 22 across: some units hold something out to a corner, which Discord's round crop would cut. */
const UNIT_AVATAR = { cell: 24, across: 22 };

/** A unit's sprite, `cell` px per pixel, with its top left corner at (left, top). */
const unitPixel = (unit: UnitId, x: number, y: number, left: number, top: number, cell: number) =>
  UNIT_COLORS[UNIT_SPRITES[unit][Math.floor((y - top) / cell)]?.[Math.floor((x - left) / cell)] ?? "."];

/** A unit whole, on the site's background, for its Discord avatar. */
export function unitAvatarPng(unit: UnitId): Buffer {
  const { cell, across } = UNIT_AVATAR;
  const margin = ((across - 16) / 2) * cell;
  return png(cell * across, cell * across, (x, y) => rgb(unitPixel(unit, x, y, margin, margin, cell) ?? BACKGROUND));
}

/** A `width` × `height` drawing by the shared pen, as a PNG `cell` px per pixel. What goes over the edge is cut. */
export function drawnPng(width: number, height: number, cell: number, draw: (pen: Pen) => void): Buffer {
  const line = width * cell * 3 + 1;
  // One line of the file per row of the drawing, repeated at the end.
  const rows = Array.from({ length: height }, () => Buffer.alloc(line));
  draw((x, y, w, h, hex) => {
    const from = Math.max(0, x);
    const to = Math.min(width, x + w);
    if (to <= from) return;
    const color = Buffer.from(rgb(hex));
    for (const row of rows.slice(Math.max(0, y), Math.max(0, y + h))) row.fill(color, 1 + from * cell * 3, 1 + to * cell * 3);
  });
  return encode(width * cell, height * cell, Buffer.concat(rows.flatMap((row) => Array.from({ length: cell }, () => row))));
}

/** Its banner: its room of « L'équipe », wider, at twice the 680×240 Discord shows. */
export function unitBannerPng(unit: UnitId): Buffer {
  if (unit === 9) return bannerPng("neutral");
  return drawnPng(BANNER_W, BANNER_H, 10, (pen) => { paintUnitBanner(pen, unit); });
}

/** Puts the face of this mood on its avatar and banner, when it changed. Discord limits how often. */
export async function showFace(user: { setAvatar: (a: Buffer) => Promise<unknown>; setBanner: (b: Buffer) => Promise<unknown> }, face: MoodIcon): Promise<void> {
  await user.setAvatar(avatarPng(face));
  await user.setBanner(bannerPng(face));
}
