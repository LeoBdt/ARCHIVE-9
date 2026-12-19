import { useEffect, useMemo, useRef, useState } from "react";
import type { Dossier } from "../../api.ts";
import { writtenPerDay } from "./model.ts";
import { dayKey } from "./util.tsx";

const ICONS = {
  cal: [".#...#.", "#######", "#.....#", "#.#.#.#", "#.....#", "#.#.#.#", "#######"],
  left: ["...#", "..##", ".###", "####", ".###", "..##", "...#"],
  right: ["#...", "##..", "###.", "####", "###.", "##..", "#..."],
};

/** A small pixel icon, two screen pixels a cell. */
export function PxIcon({ name }: { name: keyof typeof ICONS }) {
  const g = ICONS[name];
  const w = g[0]?.length ?? 0;
  let p = "";
  g.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === "#") p += `M${String(x)} ${String(y)}h1v1H${String(x)}z`;
    }
  });
  return (
    <svg className="h-pi" width={w * 2} height={g.length * 2} viewBox={`0 0 ${String(w)} ${String(g.length)}`} shapeRendering="crispEdges" aria-hidden="true">
      <path fill="currentColor" d={p} />
    </svg>
  );
}

const MONTHS_LONG = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** The Journal's calendar: one month, the figure under a day is the fragments written that day. */
export function Calendar({ data, selected, onPick, onClose }: { data: Dossier; selected: string; onPick: (day: string) => void; onClose: () => void }) {
  const [month, setMonth] = useState(selected.slice(0, 7));
  const box = useRef<HTMLDivElement>(null);
  const counts = useMemo(() => writtenPerDay(data), [data]);
  const today = dayKey(new Date());
  const first = dayKey(new Date(data.firstSeenAt));
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (e.target instanceof Node && !box.current?.parentElement?.contains(e.target)) onClose();
    };
    document.addEventListener("pointerdown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
    };
  }, [onClose]);
  const [y = 2026, mo = 1] = month.split("-").map(Number);
  const len = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, mo - 1, 1)).getUTCDay() + 6) % 7;
  const shift = (n: number) => {
    setMonth(new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7));
  };
  return (
    <div className="h-cal" role="dialog" aria-label="Choisir un jour" ref={box}>
      <div className="h-cal-h">
        <button type="button" aria-label="Mois précédent" disabled={`${month}-31` < first} onClick={() => { shift(-1); }}>
          <PxIcon name="left" />
        </button>
        <b>
          {(MONTHS_LONG[mo - 1] ?? "").toUpperCase()} {y}
        </b>
        <button type="button" aria-label="Mois suivant" disabled={month >= today.slice(0, 7)} onClick={() => { shift(1); }}>
          <PxIcon name="right" />
        </button>
      </div>
      <div className="h-cal-g">
        {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
          <span key={i} aria-hidden="true">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${String(i)}`} />
        ))}
        {Array.from({ length: len }, (_, i) => {
          const n = i + 1;
          const d = `${month}-${String(n).padStart(2, "0")}`;
          const c = counts.get(d) ?? 0;
          return d >= first && d <= today ? (
            <button key={d} type="button" className={`h-dd${d === today ? " h-today" : ""}`} aria-pressed={d === selected} aria-label={`${String(n)} ${MONTHS_LONG[mo - 1] ?? ""}, ${String(c)} fragment${c > 1 ? "s" : ""} notés`} onClick={() => { onPick(d); }}>
              {n}
              <small>{c || ""}</small>
            </button>
          ) : (
            <span key={d} className="h-dd" title={d > today ? "Pas encore" : "Avant son arrivée dans mes archives"}>
              {n}
            </span>
          );
        })}
      </div>
      <p>Sous chaque jour : les fragments notés ce jour-là.</p>
    </div>
  );
}
