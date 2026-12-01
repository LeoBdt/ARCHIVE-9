import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { getJson, type Home as HomeData, type Viewer } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Counter } from "../components/Counter.tsx";
import { SearchBox } from "../components/Shell.tsx";
import { navFor } from "../nav.ts";
import { Sprite } from "../components/Sprite.tsx";
import { tilt } from "../archive.ts";
import { affinitySegments, clock, FEED_KINDS, formatCount, greeting, TIME_ZONE, when } from "../format.ts";

export function Segments({ lit, kind = "aff" }: { lit: number; kind?: "aff" | "trust" }) {
  return (
    <div className={`segments ${kind}`} aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} className={i < lit ? "on" : undefined} />
      ))}
    </div>
  );
}

const SOURCE_NAMES = { midday: "réflexion de midi", reflection: "réflexion du soir", rollback: "retour en arrière", initial: "première prise de conscience" };

const KINDS = { triggered: "MOTS", permanent: "TOUJOURS", temporary: "TEMPORAIRE" };

export function Home({ viewer }: { viewer: Viewer }) {
  const { data, error } = useQuery({ queryKey: ["home"], queryFn: () => getJson<HomeData>("/api/home"), refetchInterval: 60_000 });
  if (error) return <main className="page"><p className="error">Le noyau ne répond pas. Réessaie dans un instant.</p></main>;
  if (!data) return <main className="page" aria-busy="true" />;

  const [name = "", sha = ""] = (data.version?.label ?? "").split(" ");
  const feed = data.version
    ? [...data.feed, { at: data.version.startedAt, kind: "system" as const, text: `Je renais sous le nom ${name}.` }].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 7)
    : data.feed.slice(0, 7);

  return (
    <main className="page cascade warm">
      <SearchBox className="mobile-search" id="search-mobile" groups={navFor(viewer)} />

      <section aria-label="État d'ARCHIVE-9" className="px desk-hero">
        <div className="esprit-me">
          <Sprite asleep={data.paused} mood={data.icon} cell={10} />
          <div className="state" style={{ color: data.paused ? "var(--faint)" : "var(--green)" }}>
            <i style={{ background: data.paused ? "var(--faint)" : "var(--green)" }} />
            {data.paused ? "EN VEILLE" : "EN LIGNE"}
          </div>
        </div>
        <div className="esprit-now">
          <h1 className="type-in desk-hello">
            Je vous archive.
            <br />
            <span>
              {greeting(new Date(), TIME_ZONE)}, {viewer.name}.
            </span>
          </h1>
          {data.paused && <div className="bubble px-red">En veille. J'écoute quand même.</div>}
          {data.status && (
            <div className="thought">
              <span className="label small">Mon statut Discord</span>
              <p>« {data.status} »</p>
              {data.statusAt && <span className="thought-meta">écrit {when(data.statusAt)}</span>}
            </div>
          )}
          {data.mood && (
            <p className="esprit-status">
              <span className="label small">Mon humeur</span> {data.mood}
              {data.moodAt && data.moodSource && (
                <span className="meta">
                  {" "}
                  · {SOURCE_NAMES[data.moodSource]}, {when(data.moodAt)}
                </span>
              )}
            </p>
          )}
          {data.version && (
            <span className="meta">
              version {name} <span className="mono-faint">{sha}</span> · en ligne depuis {when(data.version.startedAt)}
            </span>
          )}
        </div>
        <div className="counters">
          <Counter value={data.counts.messages} label="messages lus" />
          <Counter value={data.counts.facts} label="fragments retenus" />
          <Counter value={data.counts.dossiers} label="dossiers ouverts" />
          <Counter value={data.counts.skills} label="skills apprises" />
        </div>
      </section>

      <div className="desk-row">
        <section aria-labelledby="dossiers" className="warm-block">
          <div className="section-head">
            <h2 id="dossiers">Les dossiers que je consulte le plus</h2>
            <Link to="/dossiers" style={{ fontSize: 14 }}>
              Tous les dossiers →
            </Link>
          </div>
          {data.closest.length === 0 ? (
            <p className="empty">Aucun dossier pour l'instant. Parlez-moi.</p>
          ) : (
            <ul className="plain folders">
              {data.closest.map((m) => (
                <li key={m.id}>
                  <Link to={`/dossiers/${m.id}`} className="folder" style={tilt(m.name, 1.2)}>
                    <span className="folder-tab">DOSSIER N°{m.id}</span>
                    <span className="folder-label">
                      <Avatar id={m.id} name={m.name} hash={m.avatar} size={36} />
                      <span className="stack-4">
                        <b>{m.name}</b>
                        <span className="ink-meta">{m.isBot ? `bot · ${formatCount(m.messages)} messages` : `${formatCount(m.messages)} messages · ${formatCount(m.facts)} fragments`}</span>
                      </span>
                    </span>
                    <span className="folder-note">{m.tagline ? `« ${m.tagline} »` : "Dossier en cours de rédaction."}</span>
                    <span className="folder-bar">
                      <span className="ink-meta">affinité</span>
                      <Segments lit={affinitySegments(m.affinity)} />
                      <span className="sr-only">{`affinité ${String(m.affinity)}, de −50 à 50`}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="live" className="warm-block">
          <div className="section-head">
            <h2 id="live">En direct</h2>
            <span className="live-dot">
              <i className="cursor" /> flux ouvert
            </span>
          </div>
          <div className="receipt">
            <span className="receipt-head">ARCHIVE-9 · {clock(new Date().toISOString(), TIME_ZONE)}</span>
            {feed.length === 0 ? (
              <p className="ink-meta">Rien pour l'instant. J'écoute.</p>
            ) : (
              <ol className="plain">
                {feed.map((item, i) => {
                  const kind = FEED_KINDS[item.kind];
                  return (
                    <li key={`${item.at}-${String(i)}`}>
                      <time dateTime={item.at}>{clock(item.at, TIME_ZONE)}</time>
                      <span className="receipt-kind" data-kind={item.kind}>
                        {kind.label}
                      </span>
                      <span>{item.text}</span>
                    </li>
                  );
                })}
              </ol>
            )}
            <Link to="/journal" className="ink-link">
              Tout le journal →
            </Link>
          </div>
        </section>
      </div>

      <section aria-labelledby="skills" className="warm-block">
        <div className="section-head">
          <h2 id="skills">Ce qu'on m'a appris</h2>
          <Link to="/skills" style={{ fontSize: 14 }}>
            Toutes les skills →
          </Link>
        </div>
        {data.skills.length === 0 ? (
          <p className="empty">Personne ne m'a encore rien appris. Demande-moi, en me mentionnant, ou sur la page Skills.</p>
        ) : (
          <ul className="plain library compact">
            {data.skills.map((k) => {
              const kind = k.expiresAt ? "temporary" : k.kind;
              return (
                <li key={k.name}>
                  <Link to={`/skills?q=${encodeURIComponent(k.name)}`} className={`library-card link ${kind}`} style={tilt(k.name, 1)}>
                    <span className="card-kind">{KINDS[kind]}</span>
                    <h3 className="library-title">{k.name}</h3>
                    <p>{k.rule}</p>
                    <span className="ink-meta">
                      par <b>{k.author ?? "un ancien membre"}</b> · servie {formatCount(k.uses)} fois
                      {k.expiresAt ? ` · jusqu'à ${clock(k.expiresAt, TIME_ZONE)}` : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
