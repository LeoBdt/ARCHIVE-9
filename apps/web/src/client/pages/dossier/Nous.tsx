import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { Dossier as DossierData, RelationEvent } from "../../api.ts";
import { tilt } from "../../archive.ts";
import { MessageBlock } from "./Source.tsx";
import { agoDays, DAY, fr1, reduceMotion, signed } from "./util.tsx";

interface Geometry {
  W: number;
  x: (i: number) => number;
}
const L = 4;
const R = 60;
const CH = 96;

function Curve({ vals, color, dots, isAff, width, hover }: { vals: number[]; color: string; dots: number[]; isAff: boolean; width: number; hover: number | null }) {
  if (!width || vals.length < 2) return null;
  const T = 10;
  const B = 10;
  let mn = Math.min(...vals);
  let mx = Math.max(...vals);
  if (mx - mn < 1) {
    const mid = (mx + mn) / 2;
    mn = mid - 0.5;
    mx = mid + 0.5;
  }
  const pad = (mx - mn) * 0.2;
  mn -= pad;
  mx += pad;
  const x = (i: number) => L + (i / (vals.length - 1)) * (width - L - R);
  const y = (v: number) => T + (1 - (v - mn) / (mx - mn)) * (CH - T - B);
  let p = `M${x(0).toFixed(1)} ${y(vals[0] ?? 0).toFixed(1)}`;
  for (let i = 1; i < vals.length; i++) p += ` H${x(i).toFixed(1)} V${y(vals[i] ?? 0).toFixed(1)}`;
  const last = vals.at(-1) ?? 0;
  return (
    <>
      <i className="guide" style={hover === null ? undefined : { left: x(hover) - 1 }} />
      <i className="pt" style={hover === null ? undefined : { left: x(hover), top: y(vals[hover] ?? 0) }} />
      <svg viewBox={`0 0 ${String(width)} ${String(CH)}`} aria-hidden="true">
        <line x1={L} x2={width - R} y1={CH - 1} y2={CH - 1} stroke="#cfc6b1" strokeWidth="2" />
        <path d={p} fill="none" stroke={color} strokeWidth="3" />
        {dots.map((i) => (
          <rect key={i} x={(x(i) - 3.5).toFixed(1)} y={(y(vals[i] ?? 0) - 3.5).toFixed(1)} width="7" height="7" fill={color} />
        ))}
        <text x={width - R + 10} y={(y(last) + 5).toFixed(1)} fill={color} fontFamily="Silkscreen, monospace" fontSize="14" style={{ paintOrder: "stroke", stroke: "#e9e4d6", strokeWidth: 4 }}>
          {isAff ? signed(last) : fr1(last)}
        </text>
      </svg>
    </>
  );
}

/** Days ago an event happened, the way the 30-day history counts them. */
const eventDay = (e: RelationEvent, now: number) => Math.max(0, Math.floor((now - Date.parse(e.createdAt)) / DAY));

function Deltas({ e }: { e: RelationEvent }) {
  return (
    <>
      {e.affinityDelta !== 0 && <span className="dlt aff">affinité {signed(e.affinityDelta)}</span>}
      {e.trustDelta !== 0 && <span className="dlt tru">confiance {signed(e.trustDelta)}</span>}
    </>
  );
}

function Slip({ e, day, hot }: { e: RelationEvent; day: number; hot: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`slip${hot ? " hot" : ""}`} data-day={day} style={tilt(e.reason, 0.8)}>
      <div className="stub">
        <time dateTime={e.createdAt}>{agoDays(day, e.createdAt)}</time>
      </div>
      <div className="sb">
        <div>
          <Deltas e={e} />
        </div>
        <p>{e.reason}</p>
        {e.sourceMessageId && (
          <>
            <button type="button" className="ink-link" aria-expanded={open} onClick={() => { setOpen(!open); }} style={{ alignSelf: "flex-start" }}>
              {open ? "Masquer le message" : "Voir le message"}
            </button>
            {open && (
              <div className="src">
                <MessageBlock messageId={e.sourceMessageId} />
              </div>
            )}
          </>
        )}
      </div>
    </li>
  );
}

