import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Dossier as DossierData, RelationEvent } from "../../api.ts";
import { Sprite } from "../../components/Sprite.tsx";
import { clock, TIME_ZONE } from "../../format.ts";
import type { Open } from "./Pulled.tsx";
import { cc, DAY, dayKey, dm, fr1, reduceMotion, signed } from "./util.tsx";

/** Days ago an event happened, the way the 30-day history counts them. */
export const eventDay = (e: RelationEvent, now: number) => Math.max(0, Math.floor((now - Date.parse(e.createdAt)) / DAY));

const weekday = (d: Date) => d.toLocaleDateString("fr-FR", { weekday: "short", timeZone: TIME_ZONE });

/** Monday of the event's week, as a day key, in the site's time zone. */
function mondayOf(iso: string): string {
  const key = dayKey(new Date(iso));
  const d = new Date(`${key}T12:00:00Z`);
  return dayKey(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY));
}

export function Deltas({ e }: { e: RelationEvent }) {
  return (
    <>
      {e.affinityDelta !== 0 && <span className="h-dl h-a">affinité {signed(e.affinityDelta)}</span>}
      {e.trustDelta !== 0 && <span className="h-dl h-t">confiance {signed(e.trustDelta)}</span>}
    </>
  );
}

const PAGE = 8;
const L = 92;
const R = 58;
const LANE = 70;
const GAP = 26;
const TOP = 6;

/** The two curves over thirty days, stepped, with a mark on each day something moved. */
function Chart({ data, events, now, hot, guide, onHover, onPick }: { data: DossierData; events: RelationEvent[]; now: number; hot: number | null; guide: number | null; onHover: (d: number | null) => void; onPick: (d: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [tipX, setTipX] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setW(el.clientWidth);
    });
    ro.observe(el);
    setW(el.clientWidth);
    return () => {
      ro.disconnect();
    };
  }, []);
  const h = data.history;
  const last = h.length - 1;
  const narrow = w < 600;
  const left = narrow ? 46 : L;
  const ty = narrow ? 18 : 0;
  const x = (i: number) => left + (i / Math.max(1, last)) * (w - left - R);
  const H = TOP + LANE * 2 + GAP + 30;
  const lanes = [
    { label: "AFFINITÉ", vals: h.map((p) => p.affinity), color: "#b3202f", k: "affinityDelta" as const, isAff: true },
    { label: "CONFIANCE", vals: h.map((p) => p.trust), color: "#1d4f7a", k: "trustDelta" as const, isAff: false },
  ];
  const step = (w - left - R) / Math.max(1, last);
  const lit = hot ?? guide;
  const tipDay = hot;
  const tipEvents = tipDay === null ? [] : events.filter((e) => eventDay(e, now) === tipDay);
  const point = tipDay === null ? null : h[last - tipDay];
  return (
    <div className="h-rchart" ref={box} onPointerLeave={() => { onHover(null); }}>
      {w > 0 && last > 0 && (
        <svg viewBox={`0 0 ${String(w)} ${String(H)}`} height={H} role="img" aria-label={`Affinité et confiance sur 30 jours : affinité ${signed(data.relationship?.affinity ?? 0)}, confiance ${fr1(data.relationship?.trust ?? 0)} aujourd'hui`}>
          {lanes.map((ln, li) => {
            const y0 = TOP + li * (LANE + GAP);
            let mn = Math.min(...ln.vals);
            let mx = Math.max(...ln.vals);
            if (mx - mn < 1) {
              const mid = (mx + mn) / 2;
              mn = mid - 0.5;
              mx = mid + 0.5;
            }
            const pad = (mx - mn) * 0.18;
            const y = (v: number) => y0 + ty + (1 - (v - mn + pad) / (mx - mn + 2 * pad)) * (LANE - ty);
            let p = `M${x(0).toFixed(1)} ${y(ln.vals[0] ?? 0).toFixed(1)}`;
            for (let i = 1; i <= last; i++) p += ` H${x(i).toFixed(1)} V${y(ln.vals[i] ?? 0).toFixed(1)}`;
            const days = [...new Set(events.filter((e) => e[ln.k] !== 0).map((e) => eventDay(e, now)))].filter((d) => d <= last);
            const end = ln.vals[last] ?? 0;
            return (
              <g key={ln.label}>
                <text className="h-rlane" x="0" y={y0 + 12} fill={ln.color}>
                  {ln.label}
                </text>
                <text className="h-rax" x="0" y={y0 + 30 + ty}>
                  {fr1(mx)}
                </text>
                <text className="h-rax" x="0" y={y0 + LANE}>
                  {fr1(mn)}
                </text>
                <line x1={left} x2={w - R} y1={y0 + LANE + 8} y2={y0 + LANE + 8} stroke="var(--rule)" strokeWidth="1.5" />
                <path d={p} fill="none" stroke={ln.color} strokeWidth="3" shapeRendering="crispEdges" />
                {days.map((d) => (
                  <rect key={d} x={x(last - d) - 4} y={y(ln.vals[last - d] ?? 0) - 4} width="8" height="8" fill={ln.color} />
                ))}
                <text className="h-rlane" x={w - R + 8} y={y(end) + 4} fill={ln.color}>
                  {ln.isAff ? signed(end) : fr1(end)}
                </text>
              </g>
            );
          })}
          <text className="h-rax" x={left} y={H - 8}>
            il y a 30 j
          </text>
          {!narrow && (
            <text className="h-rax" x={(left + w - R) / 2} y={H - 8} textAnchor="middle">
              il y a 15 j
            </text>
          )}
          <text className="h-rax" x={w - R} y={H - 8} textAnchor="end">
            aujourd'hui
          </text>
          {lit !== null && lit <= last && <line x1={x(last - lit)} x2={x(last - lit)} y1="0" y2={TOP + LANE * 2 + GAP + 8} stroke="var(--ink)" strokeWidth="2" opacity=".35" />}
          {h.map((_, i) => {
            const d = last - i;
            const has = events.some((e) => eventDay(e, now) === d);
            return (
              <rect
                key={i}
                className={`h-rhit${has ? " h-has" : ""}`}
                x={x(i) - step / 2}
                y="0"
                width={step}
                height={H}
                onPointerEnter={(e) => {
                  onHover(d);
                  const r = box.current?.getBoundingClientRect();
                  if (r) setTipX(e.clientX - r.left);
                }}
                onClick={() => {
                  if (has) onPick(d);
                }}
              />
            );
          })}
        </svg>
      )}
      {point && tipDay !== null && (
        <div className="h-rtip" style={tipX + 16 + 270 > w ? { left: Math.max(0, tipX - 16 - 270) } : { left: tipX + 16 }}>
          <b>{tipEvents.length ? [...new Set(tipEvents.map((e) => `${weekday(new Date(e.createdAt))} ${dm(e.createdAt)}`))].join(" et ") : tipDay === 0 ? "aujourd'hui" : tipDay === 1 ? "hier" : `il y a ${String(tipDay)} j`}</b>
          <div className="h-v">
            <span className="h-a">affinité {signed(point.affinity)}</span>
            <span className="h-t">confiance {fr1(point.trust)}</span>
          </div>
          {tipEvents.map((e, i) => (
            <p key={i}>{e.reason}</p>
          ))}
          {tipEvents.length > 0 && <small>Un clic descend {tipEvents.length > 1 ? "aux lignes" : "à la ligne"}.</small>}
        </div>
      )}
    </div>
  );
}

