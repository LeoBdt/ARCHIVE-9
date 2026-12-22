import { METHOD_SCOPE, type UnitId } from "@archive-9/core";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { getJson, postJson } from "../../api.ts";
import { dayMonth, TIME_ZONE } from "../../format.ts";
import type { Figure, MeetingRef, TeamChanges, TeamLife, TeamNote, TeamPastNotes, TeamTask } from "../../team-types.ts";

/** Notes shown at first, then this many more at a time: the same steps as the works. */
const FIRST = 4;
const PAGE = 10;
const DAY_MS = 24 * 60 * 60_000;

const hm = (at: string) => new Date(at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
const dayOf = (at: string | number) => new Date(at).toLocaleDateString("sv-SE", { timeZone: TIME_ZONE });
/** « demain 14:00 », « 21:04 », « 24/12 14:00 ». */
export function moment(at: string, now = Date.now()): string {
  const day = dayOf(at);
  const near = day === dayOf(now) ? "" : day === dayOf(now + DAY_MS) ? "demain " : day === dayOf(now - DAY_MS) ? "hier " : `${dayMonth(at)} `;
  return `${near}${hm(at)}`;
}

export function MeetingLink({ meeting, children }: { meeting: MeetingRef; children?: ReactNode }) {
  return <Link to={`/equipe?reunion=${meeting.id}`}>{children ?? `réunion du ${dayMonth(meeting.at)}`}</Link>;
}

/** Who asked for a task, or which meeting planned it. */
export function From({ task }: { task: TeamTask }) {
  if (task.hidden && !task.meeting) return <>{task.hidden === "dm" ? "demande en MP" : "demande d'un salon privé"}</>;
  if (task.by) return <>demandé par {task.by.name}</>;
  if (task.meeting)
    return (
      <>
        plan de la <MeetingLink meeting={task.meeting} />
      </>
    );
  return <>plan de la réunion</>;
}

function Tasks({ tasks }: { tasks: TeamTask[] }) {
  const [shown, setShown] = useState(FIRST);
  const left = tasks.length - shown;
  return (
    <div>
      <div className="e-h">
        <h3>À faire</h3>
      </div>
      <ul className="e-work">
        {tasks.slice(0, shown).map((t) => (
          <li key={t.id}>
            <time dateTime={t.startedAt ?? t.dueAt}>{t.status === "running" ? "en cours" : Date.parse(t.dueAt) <= Date.now() ? "en attente" : moment(t.dueAt)}</time>
            <span>
              <b>{t.what}</b>
              <small>
                <From task={t} />
                {t.status === "running" ? `, depuis ${moment(t.startedAt ?? t.createdAt)}` : t.by || (t.hidden && !t.meeting) ? `, ${moment(t.createdAt)}` : ""}
              </small>
              {t.why && <small>{t.why}</small>}
            </span>
          </li>
        ))}
        {tasks.length === 0 && (
          <li className="none">
            <span>Rien de prévu.</span>
          </li>
        )}
      </ul>
      {left > 0 && (
        <button type="button" className="e-more" onClick={() => { setShown(shown + PAGE); }}>
          Afficher {Math.min(left, PAGE)} de plus
        </button>
      )}
    </div>
  );
}

type Verdict = "accept" | "refuse" | "remove";

function Note({ note, canDecide, children }: { note: TeamNote; canDecide: boolean; children?: ReactNode }) {
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: (verdict: Verdict) => postJson(`/api/equipe/notes/${note.id}`, { verdict }),
    onSettled: () => client.invalidateQueries({ queryKey: ["team"] }),
  });
  const button = (verdict: Verdict, label: string) => (
    <button type="button" className="e-act" disabled={decide.isPending} onClick={() => { decide.mutate(verdict); }}>
      {label}
    </button>
  );
  const settled = note.status === "refused" ? "refusé" : note.status === "dropped" ? "abandonné" : null;
  return (
    <li>
      <time dateTime={note.createdAt}>
        {dayMonth(note.createdAt)}
        <br />
        {hm(note.createdAt)}
      </time>
      <span>
        {note.status === "proposed" && <span className="e-wants">ATTEND UN ADMIN</span>}
        {note.content}
        {note.before && <small>À la place de : {note.before}</small>}
        {note.reason && <small>Pourquoi : {note.reason}</small>}
        {(note.about ?? note.meeting) && (
          <small>
            {note.about && (
              <>
                À propos de <Link to={`/dossiers/${note.about.id}`}>{note.about.name}</Link>
              </>
            )}
            {note.about && note.meeting && ", "}
            {note.meeting && (
              <>
                {note.about ? "" : "Après la "}
                <MeetingLink meeting={note.meeting} />
              </>
            )}
          </small>
        )}
        {settled ? (
          <small>
            {settled.charAt(0).toUpperCase() + settled.slice(1)} le {dayMonth(note.endedAt ?? note.createdAt)} à {hm(note.endedAt ?? note.createdAt)}
            {note.decidedBy && note.decidedAt === note.endedAt && ` par ${note.decidedBy}`}
          </small>
        ) : (
          note.status === "active" && note.decidedBy && <small>Accepté par {note.decidedBy}{note.decidedAt && ` le ${dayMonth(note.decidedAt)}`}</small>
        )}
        {children}
        {(note.canRemove || (canDecide && note.status === "proposed")) && (
          <span className="e-acts">
            {note.status === "proposed" ? (
              <>
                {button("accept", "Accepter")}
                {button("refuse", "Refuser")}
              </>
            ) : (
              button("remove", "Retirer")
            )}
          </span>
        )}
        {decide.isError && <small className="bad">Ça n'a pas marché, recommence.</small>}
      </span>
    </li>
  );
}

