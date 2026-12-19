import { useState } from "react";
import type { Dossier } from "../../api.ts";
import { Sprite } from "../../components/Sprite.tsx";
import { PxIcon } from "./Calendar.tsx";
import { railGroups, type Drawer, type Item } from "./model.ts";
import type { Open } from "./Pulled.tsx";
import { Marks, Stamp } from "./Sections.tsx";
import { cc, dm, dmy, hl, norm } from "./util.tsx";

type Sort = "recent" | "sure" | "number";
type Density = "list" | "cards";
const SORTS: Record<Sort, (a: Item, b: Item) => number> = {
  recent: (a, b) => b.f.createdAt.localeCompare(a.f.createdAt) || b.f.number - a.f.number,
  sure: (a, b) => b.m - a.m || b.f.createdAt.localeCompare(a.f.createdAt),
  number: (a, b) => a.f.number - b.f.number,
};
const DENSITY_KEY = "a9-dossier-density";

function savedDensity(): Density | null {
  try {
    const v = localStorage.getItem(DENSITY_KEY);
    return v === "list" || v === "cards" ? v : null;
  } catch {
    return null;
  }
}

/** What the search reads in a fragment: its text, identifier, stamp, who reported it and its drawer. */
const haystack = (i: Item) => norm(`${i.f.content} ${i.code} ${i.f.ref} ${i.by ? `selon ${i.by}` : ""} ${i.n === "J" ? "pour rire blague" : i.n === "D" ? "deduit" : i.n === "R" ? "rapporte" : ""} ${i.drawer.label}`);

