import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router";
import { getJson, type Dossier as DossierData, type RoyaumeFragment, type RoyaumePerson, type RoyaumeRoom, type RoyaumeStats } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { avatarColor, avatarUrl, initials, TIME_ZONE } from "../format.ts";
import "../dossier-hub.css";
import "../royaume.css";
import { Cabinet } from "./dossier/Cabinet.tsx";
import { drawersOf, fieldsAt, itemsAt, LAST_VISIT, type Item } from "./dossier/model.ts";
import { Pulled, type Open } from "./dossier/Pulled.tsx";
import { dm } from "./dossier/util.tsx";
import { castleTip, Scene } from "./royaume/Scene.tsx";
import { fr, hhmm, isDay, isToday, longNow, minsAgo, names, partOfDay, weekday } from "./royaume/util.ts";

type Tab = "qui" | "frag";
const JUMPS: [string, string, string][] = [
  ["r-ville", "01", "LE ROYAUME"],
  ["r-now", "02", "EN CE MOMENT"],
  ["r-sais", "03", "CE QUE JE SAIS"],
  ["r-liens", "04", "QUI PARLE AVEC QUI"],
];
/** Lists on the page show this many, then « Afficher plus », as everywhere on the site. */
const SHOWN = 5;
const TODAY_SHOWN = 3;
const DAY_MS = 86_400_000;

const parisHour = (t: number) => Number(new Date(t).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: TIME_ZONE })) % 24;

/** The clock of the page: moves every half-minute, even when nobody writes. */
function useClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
    }, 30_000);
    return () => {
      clearInterval(t);
    };
  }, []);
  return now;
}

/** When this viewer last opened the server's fragments, before now; then now is kept for next time. */
function useLastVisit(id: string | null): string | null {
  const [last, setLast] = useState<{ id: string; at: string | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let before: string | null = null;
    try {
      before = localStorage.getItem(LAST_VISIT(id));
      localStorage.setItem(LAST_VISIT(id), new Date().toISOString());
    } catch {
      // private mode
    }
    setLast({ id, at: before });
  }, [id]);
  return last?.id === id ? last.at : null;
}

function Face({ p, size }: { p: RoyaumePerson; size: number }) {
  return <Avatar id={p.id} name={p.name} hash={p.avatar} size={size} />;
}

/** An avatar inside an SVG: the colour and initial first, the picture over them when there is one. */
function SvgFace({ p, x, y, size }: { p: RoyaumePerson; x: number; y: number; size: number }) {
  const [broken, setBroken] = useState(false);
  const url = avatarUrl(p.id, p.avatar, 32);
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      <rect width={size} height={size} fill={avatarColor(p.id)} />
      <text x={size / 2} y={size * 0.68} textAnchor="middle" fontSize={size * 0.45} style={{ fill: "#f3f0e7", fontFamily: "Silkscreen, monospace" }}>
        {initials(p.name)}
      </text>
      {url && !broken && (
        <image
          href={url}
          width={size}
          height={size}
          style={{ imageRendering: "pixelated" }}
          onError={() => {
            setBroken(true);
          }}
        />
      )}
    </g>
  );
}