/** Between us: thirty days of curves, then every change, one row each, week by week. */
export function Nous({ data, onOpen }: { data: DossierData; onOpen: (o: Open) => void }) {
  const r = data.relationship;
  const now = useMemo(() => Date.now(), []);
  const events = useMemo(() => [...data.events].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), [data.events]);
  const [shown, setShown] = useState(PAGE);
  const [hot, setHot] = useState<number | null>(null);
  const [guide, setGuide] = useState<number | null>(null);
  const [flash, setFlash] = useState<{ day: number; n: number } | null>(null);
  const list = useRef<HTMLDivElement>(null);

  // The chart's details go as soon as the page scrolls.
  useEffect(() => {
    const off = () => {
      setHot(null);
    };
    addEventListener("scroll", off, { passive: true });
    return () => {
      removeEventListener("scroll", off);
    };
  }, []);

  useEffect(() => {
    if (!flash) return;
    const first = list.current?.querySelector(`[data-day="${String(flash.day)}"]`);
    first?.scrollIntoView({ block: "center", behavior: reduceMotion() ? "auto" : "smooth" });
    const t = setTimeout(() => {
      setFlash(null);
    }, 1300);
    return () => {
      clearTimeout(t);
    };
  }, [flash]);

  if (!r)
    return (
      <div className="h-sheet h-rnone">
        <p className="h-empty">Je ne lui ai jamais vraiment parlé.</p>
      </div>
    );

  const pick = (d: number) => {
    const k = events.findIndex((e) => eventDay(e, now) === d);
    if (k < 0) return;
    if (k >= shown) setShown(Math.ceil((k + 1) / PAGE) * PAGE);
    setHot(null);
    setFlash({ day: d, n: (flash?.n ?? 0) + 1 });
  };

  const thisWeek = mondayOf(new Date(now).toISOString());
  const weeks: { monday: string; all: RelationEvent[]; rows: RelationEvent[] }[] = [];
  for (const e of events) {
    const monday = mondayOf(e.createdAt);
    let g = weeks.find((x) => x.monday === monday);
    if (!g) {
      g = { monday, all: [], rows: [] };
      weeks.push(g);
    }
    g.all.push(e);
  }
  events.slice(0, shown).forEach((e) => {
    weeks.find((x) => x.monday === mondayOf(e.createdAt))?.rows.push(e);
  });
  const sum = (es: RelationEvent[], k: "affinityDelta" | "trustDelta") => Math.round(es.reduce((n, e) => n + e[k], 0) * 10) / 10;
  const rest = events.length - shown;

  return (
    <div className="h-nous">
      <div className="h-rpaper">
        <div>
          <span className="h-lab h-rhead">30 DERNIERS JOURS</span>
          <Chart data={data} events={events} now={now} hot={hot} guide={guide} onHover={setHot} onPick={pick} />
        </div>
        <div className="h-opin">
          <h3>CE QUE J'EN PENSE</h3>
          <div className="h-say">
            <Sprite cell={3} mood={r.feeling ? "amused" : "curious"} />
            <p>{r.feeling ?? "Je ne me suis pas encore fait d'avis."}</p>
          </div>
          {r.howTheyTreatMe && (
            <p className="h-how">
              <b>COMMENT {data.name.toUpperCase()} ME TRAITE</b>
              {r.howTheyTreatMe}
            </p>
          )}
        </div>
      </div>
      <div className="h-rlist" ref={list}>
        {events.length === 0 ? (
          <div className="h-sheet h-rnone">
            <p className="h-empty">Rien n'a bougé entre nous ces 30 derniers jours.</p>
          </div>
        ) : (
          weeks
            .filter((g) => g.rows.length > 0)
            .map((g) => {
              const a = sum(g.all, "affinityDelta");
              const t = sum(g.all, "trustDelta");
              return (
                <section key={g.monday} className="h-rweek" aria-label={g.monday === thisWeek ? "Cette semaine" : `Semaine du ${dm(`${g.monday}T12:00:00Z`)}`}>
                  <div className="h-ghead">
                    <span className="h-lbl">
                      <i style={cc("var(--aff)")} />
                      {g.monday === thisWeek ? "CETTE SEMAINE" : `SEMAINE DU ${dm(`${g.monday}T12:00:00Z`).toUpperCase()}`}
                    </span>
                    <small>
                      {g.all.length} changement{g.all.length > 1 ? "s" : ""}
                    </small>
                    <span className="h-rtot">
                      {a !== 0 && <span className="h-dl h-a">{signed(a)}</span>}
                      {t !== 0 && <span className="h-dl h-t">{signed(t)}</span>}
                    </span>
                  </div>
                  <div className="h-rrows">
                    {g.rows.map((e) => {
                      const d = eventDay(e, now);
                      const up = e.affinityDelta + e.trustDelta >= 0;
                      return (
                        <button
                          key={e.createdAt}
                          type="button"
                          className={`h-frow h-ev${hot === d ? " h-hot" : ""}${flash?.day === d ? " h-flash" : ""}`}
                          style={cc(up ? "var(--aff)" : "#7d7568")}
                          data-day={d}
                          onPointerEnter={() => { setGuide(d); }}
                          onPointerLeave={() => { setGuide(null); }}
                          onClick={() => { onOpen({ kind: "event", key: e.createdAt }); }}
                        >
                          <span className="h-num">
                            {weekday(new Date(e.createdAt))} {dm(e.createdAt)}
                            <small>{clock(e.createdAt, TIME_ZONE)}</small>
                          </span>
                          <span>{e.reason}</span>
                          <span className="h-when">
                            <Deltas e={e} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })
        )}
        {rest > 0 && (
          <button type="button" className="h-morel" onClick={() => { setShown(shown + PAGE); }}>
            Afficher {Math.min(PAGE, rest)} de plus
          </button>
        )}
      </div>
    </div>
  );
}