/** Pages of ten behind a date: the versions it left, or what changed. */
const nextFrom = (last: { rows: { at?: string; endedAt?: string | null; createdAt?: string }[]; more: boolean }) => {
  const oldest = last.rows.at(-1);
  return last.more && oldest ? (oldest.at ?? oldest.endedAt ?? oldest.createdAt) : undefined;
};

function PastNotes({ unit, kind, count }: { unit: UnitId; kind: "method" | "self"; count: number }) {
  const [open, setOpen] = useState(false);
  const past = useInfiniteQuery({
    queryKey: ["team", "past", unit, kind],
    enabled: open,
    initialPageParam: "",
    queryFn: ({ pageParam }) => getJson<TeamPastNotes>(`/api/equipe/${String(unit)}/anciennes?genre=${kind}${pageParam ? `&avant=${encodeURIComponent(pageParam)}` : ""}`),
    getNextPageParam: nextFrom,
  });
  if (count === 0) return null;
  const rows = past.data?.pages.flatMap((p) => p.rows) ?? [];
  return (
    <>
      <button type="button" className="e-more" aria-expanded={open} onClick={() => { setOpen(!open); }}>
        {open ? "Cacher les versions précédentes" : `Voir ${count > 1 ? `les ${String(count)} versions précédentes` : "la version précédente"}`}
      </button>
      {open && (
        <ul className="e-work e-past">
          {rows.map((n) => (
            <Note key={n.id} note={n} canDecide={false} />
          ))}
          {rows.length === 0 && (
            <li className="none">
              <span>{past.isError ? "Je n'arrive pas à les relire." : "Je cherche…"}</span>
            </li>
          )}
        </ul>
      )}
      {open && past.hasNextPage && (
        <button type="button" className="e-more" disabled={past.isFetchingNextPage} onClick={() => { void past.fetchNextPage(); }}>
          Afficher plus
        </button>
      )}
    </>
  );
}

