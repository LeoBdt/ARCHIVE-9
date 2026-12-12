import { useState } from "react";
import type { LimitsView } from "../api.ts";
import { Tape } from "./Console.tsx";

const GUARD_COLORS: Record<string, string> = { cost: "var(--red)", time: "var(--blue)", context: "var(--purple)", safety: "var(--green)", discord: "#8b93ff" };
const PAGE = 10;

/** Every limit of the code: filter by area or by what it guards, or keep the ones picked by eye. */
export function LimitsMap({ limits }: { limits: LimitsView }) {
  const [area, setArea] = useState<string | null>(null);
  const [guard, setGuard] = useState<string | null>(null);
  const [eye, setEye] = useState(false);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const label = (list: [string, string][], key: string) => list.find(([k]) => k === key)?.[1] ?? key;
  const reset = () => {
    setShown(PAGE);
    setOpen(null);
  };

  const q = query.trim().toLowerCase();
  const rows = limits.items.filter((l) => (!area || l.area === area) && (!guard || l.guards === guard) && (!eye || l.origin === "eye") && (!q || `${l.name} ${l.detail} ${l.file}`.toLowerCase().includes(q)));
  const count = (pick: (l: LimitsView["items"][number]) => boolean) => limits.items.filter(pick).length;
  const eyeCount = count((l) => l.origin === "eye");

  return (
    <section className="console-unit" aria-labelledby="c-limits">
      <div className="section-head unit-head">
        <Tape id="c-limits">Ce qui me limite</Tape>
        <span className="meta">
          {limits.items.length} limites, {eyeCount} à l'œil
        </span>
        <input
          className="search push-right"
          type="search"
          placeholder="Chercher une limite…"
          aria-label="Chercher une limite"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            reset();
          }}
        />
      </div>
      <div className="chips" role="group" aria-label="Domaine">
        <button type="button" className={`chip${area === null ? " on" : ""}`} aria-pressed={area === null} onClick={() => { setArea(null); reset(); }}>
          Tout <small>{limits.items.length}</small>
        </button>
        {limits.areas.map(([key, name]) => (
          <button key={key} type="button" className={`chip${area === key ? " on" : ""}`} aria-pressed={area === key} onClick={() => { setArea(key); reset(); }}>
            {name} <small>{count((l) => l.area === key)}</small>
          </button>
        ))}
      </div>
      <div className="chips" role="group" aria-label="Ce que ça protège">
        {limits.guards.map(([key, name]) => (
          <button key={key} type="button" className={`chip${guard === key ? " on" : ""}`} aria-pressed={guard === key} onClick={() => { setGuard(guard === key ? null : key); reset(); }}>
            <i className="dot" style={{ background: GUARD_COLORS[key] }} />
            {name} <small>{count((l) => l.guards === key)}</small>
          </button>
        ))}
        <button type="button" className={`chip${eye ? " on" : ""}`} aria-pressed={eye} onClick={() => { setEye(!eye); reset(); }}>
          <i className="dot" style={{ background: "var(--yellow)" }} />
          À recaler <small>{eyeCount}</small>
        </button>
      </div>
      <div className="limits">
        <div className="limit-head" aria-hidden="true">
          <span>Limite</span>
          <span>Valeur</span>
          <span>Protège</span>
          <span>Origine</span>
          <span>Fichier</span>
        </div>
        <ol>
          {rows.slice(0, shown).map((l) => (
            <li key={l.id} className={open === l.id ? "open" : undefined}>
              <button type="button" className="limit-row" aria-expanded={open === l.id} onClick={() => { setOpen(open === l.id ? null : l.id); }}>
                <span className="limit-name">
                  {l.name}
                  <small>
                    {label(limits.areas, l.area)} · {l.detail}
                  </small>
                </span>
                <span className="limit-value">{l.value}</span>
                <span className="limit-tag">
                  <i className="dot" style={{ background: GUARD_COLORS[l.guards] }} />
                  {label(limits.guards, l.guards)}
                </span>
                <span className={`limit-tag${l.origin === "eye" ? " by-eye" : ""}`}>{label(limits.origins, l.origin)}</span>
                <span className="limit-file">{l.file}</span>
              </button>
              {open === l.id && (
                <div className="limit-detail">
                  <p>
                    <b>Pourquoi :</b> {l.why}
                  </p>
                  <p>
                    <b>Quand ça coince :</b> {l.reached}
                  </p>
                </div>
              )}
            </li>
          ))}
          {rows.length === 0 && <li className="limit-empty">Aucune limite avec ces filtres.</li>}
        </ol>
        {rows.length > shown && (
          <div className="limit-more">
            <button type="button" className="button-ghost small" onClick={() => { setShown(shown + PAGE); }}>
              Afficher {String(Math.min(PAGE, rows.length - shown))} de plus
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