export function Royaume() {
  const [params] = useSearchParams();
  const client = useQueryClient();
  const [bots, setBots] = useState(false);
  const [tab, setTab] = useState<Tab>(params.get("onglet") === "fragments" ? "frag" : "qui");
  const [room, setRoom] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [locked, setLocked] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [more, setMore] = useState<Record<string, boolean>>({});
  const clock = useClock();
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<Element | null>(null);

  const { data } = useQuery({
    queryKey: ["royaume", bots],
    queryFn: () => getJson<RoyaumeStats>(`/api/royaume${bots ? "?bots=1" : ""}`),
    placeholderData: keepPreviousData,
    refetchInterval: 120_000,
  });
  const serverId = data?.server?.id ?? null;
  const { data: dossier } = useQuery({
    queryKey: ["dossier", serverId],
    queryFn: () => getJson<DossierData>(`/api/dossiers/${serverId ?? ""}`),
    enabled: serverId !== null,
  });
  const { data: roomData } = useQuery({
    queryKey: ["royaume", "salon", room, bots],
    queryFn: () => getJson<RoyaumeRoom>(`/api/royaume/salons/${room ?? ""}${bots ? "?bots=1" : ""}`),
    enabled: room !== null,
    placeholderData: keepPreviousData,
  });
  const lastVisit = useLastVisit(serverId);

  const drawers = useMemo(() => (dossier ? drawersOf(dossier.categories, [...dossier.facts, ...dossier.past]) : []), [dossier]);
  const items = useMemo<Item[]>(() => (dossier ? itemsAt(dossier, drawers, null) : []), [dossier, drawers]);
  const fields = useMemo(() => (dossier ? fieldsAt(dossier.card, null) : []), [dossier]);
  const fresh = (iso: string) => lastVisit !== null && iso > lastVisit;

  // A fragment a link asked for opens once, when the dossier arrives.
  const asked = params.get("fragment");
  const askedDone = useRef(false);
  useEffect(() => {
    if (askedDone.current || !asked || !items.length) return;
    askedDone.current = true;
    const hit = items.find((i) => i.f.id === asked || i.f.ref === asked);
    if (hit) setOpen({ kind: "fact", key: hit.key });
  }, [asked, items]);

  // Sticky offsets: under the site's header, then under the tabs, then under the drawer tools.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const top = document.querySelector<HTMLElement>(".masthead")?.offsetHeight ?? 0;
      const barB = top + (bar.current?.offsetHeight ?? 0);
      const ft = el.querySelector<HTMLElement>(".h-ftools");
      el.style.setProperty("--hh", `${String(top)}px`);
      el.style.setProperty("--barb", `${String(barB)}px`);
      el.style.setProperty("--ftb", `${String(barB + (ft ? ft.offsetHeight : 0) + 14)}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    const top = document.querySelector(".masthead");
    if (top) ro.observe(top);
    if (bar.current) ro.observe(bar.current);
    const ft = el.querySelector(".h-ftools");
    if (ft) ro.observe(ft);
    return () => {
      ro.disconnect();
    };
  });

  // Hover details, as on the dossier: gone as soon as the pointer leaves or the page scrolls.
  const loaded = data !== undefined;
  useEffect(() => {
    const t = tip.current;
    if (!t) return;
    const move = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const el = target?.closest<HTMLElement | SVGElement>("[data-tip]");
      if (!el) {
        if (!target?.closest(".r-hours,.h-chans")) t.hidden = true;
        return;
      }
      const text = el.dataset.tip ?? "";
      if (t.textContent !== text) t.textContent = text;
      t.hidden = false;
      const x = Math.max(8, Math.min(e.clientX + 14, innerWidth - t.offsetWidth - 8));
      const y = e.clientY - t.offsetHeight - 12;
      t.style.left = `${String(x)}px`;
      t.style.top = `${String(y < 62 ? e.clientY + 20 : y)}px`;
    };
    const hide = () => {
      t.hidden = true;
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerdown", move);
    document.documentElement.addEventListener("pointerleave", hide);
    addEventListener("scroll", hide, { passive: true });
    return () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", move);
      document.documentElement.removeEventListener("pointerleave", hide);
      removeEventListener("scroll", hide);
    };
  }, [loaded]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => {
      setToast(null);
    }, 2600);
    return () => {
      clearTimeout(t);
    };
  }, [toast]);

  const closeVeil = () => {
    if (locked) return;
    setOpen(null);
    if (lastFocus.current instanceof HTMLElement && document.contains(lastFocus.current)) lastFocus.current.focus();
  };
  const pull = (o: Open) => {
    if (!open) lastFocus.current = document.activeElement;
    setOpen(o);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) closeVeil();
    };
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
    };
  });

  if (!data) return <main className="h-page h-root r-root" aria-busy="true" />;

  const now = new Date(clock).toISOString();
  const hour = parisHour(clock);
  const day = isDay(hour);
  const server = data.server;
  const facts = server?.facts ?? 0;

  // Keep the title in view when the tabs aren't stuck yet; if they are, start the new tab at its top.
  const stuck = () => {
    const top = document.querySelector<HTMLElement>(".masthead")?.offsetHeight ?? 0;
    return (bar.current?.getBoundingClientRect().top ?? 1e9) <= top + 1;
  };
  const toTabTop = () => {
    const top = document.querySelector<HTMLElement>(".masthead")?.offsetHeight ?? 0;
    const h = head.current;
    if (h) scrollTo({ top: h.offsetTop + h.offsetHeight - top });
  };
  const goTab = (t: Tab) => {
    const was = stuck();
    setTab(t);
    if (was) requestAnimationFrame(toTabTop);
  };
  const openDrawer = (k: string | null) => {
    const was = stuck();
    setDrawer(k);
    setTab("frag");
    if (was) requestAnimationFrame(toTabTop);
  };
  const jump = (sid: string) => {
    if (tab !== "qui") setTab("qui");
    requestAnimationFrame(() => {
      document.getElementById(sid)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };
  const expand = (k: string) => {
    setMore((m) => ({ ...m, [k]: true }));
  };

  /** A fragment of the server's dossier: opens its card when the dossier knows it. */
  const ref = (r: string) => {
    const it = items.find((i) => i.f.ref === r);
    if (!it) return <span className="h-ref">#{r}</span>;
    return (
      <span
        className="h-ref"
        role="button"
        tabIndex={0}
        title="Ouvrir le fragment"
        onClick={(e) => {
          e.stopPropagation();
          pull({ kind: "fact", key: it.key });
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            pull({ kind: "fact", key: it.key });
          }
        }}
      >
        #{r}
      </span>
    );
  };

  const head1 = (
    <div className="r-ttl" ref={head}>
      <h1>LE ROYAUME</h1>
      <p>{longNow(now)}</p>
      <button
        type="button"
        className="r-bots"
        aria-pressed={bots}
        onClick={() => {
          setBots(!bots);
        }}
      >
        <i />
        Avec les bots
      </button>
    </div>
  );

  const tabs = (
    <div className="h-bar" ref={bar}>
      <div className="h-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "qui"} onClick={() => { goTab("qui"); }}>
          Le serveur
        </button>
        <button type="button" role="tab" aria-selected={tab === "frag"} onClick={() => { goTab("frag"); }}>
          Fragments <b>{fr(facts)}</b>
        </button>
      </div>
      {tab === "qui" && (
        <nav className="h-jumps" aria-label="Sections">
          {JUMPS.map(([sid, no, label]) => (
            <a
              key={sid}
              href={`#${sid}`}
              onClick={(e) => {
                e.preventDefault();
                jump(sid);
              }}
            >
              <b>{no}</b>
              {label}
            </a>
          ))}
        </nav>
      )}
    </div>
  );

  const gh = (id: string, no: string, title: string, meta?: string) => (
    <h2 className="r-gh" id={id}>
      <span>{no}</span>
      {title}
      {meta && <i>{meta}</i>}
    </h2>
  );

  return (
    <main className="h-page h-root r-root" ref={root}>
      {head1}
      {tabs}
      {tab === "qui" && (
        <>
          {gh("r-ville", "01", `LE ROYAUME ${partOfDay(hour)}`)}
          <Scene
            channels={data.channels}
            privateChannels={data.privateChannels}
            status={data.status}
            day={day}
            selected={room}
            castleTip={castleTip(facts, server?.lastFactAt ?? null)}
            onPick={(id) => {
              setRoom(room === id ? null : id);
            }}
          />
          <Strip data={data} now={now} />
          {room && <RoomSheet data={data} id={room} sheet={roomData} more={more} expand={expand} refOf={ref} />}
          {gh("r-now", "02", "EN CE MOMENT", hhmm(now))}
          <Now data={data} now={now} hour={hour} more={more} expand={expand} refOf={ref} />
          {gh("r-sais", "03", "CE QUE JE SAIS DU SERVEUR", `${fr(facts)} fragment${facts > 1 ? "s" : ""}`)}
          <Know data={data} more={more} expand={expand} refOf={ref} onDrawer={openDrawer} />
          {gh("r-liens", "04", "QUI PARLE AVEC QUI", "90 j")}
          <Pairs data={data} />
        </>
      )}
      {tab === "frag" &&
        (dossier ? (
          <Cabinet
            data={dossier}
            items={items}
            drawers={drawers}
            at={null}
            drawer={drawer}
            fresh={fresh}
            onDrawer={(k) => {
              const was = stuck();
              setDrawer(k);
              if (was) requestAnimationFrame(toTabTop);
            }}
            onToday={() => undefined}
            onOpen={pull}
          />
        ) : (
          <div className="h-sheet">
            <p className="h-empty">{server ? "J'ouvre les tiroirs…" : "Je n'ai pas encore de dossier sur le serveur."}</p>
          </div>
        ))}
      {createPortal(
        <div className="h-root">
          <div className="h-tip" ref={tip} role="tooltip" hidden />
          {toast && (
            <div className="h-toast" role="status">
              {toast}
            </div>
          )}
          {open && dossier && (
            <div
              className="h-veil"
              onClick={(e) => {
                if (e.target === e.currentTarget) closeVeil();
              }}
            >
              <Pulled
                open={open}
                data={dossier}
                items={items}
                fields={fields}
                at={null}
                fresh={fresh}
                locked={locked}
                onOpen={setOpen}
                onClose={closeVeil}
                onLock={setLocked}
                onSaved={(text) => {
                  void client.invalidateQueries({ queryKey: ["dossier", serverId] });
                  setOpen(null);
                  setToast(text);
                }}
                onGoto={(it) => {
                  setOpen(null);
                  openDrawer(it.f.category);
                }}
              />
            </div>
          )}
        </div>,
        document.body,
      )}
    </main>
  );
}

