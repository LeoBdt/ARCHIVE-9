import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * A hover label that never leaves its box: beside the point (right, or left near the
 * edge), clamped when neither fits. `x` and `y` are fractions of the parent's size;
 * without `y` it sits at the top.
 */
export function Tip({ x, y, gap = 12, children }: { x: number; y?: number; gap?: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const tip = ref.current;
    const box = tip?.parentElement;
    if (!tip || !box) return;
    const W = box.clientWidth;
    const H = box.clientHeight;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const at = x * W;
    const left = at + gap + w <= W ? at + gap : at - gap - w >= 0 ? at - gap - w : Math.max(0, Math.min(W - w, at - w / 2));
    const top = y === undefined ? 4 : Math.max(0, Math.min(H - h, y * H - h / 2));
    if (pos?.left !== left || pos.top !== top) setPos({ left, top });
  });
  return (
    <div ref={ref} className="tip" style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }}>
      {children}
    </div>
  );
}
