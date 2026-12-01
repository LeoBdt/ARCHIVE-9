import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A row (x) or a column (y) of things that scrolls inside its box once it is full.
 * Dots show which ones are in view, and take you to one when clicked.
 */
export function Scroller({ axis, className, label, children }: { axis: "x" | "y"; className: string; label: string; children: ReactNode[] }) {
  const box = useRef<HTMLUListElement>(null);
  const [seen, setSeen] = useState<boolean[]>([]);
  const [overflows, setOverflows] = useState(false);
  const count = children.length;
  useEffect(() => {
    const list = box.current;
    if (!list) return;
    const items = [...list.children] as HTMLElement[];
    const visible = items.map(() => false);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visible[items.indexOf(e.target as HTMLElement)] = e.intersectionRatio > 0.6;
        setSeen([...visible]);
      },
      { root: list, threshold: [0, 0.6, 1] },
    );
    for (const item of items) observer.observe(item);
    const measure = () => {
      setOverflows(axis === "x" ? list.scrollWidth > list.clientWidth + 2 : list.scrollHeight > list.clientHeight + 2);
    };
    const resize = new ResizeObserver(measure);
    resize.observe(list);
    measure();
    return () => {
      observer.disconnect();
      resize.disconnect();
    };
  }, [axis, count]);
  return (
    <div className={`scroller ${axis}`}>
      <ul ref={box} className={`plain ${className}`}>
        {children}
      </ul>
      {overflows && (
        <div className="dots" role="group" aria-label={label}>
          {children.map((_, i) => (
            <button
              key={i}
              type="button"
              className={seen[i] ? "on" : undefined}
              aria-label={`Aller au n° ${String(i + 1)}`}
              onClick={() => {
                const item = box.current?.children[i] as HTMLElement | undefined;
                item?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest", inline: "nearest" });
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
