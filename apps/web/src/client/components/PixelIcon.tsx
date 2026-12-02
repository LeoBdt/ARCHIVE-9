// Small 8×8 pixel icons for the admin bar, drawn like the rest of the site.

const ICONS = {
  settings: ["..#..#..", ".######.", ".##..##.", "###..###", "###..###", ".##..##.", ".######.", "..#..#.."],
  access: ["........", ".##.....", "#..#....", "#..#####", "#..#.#.#", ".##.....", "........", "........"],
  notebook: [".######.", "##.....#", "##.###.#", "##.....#", "##.###.#", "##.....#", ".######.", "........"],
  tidy: ["......#.", ".....#..", "....#...", "...#....", "..###...", ".#####..", ".#.#.#..", "........"],
  drawers: ["########", "#......#", "#..##..#", "########", "#......#", "#..##..#", "########", "........"],
  storage: [".######.", "#......#", ".######.", "#......#", ".######.", "#......#", ".######.", "........"],
  live: ["..#..#..", "...##...", "########", "#......#", "#.#....#", "#......#", "########", ".#....#."],
} as const;

export type PixelIconName = keyof typeof ICONS;

export function PixelIcon({ name }: { name: PixelIconName }) {
  return (
    <svg className="pixel-icon" viewBox="0 0 8 8" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true">
      {ICONS[name].flatMap((row, y) => row.split("").map((c, x) => (c === "#" ? <rect key={`${String(x)}-${String(y)}`} x={x} y={y} width="1" height="1" /> : null)))}
    </svg>
  );
}
