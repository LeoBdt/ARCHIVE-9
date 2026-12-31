import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { getJson, HttpError, postJson, type TesterRow, type TestersView, type TrialsView, type Viewer, type Way } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Switch, Tape } from "../components/Console.tsx";
import { DoorArt } from "../components/DoorArt.tsx";
import { PixelIcon } from "../components/PixelIcon.tsx";
import { ago, when } from "../format.ts";
import { Confirm } from "./Settings.tsx";
import { Soon } from "./Soon.tsx";

// The words and the addresses of these pages come from the server, with the viewer: this code goes to everyone, and says nothing of where the doors lead.

/** Lists show this many, then « Afficher plus », as everywhere on the site. */
const STEP = 8;
const OFF = "off";

/** A door that is an ordinary link: the page behind may only play sound after a real click on one. */
export function WayDoor({ way }: { way: Way }) {
  const content = (
    <>
      <DoorArt scene={way.icon} />
      <b>{way.name}</b>
      <span>{way.text}</span>
      <span className="door-url">{way.href}</span>
    </>
  );
  return way.inside ? (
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
export function Ways({ viewer, door, ways }: { viewer: Viewer; door: Way; ways: Way[] }) {
  return (
    <main className="hub">
      <header className="hub-top">
        <Link to="/" className="button-ghost small" style={{ justifySelf: "start" }}>
          Revenir au hub
        </Link>
        <h1 className="hub-brand">{door.name}</h1>
        <span className="hub-me">
          <Avatar id={viewer.id} name={viewer.name} hash={viewer.avatar} size={24} />
          {viewer.name}
        </span>
      </header>
      <div className={`doors${ways.length === 3 ? " three" : ""}`}>
        {ways.map((way) => (
          <WayDoor key={way.href} way={way} />
        ))}
      </div>
    </main>
  );
}

export function WaysSettings({ viewer, title, back }: { viewer: Viewer; title: string; back: Way | undefined }) {
  const client = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["trials"], queryFn: () => getJson<TrialsView>("/api/settings/trials"), refetchInterval: 30_000 });
  // Taken out while the page was open: it is like any address that doesn't exist.
  if (error instanceof HttpError) return <Soon />;
  return (
    <main className="page cascade">
      <div className="section-head unit-head">
        <h1 className="page-title">{title}</h1>
        {back && (
          <Link to={back.href} className="button-ghost small">
            Revenir au choix
          </Link>
        )}
      </div>
      {data ? (
        <div className="console">
          <StateUnit data={data} />
          <TrialsUnit data={data} />
          {viewer.isOwner && <TestersUnit onSaved={() => void client.invalidateQueries({ queryKey: ["trials"] })} />}
          <LogUnit data={data} />
          <SavesUnit saves={data.saves} />
        </div>
      ) : (
        <div aria-busy="true" />
      )}
    </main>
  );
}

