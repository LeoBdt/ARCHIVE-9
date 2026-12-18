import "../versions.css";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { getJson, type Release } from "../api.ts";

const REPO = "https://github.com/LeoBdt/ARCHIVE-9/commit/";
type Side = "core" | "site" | "screen";
const KIND: Record<Side, { l: string; c: string; t: string }> = {
  core: { l: "NOYAU", c: "var(--red)", t: "Le noyau" },
  site: { l: "SITE", c: "var(--blue)", t: "Le site" },
  screen: { l: "ÉCRAN", c: "var(--yellow)", t: "L'écran" },
};
const TYPE: [NonNullable<Release["items"][number]["type"]>, string, string][] = [
  ["new", "NOUVEAU", "#6ee7a8"],
  ["changed", "CHANGÉ", "#7cc4ff"],
  ["fixed", "CORRIGÉ", "#ffd166"],
  ["removed", "RETIRÉ", "#c4c4ce"],
];
const PAGE = 10;

const SPRITE = ["................", ".......rr.......", ".......ww.......", "...wwwwwwwwww...", "..wkkkkkkkkkkw..", "..wkVVVVVVVVkw..", "..wkVEEVVEEVkw..", "..wkVVVVVVVVkw..", "..wkkkkkkkkkkw..", "..wkgkgkgkgkkw..", "..wkkkkkkkkkkw..", "...wwwwwwwwww...", "................", ".....dddddd.....", "......dddd......", "................"];
const SITE = ["................", "..wwwwwwwwwwww..", "..wkkkkkkkkkkw..", "..wkbbbbbbbbkw..", "..wkbkkkkkkbkw..", "..wkbkEEEEkbkw..", "..wkbkkkkkkbkw..", "..wkbbbbbbbbkw..", "..wkkkkkkkkkkw..", "..wwwwwwwwwwww..", ".......ww.......", ".......ww.......", ".....wwwwww.....", "................", "................", "................"];
const SCREEN = ["................", ".wwwwwwwwwwwwww.", ".wkkkkkkkkkkkkw.", ".wkyyyyyyyyyykw.", ".wkykkkkkkkkykw.", ".wkykyykyykkykw.", ".wkykkkkkkkkykw.", ".wkyyyyyyyyyykw.", ".wkkkkkkkkkkkkw.", ".wwwwwwwwwwwwww.", "......wwww......", "......wwww......", "....wwwwwwww....", "................", "................", "................"];
const COL: Record<string, string> = { r: "#ff4757", w: "#e9e9ee", k: "#2b2b35", V: "#16161c", E: "#ff4757", g: "#6b6b78", d: "#5c1420", b: "#7cc4ff", y: "#ffd166" };
const PEN = ["......KK", ".....KyK", "....KyK.", "...KyK..", "..KyK...", ".KKK....", "KK......"];
const PEN_COL: Record<string, string> = { K: "#1a1a20", y: "#c99a1a" };

/** The drawing's own box, centred in a square. */
function Pix({ map }: { map: string[] }) {
  const on = map.flatMap((r, y) => Array.from(r).flatMap((c, x) => (COL[c] ? [[x, y] as const] : [])));
  const xs = on.map((p) => p[0]);
  const ys = on.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs) + 1;
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys) + 1;
  const side = Math.max(x1 - x0, y1 - y0) + 2;
  return (
    <svg viewBox={`${String((x0 + x1 - side) / 2)} ${String((y0 + y1 - side) / 2)} ${String(side)} ${String(side)}`} aria-hidden="true">
      {on.map(([x, y]) => (
        <rect key={`${String(x)}-${String(y)}`} x={x} y={y} width="1" height="1" fill={COL[map[y]?.[x] ?? ""]} />
      ))}
    </svg>
  );
}

function Pen() {
  return (
    <svg className="px" width={32} height={28} viewBox="0 0 8 7" aria-hidden="true">
      {PEN.flatMap((r, y) => Array.from(r, (c, x) => (PEN_COL[c] ? <rect key={`${String(x)}-${String(y)}`} x={x} y={y} width="1" height="1" fill={PEN_COL[c]} /> : null)))}
    </svg>
  );
}

const sideOf = (r: Release): Side => (r.kind === "site" || r.kind === "screen" ? r.kind : "core");
const at = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}, ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
};

