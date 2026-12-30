import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { getJson, HttpError, postJson, type TesterRow, type TestersView, type TrialsView, type Viewer, type Way } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Tape } from "../components/Console.tsx";
import { PixelIcon } from "../components/PixelIcon.tsx";
import { Confirm } from "./Settings.tsx";
import { Soon } from "./Soon.tsx";

// The words of these pages come from the server, with the viewer: this code goes to everyone, and says nothing of where the doors lead.

/** A door that is an ordinary link: the page behind may only play sound after a real click on one. */
export function WayDoor({ way, inside = false }: { way: Way; inside?: boolean }) {
  const content = (
    <>
      <span className="door-art" aria-hidden="true">
        <PixelIcon name={way.icon} size={112} />
      </span>
      <b>{way.name}</b>
      <span>{way.text}</span>
      <span className="door-url">{way.href}</span>
    </>
  );
  return inside ? (
    <Link to={way.href} className="door door-way">
      {content}
    </Link>
  ) : (
    <a href={way.href} className="door door-way">
      {content}
    </a>
  );
}

/** Behind the hub's third door, for those who have a choice. */
export function Ways({ viewer, game }: { viewer: Viewer; game: { door: Way; ways: Way[] } }) {
  return (
    <main className="hub">
      <header className="hub-top">
        <Link to="/" className="button-ghost small" style={{ justifySelf: "start" }}>
          Revenir au hub
        </Link>
        <h1 className="hub-brand">{game.door.name}</h1>
        <span className="hub-me">
          <Avatar id={viewer.id} name={viewer.name} hash={viewer.avatar} size={24} />
          {viewer.name}
        </span>
      </header>
      <div className={`doors${game.ways.length === 3 ? " three" : ""}`}>
        {game.ways.map((way) => (
          <WayDoor key={way.href} way={way} inside={way.href.startsWith("/portes")} />
        ))}
      </div>
    </main>
  );
}

export function WaysSettings({ viewer, title }: { viewer: Viewer; title: string }) {
  return (
    <main className="page cascade">
      <h1 className="page-title">{title}</h1>
      <div className="console">
        <TrialsUnit />
        {viewer.isOwner && <TestersUnit />}
      </div>
    </main>
  );
}