/** A method's numbers when it was written, and now. */
function ThenNow({ then, now, since }: { then: Figure[]; now: Figure[]; since: string }) {
  const today = new Map(now.map((f) => [f.label, f.value]));
  return (
    <table className="e-then">
      <thead>
        <tr>
          <th scope="col">Sur 24 h</th>
          <th scope="col">le {dayMonth(since)}</th>
          <th scope="col">le {dayMonth(new Date())}</th>
        </tr>
      </thead>
      <tbody>
        {then.map((f) => (
          <tr key={f.label}>
            <th scope="row">{f.label}</th>
            <td>{f.value.toLocaleString("fr-FR")}</td>
            <td>{today.get(f.label)?.toLocaleString("fr-FR") ?? "?"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Method({ unit, life }: { unit: Exclude<UnitId, 9>; life: TeamLife }) {
  // Its last 24 h move slowly: read again every five minutes, and only when there is something to compare.
  const figures = useQuery({ queryKey: ["team-figures", unit], queryFn: () => getJson<Figure[]>(`/api/equipe/${String(unit)}/chiffres`), enabled: life.method.some((n) => n.then?.length), refetchInterval: 5 * 60_000 });
  return (
    <div>
      <div className="e-h">
        <h3>Sa méthode</h3>
      </div>
      <ul className="e-work">
        {[...life.proposed, ...life.method].map((n) => (
          <Note key={n.id} note={n} canDecide={life.canDecide}>
            {n.then && n.then.length > 0 && figures.data && <ThenNow then={n.then} now={figures.data} since={n.createdAt} />}
          </Note>
        ))}
        {life.proposed.length + life.method.length === 0 && (
          <li className="none">
            <span>Aucune règle à lui pour l'instant.</span>
          </li>
        )}
      </ul>
      <PastNotes unit={unit} kind="method" count={life.past.method} />
      <dl className="e-dl e-reach">
        <dt>ELLE TOUCHE</dt>
        <dd>{METHOD_SCOPE[unit].reaches}</dd>
      </dl>
    </div>
  );
}

function Notes({ title, none, notes, children }: { title: string; none: string; notes: TeamNote[]; children?: ReactNode }) {
  const [shown, setShown] = useState(FIRST);
  const left = notes.length - shown;
  return (
    <div>
      <div className="e-h">
        <h3>{title}</h3>
      </div>
      <ul className="e-work">
        {notes.slice(0, shown).map((n) => (
          <Note key={n.id} note={n} canDecide={false} />
        ))}
        {notes.length === 0 && (
          <li className="none">
            <span>{none}</span>
          </li>
        )}
      </ul>
      {left > 0 && (
        <button type="button" className="e-more" onClick={() => { setShown(shown + PAGE); }}>
          Afficher {Math.min(left, PAGE)} de plus
        </button>
      )}
      {children}
    </div>
  );
}

/** New, changed, gone. */
const CHANGED = { method: ["Nouvelle méthode", "Méthode changée", "Méthode retirée"], self: ["Nouveau trait", "Trait changé", "Trait retiré"] } as const;

/** Its methods and traits as they came, changed and went. */
function Changes({ unit }: { unit: UnitId }) {
  const [shown, setShown] = useState(FIRST);
  const list = useInfiniteQuery({
    queryKey: ["team", "changes", unit],
    initialPageParam: "",
    queryFn: ({ pageParam }) => getJson<TeamChanges>(`/api/equipe/${String(unit)}/changements${pageParam ? `?avant=${encodeURIComponent(pageParam)}` : ""}`),
    getNextPageParam: nextFrom,
  });
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  return (
    <div>
      <div className="e-h">
        <h3>Ce qui a changé</h3>
      </div>
      <ul className="e-work">
        {rows.slice(0, shown).map((c) => (
          <li key={c.id}>
            <time dateTime={c.at}>
              {dayMonth(c.at)}
              <br />
              {hm(c.at)}
            </time>
            <span>
              <b>
                {CHANGED[c.kind][c.after === null ? 2 : c.before === null ? 0 : 1]}
              </b>
              {c.before && <s>{c.before}</s>}
              {c.after && <span className="e-kept">{c.after}</span>}
              {c.reason && <small>Pourquoi : {c.reason}</small>}
              {c.by && <small>{c.after === null ? "Retiré" : "Accepté"} par {c.by}</small>}
            </span>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="none">
            <span>{list.isError ? "Je n'arrive pas à le relire." : list.data ? "Rien n'a bougé pour l'instant." : "Je cherche…"}</span>
          </li>
        )}
      </ul>
      {(rows.length > shown || list.hasNextPage) && (
        <button
          type="button"
          className="e-more"
          disabled={list.isFetchingNextPage}
          onClick={() => {
            setShown(shown + PAGE);
            if (rows.length < shown + PAGE && list.hasNextPage) void list.fetchNextPage();
          }}
        >
          Afficher plus
        </button>
      )}
    </div>
  );
}

/** What a unit has to do, how it works, who it is becoming, what it remembers. */
export function Life({ unit, life }: { unit: UnitId; life: TeamLife | null }) {
  if (!life || unit === 9) return null;
  return (
    <>
      <Tasks tasks={life.tasks} />
      <Method unit={unit} life={life} />
      <Notes title="Ce qu'il devient" none="Le même qu'au premier jour." notes={life.self}>
        <PastNotes unit={unit} kind="self" count={life.past.self} />
      </Notes>
      <Changes unit={unit} />
      <Notes title="Sa mémoire" none="Rien retenu pour l'instant." notes={life.memory} />
    </>
  );
}
