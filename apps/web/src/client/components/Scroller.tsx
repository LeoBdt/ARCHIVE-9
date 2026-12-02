import { useEffect, useRef, useState, type ReactNode } from "react";

const MAX_DOTS = 8;

/**
 * A row (x) or a column (y) of things that scrolls inside its box once it is full.
 * One dot per screenful: the lit one is where you are, a click scrolls there.
 */
export function Scroller({ axis, className, label, children }: { axis: "x" | "y"; className: string; label: string; children: ReactNode[] }) {
  const box = useRef<HTMLUListElement>(null);
  const [pages, setPages] = useState(1);
  const [at, setAt] = useState(0);
  const count = children.length;
  useEffect(() => {
    const list = box.current;
    if (!list) return;
    const size = (): [number, number, number] => (axis === "x" ? [list.scrollWidth, list.clientWidth, list.scrollLeft] : [list.scrollHeight, list.clientHeight, list.scrollTop]);
    const update = () => {
      const [full, view, pos] = size();
      const n = full > view + 2 ? Math.min(MAX_DOTS, Math.ceil(full / Math.max(1, view))) : 1;
      setPages(n);
      const max = Math.max(1, full - view);
      setAt(n > 1 ? Math.round((pos / max) * (n - 1)) : 0);
    };
    const resize = new ResizeObserver(update);
    resize.observe(list);
    list.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      resize.disconnect();
      list.removeEventListener("scroll", update);
    };
  }, [axis, count]);
  const go = (i: number) => {
    const list = box.current;
    if (!list) return;
    const max = axis === "x" ? list.scrollWidth - list.clientWidth : list.scrollHeight - list.clientHeight;
    const to = (max * i) / Math.max(1, pages - 1);
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    list.scrollTo(axis === "x" ? { left: to, behavior } : { top: to, behavior });
  };
  return (
    <div className={`scroller ${axis}`}>
      <ul ref={box} className={`plain ${className}`}>
        {children}
      </ul>
      {pages > 1 && (
        <div className="dots" role="group" aria-label={label}>
          {Array.from({ length: pages }, (_, i) => (
            <button
              key={i}
              type="button"
              className={i === at ? "on" : undefined}
              aria-label={`Partie ${String(i + 1)} sur ${String(pages)}`}
              aria-current={i === at ? "true" : undefined}
              onClick={() => {
                go(i);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
