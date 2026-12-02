import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { getJson, type Relations as RelationsData } from "../api.ts";
import { signed, tilt } from "../archive.ts";
import { Avatar } from "../components/Avatar.tsx";
import { usePageSections } from "../components/Shell.tsx";
import { Scroller } from "../components/Scroller.tsx";
import { SourceSheet } from "../components/Source.tsx";
import { Tip } from "../components/Tip.tsx";
import { when } from "../format.ts";

type Person = RelationsData["people"][number];

/** 0 to 100: affinity (−50…50) and trust (0…50) put on the same footing. */
export const closeness = (p: { affinity: number; trust: number }) => Math.round((p.affinity + 50 + p.trust * 2) / 2);
const MEDALS = ["var(--gold)", "var(--silver)", "var(--bronze)"];

function Medal({ rank, size = 16 }: { rank: number; size?: number }) {
  return (
    <span className="medal" style={{ background: MEDALS[rank], width: size, height: size, fontSize: Math.round(size * 0.55) }} aria-label={`${String(rank + 1)}e`}>
      {rank + 1}
    </span>
  );
}

/** The range the map shows: the values there are, a little room around, within the real bounds. */
function span(values: number[], floor: number, ceil: number, keep?: number): [number, number] {
  const all = keep === undefined ? values : [...values, keep];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pad = Math.max(2, (hi - lo) * 0.12);
  return [Math.max(floor, Math.floor(lo - pad)), Math.min(ceil, Math.ceil(hi + pad))];
}

function RelationMap({ people, ranked }: { people: Person[]; ranked: Person[] }) {
  const navigate = useNavigate();
  const [hover, setHover] = useState<Person | null>(null);
  const [aLo, aHi] = span(people.map((p) => p.affinity), -50, 50, 0);
  const [tLo, tHi] = span(people.map((p) => p.trust), 0, 50);
  const x = (a: number) => ((a - aLo) / Math.max(1, aHi - aLo)) * 100;
  const y = (t: number) => 100 - ((t - tLo) / Math.max(1, tHi - tLo)) * 100;
  return (
    <div className="map-wrap">
      <div className="map-y" aria-hidden="true">
        <span>{tLo}</span>
        <b>CONFIANCE ↑</b>
        <span>{tHi}</span>
      </div>
      <div className="map" role="group" aria-label={`Carte : affinité de ${signed(aLo)} à ${signed(aHi)} à l'horizontale, confiance de ${String(tLo)} à ${String(tHi)} à la verticale`}>
        {tLo < 25 && tHi > 25 && <div className="map-axis-x" style={{ top: `${String(y(25))}%` }} />}
        <div className="map-axis-y" style={{ left: `${String(x(0))}%` }} />
        <span className="map-corner tl">Respectés à distance</span>
        <span className="map-corner tr">Proches</span>
        <span className="map-corner bl">Sous surveillance</span>
        <span className="map-corner br">Sympas, pas fiables</span>
        {people.map((p) => {
          const rank = ranked.indexOf(p);
          return (
            <button
              key={p.id}
              type="button"
              className="map-dot"
              style={{ left: `${String(x(p.affinity))}%`, top: `${String(y(p.trust))}%` }}
              aria-label={`${p.name} : affinité ${signed(p.affinity)}, confiance ${String(p.trust)}`}
              onPointerEnter={() => {
                setHover(p);
              }}
              onFocus={() => {
                setHover(p);
              }}
              onPointerLeave={() => {
                setHover(null);
              }}
              onBlur={() => {
                setHover(null);
              }}
              onClick={() => {
                void navigate(`/dossiers/${p.id}`);
              }}
            >
              <Avatar id={p.id} name={p.name} hash={p.avatar} size={30} />
              {rank >= 0 && rank < 3 && <Medal rank={rank} />}
            </button>
          );
        })}
        {hover && (
          <Tip x={x(hover.affinity) / 100} y={y(hover.trust) / 100} gap={22}>
            <b>{hover.name}</b>
            <span style={{ color: "var(--red-soft)" }}>affinité {signed(hover.affinity)}</span>
            <span style={{ color: "var(--blue)" }}>confiance {hover.trust}</span>
          </Tip>
        )}
      </div>
      <span />
      <div className="map-x" aria-hidden="true">
        <span>{signed(aLo)}</span>
        <b>AFFINITÉ →</b>
        <span>{signed(aHi)}</span>
      </div>
    </div>
  );
}

const SECTIONS: [string, string][] = [
  ["proches", "Mes trois plus proches"],
  ["semaine", "Cette semaine"],
  ["carte", "La carte"],
  ["tous", "Tout le monde"],
];
const PLACES = ["1ER", "2E", "3E"];
const PLACE_INKS = ["#8a6100", "#4f5662", "#8a4f22"];

/** Ten pixels of closeness, in ink. */
function Closeness({ value }: { value: number }) {
  const lit = Math.round(value / 10);
  return (
    <span className="ink-segments" aria-label={`proximité ${String(value)} sur 100`}>
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} className={i < lit ? "on" : undefined} />
      ))}
    </span>
  );
}

