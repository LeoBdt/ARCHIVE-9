import { UNIT_NAMES, type UnitId } from "@archive-9/core";
import { useEffect, useRef } from "react";
import { drawFace } from "../pages/equipe/draw.ts";

/** The small face of ARCHIVE-1 to 9. `named`: says who it is on hover, when no text beside it does. */
export function UnitFace({ id, size = 24, named = false }: { id: UnitId; size?: number; named?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawFace(ref.current, id);
  }, [id]);
  const name = id === 9 ? "ARCHIVE-9" : `ARCHIVE-${String(id)}, ${UNIT_NAMES[id]}`;
  return <canvas ref={ref} width={24} height={24} style={{ width: size, height: size, imageRendering: "pixelated", flex: "none", display: "block" }} {...(named ? { role: "img", "aria-label": name, title: name } : { "aria-hidden": true })} />;
}