interface Part {
  data: RoyaumeStats;
  more: Record<string, boolean>;
  expand: (k: string) => void;
  refOf: (r: string) => ReactNode;
}

/** Everyone in front of a door, once each: the latest channel they wrote in. */
function awake(data: RoyaumeStats) {
  const seen = new Map<string, { p: RoyaumePerson; channel: string; at: string }>();
  for (const c of data.channels) for (const p of c.here) if (!seen.has(p.id) || (seen.get(p.id)?.at ?? "") < p.at) seen.set(p.id, { p, channel: c.name, at: p.at });
  return [...seen.values()].sort((a, b) => b.at.localeCompare(a.at));
}

function Strip({ data, now }: { data: RoyaumeStats; now: string }) {
  const since = data.firstAt ? Math.max(0, Math.round((Date.parse(now) - Date.parse(data.firstAt)) / DAY_MS)) : null;
  const total = data.members.people + (data.bots ? data.members.bots : 0);
  return (
    <div className="r-strip">
      <div>
        <b>{fr(data.today.n)}</b>message{data.today.n > 1 ? "s" : ""} aujourd'hui
      </div>
      <div>
        <b className="r-red">{fr(awake(data).length)}</b>
        {awake(data).length > 1 ? "personnes réveillées" : "personne réveillée"}
      </div>
      <div>
        <b>{fr(total)}</b>membre{total > 1 ? "s" : ""}
        {data.bots && data.members.bots ? `, dont ${fr(data.members.bots)} bot${data.members.bots > 1 ? "s" : ""}` : ""}
      </div>
      <div>
        <b>{since === null ? "—" : `${fr(since)} j`}</b>
        {data.firstAt ? `depuis le ${dm(data.firstAt)}` : "aucun message archivé"}
      </div>
    </div>
  );
}

