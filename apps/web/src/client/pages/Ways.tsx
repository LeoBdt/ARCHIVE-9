import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import "../ways.css";
import { getJson, HttpError, postJson, type TesterRow, type TestersView, type TrialsView, type Viewer, type Way } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Switch } from "../components/Console.tsx";
import { DoorArt } from "../components/DoorArt.tsx";
import { PixelIcon } from "../components/PixelIcon.tsx";
import { ago, when } from "../format.ts";
import { Confirm } from "./Settings.tsx";
import { Soon } from "./Soon.tsx";

// The words and the addresses of these pages come from the server, with the viewer: this code goes to everyone, and says nothing of where the doors lead.

/** Lists show this many, then « Afficher plus », as everywhere on the site. The members come three on a line. */
const STEP = 6;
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
    <main className="page cascade ws">
      <div className="ws-title">
        <h1 className="page-title">{title}</h1>
        {back && (
          <Link to={back.href} className="button-ghost small">
            Revenir au choix
          </Link>
        )}
      </div>
      {data ? (
        <>
          <State data={data} />
          <div className="ws-cols">
            <div className="ws-col">
              {/* With nothing running, or nothing it can tell, the state above has said it all. */}
              {data.version && <Trials data={data} />}
              {viewer.isOwner && <Testers onSaved={() => void client.invalidateQueries({ queryKey: ["trials"] })} />}
            </div>
            <div className="ws-col">
              <Log data={data} />
              <Saves saves={data.saves} />
            </div>
          </div>
        </>
      ) : (
        <div aria-busy="true" />
      )}
    </main>
  );
}

function Part({ id, title, count, children }: { id: string; title: string; count?: string | undefined; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="ws-head">
        <h2 id={id}>{title}</h2>
        {count && <span>{count}</span>}
      </div>
      <div className="ws-panel">{children}</div>
    </section>
  );
}

interface Choice {
  id: string;
  /** On the button, and in full where there is room for it. */
  short: string;
  name: string;
}

/** One control for one choice among a few. */
function Segments({ label, choices, value, disabled = false, onPick, onHint }: { label: string; choices: Choice[]; value: string | null; disabled?: boolean; onPick: (id: string) => void; onHint?: (id: string | null) => void }) {
  return (
    <span
      className="ws-seg"
      role="radiogroup"
      aria-label={label}
      onPointerLeave={() => onHint?.(null)}
    >
      {choices.map((it) => (
        <button
          key={it.id}
          type="button"
          role="radio"
          aria-checked={it.id === value}
          aria-label={it.name}
          className={it.id === OFF ? "none" : undefined}
          disabled={disabled}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") onHint?.(it.id);
          }}
          onFocus={(e) => {
            if (e.currentTarget.matches(":focus-visible")) onHint?.(it.id);
          }}
          onBlur={() => onHint?.(null)}
          onClick={() => {
            if (it.id !== value) onPick(it.id);
          }}
        >
          {it.short}
        </button>
      ))}
    </span>
  );
}

