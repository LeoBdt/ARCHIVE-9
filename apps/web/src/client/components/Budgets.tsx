import { Link } from "react-router";
import type { BudgetKey, SystemView } from "../api.ts";
import { formatCount, usd } from "../format.ts";
import { PixelIcon, type PixelIconName } from "./PixelIcon.tsx";
import { Tape } from "./Console.tsx";

export const BUDGETS: [BudgetKey, string, PixelIconName][] = [
  ["reply", "Réponses", "send"],
  ["triage", "Tri des messages", "sort"],
  ["analysis", "Analyse des dossiers", "lobes"],
  ["vision", "Images et fichiers", "image"],
  ["voice", "Voix des accueils", "voice"],
  ["web", "Recherche web", "globe"],
];

export const cap = (n: number) => `${n.toFixed(2).replace(".", ",")} $`;

/** Twenty cells, red past 80 %. */
export function CapGauge({ spent, limit }: { spent: number; limit: number }) {
  const share = Math.min(1, spent / Math.max(0.0001, limit));
  const on = Math.round(share * 20);
  const hot = share > 0.8;
  return (
    <span className="cap-gauge" aria-label={`${String(Math.round(share * 100))} % du plafond`}>
      {Array.from({ length: 20 }, (_, i) => (
        <i key={i} className={i < on ? (hot ? "hot" : "on") : undefined} />
      ))}
    </span>
  );
}

const SOURCE = { env: ".env", site: "site", default: ".env vide" } as const;

/** What each daily cap allows on the OpenRouter credit and what was spent over 24 h, one line each, with the calls the pass answered. */
export function BudgetCaps({ budgets, isAdmin }: { budgets: SystemView["budgets"]; isAdmin: boolean }) {
  return (
    <section className="console-unit" aria-labelledby="c-caps">
      <div className="section-head unit-head">
        <Tape id="c-caps">Plafonds OpenRouter</Tape>
        <span className="meta">sur 24 h glissantes, le Token Pass n'y compte pas</span>
        {isAdmin && (
          <Link className="meta push-right" to="/admin">
            Régler dans Admin
          </Link>
        )}
      </div>
      <div className="caps">
        {BUDGETS.map(([key, label, icon]) => {
          const b = budgets.find((x) => x.key === key);
          if (!b) return null;
          const hot = b.spent / Math.max(0.0001, b.inForce) > 0.8;
          return (
            <div key={key} className={`cap-line${hot ? " hot" : ""}`}>
              <PixelIcon name={icon} />
              <span className="cap-name">
                {label} <small>{SOURCE[b.source]}</small>
                {b.passCalls > 0 && <small className="cap-pass">+ {formatCount(b.passCalls)} appels sur le pass</small>}
              </span>
              <b className="cap-amount">
                {usd(b.spent)} <small>/ {cap(b.inForce)}</small>
              </b>
              <CapGauge spent={b.spent} limit={b.inForce} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
