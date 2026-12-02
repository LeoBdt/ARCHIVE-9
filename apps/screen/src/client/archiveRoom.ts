// The idle screen, "la salle des archives": walls of drawers lighting up, the clock on the
// wall, a red lamp on it, dust in the light. The hub's door shows it too.
import { cone } from "./fx.ts";
import { C, clean, eio, H, lerp, line, marquee, panel, rect, ring, seg, T, text, textW, W } from "./gfx.ts";
import { drawHead, isFace } from "./heads.ts";

export const DAYS = ["DIMANCHE", "LUNDI", "MARDI", "MERCREDI", "JEUDI", "VENDREDI", "SAMEDI"];
export const MONTHS = ["JANVIER", "FÉVRIER", "MARS", "AVRIL", "MAI", "JUIN", "JUILLET", "AOÛT", "SEPTEMBRE", "OCTOBRE", "NOVEMBRE", "DÉCEMBRE"];
export const MOODS: Record<string, string> = { neutral: "NEUTRE", amused: "AMUSÉ", curious: "CURIEUX", tired: "FATIGUÉ", annoyed: "AGACÉ", glitch: "EN PLEIN BUG" };

function floorGrid(hy: number, near: string, far: string, speed: number): void {
  rect(0, hy, W, H - hy, "#0c0407");
  for (let k = -14; k <= 14; k++) line(128 + k * 3, hy, 128 + k * 30, H, far);
  for (let i = 0; i < 8; i++) {
    const z = (i + ((T * speed) % 1)) / 8;
    rect(0, hy + Math.round(Math.pow(z, 2.2) * (H - hy)), W, 1, z < 0.3 ? far : near);
  }
}

/** `last` is the plate at the bottom: what it did last. */
export function drawArchiveRoom(icon: string | null | undefined, last: string): void {
  const face = isFace(icon) ? icon : "neutral";
  rect(0, 0, W, H, "#0d0b12");
  const colors = [C.blue, C.green, C.purple, C.yellow, C.redSoft];
  for (let side = 0; side < 2; side++)
    for (let row = 0; row < 8; row++)
      for (let col = 0; col < 5; col++) {
        const x = side ? 192 + col * 12 : 4 + col * 12;
        const y = 6 + row * 12;
        const id = side * 40 + row * 5 + col;
        const lit = (Math.floor(T * 1.5) + id * 7) % 29 === 0;
        rect(x, y, 11, 10, "#1d1a26");
        rect(x + 1, y + 1, 9, 8, lit ? (colors[id % 5] ?? C.blue) : "#26222f");
        rect(x + 4, y + 4, 3, 1, lit ? C.bg : "#4a4458");
      }
  floorGrid(104, "#2a1f3a", "#1a1426", 0.3);
  const d = new Date();
  panel(70, 4, 116, 32, "#07060b", "#2a2640");
  text(String(d.getHours()).padStart(2, "0"), 92, 10, C.text, 4);
  if (d.getMilliseconds() < 600) text(":", 124, 10, C.red, 4);
  text(String(d.getMinutes()).padStart(2, "0"), 132, 10, C.text, 4);
  text(`${DAYS[d.getDay()] ?? ""} ${String(d.getDate())} ${MONTHS[d.getMonth()] ?? ""}`, 128, 40, C.faint, 1, "c");
  const word = MOODS[face] ?? "NEUTRE";
  const x0 = Math.round(128 - textW(`HUMEUR ${word}`) / 2);
  text("HUMEUR", x0, 48, C.faint);
  text(word, x0 + textW("HUMEUR ") + 1, 48, C.purple);
  for (let k = 0; k < 3; k++) cone(128 - 6 - k * 4, 128 + 6 + k * 4, 56, 128 - 40 + k * 10, 128 + 40 - k * 10, 124, `rgba(255,71,87,${String(0.05 + k * 0.03)})`);
  ring(128, 122, 18, "#2a0c12", 0.25);
  ring(128, 122, 12, "#3a1220", 0.25);
  drawHead(104, 62 + Math.round(Math.sin(T * 1.6) * 3), 3, "base", face);
  // Every 6 s an archive goes off to a drawer: another colour, another drawer, either wall.
  const fly = (T % 6) / 6;
  if (fly < 0.5) {
    const h = Math.imul(Math.floor(T / 6) + 1, 2654435761) >>> 0;
    const side = h & 1, row = (h >>> 3) % 8, col = (h >>> 7) % 5;
    const tx = side ? 192 + col * 12 : 4 + col * 12, ty = 6 + row * 12;
    const c = colors[(h >>> 11) % 5] ?? C.blue;
    const k = eio(seg(fly, 0.1, 0.5));
    rect(lerp(side ? 150 : 98, tx + 1, k), lerp(78, ty + 2, k), 8, 6, c);
    if (seg(fly, 0.4, 0.5) > 0) rect(tx, ty, 11, 10, c);
  }
  for (let i = 0; i < 26; i++) {
    const x = (((i * 41 + T * (4 + (i % 5))) % W) + W) % W;
    const y = ((((i * 23 - T * (2 + (i % 3))) % 100) + 100) % 100);
    rect(x, y, 1, 1, i % 3 ? "#3a3448" : C.faint);
  }
  panel(40, 133, 176, 12, C.bg, C.redDim);
  // Centred when it fits, sliding when it doesn't.
  const plate = clean(last, 120);
  if (textW(plate) <= 164) text(plate, 128, 136, C.soft, 1, "c");
  else marquee(plate, 46, 136, 164, C.soft);
}