function State({ data }: { data: TrialsView }) {
  return (
    <section className="ws-state" aria-label={data.state}>
      <DoorArt scene="wrench" />
      <div className="ws-now">
        <span className="ws-lamp">
          <i className={`lamp${data.running ? "" : " off"}`} aria-hidden="true" />
          <b>{data.state}</b>
        </span>
        {data.version ? (
          <span>
            Version{" "}
            {data.version.href ? (
              <a href={data.version.href} target="_blank" rel="noopener noreferrer">
                {data.version.name}
              </a>
            ) : (
              data.version.name
            )}
          </span>
        ) : (
          <span>{data.says}</span>
        )}
      </div>
      {data.link && (
        <a className="button ws-play" href={data.link.href} target="_blank" rel="noopener">
          {data.link.text}
        </a>
      )}
      {data.facts.length > 0 && (
        <ul className="plain ws-facts">
          {data.facts.map((it) => (
            <li key={it.label}>
              <b>
                {it.at ? ago(it.at) : it.value}
                {it.share !== undefined && (
                  <i className={`ws-meter${it.share > 0.8 ? " high" : ""}`} aria-hidden="true">
                    <i style={{ width: `${String(Math.round(it.share * 100))}%` }} />
                  </i>
                )}
              </b>
              <span>{it.at ? `${it.label} ${when(it.at)}` : it.label}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** « A, la lettre à porter » is « A » on its button when they are all written that way. */
function shortNames(choices: { id: string; name: string }[]): Choice[] {
  const letters = choices.map((it) => /^(\S{1,2}), /.exec(it.name)?.[1]);
  return choices.map((it, i) => ({ ...it, short: letters.every(Boolean) ? (letters[i] ?? it.name) : it.name }));
}

/** Applied at the click: nothing here reaches the members. */
function Trials({ data }: { data: TrialsView }) {
  const client = useQueryClient();
  const [ask, setAsk] = useState<{ text: string; all: "default" | "off" } | null>(null);
  const save = useMutation({
    mutationFn: (change: { id: string; choice: string } | { all: "default" | "off" }) => postJson<TrialsView>("/api/settings/trials", change),
    onSuccess: (view) => {
      client.setQueryData(["trials"], view);
    },
    onError: () => client.invalidateQueries({ queryKey: ["trials"] }),
  });
  // Shown at the click, before the site has answered.
  const items = data.items.map((it) => (save.isPending && "id" in save.variables && save.variables.id === it.id ? { ...it, choice: save.variables.choice } : it));
  const on = items.filter((it) => it.choice !== OFF).length;
  return (
    <Part id="ws-trials" title={data.itemsTitle} count={items.length ? `${String(on)} sur ${String(items.length)}` : undefined}>
      {items.map((it) => (
        <TrialRow
          key={it.id}
          it={it}
          onPick={(choice) => {
            if (!save.isPending) save.mutate({ id: it.id, choice });
          }}
        />
      ))}
      <div className="ws-foot">
        <p role="status">{save.isError ? "Rien n'a changé : réessaie." : data.says}</p>
        {items.length > 0 && (
          <>
            <button type="button" className="button-ghost small" disabled={save.isPending || items.every((it) => it.choice === it.first)} onClick={() => { setAsk({ text: "Tout remettre par défaut ?", all: "default" }); }}>
              Tout remettre par défaut
            </button>
            <button type="button" className="button-ghost small" disabled={save.isPending || on === 0} onClick={() => { setAsk({ text: "Tout éteindre ?", all: "off" }); }}>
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
    </Part>
  );
}

function TrialRow({ it, onPick }: { it: TrialsView["items"][number]; onPick: (choice: string) => void }) {
  const [hint, setHint] = useState<string | null>(null);
  const variants = shortNames(it.choices.filter((one) => one.id !== OFF));
  const choices: Choice[] = [...it.choices.filter((one) => one.id === OFF).map((one) => ({ ...one, short: one.name })), ...variants];
  const lettered = variants.some((one) => one.short !== one.name);
  const [only] = variants;
  const first = choices.find((one) => one.id === it.first);
  const changed = it.choice !== it.first;
  return (
    <div className={`ws-row${changed ? " changed" : ""}`}>
      <div className="ws-text">
        <span className="ws-name">
          <b>{it.name}</b>
          {changed && first && (
            <button type="button" className="ws-back" title={`Par défaut : ${first.name}`} onClick={() => { onPick(it.first); }}>
              Remettre « {first.short} »
            </button>
          )}
        </span>
        {it.about && <span>{it.about}</span>}
        {/* The letters say nothing by themselves: the one chosen in full, or the one pointed at. */}
        {lettered && <span className="ws-chosen">{choices.find((one) => one.id === (hint ?? it.choice))?.name}</span>}
      </div>
      {variants.length > 1 ? (
        <Segments label={it.name} choices={choices} value={it.choice} onPick={onPick} onHint={setHint} />
      ) : (
        <Switch
          on={it.choice !== OFF}
          label={it.name}
          onClick={() => {
            onPick(it.choice === OFF ? (only?.id ?? OFF) : OFF);
          }}
        />
      )}
    </div>
  );
}

function More({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="button-ghost small ws-more" onClick={onClick}>
      Afficher plus
    </button>
  );
}

function Log({ data }: { data: TrialsView }) {
  const [shown, setShown] = useState(STEP);
  return (
    <Part id="ws-log" title={data.logTitle}>
      {data.log.length === 0 && <p className="ws-none">Aucun changement pour l'instant.</p>}
      {data.log.length > 0 && (
        <ul className="plain ws-log">
          {data.log.slice(0, shown).map((it, i) => (
            <li key={`${it.at}-${String(i)}`}>
              <b>{it.what}</b>
              <span className="ws-moved">
                {it.from && (
                  <>
                    <span>{it.from}</span> <PixelIcon name="arrow" size={11} label="devient" />{" "}
                  </>
                )}
                {it.to}
              </span>
              <span>
                <time dateTime={it.at}>{when(it.at)}</time>
                {it.by && ` par ${it.by}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {data.log.length > shown && <More onClick={() => { setShown(shown + STEP); }} />}
    </Part>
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
function Saves({ saves }: { saves: TrialsView["saves"] }) {
  const [ask, setAsk] = useState(false);
  const [done, setDone] = useState(false);
  const any = savedNames(saves.prefix).length > 0;
  return (
    <Part id="ws-saves" title={saves.title}>
      <div className="ws-saves">
        <p>{saves.text}</p>
        <p role="status">{any ? saves.before : done ? saves.done : saves.none}</p>
        {any && (
          <button type="button" className="button-ghost" onClick={() => { setAsk(true); }}>
            {saves.button}
          </button>
        )}
      </div>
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
    </Part>
  );
}

/** Who may enter, and how far: the owner's alone. */
function Testers({ onSaved }: { onSaved: () => void }) {
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ["testers"], queryFn: () => getJson<TestersView>("/api/settings/trials/people"), refetchInterval: 30_000 });
  const [q, setQ] = useState("");
  const [people, setPeople] = useState(STEP);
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
  const levels = data.levels.map((it) => ({ ...it, short: it.name }));
  return (
    <Part id="ws-testers" title={data.title} count={inside.length ? `${String(inside.length)} ${inside.length > 1 ? "personnes" : "personne"}` : undefined}>
      {inside.length === 0 && <p className="ws-none">Personne d'autre que le propriétaire.</p>}
      {inside.slice(0, people).map((it) => (
        <TesterLine key={it.id} it={it} levels={levels} onAsk={(text, level) => { setAsk({ text, id: it.id, level }); }} />
      ))}
      {inside.length > people && <More onClick={() => { setPeople(people + STEP); }} />}
      {save.isError && (
        <p className="ws-none" role="status">
          Rien n'a changé : réessaie.
        </p>
      )}
      <div className="ws-add">
        <h3 id="ws-others">Laisser entrer quelqu'un</h3>
        <label htmlFor="ws-q" className="sr-only">
          Chercher un membre
        </label>
        <input
          id="ws-q"
          type="search"
          className="search px-dim"
          placeholder="Chercher un membre"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setShown(STEP);
          }}
        />
        <ul className="plain" aria-labelledby="ws-others">
          {others.slice(0, shown).map((it) => (
            <li key={it.id}>
              <button type="button" aria-label={`Laisser entrer ${it.name}`} onClick={() => { setAsk({ text: `Laisser entrer ${it.name} ?`, id: it.id, level: data.levels[0]?.id ?? null }); }}>
                <Avatar id={it.id} name={it.name} hash={it.avatar} size={32} />
                <span>
                  <b>{it.name}</b>
                  <span>@{it.username}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {others.length === 0 && <p>{needle ? "Personne à ce nom parmi les autres membres." : "Tous les membres peuvent déjà entrer."}</p>}
        {others.length > shown && <More onClick={() => { setShown(shown + STEP); }} />}
      </div>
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
    </Part>
  );
}

function TesterLine({ it, levels, onAsk }: { it: TesterRow; levels: Choice[]; onAsk: (text: string, level: string | null) => void }) {
  return (
    <div className="ws-row ws-who">
      <Avatar id={it.id} name={it.name} hash={it.avatar} size={40} />
      <div className="ws-text">
        <span className="ws-name">
          <b>{it.name}</b>
          <span>{it.here ? `@${it.username ?? ""}` : "n'est plus sur le serveur"}</span>
        </span>
        <span>{it.opened ? `Dernière ouverture ${when(it.opened)}` : "Aucune ouverture notée"}</span>
        <span>{it.since ? `Accès donné ${when(it.since)}${it.by ? ` par ${it.by}` : ""}` : "Accès donné avant que le site en garde la date"}</span>
      </div>
      <Segments
        label={`Accès de ${it.name}`}
        choices={levels}
        value={it.level}
        disabled={!it.here}
        onPick={(id) => {
          onAsk(`${it.name} ${levels.find((level) => level.id === id)?.name ?? id} ?`, id);
        }}
      />
      <button type="button" className="button-ghost small" onClick={() => { onAsk(`Retirer l'accès de ${it.name} ?`, null); }}>
        Retirer
      </button>
    </div>
  );
}
