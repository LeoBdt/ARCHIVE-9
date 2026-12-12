import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import { getJson, signOut, type DossierSummary, type Viewer } from "../api.ts";
import { allPages, fold, locate, navFor, useBadges, type Badge, type Here, type NavGroup, type NavItem, type NavLinkItem } from "../nav.ts";
import { Avatar } from "./Avatar.tsx";
import { PixelIcon, type PixelIconName } from "./PixelIcon.tsx";

type Counts = Record<Badge, number>;

function Count({ n }: { n: number }) {
  return n > 0 ? <span className="count">{n}</span> : null;
}

/** A parent shows a dot when one of its folded sub-pages waits for someone. */
function waiting(item: NavItem, counts: Counts): boolean {
  return (item.subs ?? []).some((s) => s.badge && counts[s.badge] > 0);
}

/** The search field: typing suggests pages and dossiers, Enter searches the archives. */
export function SearchBox({ className, id, groups }: { className: string; id: string; groups: NavGroup[] }) {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const dossiers = useQuery({ queryKey: ["dossiers"], queryFn: () => getJson<DossierSummary[]>("/api/dossiers"), enabled: open });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
      if (event.key === "/" && !typing && input.current?.offsetParent) {
        event.preventDefault();
        input.current.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const suggestions = useMemo(() => {
    const needle = fold(q.trim());
    if (!needle) return [];
    const pages = allPages(groups)
      .filter((p) => fold(p.label).includes(needle) || fold(p.trail).includes(needle))
      .slice(0, 4)
      .map((p) => ({ key: `p${p.to}${p.label}`, to: p.to, label: p.label, kind: p.trail === p.label ? "PAGE" : p.trail.split(" › ").slice(0, -1).join(" › ").toUpperCase() }));
    const people = (dossiers.data ?? [])
      .filter((d) => [d.name, ...d.aliases].some((n) => fold(n).includes(needle)))
      .slice(0, 5)
      .map((d) => ({ key: `d${d.id}`, to: `/dossiers/${d.id}`, label: d.name, kind: d.isBot ? "BOT" : "DOSSIER" }));
    return [...pages, ...people];
  }, [q, groups, dossiers.data]);

  const go = (to: string) => {
    setOpen(false);
    setQ("");
    input.current?.blur();
    void navigate(to);
  };

  return (
    <form
      role="search"
      className={`search-box ${className}`}
      onSubmit={(event) => {
        event.preventDefault();
        const picked = suggestions[active];
        if (picked) go(picked.to);
        else go(q.trim() ? `/archives?q=${encodeURIComponent(q.trim())}` : "/archives");
      }}
    >
      <label htmlFor={id} className="sr-only">
        Fouiller les archives
      </label>
      <input
        id={id}
        ref={input}
        type="search"
        className="search px-dim"
        placeholder="Archives…  /"
        autoComplete="off"
        value={q}
        aria-expanded={open && suggestions.length > 0}
        aria-controls={`${id}-list`}
        onFocus={() => {
          setOpen(true);
        }}
        onBlur={() => {
          setTimeout(() => {
            setOpen(false);
          }, 120);
        }}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, suggestions.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, -1));
          } else if (e.key === "Escape") {
            setOpen(false);
            input.current?.blur();
          }
        }}
      />
      {open && q.trim() && (
        <ul id={`${id}-list`} className="suggest px-dim" role="listbox">
          {suggestions.map((s, i) => (
            <li key={s.key} role="option" aria-selected={i === active}>
              <button
                type="button"
                className={i === active ? "on" : undefined}
                onMouseDown={(e) => {
                  e.preventDefault();
                  go(s.to);
                }}
              >
                <span>{s.label}</span>
                <span className="kind">{s.kind}</span>
              </button>
            </li>
          ))}
          <li className="suggest-all">
            <button
              type="button"
              className={active === -1 ? "on" : undefined}
              onMouseDown={(e) => {
                e.preventDefault();
                go(`/archives?q=${encodeURIComponent(q.trim())}`);
              }}
            >
              <span>Chercher « {q.trim()} » partout</span>
              <span className="kind">ENTRÉE</span>
            </button>
          </li>
        </ul>
      )}
    </form>
  );
}

function MeMenu({ viewer }: { viewer: Viewer }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => {
      window.removeEventListener("mousedown", close);
    };
  }, [open]);
  return (
    <div className="me-menu" ref={box}>
      <button
        type="button"
        className="me px-dim"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <Avatar id={viewer.id} name={viewer.name} hash={viewer.avatar} size={28} />
        {viewer.name} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="me-pop px-dim">
          <Link
            to={`/dossiers/${viewer.id}`}
            onClick={() => {
              setOpen(false);
            }}
          >
            Mon dossier
          </Link>
          <button
            type="button"
            onClick={() => {
              void signOut();
            }}
          >
            Sortir
          </button>
        </div>
      )}
    </div>
  );
}

/** One bar of pages, grouped; the admin pages fold into one entry. */
function TopBar({ viewer, groups, here, counts }: { viewer: Viewer; groups: NavGroup[]; here: Here; counts: Counts }) {
  return (
    <header className="top">
      <Link to="/" className="brand">
        ARCHIVE-9
      </Link>
      <nav aria-label="Navigation principale" className="nav">
        {groups.map((g, gi) => {
          const sep = gi > 0 ? <span className="nav-sep" aria-hidden="true" /> : null;
          if (g.admin) {
            const first = g.items[0];
            const on = here.group === g;
            const waits = g.items.some((i) => i.badge && counts[i.badge] > 0);
            return (
              <span key="admin" className="nav-cluster">
                {sep}
                <Link to={first?.to ?? "/admin"} className={`admin${on ? " on" : ""}`} aria-current={on ? "page" : undefined}>
                  <PixelIcon name="key" />
                  Admin{!on && waits && <i className="dot" aria-label="quelque chose attend" />}
                </Link>
              </span>
            );
          }
          return (
            <span key={g.label ?? "home"} className="nav-cluster">
              {sep}
              {g.items.map((item) => {
                const on = here.item === item;
                return (
                  <Link key={item.to} to={item.to} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
                    {item.icon && <PixelIcon name={item.icon} />}
                    {item.label}
                    {!on && waiting(item, counts) && <i className="dot" aria-label="quelque chose attend" />}
                  </Link>
                );
              })}
            </span>
          );
        })}
      </nav>
      <SearchBox className="search-desktop" id="search" groups={groups} />
      <MeMenu viewer={viewer} />
    </header>
  );
}

