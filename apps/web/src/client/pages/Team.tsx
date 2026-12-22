import { UNIT_NAMES, type UnitId } from "@archive-9/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { getJson } from "../api.ts";
import { UnitFace } from "../components/UnitFace.tsx";
import { TIME_ZONE } from "../format.ts";
import type { TeamNow, TeamUnit, TeamView } from "../team-types.ts";
import "../team.css";
import { drawBanner, drawRoom, HALL_W, ROOM_H, ROOM_W } from "./equipe/draw.ts";
import { Life } from "./equipe/Life.tsx";
import { Meetings } from "./equipe/Meetings.tsx";
import { ABOUT, BIN_MS, binsOf, ORDER, statusOf, type RoomState, type Status } from "./equipe/units.ts";

/** Works shown at first, then this many more at a time. */
const FIRST = 4;
const PAGE = 10;
/** A frame of the rooms: pixel art moves by steps, more would only cost battery. */
const FRAME_MS = 90;
const SHADE = ["#18181e", "#4a1a22", "#7d2630", "#b93644", "#ff4757"];
const CHIP: Record<RoomState, string> = { work: "var(--yellow)", free: "", cap: "var(--red)", off: "#bdbdc8" };

const hm = (at: string | number) => new Date(at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
const dayOf = (at: string | number) => new Date(at).toLocaleDateString("sv-SE", { timeZone: TIME_ZONE });
const amount = (n: number, digits = 3) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} $`;
const minuteOf = (at: number) => {
  const [h = 0, m = 0] = hm(at).split(":").map(Number);
  return h * 60 + m;
};
/** Daylight in the windows from 8:30 to 16:50, a winter day. */
const isDay = (at: number) => minuteOf(at) > 510 && minuteOf(at) < 1010;
const nameOf = (id: UnitId) => (id === 9 ? "ARCHIVE-9" : UNIT_NAMES[id]);

/** The server's clock, moved by how long since that answer came back. */
function useClock(serverNow: string | undefined, receivedAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
    }, 1_000);
    return () => {
      clearInterval(id);
    };
  }, []);
  return serverNow && receivedAt ? Date.parse(serverNow) + Math.max(0, now - receivedAt) : now;
}

function Chip({ status }: { status: Status }) {
  const color = CHIP[status.state];
  return (
    <span className={`e-chip${color ? "" : " hollow"}`} style={{ "--k": color } as CSSProperties}>
      {status.chip}
    </span>
  );
}

function House({ states, day, pick, onPick }: { states: Map<UnitId, Status>; day: boolean; pick: UnitId; onPick: (id: UnitId) => void }) {
  const rooms = useRef(new Map<UnitId, HTMLCanvasElement>());
  // One loop for the nine rooms; it reads what to draw from here, so an answer never restarts it.
  const scene = useRef({ states, day });
  const still = useRef(false);
  useEffect(() => {
    scene.current = { states, day };
    if (still.current) for (const [id, canvas] of rooms.current) drawRoom(canvas, id, states.get(id)?.state ?? "free", day, 0);
  }, [states, day]);
  useEffect(() => {
    const paint = (time: number) => {
      for (const [id, canvas] of rooms.current) drawRoom(canvas, id, scene.current.states.get(id)?.state ?? "free", scene.current.day, time);
    };
    paint(0);
    still.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still.current) return;
    let last = 0;
    let frame = requestAnimationFrame(function loop(time) {
      if (time - last > FRAME_MS) {
        last = time;
        paint(time);
      }
      frame = requestAnimationFrame(loop);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <section className="e-house" aria-label="Les neuf ARCHIVE">
      {ORDER.map((id) => {
        const status = states.get(id);
        return (
          <button key={id} type="button" className={`e-room${id === 9 ? " boss" : ""}`} aria-pressed={id === pick} onClick={() => { onPick(id); }}>
            <canvas
              ref={(el) => {
                if (el) rooms.current.set(id, el);
                else rooms.current.delete(id);
              }}
              width={id === 9 ? HALL_W : ROOM_W}
              height={ROOM_H}
              aria-hidden="true"
            />
            <span className="e-plate">
              <b>{id === 9 ? "ARCHIVE-9" : `${String(id)} · ${UNIT_NAMES[id]}`}</b>
              {status && <Chip status={status} />}
              <span className="e-now">{status?.text}</span>
            </span>
          </button>
        );
      })}
    </section>
  );
}

function Banner({ id }: { id: UnitId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawBanner(ref.current, id);
  }, [id]);
  return <canvas ref={ref} className="e-banner" width={170} height={60} aria-hidden="true" />;
}

function Sheet({ unit, status, now, today }: { unit: TeamUnit; status: Status; now: TeamNow; today: string }) {
  const [shown, setShown] = useState(FIRST);
  const { id, cap } = unit;
  const about = ABOUT[id];
  const left = unit.works.length - shown;
  return (
    <>
      <Banner id={id} />
      <div className="e-id">
        <UnitFace id={id} size={92} />
        <div>
          <h2>ARCHIVE-{id}</h2>
          <p>{UNIT_NAMES[id]}</p>
        </div>
        <Chip status={status} />
      </div>
      <div className="e-in">
        <p className="e-role">{about.role}</p>
        <div>
          <div className="e-h">
            <h3>Ses dernières 24 h</h3>
          </div>
          <div className="e-figs">
            {unit.figures.map(([value, label], i) => (
              <div key={i}>
                <b className={value.length > 5 ? "long" : undefined}>{value}</b>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <div className="e-h">
            <h3>Ses derniers travaux</h3>
            <Link to={`/journal?g=${about.journal}`}>Voir au Journal</Link>
          </div>
          <ul className="e-work">
            {now.jobs
              .filter((j) => j.unit === id)
              .map((j) => (
                <li key={`${j.since} ${j.what}`}>
                  <time>en cours</time>
                  <span>
                    <b>{j.what}</b>
                  </span>
                </li>
              ))}
            {unit.works.slice(0, shown).map((w, i) => (
              <li key={`${w.at} ${String(i)}`}>
                <time dateTime={w.at}>
                  {dayOf(w.at) !== today && (
                    <>
                      hier
                      <br />
                    </>
                  )}
                  {hm(w.at)}
                </time>
                {w.key ? (
                  <Link className={w.bad ? "bad" : undefined} to={`/journal?jour=${w.day}&affaire=${encodeURIComponent(w.key)}`}>
                    {w.what}
                  </Link>
                ) : (
                  <span className={w.bad ? "bad" : undefined}>{w.what}</span>
                )}
              </li>
            ))}
            {unit.works.length === 0 && (
              <li className="none">
                <span>Rien ces dernières 24 h.</span>
              </li>
            )}
          </ul>
          {left > 0 && (
            <button type="button" className="e-more" onClick={() => { setShown(shown + PAGE); }}>
              Afficher {Math.min(left, PAGE)} de plus
            </button>
          )}
        </div>
        <Life unit={id} life={unit.life} />
        <dl className="e-dl">
          <dt>PEUT</dt>
          <dd>{about.does}</dd>
          <dt>NE PEUT PAS</dt>
          <dd>{about.not}</dd>
          {now.accounts.includes(id) && (
            <>
              <dt>SUR DISCORD</dt>
              <dd>{about.discord}</dd>
            </>
          )}
          <dt>MODÈLE</dt>
          <dd>{id === 5 ? "Aucun, il passe par Tavily" : (unit.model ?? "Aucun appel ces dernières 24 h")}</dd>
          {cap && (
            <>
              <dt>PLAFOND</dt>
              <dd>
                {cap.label} : {amount(cap.spentUsd)} sur {amount(cap.capUsd, 2)}
                {id === 3 ? "" : " en 24 h"}
                <div className={`e-cap${cap.spentUsd >= cap.capUsd ? " full" : ""}`}>
                  <i style={{ width: `${String(cap.capUsd > 0 ? Math.min(100, (cap.spentUsd / cap.capUsd) * 100) : 100)}%` }} />
                </div>
              </dd>
            </>
          )}
          {unit.passUsd > 0 && (
            <>
              <dt>TOKEN PASS</dt>
              <dd>{amount(unit.passUsd)} pris sur l'abonnement</dd>
            </>
          )}
        </dl>
      </div>
    </>
  );
}

function Day({ view, pick, onPick }: { view: TeamView; pick: UnitId; onPick: (id: UnitId) => void }) {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const hide = () => { setTip(null); };
    window.addEventListener("scroll", hide, { passive: true });
    return () => {
      window.removeEventListener("scroll", hide);
    };
  }, []);
  const from = Date.parse(view.from);
  const span = 48 * BIN_MS;
  // One label every three hours, on the round ones.
  const hours = Array.from({ length: 48 }, (_, i) => from + i * BIN_MS).filter((t) => minuteOf(t) % 180 === 0);
  return (
    <div className="e-day" onMouseLeave={() => { setTip(null); }}>
      {ORDER.flatMap((id) => view.units.find((u) => u.id === id) ?? []).map(({ id, works }) => {
        const bins = binsOf(works, view.from);
        const max = Math.max(...bins, SHADE.length - 1);
        const [one, many] = ABOUT[id].word;
        const say = (n: number) => `${String(n)} ${n > 1 ? many : one}`;
        return (
          <button key={id} type="button" className="e-line" aria-pressed={id === pick} onClick={() => { onPick(id); }}>
            <span className="n">
              <UnitFace id={id} />
              {nameOf(id)}
            </span>
            <span className="e-bins">
              {bins.map((n, i) => (
                <i
                  key={i}
                  style={{ "--c": SHADE[n ? Math.ceil((n / max) * (SHADE.length - 1)) : 0] } as CSSProperties}
                  onMouseMove={(e) => { setTip({ text: `${hm(from + i * BIN_MS)} à ${hm(from + (i + 1) * BIN_MS)} : ${n ? say(n) : "rien"}`, x: e.clientX, y: e.clientY }); }}
                />
              ))}
            </span>
            <span className="tot">{say(works.length)}</span>
          </button>
        );
      })}
      <div className="e-axis" aria-hidden="true">
        <i />
        <div className="h">
          {hours.map((t) => (
            <span key={t} style={{ left: `${String(((t - from) / span) * 100)}%` }}>
              {hm(t)}
            </span>
          ))}
        </div>
        <i />
      </div>
      {tip && (
        <div className="e-tip" style={{ left: Math.min(tip.x + 12, window.innerWidth - 230), top: tip.y + 16 }}>
          {tip.text}
        </div>
      )}
    </div>
  );
}

/** « L'équipe »: the nine units, what each does right now, and what it did in the last 24 h. */
export function Team() {
  const view = useQuery({ queryKey: ["team"], queryFn: () => getJson<TeamView>("/api/equipe"), refetchInterval: 60_000 });
  const live = useQuery({ queryKey: ["team-now"], queryFn: () => getJson<TeamNow>("/api/equipe/maintenant"), refetchInterval: 15_000 });
  const [pick, setPick] = useState<UnitId>(9);
  const sheet = useRef<HTMLElement>(null);
  const time = useClock(live.data?.now, live.dataUpdatedAt);

  const now = live.data;
  const units = view.data?.units;
  if (!view.data || !units || !now) {
    return (
      <main className="page eq">
        <div className="e-head">
          <h1>L'équipe</h1>
        </div>
        <p className="e-wait">{view.error || live.error ? "Je n'arrive pas à lire l'équipe." : "Je regarde qui fait quoi…"}</p>
      </main>
    );
  }
  const today = dayOf(time);
  const hour = (iso: string) => (dayOf(iso) === today ? hm(iso) : Date.parse(iso) < time ? `${hm(iso)} hier` : hm(iso));
  const states = new Map(units.map((u) => [u.id, statusOf(u, now, hour, amount)]));
  const unit = units.find((u) => u.id === pick);
  const status = states.get(pick);

  const choose = (id: UnitId, far: boolean) => {
    setPick(id);
    // The sheet is out of sight from the day's lines, and under the rooms on a phone.
    const top = sheet.current?.getBoundingClientRect().top ?? 0;
    if ((far || window.innerWidth <= 1020) && (top < 0 || top > window.innerHeight * 0.6))
      window.scrollTo({ top: window.scrollY + top - 150, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <main className="page eq">
      <div className="e-head">
        <h1>L'équipe</h1>
        {now.offlineSince ? (
          <span className="e-live off">HORS LIGNE</span>
        ) : (
          <span className="e-live">
            EN DIRECT <small>{hm(time)}</small>
          </span>
        )}
        {now.meeting && (
          <button type="button" className="button-ghost small" onClick={() => { document.getElementById("reunions")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }}>
            Suivre leur réunion
          </button>
        )}
      </div>
      <div className="e-duo">
        <House states={states} day={isDay(time)} pick={pick} onPick={(id) => { choose(id, false); }} />
        <section ref={sheet} className="e-sheet" aria-label={`La fiche d'ARCHIVE-${String(pick)}`}>
          {unit && status && <Sheet key={pick} unit={unit} status={status} now={now} today={today} />}
        </section>
      </div>
      <section aria-labelledby="h-day">
        <h2 id="h-day">Leurs dernières 24 h</h2>
        <Day view={view.data} pick={pick} onPick={(id) => { choose(id, true); }} />
      </section>
      <Meetings />
    </main>
  );
}