function Sx({ id, no, title, meta, children }: { id: string; no: string; title: ReactNode; meta?: ReactNode; children: ReactNode }) {
  return (
    <section className="h-sx" id={id}>
      <h2>
        <span className="h-no">{no}</span>
        {title}
        <i>{meta}</i>
      </h2>
      {children}
    </section>
  );
}

function MoreBtn({ k, left, label, expand }: { k: string; left: number; label?: string; expand: (k: string) => void }) {
  if (left <= 0) return null;
  return (
    <p className="r-more">
      <button
        type="button"
        className="h-tbtn"
        onClick={() => {
          expand(k);
        }}
      >
        {label ?? `Afficher ${fr(left)} de plus`}
      </button>
    </p>
  );
}

function RoomSheet({ data, id, sheet, more, expand, refOf }: Part & { id: string; sheet: RoyaumeRoom | undefined }) {
  const c = data.channels.find((x) => x.id === id);
  if (!c) return null;
  const last = c.lastAt ? (isToday(c.lastAt) ? `le dernier à ${hhmm(c.lastAt)}` : `le dernier le ${dm(c.lastAt)}`) : "aucun";
  const frags = sheet?.fragments ?? [];
  const shown = more[`room-${id}`] ? frags : frags.slice(0, SHOWN);
  return (
    <div className="h-sheet r-room">
      <Sx id="r-salon" no="▸" title={c.name} meta={<span className={`r-ear ${c.listened ? "r-on" : "r-off"}`}>{c.listened ? "ÉCOUTÉ" : "PAS ÉCOUTÉ"}</span>}>
        <div className="r-split">
          <div>
            {c.topic && <p className="r-topic">{c.topic}</p>}
            <div className="r-recs">
              <div className="r-rec">
                <span className="h-lab">MESSAGES</span>
                <b>{fr(c.n)}</b>
                {data.firstAt ? `depuis le ${dm(data.firstAt)}` : ""}
              </div>
              <div className="r-rec">
                <span className="h-lab">DERNIÈRE HEURE</span>
                <b>{fr(c.lastHour)}</b>
                {last}
              </div>
              <div className="r-rec">
                <span className="h-lab">EN CE MOMENT</span>
                <b>{fr(c.here.length)}</b>
                {c.here.length ? names(c.here.map((p) => p.name)) : "personne"}
              </div>
            </div>
            <div className="h-blk r-blk2">
              <h3>NOTÉ DANS CE SALON</h3>
              {!sheet ? (
                <p className="h-empty">…</p>
              ) : frags.length ? (
                <>
                  <ul className="r-frise">
                    {shown.map((f) => (
                      <li key={f.ref}>
                        <span className="r-fd">{dm(f.createdAt)}</span>
                        {f.category === "in_jokes" ? `Blague née ici : ${f.content}` : f.content} {refOf(f.ref)}
                      </li>
                    ))}
                  </ul>
                  {!more[`room-${id}`] && <MoreBtn k={`room-${id}`} left={frags.length - shown.length} expand={expand} />}
                </>
              ) : (
                <p className="h-empty">Rien de noté venant de ce salon.</p>
              )}
            </div>
          </div>
          <div className="h-blk">
            <h3>
              QUI Y ÉCRIT LE PLUS <small>90 j</small>
            </h3>
            {sheet?.writers.length === 0 ? (
              <p className="h-empty">Personne en 90 jours.</p>
            ) : (
              <div className="r-ppl">
                {(sheet?.writers ?? []).map((p) => (
                  <div key={p.id}>
                    <Face p={p} size={20} />
                    <span>{p.name}</span>
                    <em>{fr(p.n)}</em>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Sx>
    </div>
  );
}

function Race({ data }: { data: RoyaumeStats }) {
  const n = data.today.n;
  const rec = data.record;
  if (!rec) {
    return (
      <>
        <div className="r-race">
          <i style={{ width: "100%" }} />
        </div>
        <p className="r-race-note">Pas encore de record à battre : c'est le premier jour archivé.</p>
      </>
    );
  }
  const beaten = n > rec.n;
  return (
    <>
      <div className="r-race" role="img" aria-label={beaten ? `Record battu : ${fr(n)} messages` : `${fr(n)} messages sur ${fr(rec.n)}`}>
        <i style={{ width: `${(beaten ? 100 : (n / rec.n) * 100).toFixed(1)}%` }} />
        {beaten ? (
          <b style={{ left: `${((rec.n / n) * 100).toFixed(1)}%` }}>
            <span>ancien record : {dm(rec.day)}</span>
          </b>
        ) : (
          <b className="r-end">
            <span>record : {dm(rec.day)}</span>
          </b>
        )}
      </div>
      <p className="r-race-note">
        {beaten
          ? `Record battu : ${fr(n)} messages, ${fr(n - rec.n)} de plus que le ${dm(rec.day)}.`
          : n === rec.n
            ? `À égalité avec le ${dm(rec.day)} : encore un message pour le battre.`
            : `Encore ${fr(rec.n - n)} message${rec.n - n > 1 ? "s" : ""} pour battre le ${dm(rec.day)}.`}
      </p>
    </>
  );
}

function Hours({ data, now, hour }: { data: RoyaumeStats; now: string; hour: number }) {
  const { today, usual } = data.hours;
  const mx = Math.max(1, ...today, ...usual);
  const H = 120;
  const wd = weekday(now);
  return (
    <>
      <div className="r-hours">
        {today.map((v, h) => (
          <div key={h} data-tip={`${String(h)} h – ${String(h + 1)} h : ${fr(v)} message${v > 1 ? "s" : ""}, ${fr(usual[h] ?? 0)} un ${wd} habituel`}>
            <i style={{ height: Math.round((v / mx) * H) }} className={h === hour ? "r-now" : undefined} />
            <s style={{ height: Math.round(((usual[h] ?? 0) / mx) * H) }} />
          </div>
        ))}
      </div>
      <div className="h-hx r-hx">
        <span>0 h</span>
        <span>6 h</span>
        <span>12 h</span>
        <span>18 h</span>
        <span>23 h</span>
      </div>
      <p className="h-hnote r-legend">
        <span>
          <span className="r-kb" /> aujourd'hui
        </span>
        <span>
          <span className="r-kt" /> un {wd} habituel
        </span>
        <span>
          <span className="r-kb r-kn" /> heure en cours
        </span>
      </p>
    </>
  );
}

function Now({ data, now, hour, more, expand, refOf }: Part & { now: string; hour: number }) {
  const who = awake(data);
  const whoShown = more.who ? who : who.slice(0, SHOWN);
  const hot = data.channels.filter((c) => c.lastHour > 0).sort((a, b) => b.lastHour - a.lastHour).slice(0, SHOWN);
  const hm = hot[0]?.lastHour ?? 1;
  const noted = data.server?.noted ?? [];
  const notedShown = more.noted ? noted : noted.slice(0, TODAY_SHOWN);
  return (
    <>
      <div className="r-live">
        <div className="r-pane">
          <h3>
            LA COURSE AU RECORD <small>aujourd'hui</small>
          </h3>
          <p className="r-count">
            {fr(data.today.n)} <span>message{data.today.n > 1 ? "s" : ""}</span>
          </p>
          <Race data={data} />
          <h3>
            LA JOURNÉE <small>messages par heure</small>
          </h3>
          <Hours data={data} now={now} hour={hour} />
        </div>
        <div className="r-col">
          <div className="r-pane">
            <h3>
              QUI EST LÀ <small>45 dernières min</small>
            </h3>
            {who.length ? (
              <div className="r-ppl">
                {whoShown.map(({ p, channel, at }) => (
                  <div key={p.id}>
                    <Face p={p} size={24} />
                    <b>{p.name}</b>
                    <span>{channel}</span>
                    <em>{minsAgo(at, now) <= 1 ? "à l'instant" : `il y a ${String(minsAgo(at, now))} min`}</em>
                  </div>
                ))}
              </div>
            ) : (
              <p className="h-empty">Personne n'a écrit dans les 45 dernières minutes.</p>
            )}
            {!more.who && <MoreBtn k="who" left={who.length - whoShown.length} label={`et ${fr(who.length - whoShown.length)} de plus`} expand={expand} />}
          </div>
          <div className="r-pane">
            <h3>
              LES SALONS, CETTE HEURE <small>messages</small>
            </h3>
            {hot.length ? (
              <div className="h-chans">
                {hot.map((c) => (
                  <div key={c.id} className="h-chan r-chan" data-tip={`${c.name} : ${fr(c.lastHour)} message${c.lastHour > 1 ? "s" : ""} dans la dernière heure, ${fr(c.usual)} d'habitude à cette heure`}>
                    <span>{c.name}</span>
                    <span className="h-b">
                      <i style={{ width: `${((c.lastHour / hm) * 100).toFixed(1)}%` }} />
                    </span>
                    <em>{fr(c.lastHour)}</em>
                  </div>
                ))}
              </div>
            ) : (
              <p className="h-empty">Aucun message dans la dernière heure.</p>
            )}
          </div>
        </div>
      </div>
      <div className="r-pane r-wide">
        <h3>
          NOTÉ AUJOURD'HUI SUR LE SERVEUR{" "}
          <small>
            {fr(noted.length)} fragment{noted.length > 1 ? "s" : ""}
          </small>
        </h3>
        {noted.length ? (
          <div className="r-today">
            {notedShown.map((f) => (
              <div key={f.ref}>
                <span className="r-fd">
                  {hhmm(f.createdAt)}
                  {f.channel ? ` · ${f.channel}` : ""}
                </span>
                {f.content} {refOf(f.ref)}
              </div>
            ))}
          </div>
        ) : (
          <p className="h-empty">Rien de noté sur le serveur aujourd'hui.</p>
        )}
        {!more.noted && <MoreBtn k="noted" left={noted.length - notedShown.length} expand={expand} />}
      </div>
    </>
  );
}

const TILT = [-1, 0.8, -0.4, 1.2, -0.9];
const tilt = (i: number) => ({ ["--r" as string]: `${String(TILT[i % TILT.length] ?? 0)}deg` });

function Note({ f, i, refOf }: { f: RoyaumeFragment; i: number; refOf: (r: string) => ReactNode }) {
  return (
    <div className="r-note" style={tilt(i)}>
      {f.content} {refOf(f.ref)}
      <small>
        {dm(f.createdAt)}
        {f.channel ? ` · ${f.channel}` : ""}
      </small>
    </div>
  );
}

function Know({ data, more, expand, refOf, onDrawer }: Part & { onDrawer: (k: string) => void }) {
  const s = data.server;
  const report = s?.report ?? null;
  const jokes = s?.jokes ?? { total: 0, latest: [] };
  const mine = data.runningJokes?.list ?? [];
  const mineShown = more.mine ? mine : mine.slice(0, SHOWN);
  const when = (iso: string) => `${dm(iso)} à ${hhmm(iso)}`;
  return (
    <div className="h-sheet">
      <Sx id="r-rap" no="▸" title="MON RAPPORT">
        {report ? (
          <>
            <p className="r-rap">{report.text}</p>
            <p className="r-rmeta">
              Réécrit le {when(report.at)}, d'après {fr(report.facts)} fragment{report.facts > 1 ? "s" : ""}.
            </p>
          </>
        ) : (
          <p className="h-empty">Pas encore de rapport sur le serveur : je l'écris quand j'ai assez de fragments.</p>
        )}
      </Sx>
      <Sx id="r-lex" no="▸" title="BLAGUES">
        <div className="h-blk">
          <h3>
            BLAGUES INTERNES{" "}
            <small>
              {fr(jokes.total)} fragment{jokes.total > 1 ? "s" : ""}
            </small>
          </h3>
          {jokes.latest.length ? (
            <div className="r-lex">
              {jokes.latest.map((f, i) => (
                <Note key={f.ref} f={f} i={i} refOf={refOf} />
              ))}
            </div>
          ) : (
            <p className="h-empty">Aucune blague interne notée pour l'instant.</p>
          )}
          {jokes.total > 0 && (
            <p className="r-more">
              <button
                type="button"
                className="h-tbtn"
                onClick={() => {
                  onDrawer("in_jokes");
                }}
              >
                Ouvrir le tiroir{jokes.total > jokes.latest.length ? ` (${fr(jokes.total - jokes.latest.length)} de plus)` : ""}
              </button>
            </p>
          )}
        </div>
        {mine.length > 0 && data.runningJokes && (
          <div className="h-blk r-blk2">
            <h3>
              CELLES QUE JE GARDE EN TÊTE{" "}
              <small>
                {fr(mine.length)}, dans ma <Link to="/caboche">Caboche</Link>
              </small>
            </h3>
            <div className="r-lex">
              {mineShown.map((t, i) => (
                <div key={t} className="r-note r-self" style={tilt(i + 3)}>
                  {t}
                  <small>réflexion du {dm(data.runningJokes?.at ?? "")}</small>
                </div>
              ))}
            </div>
            {!more.mine && <MoreBtn k="mine" left={mine.length - mineShown.length} expand={expand} />}
          </div>
        )}
      </Sx>
    </div>
  );
}

function Pairs({ data }: { data: RoyaumeStats }) {
  const ps = data.pairs;
  if (!ps.length) {
    return (
      <div className="h-sheet r-pages">
        <p className="h-empty">Personne ne s'est répondu ni mentionné en 90 jours.</p>
      </div>
    );
  }
  const mx = ps[0]?.n ?? 1;
  const W = 360;
  const H = 260;
  const people = [...new Map(ps.flatMap((p) => [p.a, p.b]).map((p) => [p.id, p])).values()];
  const pos = new Map(
    people.map((p, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / people.length;
      return [p.id, [W / 2 + 125 * Math.cos(a), H / 2 + 100 * Math.sin(a)] as const];
    }),
  );
  const at = (id: string) => pos.get(id) ?? ([W / 2, H / 2] as const);
  return (
    <div className="h-sheet r-pages">
      <div className="h-netw r-netw">
        <svg className="h-net" viewBox={`0 0 ${String(W)} ${String(H)}`} role="img" aria-label="Qui se répond le plus">
          {ps.map(({ a, b, n }) => (
            <line key={`${a.id}-${b.id}`} x1={at(a.id)[0].toFixed(1)} y1={at(a.id)[1].toFixed(1)} x2={at(b.id)[0].toFixed(1)} y2={at(b.id)[1].toFixed(1)} stroke="#8a2a33" strokeOpacity={(0.3 + (0.7 * n) / mx).toFixed(2)} strokeWidth={(1 + (6 * n) / mx).toFixed(1)}>
              <title>
                {a.name} et {b.name} : {fr(n)} réponses et mentions
              </title>
            </line>
          ))}
          {people.map((p) => {
            const [x, y] = at(p.id);
            return (
              <g key={p.id}>
                <SvgFace p={p} x={x - 13} y={y - 13} size={26} />
                <text x={x.toFixed(1)} y={(y + (y > H / 2 ? 27 : -18)).toFixed(1)} textAnchor="middle">
                  {p.name}
                </text>
              </g>
            );
          })}
        </svg>
        <div>
          <div className="h-prow h-th r-prow" aria-hidden="true">
            <span>ENTRE</span>
            <span>RÉPONSES ET MENTIONS</span>
            <span>LIEN NOTÉ</span>
          </div>
          {ps.map(({ a, b, n, link }) => (
            <div key={`${a.id}-${b.id}`} className="h-prow r-prow">
              <span className="h-nm">
                <Face p={a} size={20} />
                <Face p={b} size={20} />
                <span>
                  {a.name} et {b.name}
                </span>
              </span>
              <span className="h-bb">
                <span>
                  <i style={{ width: `${((n / mx) * 100).toFixed(1)}%` }} />
                </span>
                <em>{fr(n)}</em>
              </span>
              {link ? (
                <span className="h-kn">
                  <Link className="h-ref" to={`/dossiers/${link.memberId}?onglet=fragments&fragment=${link.ref}`} title="Ouvrir le fragment">
                    #{link.ref}
                  </Link>{" "}
                  {link.content}
                </span>
              ) : (
                <span className="h-kn h-none">aucun fragment</span>
              )}
            </div>
          ))}
        </div>
      </div>
      <p className="h-calcnote">
        Les {fr(ps.length)} paires qui se répondent et se mentionnent le plus en 90 jours, sur {fr(data.pairCount)}. Ce que je pense de chacun : <Link to="/relations">Relations</Link>.
      </p>
    </div>
  );
}