function StateUnit({ data }: { data: TrialsView }) {
  return (
    <section className="console-unit" aria-labelledby="u-state">
      <Tape id="u-state">{data.title}</Tape>
      <div className="trial-top">
        <span className={`lamp${data.running ? "" : " off"}`} aria-hidden="true" />
        <b className="unit-state">{data.state}</b>
        {data.link && (
          <a className="button" href={data.link.href} target="_blank" rel="noopener">
            <PixelIcon name="right" size={12} />
            {data.link.text}
          </a>
        )}
      </div>
      {data.facts.length > 0 && (
        <dl className="trial-facts">
          {data.facts.map((it) => (
            <div key={it.label}>
              <dt>{it.label}</dt>
              <dd>
                {it.href ? (
                  <a href={it.href} target="_blank" rel="noopener noreferrer">
                    {it.value}
                  </a>
                ) : (
                  <span>{it.at ? when(it.at) : it.value}</span>
                )}
                {it.at && <span>{ago(it.at)}</span>}
                {it.share !== undefined && (
                  <span className={`trial-bar${it.share > 0.8 ? " high" : ""}`} aria-hidden="true">
                    {Array.from({ length: 16 }, (_, i) => (
                      <i key={i} className={i < Math.round((it.share ?? 0) * 16) ? "on" : undefined} />
                    ))}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** Applied at the click: nothing here reaches the members. */
function TrialsUnit({ data }: { data: TrialsView }) {
  const client = useQueryClient();
  const [ask, setAsk] = useState<{ text: string; all: "default" | "off" } | null>(null);
  const save = useMutation({
    mutationFn: (change: { id: string; choice: string } | { all: "default" | "off" }) => postJson<TrialsView>("/api/settings/trials", change),
    onSuccess: (view) => {
      client.setQueryData(["trials"], view);
    },
    onError: () => client.invalidateQueries({ queryKey: ["trials"] }),
  });
  const choose = (id: string, choice: string) => {
    if (!save.isPending) save.mutate({ id, choice });
  };
  const nameOf = (it: TrialsView["items"][number], id: string) => it.choices.find((one) => one.id === id)?.name ?? id;
  return (
    <section className="console-unit" aria-labelledby="u-trials">
      <Tape id="u-trials">{data.itemsTitle}</Tape>
      {data.items.length > 0 && (
        <div className="trial-list">
          {data.items.map((it) => {
            const variants = it.choices.filter((one) => one.id !== OFF);
            const on = it.choice !== OFF;
            return (
              <div key={it.id} className="trial-row">
                <Switch
                  on={on}
                  label={it.name}
                  onClick={() => {
                    choose(it.id, on ? OFF : it.first === OFF ? (variants[0]?.id ?? OFF) : it.first);
                  }}
                />
                <div className="trial-what">
                  <b id={`trial-${it.id}`}>{it.name}</b>
                  {it.about && <p>{it.about}</p>}
                  {variants.length > 1 && (
                    <span className="keys" role="radiogroup" aria-labelledby={`trial-${it.id}`}>
                      {variants.map((one) => (
                        <button
                          key={one.id}
                          type="button"
                          role="radio"
                          aria-checked={it.choice === one.id}
                          className={`key${it.choice === one.id ? " on" : ""}`}
                          onClick={() => {
                            if (it.choice !== one.id) choose(it.id, one.id);
                          }}
                        >
                          <i className="led" aria-hidden="true" />
                          {one.name}
                        </button>
                      ))}
                    </span>
                  )}
                  {it.choice !== it.first && <span className="trial-moved">Changé, par défaut : {nameOf(it, it.first)}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="trial-foot">
        <p className="soft small" role="status">
          {save.isError ? "Rien n'a changé : réessaie." : data.says}
        </p>
        {data.items.length > 0 && (
          <>
            <button type="button" className="button-ghost small" disabled={save.isPending || data.items.every((it) => it.choice === it.first)} onClick={() => { setAsk({ text: "Tout remettre par défaut ?", all: "default" }); }}>
              Tout remettre par défaut
            </button>
            <button type="button" className="button-ghost small" disabled={save.isPending || data.items.every((it) => it.choice === OFF)} onClick={() => { setAsk({ text: "Tout éteindre ?", all: "off" }); }}>
              Tout éteindre
            </button>
          </>
        )}
      </div>
      {ask && (
        <Confirm
          text={ask.text}
          onYes={() => {
            save.mutate({ all: ask.all });
          }}
          onClose={() => {
            setAsk(null);
          }}
        />
      )}
    </section>
  );
}

function LogUnit({ data }: { data: TrialsView }) {
  const [shown, setShown] = useState(STEP);
  return (
    <section className="console-unit w4" aria-labelledby="u-log">
      <Tape id="u-log">{data.logTitle}</Tape>
      {data.log.length === 0 ? (
        <p className="soft small">Aucun changement pour l'instant.</p>
      ) : (
        <ul className="plain trial-log">
          {data.log.slice(0, shown).map((it, i) => (
            <li key={`${it.at}-${String(i)}`}>
              <time dateTime={it.at}>{when(it.at)}</time>
              <span>{it.by ?? "Quelqu'un"}</span>
              <span>
                <b>{it.what}</b> : {it.from && (
                  <>
                    {it.from} <PixelIcon name="arrow" size={11} label="devient" />{" "}
                  </>
                )}
                <b>{it.to}</b>
              </span>
            </li>
          ))}
        </ul>
      )}
      {data.log.length > shown && <More onClick={() => { setShown(shown + STEP); }} />}
    </section>
  );
}

function More({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="button-ghost small" style={{ alignSelf: "flex-start" }} onClick={onClick}>
      Afficher plus
    </button>
  );
}

function savedNames(prefix: string): string[] {
  try {
    return prefix ? Object.keys(localStorage).filter((name) => name.startsWith(prefix)) : [];
  } catch {
    return [];
  }
}

/** What the page behind the door saved in this browser: under its own prefix, so nothing else goes with it. */
function SavesUnit({ saves }: { saves: TrialsView["saves"] }) {
  const [ask, setAsk] = useState(false);
  const [done, setDone] = useState(false);
  const any = savedNames(saves.prefix).length > 0;
  return (
    <section className="console-unit w2" aria-labelledby="u-saves">
      <Tape id="u-saves">{saves.title}</Tape>
      <p className="soft small" style={{ margin: 0 }}>{saves.text}</p>
      <p className="soft small" role="status" style={{ margin: 0 }}>{any ? saves.before : done ? saves.done : saves.none}</p>
      <button type="button" className="button-ghost small" style={{ alignSelf: "flex-start" }} disabled={!any} onClick={() => { setAsk(true); }}>
        {saves.button}
      </button>
      {ask && (
        <Confirm
          text={saves.ask}
          onYes={() => {
            for (const name of savedNames(saves.prefix)) localStorage.removeItem(name);
            setDone(true);
          }}
          onClose={() => {
            setAsk(false);
          }}
        />
      )}
    </section>
  );
}

/** Who may enter, and how far: the owner's alone. */
function TestersUnit({ onSaved }: { onSaved: () => void }) {
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ["testers"], queryFn: () => getJson<TestersView>("/api/settings/trials/people"), refetchInterval: 30_000 });
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(STEP);
  const [ask, setAsk] = useState<{ text: string; id: string; level: string | null } | null>(null);
  const save = useMutation({
    mutationFn: ({ id, level }: { id: string; level: string | null }) => postJson<TestersView>("/api/settings/trials/people", { id, level }),
    onSuccess: (view) => {
      client.setQueryData(["testers"], view);
      onSaved();
    },
    onError: () => client.invalidateQueries({ queryKey: ["testers"] }),
  });
  if (!data) return <div aria-busy="true" />;
  const needle = q.trim().toLowerCase();
  const inside = data.people.filter((it) => it.level !== null);
  const others = data.people.filter((it) => it.level === null && (!needle || [it.name, it.username ?? "", it.id].some((v) => v.toLowerCase().includes(needle))));
  const handle = (it: TesterRow) => (it.here ? `@${it.username ?? ""}` : "N'est plus sur le serveur");
  return (
    <section className="console-unit" aria-labelledby="u-testers">
      <Tape id="u-testers">{data.title}</Tape>
      {inside.length === 0 ? (
        <p className="soft small">Personne d'autre que le propriétaire.</p>
      ) : (
        <ul className="plain trial-list">
          {inside.map((it) => (
            <li key={it.id} className="tester-row">
              <Avatar id={it.id} name={it.name} hash={it.avatar} size={40} />
              <span className="tester-who">
                <b>{it.name}</b>
                <span>{handle(it)}</span>
                <span>{it.since ? `Accès donné ${when(it.since)}${it.by ? ` par ${it.by}` : ""}` : "Accès donné avant que le site en garde la date"}</span>
                <span>{it.opened ? `Dernière ouverture ${when(it.opened)}` : "Aucune ouverture notée"}</span>
              </span>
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
                      if (it.level !== level.id) setAsk({ text: `${it.name} ${level.name} ?`, id: it.id, level: level.id });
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
        <h2 id="testers-others" style={{ fontSize: 15 }}>
          Les autres membres
        </h2>
        <label htmlFor="testers-q" className="sr-only">
          Chercher un membre
        </label>
        <input
          id="testers-q"
          type="search"
          className="search px-dim push-right"
          placeholder="Chercher un membre"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setShown(STEP);
          }}
        />
      </div>
      <ul className="plain trial-others" aria-labelledby="testers-others">
        {others.slice(0, shown).map((it) => (
          <li key={it.id}>
            <Avatar id={it.id} name={it.name} hash={it.avatar} size={32} />
            <span className="tester-who">
              <b>{it.name}</b>
              <span>{handle(it)}</span>
            </span>
            <button type="button" className="button-ghost small" onClick={() => { setAsk({ text: `Laisser entrer ${it.name} ?`, id: it.id, level: data.levels[0]?.id ?? null }); }}>
              Laisser entrer
            </button>
          </li>
        ))}
      </ul>
      {others.length === 0 && <p className="soft small">{needle ? "Personne à ce nom." : "Tout le monde est déjà entré."}</p>}
      {others.length > shown && <More onClick={() => { setShown(shown + STEP); }} />}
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
