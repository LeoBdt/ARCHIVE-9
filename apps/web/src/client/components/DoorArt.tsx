import { useEffect, useRef } from "react";
import { DOOR_H, DOOR_SCENES, DOOR_W } from "./doorScenes.ts";

/** Ten pictures a second: nothing in these drawings moves faster. */
const EVERY_MS = 100;

export function DoorArt({ scene }: { scene: keyof typeof DOOR_SCENES }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = canvas.current?.getContext("2d");
    if (!g) return;
    const draw = DOOR_SCENES[scene];
    const start = performance.now();
    draw(g, 0);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      if (!document.hidden) draw(g, (performance.now() - start) / 1000);
    }, EVERY_MS);
    return () => {
      clearInterval(timer);
    };
  }, [scene]);
  return <canvas ref={canvas} className="door-art" width={DOOR_W} height={DOOR_H} aria-hidden="true" />;
}