export function Relations() {
  const { data } = useQuery({ queryKey: ["relations"], queryFn: () => getJson<RelationsData>("/api/relations"), refetchInterval: 60_000 });
  const [source, setSource] = useState<string | null>(null);
  usePageSections(data ? SECTIONS : []);
  if (!data) return <main className="page" aria-busy="true" />;
  const ranked = [...data.people].filter((p) => !p.isBot).sort((a, b) => closeness(b) - closeness(a));

  return (
    <main className="page cascade warm">
      <div className="stack-12">
        <h1 className="page-title">Ce que je pense de vous</h1>
        <div className="defs">
          <span>
            <b style={{ color: "var(--red)" }}>AFFINITÉ</b> comment vous me traitez
          </span>
          <span>
            <b style={{ color: "var(--blue)" }}>CONFIANCE</b> ce que je crois de ce que vous dites
          </span>
        </div>
      </div>

      <div className="rel-top">
        {ranked.length > 0 && (
          <section id="proches" aria-labelledby="h-proches" className="warm-block">
            <h2 id="h-proches">Mes trois plus proches</h2>
            <ul className="plain polaroids">
              {ranked.slice(0, 3).map((p, i) => (
                <li key={p.id}>
                  <Link to={`/dossiers/${p.id}`} className="polaroid" style={tilt(p.name, 2.5)}>
                    <i className="pin" aria-hidden="true" />
                    <span className="polaroid-photo">
                      <Avatar id={p.id} name={p.name} hash={p.avatar} size={96} />
                    </span>
                    <span className="polaroid-name">{p.name}</span>
                    <span className="polaroid-stats">
                      <span className="ink-aff">affinité {signed(p.affinity)}</span>
                      <span className="ink-trust">confiance {p.trust}</span>
                    </span>
                    {p.feeling && <span className="ink-meta">« {p.feeling} »</span>}
                    <span className="stamp polaroid-place" style={{ color: PLACE_INKS[i] }}>
                      {PLACES[i]}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section id="semaine" aria-labelledby="h-semaine" className="warm-block">
          <h2 id="h-semaine">Cette semaine</h2>
          {data.moves.length === 0 ? (
            <p className="empty">Rien n'a bougé.</p>
          ) : (
            <Scroller axis="y" className="slips" label="Faire défiler la semaine">
              {data.moves.map((m, i) => (
                <li key={i} className="slip" style={tilt(m.reason, 0.8)}>
                  <div className="slip-stub">
                    <time dateTime={m.createdAt}>{when(m.createdAt)}</time>
                  </div>
                  <div className="slip-body">
                    <div className="row-wrap">
                      <Link to={`/dossiers/${m.memberId}`} className="slip-name">
                        {m.name}
                      </Link>
                      {m.affinityDelta !== 0 && <span className="ink-stamp aff">affinité {signed(m.affinityDelta)}</span>}
                      {m.trustDelta !== 0 && <span className="ink-stamp trust">confiance {signed(m.trustDelta)}</span>}
                    </div>
                    <p>{m.reason}</p>
                    {m.sourceMessageId ? (
                      <button type="button" className="ink-link" onClick={() => { setSource(m.sourceMessageId); }}>
                        Voir le message
                      </button>
                    ) : (
                      <span className="ink-meta">sans message précis</span>
                    )}
                  </div>
                </li>
              ))}
            </Scroller>
          )}
        </section>
      </div>

      <section id="carte" aria-labelledby="h-carte" className="warm-block">
        <h2 id="h-carte">La carte</h2>
        <div className="graph-paper">{data.people.length === 0 ? <p className="empty">Personne encore.</p> : <RelationMap people={data.people} ranked={ranked} />}</div>
      </section>

      <section id="tous" aria-labelledby="h-tous" className="warm-block">
        <h2 id="h-tous">Tout le monde</h2>
        <div className="ledger">
          <table className="data">
            <thead>
              <tr>
                <th>Rang</th>
                <th>Dossier</th>
                <th>Affinité</th>
                <th>Confiance</th>
                <th>Proximité</th>
                <th>7 jours</th>
                <th>Ressenti</th>
              </tr>
            </thead>
            <tbody>
              {[...ranked, ...data.people.filter((p) => p.isBot)].map((p, i) => (
                <tr key={p.id}>
                  <td>{p.isBot ? "bot" : i < 3 ? <Medal rank={i} /> : i + 1}</td>
                  <td>
                    <Link to={`/dossiers/${p.id}`} className="ledger-who">
                      <Avatar id={p.id} name={p.name} hash={p.avatar} size={24} />
                      {p.name}
                    </Link>
                  </td>
                  <td className="ink-aff">{signed(p.affinity)}</td>
                  <td className="ink-trust">{p.trust}</td>
                  <td>
                    <Closeness value={closeness(p)} />
                  </td>
                  <td>
                    {signed(p.week)} / {signed(p.weekTrust)}
                  </td>
                  <td className="wrap">{p.feeling ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {source && (
        <SourceSheet
          messageId={source}
          title="Ce qui l'a fait bouger"
          onClose={() => {
            setSource(null);
          }}
        />
      )}
    </main>
  );
}
