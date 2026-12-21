import { paintFace, paintRoom, paintSheetBanner, type Pen, type RoomState, type UnitId } from "@archive-9/core";

/* The drawings of « L'équipe » are in packages/core (rooms.ts), which the Discord banners share; here they go on a canvas. */

export { HALL_W, ROOM_H, ROOM_W } from "@archive-9/core";

function penOf(canvas: HTMLCanvasElement): Pen | null {
  const context = canvas.getContext("2d");
  return (
    context &&
    ((x, y, w, h, color) => {
      context.fillStyle = color;
      context.fillRect(x, y, w, h);
    })
  );
}

/** One frame of a room. `time` in milliseconds: 0 gives a still picture. */
export function drawRoom(canvas: HTMLCanvasElement, id: UnitId, state: RoomState, day: boolean, time: number) {
  const pen = penOf(canvas);
  if (pen) paintRoom(pen, id, state, day, time);
}

/** A unit's face on 24×24, its number in the corner. */
export function drawFace(canvas: HTMLCanvasElement, id: UnitId) {
  const pen = penOf(canvas);
  if (pen) paintFace(pen, id);
}

/** A unit's banner on 170×60, its job written in the corner. */
export function drawBanner(canvas: HTMLCanvasElement, id: UnitId) {
  const pen = penOf(canvas);
  if (pen) paintSheetBanner(pen, id);
}
