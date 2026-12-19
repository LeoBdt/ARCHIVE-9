import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useParams, useSearchParams } from "react-router";
import { getJson, HttpError, type Dossier as DossierData } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Sprite } from "../components/Sprite.tsx";
import { formatCount } from "../format.ts";
import "../dossier-hub.css";
import { Cabinet } from "./dossier/Cabinet.tsx";
import { Calendar, PxIcon } from "./dossier/Calendar.tsx";
import { busiestHours, drawersOf, fieldsAt, itemsAt, LAST_VISIT, type FieldView, type Item } from "./dossier/model.ts";
import { Nous } from "./dossier/Nous.tsx";
import { Pulled, type Open } from "./dossier/Pulled.tsx";
import { Activity, Composition, Entourage, Identity, Rapport } from "./dossier/Sections.tsx";
import { dayKey, DAY, dmy, norm } from "./dossier/util.tsx";

type Tab = "hub" | "frag" | "nous";
const JUMPS: [string, string, string][] = [
  ["identite", "01", "Identité"],
  ["rapport", "02", "Rapport"],
  ["activite", "03", "Activité"],
  ["entourage", "04", "Entourage"],
  ["compo", "05", "Composition"],
];

/** The last time this viewer opened this dossier, before now; then now is kept for next time. */
function useLastVisit(id: string): string | null {
  const [last] = useState(() => {
    try {
      return localStorage.getItem(LAST_VISIT(id));
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(LAST_VISIT(id), new Date().toISOString());
    } catch {
      // private mode
    }
  }, [id]);
  return last;
}

/** « il y a 2 h », « hier, 07:40 », or the date. */
function ago(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  const mins = Math.round((now - t) / 60_000);
  if (mins < 60) return mins <= 1 ? "à l'instant" : `il y a ${String(mins)} min`;
  const days = Math.round((Date.parse(dayKey(new Date(now))) - Date.parse(dayKey(new Date(t)))) / DAY);
  if (days === 0) return `il y a ${String(Math.round(mins / 60))} h`;
  const time = new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
  if (days === 1) return `hier, ${time}`;
  return days < 7 ? `il y a ${String(days)} j` : dmy(iso);
}

export function Dossier() {
  const { id = "" } = useParams();
  // Another dossier starts from nothing: no card left open, no date, no search.
  return <DossierPage key={id} id={id} />;
}