/** The Fragments tab: the drawers on a rail, in the same order for everyone, and their fragments. */
export function Cabinet({
  data,
  items,
  drawers,
  at,
  drawer,
  fresh,
  onDrawer,
  onToday,
  onOpen,
}: {
  data: Dossier;
  items: Item[];
  drawers: Drawer[];
  at: string | null;
  drawer: string | null;
  fresh: (iso: string) => boolean;
  onDrawer: (k: string | null) => void;
  onToday: () => void;
  onOpen: (o: Open) => void;
}) {
  const [fq, setFq] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [density, setDensity] = useState<Density | null>(savedDensity);
  const [onlyNew, setOnlyNew] = useState(false);
  const q = norm(fq.trim());
  const searching = q.length >= 2;
  const filtering = onlyNew || searching;
  const dens: Density = density ?? (items.length > 24 ? "list" : "cards");
  const pass = (i: Item) => (!onlyNew || fresh(i.f.createdAt)) && (!searching || haystack(i).includes(q));
  const tot = (k: string | null) => items.filter((i) => k === null || i.f.category === k).length;
  const hits = (k: string | null) => items.filter((i) => (k === null || i.f.category === k) && pass(i)).length;
  const freshIn = (k: string | null) => items.filter((i) => (k === null || i.f.category === k) && fresh(i.f.createdAt)).length;
  const groups = railGroups(drawers);
  const order = groups.flatMap(([, ds]) => ds);
  const visible = items.filter(pass).sort(SORTS[sort]);
  const hq = searching ? q : "";

  const count = (k: string | null) => (
    <span className="h-ri-n">
      {!filtering && freshIn(k) > 0 && <em>+{freshIn(k)}</em>}
      {filtering ? (
        <>
          {hits(k)}
          <small>/{tot(k)}</small>
        </>
      ) : (
        tot(k)
      )}
    </span>
  );
  const railItem = (d: Drawer) => (
    <button key={d.key} type="button" className={`h-ri${tot(d.key) ? "" : " h-zero"}${filtering && !hits(d.key) ? " h-dim" : ""}`} aria-pressed={drawer === d.key} style={cc(d.color)} onClick={() => { onDrawer(d.key); }}>
      <span className="h-lbl">
        <i />
        {d.label}
      </span>
      {count(d.key)}
    </button>
  );

  const row = (i: Item) => (
    <button key={i.key} type="button" className={`h-frow${fresh(i.f.createdAt) ? " h-new" : ""}`} style={cc(i.drawer.color)} onClick={() => { onOpen({ kind: "fact", key: i.key }); }}>
      <span className="h-num">{i.code}</span>
      <span className="h-txt">
        {hl(i.f.content, hq)} <Stamp item={i} />
        {i.f.corrected && <i className="h-fixed">corrigé</i>}
      </span>
      <span className="h-when">
        <Marks m={i.m} />
        <time dateTime={i.f.createdAt}>{dm(i.f.createdAt)}</time>
      </span>
    </button>
  );
  const card = (i: Item) => (
    <li key={i.key}>
      <button type="button" className={`h-card${fresh(i.f.createdAt) ? " h-new" : ""}`} style={cc(i.drawer.color)} onClick={() => { onOpen({ kind: "fact", key: i.key }); }}>
        <span className="h-ctab">{i.code}</span>
        <span className="h-ctop">
          <Stamp item={i} />
          {i.n === "F" && <span />}
          <Marks m={i.m} />
        </span>
        <span className="h-ctext">{hl(i.f.content, hq)}</span>
        <span className="h-cfoot">
          <time dateTime={i.f.createdAt}>{dm(i.f.createdAt)}</time>
          <span>{i.f.sourceMessageId ? "source" : i.f.sources > 1 ? `${String(i.f.sources)} messages` : ""}</span>
        </span>
      </button>
    </li>
  );
  const list = (its: Item[], rest: number, d: Drawer | null) => {
    const more =
      rest > 0 && d ? (
        <button type="button" className={`h-gmore${dens === "cards" ? " h-cards" : ""}`} onClick={() => { onDrawer(d.key); }}>
          Ouvrir le tiroir ({rest} de plus)
        </button>
      ) : null;
    return dens === "list" ? (
      <div className="h-fledger">
        {its.map(row)}
        {more}
      </div>
    ) : (
      <>
        <ul className="h-cards">{its.map(card)}</ul>
        {more}
      </>
    );
  };

  let body;
  const open = drawer ? order.find((d) => d.key === drawer) : undefined;
  if (open) {
    const fs = visible.filter((i) => i.f.category === open.key);
    const idx = order.indexOf(open);
    const next = [...order.slice(idx + 1), ...order.slice(0, idx)].find((d) => tot(d.key) > 0);
    body = (
      <>
        <div className="h-dhead" style={cc(open.color)}>
          <div>
            <span className="h-lbl">
              <i />
              {open.label}
            </span>
            <small>{filtering ? `${String(fs.length)} sur ${String(tot(open.key))}` : `${String(tot(open.key))} fragment${tot(open.key) > 1 ? "s" : ""}`}</small>
            {open.personal && open.createdAt && (
              <p className="h-dwhy">
                Tiroir perso, je l'ai ouvert le {dm(open.createdAt)}
                {open.reason ? ` : ${open.reason}` : ""}.
              </p>
            )}
          </div>
          <button type="button" className="h-gopen" onClick={() => { onDrawer(null); }}>
            <PxIcon name="left" /> Tout le classeur
          </button>
        </div>
        {fs.length ? list(fs, 0, null) : <p className="h-dempty">{tot(open.key) ? "Aucun fragment avec ces filtres." : "Rien dans ce tiroir pour l'instant."}</p>}
        {next && next.key !== open.key && (
          <button type="button" className="h-nextd" onClick={() => { onDrawer(next.key); }}>
            Tiroir suivant : {next.label} <PxIcon name="right" />
          </button>
        )}
      </>
    );
  } else if (!visible.length) {
    body = (
      <div className="h-cempty">
        <Sprite cell={3} mood="curious" still />
        <p>{searching ? `Rien sur « ${fq.trim()} » dans le dossier de ${data.name}.` : items.length ? "Aucun fragment avec ces filtres." : "Rien d'archivé pour l'instant."}</p>
      </div>
    );
  } else {
    body = order.map((d) => {
      const fs = visible.filter((i) => i.f.category === d.key);
      if (!fs.length) return null;
      const lim = filtering || items.length <= 20 ? fs.length : 4;
      return (
        <section key={d.key} className="h-group" style={cc(d.color)}>
          <div className="h-ghead">
            <span className="h-lbl">
              <i />
              {d.label}
            </span>
            <small>{filtering ? `${String(fs.length)} sur ${String(tot(d.key))}` : tot(d.key)}</small>
            <button type="button" className="h-gopen" onClick={() => { onDrawer(d.key); }}>
              Ouvrir <PxIcon name="right" />
            </button>
          </div>
          {list(fs.slice(0, lim), fs.length - lim, d)}
        </section>
      );
    });
  }

  const nNew = freshIn(null);
  return (
    <div className="h-work">
      {at && (
        <p className="h-atnote">
          Le classeur tel qu'il était le {dmy(at)}.{" "}
          <button type="button" className="h-tbtn" onClick={onToday}>
            Revenir à aujourd'hui
          </button>
        </p>
      )}
      <div className="h-ftools">
        <label className="h-srch">
          <span className="h-lab">CHERCHER</span>
          <input type="search" autoComplete="off" value={fq} placeholder="un mot, un #K7QX3M, « selon Léa »…" aria-label="Chercher dans les fragments" onChange={(e) => { setFq(e.target.value); }} />
          <small>{searching ? `${String(hits(null))} trouvé${hits(null) > 1 ? "s" : ""}` : ""}</small>
        </label>
        {nNew > 0 && (
          <button type="button" className="h-chipb" aria-pressed={onlyNew} onClick={() => { setOnlyNew(!onlyNew); }}>
            <i className="h-newdot" />
            Nouveaux depuis ta visite <b>{nNew}</b>
          </button>
        )}
        <span className="h-tools-end">
          <select className="h-sel" aria-label="Trier" value={sort} onChange={(e) => { setSort(e.target.value as Sort); }}>
            <option value="recent">Les plus récents</option>
            <option value="sure">Les plus sûrs</option>
            <option value="number">Par ordre d'arrivée</option>
          </select>
          <span className="h-density" role="group" aria-label="Affichage">
            {(
              [
                ["list", "Registre"],
                ["cards", "Fiches"],
              ] as const
            ).map(([d, label]) => (
              <button
                key={d}
                type="button"
                aria-pressed={dens === d}
                onClick={() => {
                  setDensity(d);
                  try {
                    localStorage.setItem(DENSITY_KEY, d);
                  } catch {
                    // private mode
                  }
                }}
              >
                {label}
              </button>
            ))}
          </span>
        </span>
      </div>
      <div className="h-cab">
        <nav className="h-rail" aria-label="Tiroirs">
          <button type="button" className="h-ri h-all" aria-pressed={drawer === null} onClick={() => { onDrawer(null); }}>
            <span>TOUT LE CLASSEUR</span>
            {count(null)}
          </button>
          {groups.map(([title, ds]) => (
            <div key={title} style={{ display: "contents" }}>
              <p className="h-rail-sep">{title}</p>
              {ds.map(railItem)}
            </div>
          ))}
        </nav>
        <div className="h-main" aria-live="polite">
          {body}
        </div>
      </div>
    </div>
  );
}
