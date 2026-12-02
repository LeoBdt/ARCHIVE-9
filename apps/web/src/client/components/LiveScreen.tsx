import { useEffect, useRef } from "react";
// The live screen's own drawing code, so the preview is the real thing.
import { advance, ctx2d, H, mk, setCtx, W } from "../../../../screen/src/client/gfx.ts";
import { drawArchiveRoom } from "../../../../screen/src/client/archiveRoom.ts";

/** The live screen's idle view (the archive room), running in a small canvas. */
export function LiveScreen({ icon, last }: { icon?: string | null; last: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const view = canvas.current;
    if (!view) return;
    const out = ctx2d(view);
    const lo = mk(W, H);
    const low = ctx2d(lo);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let before = performance.now();
    let id = 0;
    const frame = (now: number) => {
      advance(Math.min(0.1, (now - before) / 1000));
      before = now;
      setCtx(low);
      drawArchiveRoom(icon, last);
      out.drawImage(lo, 0, 0, view.width, view.height);
      if (!still) id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(id);
    };
  }, [icon, last]);
  return <canvas ref={canvas} className="live-screen" width={1024} height={600} aria-hidden="true" />;
}