type Sections = [string, string, PixelIconName?][];

/** Long pages hand their sections to the second bar. */
const SectionsContext = createContext<(sections: Sections) => void>(() => undefined);

/** Puts this page's sections (id, label) in the second bar while it is open. */
export function usePageSections(sections: Sections) {
  const set = useContext(SectionsContext);
  const key = JSON.stringify(sections);
  useEffect(() => {
    set(JSON.parse(key) as Sections);
    return () => {
      set([]);
    };
  }, [key, set]);
}

/** The sections of the open page: a click scrolls there, and the one being read is underlined. */
function SectionBar({ sections }: { sections: Sections }) {
  const [current, setCurrent] = useState(sections[0]?.[0] ?? "");
  const ids = sections.map(([id]) => id).join(" ");
  useEffect(() => {
    const list = ids.split(" ");
    let frame = 0;
    // The section being read is the last one whose top went under the two bars.
    const update = () => {
      frame = 0;
      const line = (document.querySelector(".masthead")?.getBoundingClientRect().bottom ?? 0) + 40;
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      let pick = list[0] ?? "";
      for (const id of list) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top !== undefined && top <= line) pick = id;
      }
      setCurrent(atBottom ? (list.at(-1) ?? pick) : pick);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [ids]);
  return (
    <nav aria-label="Sur cette page" className="subbar">
      {sections.map(([id, label, icon]) => (
        <button
          key={id}
          type="button"
          aria-current={current === id ? "location" : undefined}
          onClick={() => {
            const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
            document.getElementById(id)?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
            setCurrent(id);
          }}
        >
          {icon && <PixelIcon name={icon} />}
          {label}
        </button>
      ))}
    </nav>
  );
}

/** The second row: the sub-pages of the current page (or its sections), underlined. */
function SubBar({ here, counts, sections }: { here: Here; counts: Counts; sections: Sections }) {
  if (sections.length > 0) return <SectionBar sections={sections} />;
  const links: NavLinkItem[] = here.group?.admin ? here.group.items : (here.item?.subs ?? []);
  if (links.length === 0) return null;
  const current = here.sub ?? here.item;
  return (
    <nav aria-label="Sous-pages" className="subbar">
      {links.map((l) => (
        <span key={l.to + l.label} className="nav-cluster">
          {l.apart && <span className="nav-sep" aria-hidden="true" />}
          <Link to={l.to} aria-current={current === l ? "page" : undefined} className={l.icon === "live" ? "live-link" : undefined}>
            {l.icon && <PixelIcon name={l.icon} />}
            {l.label}
            {l.badge && <Count n={counts[l.badge]} />}
          </Link>
        </span>
      ))}
    </nav>
  );
}

function MobileNav({ viewer, groups, here, counts }: { viewer: Viewer; groups: NavGroup[]; here: Here; counts: Counts }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  return (
    <>
      <nav aria-label="Navigation" className="bottom-nav">
        <NavLink to="/accueil">Accueil</NavLink>
        <NavLink to="/dossiers">Dossiers</NavLink>
        <NavLink to="/archives">Archives</NavLink>
        <button
          type="button"
          aria-expanded={open}
          className={open ? "on" : undefined}
          onClick={() => {
            setOpen(!open);
          }}
        >
          Menu
        </button>
      </nav>
      {open && (
        <nav aria-label="Toutes les pages" className="sheet">
          {groups.map((g) => (
            <div key={g.label ?? "home"}>
              {g.label && <div className={`nav-group${g.admin ? " admin" : ""}`}>{g.label}</div>}
              <div className="sheet-grid">
                {g.items.map((item) => {
                  const waits = item.badge ? counts[item.badge] : waiting(item, counts) ? -1 : 0;
                  return (
                    <Link key={item.to} to={item.to} className={here.item === item ? "on" : undefined}>
                      <span>{item.label}</span>
                      {waits > 0 ? <span className="count">{waits}</span> : waits < 0 && <i className="dot" />}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="sheet-foot">
            <Link to={`/dossiers/${viewer.id}`}>Mon dossier</Link>
            <button
              type="button"
              onClick={() => {
                void signOut();
              }}
            >
              Sortir
            </button>
          </div>
        </nav>
      )}
    </>
  );
}

/** Everything around a page: the two bars (they stay on screen) and the phone menu. */
export function Shell({ viewer, children }: { viewer: Viewer; children: ReactNode }) {
  const { pathname } = useLocation();
  const groups = useMemo(() => navFor(viewer), [viewer]);
  const here = locate(pathname, groups);
  const counts = useBadges(viewer);
  const [sections, setSections] = useState<Sections>([]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <SectionsContext.Provider value={setSections}>
      <div className="masthead">
        <TopBar viewer={viewer} groups={groups} here={here} counts={counts} />
        <SubBar here={here} counts={counts} sections={sections} />
      </div>
      {children}
      <MobileNav viewer={viewer} groups={groups} here={here} counts={counts} />
    </SectionsContext.Provider>
  );
}