function DossierPage({ id }: { id: string }) {
  const [params] = useSearchParams();
  const client = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["dossier", id], queryFn: () => getJson<DossierData>(`/api/dossiers/${id}`) });
  const lastVisit = useLastVisit(id);
  const onglet = params.get("onglet");
  const [tab, setTab] = useState<Tab>(onglet === "entre-nous" ? "nous" : onglet === "fragments" ? "frag" : "hub");
  const [at, setAt] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [cal, setCal] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  const [locked, setLocked] = useState(false);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const ent = useRef<HTMLElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const qn = useRef<HTMLElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<Element | null>(null);

  const drawers = useMemo(() => (data ? drawersOf(data.categories, [...data.facts, ...data.past]) : []), [data]);
  const items = useMemo<Item[]>(() => (data ? itemsAt(data, drawers, at) : []), [data, drawers, at]);
  const fields = useMemo<FieldView[]>(() => (data ? fieldsAt(data.card, at) : []), [data, at]);
  const fresh = (iso: string) => !at && lastVisit !== null && iso > lastVisit;

  // A fragment a link asked for opens once, when the dossier arrives.
  const asked = params.get("fragment");
  const askedDone = useRef(false);
  useEffect(() => {
    if (askedDone.current || !asked || !data) return;
    askedDone.current = true;
    const hit = data.facts.find((f) => f.id === asked || f.ref === asked);
    if (hit) setOpen({ kind: "fact", key: hit.ref });
  }, [asked, data]);

  // Sticky offsets: under the site's header, then under the tabs, then under the drawer tools.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const head = document.querySelector<HTMLElement>(".masthead")?.offsetHeight ?? 0;
      const barB = head + (bar.current?.offsetHeight ?? 0);
      const ft = el.querySelector<HTMLElement>(".h-ftools");
      el.style.setProperty("--hh", `${String(head)}px`);
      el.style.setProperty("--barb", `${String(barB)}px`);
      el.style.setProperty("--ftb", `${String(barB + (ft ? ft.offsetHeight : 0) + 14)}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    const head = document.querySelector(".masthead");
    if (head) ro.observe(head);
    if (bar.current) ro.observe(bar.current);
    const ft = el.querySelector(".h-ftools");
    if (ft) ro.observe(ft);
    return () => {
      ro.disconnect();
    };
  });

  // The search on « Qui c'est »: lines that match stand out, the others fade, the report gets marks.
  useLayoutEffect(() => {
    const el = sheet.current;
    const words = norm(q.trim());
    let hits = 0;
    el?.querySelectorAll<HTMLElement>("[data-s]").forEach((row) => {
      const hit = words.length >= 2 && norm(row.textContent).includes(words);
      row.classList.toggle("h-hit", hit);
      row.classList.toggle("h-dim", words.length >= 2 && !hit);
      if (hit) hits += 1;
    });
    if (words.length >= 2) hits += el?.querySelectorAll(".h-rtext mark").length ?? 0;
    if (qn.current) qn.current.textContent = words.length >= 2 ? `${String(hits)} trouvé${hits > 1 ? "s" : ""}` : "";
  });

  // Hover details: kept while the pointer is in a chart, gone as soon as it leaves or the page scrolls.
  // The tooltip only exists once the dossier has loaded: set up again then.
  const loaded = data !== undefined;
  useEffect(() => {
    const t = tip.current;
    if (!t) return;
    const move = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const el = target?.closest<HTMLElement>("[data-tip]");
      if (!el) {
        if (!target?.closest(".h-heat,.h-vol,.h-chans,.h-stack,.h-leg,.h-nat,.h-hist")) t.hidden = true;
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
      if (e.key !== "Escape") return;
      if (cal) setCal(false);
      else if (open) closeVeil();
    };
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
    };
  });

  if (error instanceof HttpError && error.status === 404) {
    return (
      <main className="page">
        <p className="empty">Aucun dossier ici. Soit je ne connais pas cette personne, soit elle a quitté mes archives.</p>
        <Link to="/dossiers">← Les dossiers</Link>
      </main>
    );
  }
  if (!data) return <main className="page" aria-busy="true" />;

  const isServer = data.isServer;
  const stats = data.stats;
  // Keep the band in view when the tabs aren't stuck yet; if they are, start the new tab at its top.
  const stuck = () => {
    const head = document.querySelector<HTMLElement>(".masthead")?.offsetHeight ?? 0;
    return (bar.current?.getBoundingClientRect().top ?? 1e9) <= head + 1;
  };
  const toTabTop = () => {
    const head = document.querySelector<HTMLElement>(".masthead")?.offsetHeight ?? 0;
    const e = ent.current;
    if (e) scrollTo({ top: e.offsetTop + e.offsetHeight - head });
  };
  const goTab = (t: Tab) => {
    const was = stuck();
    setTab(t);
    setOpen(null);
    if (was) requestAnimationFrame(toTabTop);
  };
  const openDrawer = (k: string | null) => {
    const was = stuck();
    setDrawer(k);
    if (tab !== "frag") setTab("frag");
    if (was) requestAnimationFrame(toTabTop);
  };
  const jump = (sid: string) => {
    if (tab !== "hub") setTab("hub");
    requestAnimationFrame(() => {
      document.getElementById(sid)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const base = fields.filter((f) => f.line.periods.length === 0);
  const known = base.filter((f) => f.value && !f.hidden).length;
  const hiddenCount = base.filter((f) => f.hidden).length;
  const newSince = items.filter((i) => fresh(i.f.createdAt)).length;
  const peak = stats ? busiestHours(stats.heat) : null;
  const guildMessages = stats?.weeks.reduce((n, w) => n + w.n, 0) ?? 0;
  const messagesAt = at && stats ? stats.weeks.filter((w) => w.week <= at).reduce((n, w) => n + w.n, 0) : data.messages;
  const topChannel = stats?.channels.find((c) => c.name !== null)?.name ?? null;
  const today = dayKey(new Date());
  const since = Math.max(0, Math.round((Date.parse(at ?? today) - Date.parse(dayKey(new Date(data.firstSeenAt)))) / DAY));
  const present = (sid: string) => !isServer || sid === "rapport" || sid === "compo";

  const kpi = (label: string, big: ReactNode, small: ReactNode, onClick: () => void) => (
    <button type="button" className="h-kpi" onClick={onClick}>
      <span className="h-lab">{label}</span>
      <b>{big}</b>
      <small>{small}</small>
    </button>
  );

  const band = (
    <section className="h-ent" ref={ent} aria-label="Fiche">
      <div className="h-mugp">
        <div className="h-mug">
          <Avatar id={data.id} name={data.name} hash={data.avatar} size={150} />
          <i className="h-c h-c1" />
          <i className="h-c h-c2" />
          <i className="h-c h-c3" />
          <i className="h-c h-c4" />
        </div>
        <span className="h-dnum">DOSSIER N°{data.id}</span>
      </div>
      <div className="h-who">
        <h1>{data.name}</h1>
        <p className="h-al">{data.aliases.length ? `alias : ${data.aliases.join(", ")}` : "aucun alias"}</p>
        {!isServer && (
          <p className="h-st">
            <i />
            {stats?.lastAt ? `dernier message ${ago(stats.lastAt)}` : "aucun message sur le serveur"}
          </p>
        )}
        {data.tagline && <p className="h-tagline">« {data.tagline} »</p>}
        {data.isMine && <p className="h-mine-note">C'est ton dossier : ouvre une ligne pour la corriger, la renseigner ou la masquer.</p>}
      </div>
      <div className="h-kpis">
        {kpi("FRAGMENTS", formatCount(items.length), newSince ? <span className="h-up">+{newSince} depuis ta visite</span> : `dans ${String(new Set(items.map((i) => i.f.category)).size)} tiroirs`, () => {
          goTab("frag");
        })}
        {!isServer &&
          kpi("MESSAGES ARCHIVÉS", formatCount(messagesAt), topChannel ? `surtout dans #${topChannel}` : guildMessages ? "dans des salons privés" : "aucun sur le serveur", () => {
            pull({ kind: "calc", key: "msgs" });
          })}
        {kpi("SUR LE SERVEUR DEPUIS", `${formatCount(since)} j`, `le ${dmy(data.firstSeenAt)}`, () => {
          pull({ kind: "calc", key: "depuis" });
        })}
        {!isServer &&
          kpi("DERNIER MESSAGE", at || !stats?.lastAt ? "—" : ago(stats.lastAt), stats?.lastAt ? (stats.lastChannel ? `dans #${stats.lastChannel}` : "dans un salon privé") : "aucun", () => {
            pull({ kind: "calc", key: "dernier" });
          })}
        {!isServer &&
          kpi("ACTIF SURTOUT", peak ? `${String(peak[0])} h – ${String(peak[1])} h` : "?", peak ? "90 derniers jours" : "aucun message en 90 j", () => {
            pull({ kind: "calc", key: "actif" });
          })}
        {!isServer && (
          <button type="button" className="h-kpi" onClick={() => { jump("identite"); }}>
            <span className="h-lab">CE QUE JE SAIS</span>
            <b>
              {known}/{base.length}
            </b>
            <span className="h-cells">
              {base.map((f) => (
                <i key={f.line.key} className={f.hidden ? "h-hd" : f.value ? "h-on" : undefined} />
              ))}
            </span>
            <small>champs d'identité{hiddenCount ? `, ${String(hiddenCount)} masqué${hiddenCount > 1 ? "s" : ""}` : ""}</small>
          </button>
        )}
      </div>
      <div className="h-seal">
        <span>
          {at ? "ÉTAT AU" : "RELEVÉ D'ARCHIVE-9"}
          <br />
          {at ? dmy(at).toUpperCase() : data.summaryAt ? `RÉÉCRIT LE ${dmy(data.summaryAt).toUpperCase()}` : "PAS ENCORE DE RAPPORT"}
        </span>
        <Sprite cell={2} mood="amused" />
      </div>
    </section>
  );

  const tabs: [Tab, string, string][] = [
    ["hub", "Qui c'est", ""],
    ["frag", "Fragments", String(items.length)],
    ...(isServer ? [] : ([["nous", "Entre nous", ""]] as [Tab, string, string][])),
  ];
  const presets: [string, string | null][] = (
    [
      ["Aujourd'hui", null],
      ["Hier", dayKey(new Date(Date.now() - DAY))],
      ["Il y a 7 j", dayKey(new Date(Date.now() - 7 * DAY))],
    ] as [string, string | null][]
  ).filter(([, d]) => !d || d >= dayKey(new Date(data.firstSeenAt)));
  const isPreset = presets.some(([, d]) => d === at);

  const toolbar = (
    <div className="h-tool h-px">
      <div className="h-days" role="group" aria-label="Le dossier au">
        <span className="h-lab">LE DOSSIER AU</span>
        {presets.map(([label, d]) => (
          <button key={label} type="button" aria-pressed={d === at} onClick={() => { setAt(d); setCal(false); }}>
            {label}
          </button>
        ))}
        <span className="h-older-w">
          <button type="button" className="h-older" aria-expanded={cal} aria-pressed={at !== null && !isPreset} onClick={() => { setCal(!cal); }}>
            <PxIcon name="cal" />
            {at && !isPreset ? dmy(at) : "Autre date"}
          </button>
          {cal && (
            <Calendar
              data={data}
              selected={at ?? today}
              onPick={(d) => {
                setAt(d === today ? null : d);
                setCal(false);
              }}
              onClose={() => { setCal(false); }}
            />
          )}
        </span>
      </div>
      {!isServer && (
        <label className="h-srch">
          <span className="h-lab">CHERCHER</span>
          <input type="search" autoComplete="off" value={q} placeholder="un mot, un nom, un #K7QX3M…" aria-label="Chercher dans le dossier" onChange={(e) => { setQ(e.target.value); }} />
          <small ref={qn} />
        </label>
      )}
    </div>
  );

  const words = norm(q.trim());
  return (
    <main className="h-page h-root" ref={root}>
      <Link className="h-back" to="/dossiers">
        ← Les dossiers
      </Link>
      {band}
      <div className="h-bar" ref={bar}>
        <div className="h-tabs" role="tablist">
          {tabs.map(([k, label, count]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { goTab(k); }}>
              {label} <b>{count}</b>
            </button>
          ))}
        </div>
        {tab === "hub" && (
          <nav className="h-jumps" aria-label="Sections">
            {JUMPS.filter(([sid]) => present(sid)).map(([sid, no, label]) => (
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
      {tab === "hub" && (
        <>
          {toolbar}
          <article className="h-sheet" ref={sheet}>
            {!isServer && <Identity fields={fields} items={items} name={data.name} fresh={fresh} onOpen={pull} />}
            <Rapport data={data} at={at} q={words} onNous={() => { goTab("nous"); }} />
            {!isServer && stats && <Activity stats={stats} at={at} messages={guildMessages} />}
            {!isServer && stats && <Entourage stats={stats} items={items} self={{ id: data.id, name: data.name, avatar: data.avatar }} onOpen={pull} />}
            <Composition items={items} drawers={drawers} onDrawer={openDrawer} />
          </article>
        </>
      )}
      {tab === "frag" && (
        <Cabinet
          data={data}
          items={items}
          drawers={drawers}
          at={at}
          drawer={drawer}
          fresh={fresh}
          onDrawer={(k) => {
            const was = stuck();
            setDrawer(k);
            if (was) requestAnimationFrame(toTabTop);
          }}
          onToday={() => { setAt(null); }}
          onOpen={pull}
        />
      )}
      {tab === "nous" && !isServer && (
        <div className="h-work">
          <Nous data={data} onOpen={pull} />
        </div>
      )}
      {createPortal(
        <div className="h-root">
          <div className="h-tip" ref={tip} role="tooltip" hidden />
          {toast && (
            <div className="h-toast" role="status">
              {toast}
            </div>
          )}
          {open && (
            <div
              className="h-veil"
              onClick={(e) => {
                if (e.target === e.currentTarget) closeVeil();
              }}
            >
              <Pulled
                open={open}
                data={data}
                items={items}
                fields={fields}
                at={at}
                fresh={fresh}
                locked={locked}
                onOpen={setOpen}
                onClose={closeVeil}
                onLock={setLocked}
                onSaved={(text) => {
                  void client.invalidateQueries({ queryKey: ["dossier", id] });
                  setOpen(null);
                  setToast(text);
                }}
                onGoto={(it) => {
                  setOpen(null);
                  setAt(null);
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