/** Between us: thirty days of curves, and the slips of what made them move. */
export function Nous({ data }: { data: DossierData }) {
  const r = data.relationship;
  const now = useMemo(() => Date.now(), []);
  const events = useMemo(() => [...data.events].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), [data.events]);
  const [shown, setShown] = useState(4);
  const [hover, setHover] = useState<number | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const fig = useRef<HTMLDivElement>(null);
  const slips = useRef<HTMLUListElement>(null);
  const pending = useRef<number | null>(null);
  const h = data.history;
  const last = h.length - 1;

  useLayoutEffect(() => {
    const el = fig.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth);
    });
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => {
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    const day = pending.current;
    if (day === null) return;
    pending.current = null;
    slips.current?.querySelector(`[data-day="${String(day)}"]`)?.scrollIntoView({ block: "center", behavior: reduceMotion() ? "auto" : "smooth" });
    const t = setTimeout(() => {
      setFlash(null);
    }, 1600);
    return () => {
      clearTimeout(t);
    };
  }, [flash, shown]);

  if (!r) return <p className="empty-s">Je ne lui ai jamais vraiment parlé.</p>;

  const geo: Geometry = { W: width, x: (i) => L + (i / Math.max(1, last)) * (width - L - R) };
  const at = (clientX: number) => {
    const rect = fig.current?.getBoundingClientRect();
    if (!rect || !width) return null;
    return Math.max(0, Math.min(last, Math.round(((clientX - rect.left - L) / (width - L - R)) * last)));
  };
  const dayOf = (i: number) => last - i;
  const hoverDay = hover === null ? null : dayOf(hover);
  const dotsOf = (k: "affinityDelta" | "trustDelta") => [...new Set(events.filter((e) => e[k] !== 0).map((e) => last - eventDay(e, now)).filter((i) => i >= 0))];
  const pick = (clientX: number) => {
    const i = at(clientX);
    if (i === null) return;
    const day = dayOf(i);
    const k = events.findIndex((e) => eventDay(e, now) === day);
    if (k < 0) return;
    if (k >= shown) setShown(Math.ceil((k + 1) / 4) * 4);
    pending.current = day;
    setFlash(day);
  };
  const figProps = {
    onPointerMove: (e: ReactPointerEvent) => {
      setHover(at(e.clientX));
    },
    onPointerLeave: () => {
      setHover(null);
    },
    onClick: (e: ReactMouseEvent) => {
      pick(e.clientX);
    },
  };
  const point = hover === null ? null : h[hover];
  const tipLeft = hover === null ? 0 : geo.x(hover) + 16 + 250 > width ? Math.max(0, geo.x(hover) - 16 - 250) : geo.x(hover) + 16;
  const hoverEvents = hoverDay === null ? [] : events.filter((e) => eventDay(e, now) === hoverDay);

  return (
    <div className="nous">
      <article className="paper gp">
        <span className="rhead">30 DERNIERS JOURS</span>
        <div className="duo">
          <div>
            <span className="lab">Affinité</span>
            <b className="aff">{signed(r.affinity)}</b>
            <small>comment on me traite</small>
          </div>
          <div>
            <span className="lab">Confiance</span>
            <b className="tru">{fr1(r.trust)}</b>
            <small>ce que je crois de ce qui est dit</small>
          </div>
        </div>
        <div className={`charts${hover === null ? "" : " hov"}`} role="img" aria-label={`Affinité et confiance sur 30 jours : affinité ${signed(r.affinity)}, confiance ${fr1(r.trust)} aujourd'hui`}>
          <span className="lab aff">Affinité</span>
          <div className="fig" ref={fig} {...figProps}>
            <Curve vals={h.map((x) => x.affinity)} color="#b3202f" dots={dotsOf("affinityDelta")} isAff width={width} hover={hover} />
          </div>
          <span className="lab tru">Confiance</span>
          <div className="fig" {...figProps}>
            <Curve vals={h.map((x) => x.trust)} color="#1d4f7a" dots={dotsOf("trustDelta")} isAff={false} width={width} hover={hover} />
          </div>
          <div className="xaxis">
            <span>il y a 30 j</span>
            <span>aujourd'hui</span>
          </div>
          <div className="ctip" style={{ left: tipLeft, top: 20 }}>
            {point && hoverDay !== null && (
              <>
                <b>{agoDays(hoverDay, new Date(now - hoverDay * DAY))}</b>
                <div className="v">
                  <span className="va">affinité {signed(point.affinity)}</span>
                  <span className="vt">confiance {fr1(point.trust)}</span>
                </div>
                {hoverEvents.map((e, i) => (
                  <p key={i}>
                    <Deltas e={e} />
                    <br />
                    {e.reason}
                  </p>
                ))}
              </>
            )}
          </div>
        </div>
        {r.howTheyTreatMe && (
          <p className="how">
            <span className="lab">Comment on me traite</span>
            {r.howTheyTreatMe}
          </p>
        )}
      </article>
      <section>
        <h3 className="h3">Ce qui a bougé entre nous</h3>
        {events.length === 0 ? (
          <p className="empty-s">Rien de notable ces 30 derniers jours.</p>
        ) : (
          <>
            <ul className="slips" ref={slips}>
              {events.slice(0, shown).map((e, i) => {
                const day = eventDay(e, now);
                return <Slip key={`${e.createdAt}-${String(i)}`} e={e} day={day} hot={day === hoverDay || day === flash} />;
              })}
            </ul>
            {events.length > shown && (
              <button type="button" className="ink-link slips-more" onClick={() => { setShown(shown + 4); }}>
                Afficher {Math.min(4, events.length - shown)} de plus
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