/** Every line of the notes, under its label. */
function Notes({ r }: { r: Release }) {
  const line = (i: Release["items"][number], n: number) => <li key={n}>{i.text}</li>;
  const untyped = r.items.filter((i) => !i.type);
  return (
    <div className="notes">
      <span className="rh">NOTES DE VERSION · {r.label}</span>
      {r.comment && <p className="cm">« {r.comment} »</p>}
      {untyped.length > 0 && <ul>{untyped.map(line)}</ul>}
      {TYPE.map(([k, l, c]) => {
        const its = r.items.filter((i) => i.type === k);
        return its.length ? (
          <div key={k} style={{ display: "contents" }}>
            <span className="grp" style={{ "--g": c } as CSSProperties}>
              <i>{l}</i>
            </span>
            <ul>{its.map(line)}</ul>
          </div>
        ) : null;
      })}
    </div>
  );
}

/** A card only says what the version is about and how many lines of each label; the rest is behind « Détails ». */
function Short({ r, onMore }: { r: Release; onMore: () => void }) {
  const text = r.comment ?? r.items[0]?.text ?? "";
  return (
    <div className="notes">
      <span className="rh">NOTES DE VERSION · {r.label}</span>
      {text && <p className="cm">« {text} »</p>}
      <span className="sum">
        {TYPE.map(([k, l, c]) => {
          const n = r.items.filter((i) => i.type === k).length;
          return n ? (
            <span key={k} className="grp" style={{ "--g": c } as CSSProperties}>
              <i>
                {l} {n}
              </i>
            </span>
          ) : null;
        })}
      </span>
      <Fill />
      <button type="button" className="see" onClick={onMore}>
        Détails
      </button>
    </div>
  );
}