/** Applied at the click: nothing here reaches the members. */
function TrialsUnit() {
  const client = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["trials"], queryFn: () => getJson<TrialsView>("/api/settings/trials") });
  const save = useMutation({
    mutationFn: (change: { id: string; choice: string }) => postJson<TrialsView>("/api/settings/trials", change),
    onSuccess: (view) => {
      client.setQueryData(["trials"], view);
    },
    onError: () => client.invalidateQueries({ queryKey: ["trials"] }),
  });
  // Taken out while the page was open: it is like any address that doesn't exist.
  if (error instanceof HttpError) return <Soon />;
  if (!data) return <div aria-busy="true" />;
  return (
    <section className="console-unit" aria-labelledby="u-trials">
      <div className="section-head unit-head">
        <Tape id="u-trials">{data.title}</Tape>
        <span className={`lamp small${data.running ? "" : " off"}`} aria-hidden="true" />
        {data.version && <span className="meta strong">{data.version}</span>}
        {data.link && (
          <a className="button-ghost small push-right" href={data.link.href} target="_blank" rel="noopener">
            {data.link.text}
          </a>
        )}
      </div>
      {data.items.length > 0 && (
        <div className="trial-list">
          {data.items.map((it) => (
            <div key={it.id} className="trial-row">
              <span className="cap-name" id={`trial-${it.id}`}>
                {it.name}
              </span>
              <span className="keys" role="radiogroup" aria-labelledby={`trial-${it.id}`}>
                {it.choices.map((one) => (
                  <button
                    key={one.id}
                    type="button"
                    role="radio"
                    aria-checked={it.choice === one.id}
                    className={`key${it.choice === one.id ? " on" : ""}`}
                    disabled={save.isPending}
                    onClick={() => {
                      if (it.choice !== one.id) save.mutate({ id: it.id, choice: one.id });
                    }}
                  >
                    <i className="led" aria-hidden="true" />
                    {one.name}
                  </button>
                ))}
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="soft small" role="status">
        {save.isError ? "Rien n'a changé : réessaie." : data.says}
      </p>
    </section>
  );
}

/** Who may enter, and how far: the owner's alone. */
function TestersUnit() {
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ["testers"], queryFn: () => getJson<TestersView>("/api/settings/trials/people") });
  const [q, setQ] = useState("");
  const [ask, setAsk] = useState<{ text: string; id: string; level: string | null } | null>(null);
  const save = useMutation({
    mutationFn: ({ id, level }: { id: string; level: string | null }) => postJson<TestersView>("/api/settings/trials/people", { id, level }),
    onSuccess: (view) => {
      client.setQueryData(["testers"], view);
    },
    onError: () => client.invalidateQueries({ queryKey: ["testers"] }),
  });
  if (!data) return <div aria-busy="true" />;
  const needle = q.trim().toLowerCase();
  const inside = data.people.filter((it) => it.level !== null);
  const others = data.people.filter((it) => it.level === null && (!needle || [it.name, it.username ?? "", it.id].some((v) => v.toLowerCase().includes(needle))));
  const who = (it: TesterRow) => (
    <>
      <Avatar id={it.id} name={it.name} hash={it.avatar} size={32} />
      <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
        <span>{it.name}</span>
        <span className="meta">{it.here ? `@${it.username ?? ""}` : "N'est plus sur le serveur"}</span>
      </span>
    </>
  );
  return (
    <section className="console-unit" aria-labelledby="u-testers">
      <Tape id="u-testers">{data.title}</Tape>
      {inside.length === 0 ? (
        <p className="empty">Personne d'autre que le propriétaire.</p>
      ) : (
        <ul className="plain trial-list">
          {inside.map((it) => (
            <li key={it.id} className="tester-row">
              {who(it)}
              <span className="keys" role="radiogroup" aria-label={`Accès de ${it.name}`}>
                {data.levels.map((level) => (
                  <button
                    key={level.id}
                    type="button"
                    role="radio"
                    aria-checked={it.level === level.id}
                    className={`key${it.level === level.id ? " on" : ""}`}
                    disabled={!it.here}
                    onClick={() => {
                      if (it.level !== level.id) setAsk({ text: `Donner à ${it.name} : ${level.name} ?`, id: it.id, level: level.id });
                    }}
                  >
                    <i className="led" aria-hidden="true" />
                    {level.name}
                  </button>
                ))}
              </span>
              <button type="button" className="button-ghost small" onClick={() => { setAsk({ text: `Retirer l'accès de ${it.name} ?`, id: it.id, level: null }); }}>
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
      {save.isError && (
        <p className="soft small" role="status">
          Rien n'a changé : réessaie.
        </p>
      )}
      <div className="section-head unit-head">
        <h2 id="testers-others">Les autres membres</h2>
        <label htmlFor="testers-q" className="sr-only">
          Chercher un membre
        </label>
        <input
          id="testers-q"
          type="search"
          className="search px-dim push-right"
          placeholder="Chercher un membre…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
          }}
        />
      </div>
      <ul className="plain scroll-box access-list" aria-labelledby="testers-others">
        {others.map((it) => (
          <li key={it.id} className="access-row">
            {who(it)}
            <button type="button" className="button-ghost small" onClick={() => { setAsk({ text: `Laisser entrer ${it.name} ?`, id: it.id, level: data.levels[0]?.id ?? null }); }}>
              Laisser entrer
            </button>
          </li>
        ))}
      </ul>
      {ask && (
        <Confirm
          text={ask.text}
          onYes={() => {
            save.mutate({ id: ask.id, level: ask.level });
          }}
          onClose={() => {
            setAsk(null);
          }}
        />
      )}
    </section>
  );
}