/** Which commit each line comes from, and every commit of the version. */
function Details({ r }: { r: Release }) {
  if (r.items.length === 0 && r.commits.length === 0) return null;
  return (
    <details className="commits">
      <summary>DÉTAILS</summary>
      {r.items.length > 0 && (
        <>
          <h3>LIGNE PAR LIGNE</h3>
          <ul className="by-line">
            {r.items.map((i, n) => (
              <li key={n}>
                <span>{i.text}</span>
                <a href={`${REPO}${i.sha}`} target="_blank" rel="noreferrer noopener">
                  {i.sha.slice(0, 7)}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {r.commits.length > 0 && (
        <>
          <h3>{r.commits.length > 1 ? `LES ${String(r.commits.length)} COMMITS` : "LE COMMIT"}</h3>
          <ul>
            {r.commits.map((c) => (
              <li key={c.sha}>
                <a href={`${REPO}${c.sha}`} target="_blank" rel="noreferrer noopener">
                  {c.sha.slice(0, 7)}
                </a>{" "}
                {c.title}
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}

/** Dashed lines and a pen fill what is left of a short card; too little room, it stays empty. */
function Fill() {
  const box = useRef<HTMLDivElement>(null);
  const [tiny, setTiny] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setTiny(el.clientHeight < 70);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);
  return (
    <div ref={box} className={`fill f-lines${tiny ? " tiny" : ""}`}>
      <span className="ruled" />
      <Pen />
    </div>
  );
}

function Card({ side, r, onMore }: { side: Side; r: Release | undefined; onMore: (r: Release) => void }) {
  return (
    <section className="unit" aria-labelledby={`v-${side}`}>
      <div className="r-head">
        <span className="r-icon">
          <Pix map={side === "core" ? SPRITE : side === "site" ? SITE : SCREEN} />
        </span>
        <div className="stack">
          <span className={`tape ${side}`} id={`v-${side}`}>
            {KIND[side].t.toUpperCase()}
          </span>
          <b className={`lcd ${side}`}>{r?.label ?? "?"}</b>
          {r && (
            <span className="meta">
              <a href={`${REPO}${r.sha}`} target="_blank" rel="noreferrer noopener">
                {r.sha.slice(0, 7)}
              </a>{" "}
              · {at(r.createdAt)}
            </span>
          )}
        </div>
      </div>
      {r ? (
        <Short
          r={r}
          onMore={() => {
            onMore(r);
          }}
        />
      ) : (
        <div className="notes">
          <span className="rh">NOTES DE VERSION</span>
          <p className="cm">Le journal des versions commence à la prochaine mise à jour.</p>
          <Fill />
        </div>
      )}
    </section>
  );
}

function Pulled({ r, previous, onClose }: { r: Release; previous: Release | undefined; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    document.documentElement.classList.add("locked");
    close.current?.focus();
    return () => {
      document.documentElement.classList.remove("locked");
    };
  }, []);
  const side = sideOf(r);
  return (
    <div
      className="veil"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pulled" role="dialog" aria-modal="true" aria-label={`Version ${r.label}`}>
        <button ref={close} type="button" className="btn close" onClick={onClose}>
          Fermer
        </button>
        <div className="p-head">
          <span className="kind" style={{ "--k": KIND[side].c } as CSSProperties}>
            {KIND[side].l}
          </span>
          <h2>{r.label}</h2>
          <span className="meta">
            <a href={`${REPO}${r.sha}`} target="_blank" rel="noreferrer noopener">
              {r.sha.slice(0, 7)}
            </a>{" "}
            · {at(r.createdAt)}
            {previous ? ` · après ${previous.label}` : ""}
          </span>
        </div>
        <Notes r={r} />
        <Details r={r} />
      </div>
    </div>
  );
}

/** The three sides, their latest version, and every version before. */
export function Versions() {
  const { data } = useQuery({ queryKey: ["versions"], queryFn: () => getJson<Release[]>("/api/versions"), refetchInterval: 300_000 });
  const [kind, setKind] = useState<"all" | Side>("all");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<Release | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  const all = data ?? [];
  const latest = (s: Side) => all.find((r) => sideOf(r) === s);
  const list = all.filter((r) => kind === "all" || sideOf(r) === kind);
  const page = list.slice(0, shown);
  const left = list.length - page.length;
  const previousOf = (r: Release) => all.slice(all.indexOf(r) + 1).find((x) => sideOf(x) === sideOf(r));
  return (
    <main className="page vs">
      <h1 className="page-title">Versions</h1>
      <div className="console">
        {(["core", "site", "screen"] as const).map((s) => (
          <Card key={s} side={s} r={latest(s)} onMore={setOpen} />
        ))}
      </div>
      <section className="hist" aria-labelledby="h-hist">
        <div className="hist-h">
          <h2 id="h-hist">Toutes les versions</h2>
          <div className="chips" role="group" aria-label="Filtrer">
            {(
              [
                ["all", "Tout"],
                ["core", "Le noyau"],
                ["site", "Le site"],
                ["screen", "L'écran"],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                className="chip"
                aria-pressed={kind === k}
                onClick={() => {
                  setKind(k);
                  setShown(PAGE);
                }}
              >
                {k !== "all" && <i style={{ background: KIND[k].c }} />}
                {l} <small>{k === "all" ? all.length : all.filter((r) => sideOf(r) === k).length}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="rows">
          <div className="rows-head" aria-hidden="true">
            <span>DATE</span>
            <span>QUOI</span>
            <span>VERSION</span>
            <span>CE QUI A CHANGÉ</span>
            <span>COMMIT</span>
          </div>
          <ol>
            {page.map((r) => {
              const s = sideOf(r);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    className={`row${r === latest(s) ? " now" : ""}`}
                    style={{ "--k": KIND[s].c } as CSSProperties}
                    onClick={() => {
                      setOpen(r);
                    }}
                  >
                    <time>{at(r.createdAt)}</time>
                    <span className="kind">{KIND[s].l}</span>
                    <span className="lab">{r.label}</span>
                    <span className="w">
                      <b>{r.comment ?? r.items[0]?.text ?? ""}</b>
                      <small>
                        {r.items.length} changement{r.items.length > 1 ? "s" : ""} · {r.commits.length} commit{r.commits.length > 1 ? "s" : ""}
                      </small>
                    </span>
                    <span className="sha">{r.sha.slice(0, 7)}</span>
                  </button>
                </li>
              );
            })}
            {data && list.length === 0 && <li className="row">Le journal des versions commence à la prochaine mise à jour.</li>}
          </ol>
          {list.length > 0 && (
            <div className="more-rows">
              <span>
                {page.length} sur {list.length}
              </span>
              {left > 0 && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setShown(shown + PAGE);
                  }}
                >
                  Afficher {Math.min(left, PAGE)} de plus
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      {open && (
        <Pulled
          r={open}
          previous={previousOf(open)}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </main>
  );
}
